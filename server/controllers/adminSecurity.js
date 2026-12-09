import User from "../models/User.js";
import { AuthAudit, AuthSession, PendingRegistration } from "../models/auth.js";
import { ACCOUNT_STATUS } from "../accountStatus.js";
import { EMAIL_CHANGE_LIFETIME, MINUTE } from "../config/auth.js";
import { startSession } from "../middleware/auth.js";
import { revokeOlderSessions, verifyAdminReauth } from "../services/accountSecurity.js";
import { audit, condition, digest, fail, publicUser, randomToken, sign, withinLimit } from "../utills/auth.js";
import {
    buildTotpUri,
    decryptSecret,
    encryptSecret,
    generateRecoveryCodes,
    generateTotpSecret,
    normalizeRecoveryCode,
    verifyTotpCode
} from "../utills/mfa.js";
import { hashPassword, verifyPassword } from "../utills/password.js";

const buildRecoveryState = (config, userId) => {
    const codes = generateRecoveryCodes(10);
    const hashes = codes.map((code) => sign(config.secret, "mfa-recovery", String(userId), normalizeRecoveryCode(code)));
    return { codes, hashes };
};

export const adminSecurityHandlers = ({ config, send }) => ({
    getProfile: async (req, res) => {
        const user = await User.findById(req.user._id)
            .select("+pendingEmail +bootstrapAdmin")
            .lean();
        if (!user) return fail(res, 404, "NOT_FOUND", "Account not found.");
        return res.json({
            profile: {
                id: String(user._id),
                name: user.name,
                email: user.email,
                phone: user.phone ?? "",
                role: user.role,
                status: user.status,
                isEmailVerified: user.isEmailVerified,
                mfaEnabled: Boolean(user.mfaEnabled),
                mfaEnrolledAt: user.mfaEnrolledAt ?? null,
                pendingEmail: user.pendingEmail ?? null,
                isBootstrapAdmin: Boolean(user.bootstrapAdmin),
                lastLoginAt: user.lastLoginAt ?? null,
                passwordChangedAt: user.passwordChangedAt ?? null,
                createdAt: user.createdAt
            }
        });
    },

    updateProfile: async (req, res) => {
        const { name, phone } = req.input;
        const update = phone ? { $set: { name, phone } } : { $set: { name }, $unset: { phone: "" } };
        const updated = await User.findByIdAndUpdate(req.user._id, update, { returnDocument: "after", runValidators: true }).lean();
        if (!updated) return fail(res, 404, "NOT_FOUND", "Account not found.");
        await audit("admin_profile_updated", updated._id, {
            actorId: updated._id,
            targetId: updated._id,
            targetType: "user",
            summary: "Administrator updated profile details"
        });
        return res.json({
            user: publicUser(updated),
            profile: {
                id: String(updated._id),
                name: updated.name,
                email: updated.email,
                phone: updated.phone ?? "",
                role: updated.role
            }
        });
    },

    changePassword: async (req, res) => {
        if (!await withinLimit(config.secret, "admin-pwd", String(req.user._id), 8, 15 * MINUTE)) {
            return fail(res, 429, "RATE_LIMITED", "Too many attempts. Please try again later.");
        }

        const { currentPassword, newPassword, mfaCode } = req.input;
        const reauth = await verifyAdminReauth({ userId: req.user._id, config, currentPassword, mfaCode });
        if (!reauth.ok) return fail(res, reauth.status, reauth.code, reauth.message);

        if (await verifyPassword(newPassword, reauth.user.passwordHash)) {
            return fail(res, 400, "PASSWORD_REUSED", "Choose a new password that differs from your current password.");
        }

        const passwordHash = await hashPassword(newPassword);
        const updated = await User.findOneAndUpdate(
            { _id: req.user._id, status: ACCOUNT_STATUS.ACTIVE },
            {
                $set: { passwordHash, passwordChangedAt: new Date() },
                $inc: { authVersion: 1 }
            },
            { returnDocument: "after" }
        ).select("+authVersion");

        if (!updated) return fail(res, 404, "NOT_FOUND", "Account not found.");
        await revokeOlderSessions(updated);
        await startSession(req, res, config, updated);
        await audit("password_changed", updated._id, {
            actorId: updated._id,
            targetId: updated._id,
            targetType: "user",
            summary: "Administrator changed account password and rotated session"
        });
        void send("passwordChangeConfirmation", updated.email, { name: updated.name });
        return res.json({ message: "Password updated and other active sessions revoked." });
    },

    requestEmailChange: async (req, res) => {
        if (!await withinLimit(config.secret, "admin-email", String(req.user._id), 5, 60 * MINUTE)) {
            return fail(res, 429, "RATE_LIMITED", "Too many attempts. Please try again later.");
        }

        const { newEmail, currentPassword, mfaCode } = req.input;
        const reauth = await verifyAdminReauth({ userId: req.user._id, config, currentPassword, mfaCode });
        if (!reauth.ok) return fail(res, reauth.status, reauth.code, reauth.message);

        if (newEmail === reauth.user.email) {
            return fail(res, 400, "SAME_EMAIL", "Enter a different email address than your current one.");
        }

        if (await User.exists({ email: newEmail }) || await PendingRegistration.exists({ _id: newEmail })) {
            return fail(res, 409, "EMAIL_IN_USE", "That email address is already in use.");
        }

        const token = randomToken();
        const expiresAt = new Date(Date.now() + EMAIL_CHANGE_LIFETIME);

        await User.updateOne({ _id: reauth.user._id }, {
            $set: {
                pendingEmail: newEmail,
                pendingEmailTokenHash: digest(token),
                pendingEmailExpiresAt: expiresAt
            }
        });

        await audit("email_change_requested", reauth.user._id, {
            actorId: reauth.user._id,
            targetId: reauth.user._id,
            targetType: "user",
            summary: "Administrator requested email address verification"
        });

        void send("emailChangeVerification", newEmail, {
            name: reauth.user.name,
            newEmail,
            actionUrl: `/verify-email-change#token=${token}`
        });
        void send("emailChangeNotice", reauth.user.email, {
            name: reauth.user.name,
            newEmail,
            stage: "requested"
        });

        return res.status(202).json({
            message: "Confirmation link sent to your new email address, and a security notice was sent to your current email.",
            pendingEmail: newEmail
        });
    },

    listSessions: async (req, res) => {
        const now = new Date();
        const sessions = await AuthSession.find({
            userId: req.user._id,
            expiresAt: condition("$gt", now),
            absoluteExpiresAt: condition("$gt", now)
        }).sort({ lastActiveAt: -1 }).lean();

        return res.json({
            sessions: sessions.map((session) => ({
                id: session._id,
                deviceLabel: session.deviceLabel || "Browser session",
                ipAddress: session.ipAddress || "",
                createdAt: session.createdAt,
                lastActiveAt: session.lastActiveAt ?? session.createdAt,
                expiresAt: session.expiresAt,
                absoluteExpiresAt: session.absoluteExpiresAt,
                isCurrent: session._id === req.sessionId
            }))
        });
    },

    revokeSession: async (req, res) => {
        const { sessionId } = req.params;
        if (sessionId === req.sessionId) {
            return fail(res, 400, "CURRENT_SESSION_PROTECTED", "Use Sign out from the account menu to end your current session.");
        }

        const deleted = await AuthSession.findOneAndDelete({ _id: sessionId, userId: req.user._id }).lean();
        if (!deleted) return fail(res, 404, "NOT_FOUND", "Session not found.");

        await audit("session_revoked_by_admin", req.user._id, {
            actorId: req.user._id,
            targetId: req.user._id,
            targetType: "session",
            summary: `Revoked session on ${deleted.deviceLabel || "browser"}`
        });
        return res.json({ message: "Session revoked." });
    },

    revokeOtherSessions: async (req, res) => {
        const { currentPassword, mfaCode } = req.input;
        const reauth = await verifyAdminReauth({ userId: req.user._id, config, currentPassword, mfaCode });
        if (!reauth.ok) return fail(res, reauth.status, reauth.code, reauth.message);

        const result = await AuthSession.deleteMany({
            userId: req.user._id,
            _id: condition("$ne", req.sessionId)
        });

        await audit("other_sessions_revoked", req.user._id, {
            actorId: req.user._id,
            targetId: req.user._id,
            targetType: "session",
            summary: `Signed out from ${result.deletedCount} other session(s)`
        });
        return res.json({ revokedCount: result.deletedCount, message: "Signed out from all other devices." });
    },

    setupMfa: async (req, res) => {
        const user = await User.findById(req.user._id).select("email mfaEnabled").lean();
        if (!user) return fail(res, 404, "NOT_FOUND", "Account not found.");
        if (user.mfaEnabled) return fail(res, 409, "MFA_ALREADY_ENABLED", "Multi-factor authentication is already enabled.");

        const secret = generateTotpSecret();
        await User.updateOne({ _id: user._id }, {
            $set: { mfaTempSecretEnc: encryptSecret(config.secret, secret) }
        });

        return res.json({
            secret,
            otpauthUri: buildTotpUri({
                issuer: config.appName,
                accountName: user.email,
                secret
            })
        });
    },

    confirmMfa: async (req, res) => {
        const { currentPassword, code } = req.input;
        const user = await User.findById(req.user._id).select("+passwordHash +mfaTempSecretEnc");
        if (!user) return fail(res, 404, "NOT_FOUND", "Account not found.");
        if (user.mfaEnabled) return fail(res, 409, "MFA_ALREADY_ENABLED", "Multi-factor authentication is already enabled.");
        if (!user.mfaTempSecretEnc) return fail(res, 400, "MFA_SETUP_REQUIRED", "Start MFA setup before verifying a code.");

        if (!await verifyPassword(currentPassword, user.passwordHash)) {
            return fail(res, 403, "INVALID_CURRENT_PASSWORD", "Current password is incorrect.");
        }

        const secret = decryptSecret(config.secret, user.mfaTempSecretEnc);
        const totp = verifyTotpCode(secret, code);
        if (!totp.valid) {
            return fail(res, 400, "INVALID_MFA_CODE", "That authenticator code did not match. Check your device clock and try again.");
        }

        const recovery = buildRecoveryState(config, user._id);
        await User.updateOne({ _id: user._id }, {
            $set: {
                mfaEnabled: true,
                mfaEnrolledAt: new Date(),
                mfaSecretEnc: user.mfaTempSecretEnc,
                mfaRecoveryHashes: recovery.hashes,
                mfaLastUsedStep: totp.step
            },
            $unset: { mfaTempSecretEnc: "" }
        });

        await audit("mfa_enabled", user._id, {
            actorId: user._id,
            targetId: user._id,
            targetType: "user",
            summary: "Authenticator app MFA enabled for administrator account"
        });
        void send("mfaSecurityNotice", user.email, {
            name: user.name,
            actionText: "Authenticator app MFA was enabled"
        });

        return res.json({
            message: "Multi-factor authentication enabled. Save your recovery codes in a secure location.",
            recoveryCodes: recovery.codes
        });
    },

    regenerateRecoveryCodes: async (req, res) => {
        const { currentPassword, mfaCode } = req.input;
        const reauth = await verifyAdminReauth({ userId: req.user._id, config, currentPassword, mfaCode });
        if (!reauth.ok) return fail(res, reauth.status, reauth.code, reauth.message);
        if (!reauth.user.mfaEnabled) return fail(res, 400, "MFA_NOT_ENABLED", "Enable MFA before generating recovery codes.");

        const recovery = buildRecoveryState(config, reauth.user._id);
        await User.updateOne({ _id: reauth.user._id }, { $set: { mfaRecoveryHashes: recovery.hashes } });

        await audit("mfa_recovery_regenerated", reauth.user._id, {
            actorId: reauth.user._id,
            targetId: reauth.user._id,
            targetType: "user",
            summary: "Administrator regenerated MFA recovery codes"
        });
        void send("mfaSecurityNotice", reauth.user.email, {
            name: reauth.user.name,
            actionText: "Backup MFA recovery codes were regenerated"
        });

        return res.json({ recoveryCodes: recovery.codes });
    },

    disableMfa: async (req, res) => {
        const { currentPassword, mfaCode } = req.input;
        const reauth = await verifyAdminReauth({ userId: req.user._id, config, currentPassword, mfaCode });
        if (!reauth.ok) return fail(res, reauth.status, reauth.code, reauth.message);
        if (!reauth.user.mfaEnabled) return fail(res, 400, "MFA_NOT_ENABLED", "Multi-factor authentication is not enabled.");

        await User.updateOne({ _id: reauth.user._id }, {
            $set: { mfaEnabled: false, mfaEnrolledAt: null },
            $unset: { mfaSecretEnc: "", mfaTempSecretEnc: "", mfaRecoveryHashes: "", mfaLastUsedStep: "" }
        });

        await audit("mfa_disabled", reauth.user._id, {
            actorId: reauth.user._id,
            targetId: reauth.user._id,
            targetType: "user",
            summary: "Administrator disabled MFA"
        });
        void send("mfaSecurityNotice", reauth.user.email, {
            name: reauth.user.name,
            actionText: "Authenticator app MFA was disabled"
        });

        return res.json({
            message: config.production
                ? "MFA disabled. Note: production admin sign-in requires MFA to be re-enabled."
                : "Multi-factor authentication disabled."
        });
    },

    getSecurityActivity: async (req, res) => {
        const events = await AuthAudit.find({
            $or: [{ userId: req.user._id }, { actorId: req.user._id }]
        }).sort({ createdAt: -1 }).limit(30).lean();

        return res.json({
            activity: events.map((item) => ({
                id: String(item._id),
                event: item.event,
                summary: item.summary || item.event.replaceAll("_", " "),
                createdAt: item.createdAt
            }))
        });
    }
});
