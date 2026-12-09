import User from "../models/User.js";
import { AuthSession } from "../models/auth.js";
import { ACCOUNT_STATUS } from "../accountStatus.js";
import { audit, condition, sign } from "../utills/auth.js";
import { decryptSecret, normalizeRecoveryCode, verifyTotpCode } from "../utills/mfa.js";
import { verifyPassword } from "../utills/password.js";

export const revokeOlderSessions = (user) =>
    AuthSession.deleteMany({ userId: user._id, authVersion: condition("$lt", user.authVersion) });

// Account-management code must use this operation when suspending an account.
export const suspendAccount = async (id, actorId = null, reason = "") => {
    const user = await User.findOneAndUpdate({ _id: id }, {
        $set: { status: ACCOUNT_STATUS.SUSPENDED, statusReason: reason },
        $unset: { resetTokenHash: "", resetExpiresAt: "" },
        $inc: { authVersion: 1 }
    }, { returnDocument: "after" }).select("+authVersion");

    if (!user) return false;
    await revokeOlderSessions(user);
    await audit("account_suspended", user._id, {
        actorId: actorId ?? user._id,
        targetId: user._id,
        targetType: "user",
        metadata: { role: user.role }
    });
    return true;
};

export const deactivateAccount = async (id, actorId = null, reason = "") => {
    const user = await User.findOneAndUpdate({ _id: id }, {
        $set: {
            status: ACCOUNT_STATUS.INACTIVE,
            deactivatedAt: new Date(),
            deactivatedBy: actorId,
            statusReason: reason
        },
        $unset: { resetTokenHash: "", resetExpiresAt: "", invitationTokenHash: "", invitationExpiresAt: "" },
        $inc: { authVersion: 1 }
    }, { returnDocument: "after" }).select("+authVersion");

    if (!user) return null;
    await revokeOlderSessions(user);
    await audit("account_deactivated", user._id, {
        actorId: actorId ?? user._id,
        targetId: user._id,
        targetType: "user",
        metadata: { role: user.role }
    });
    return user;
};

export const activateAccount = async (id, actorId = null) => {
    const existing = await User.findById(id).select("isEmailVerified invitationStatus status role");
    if (!existing) return { ok: false, reason: "NOT_FOUND" };
    if (!existing.isEmailVerified || existing.invitationStatus === "pending") {
        return { ok: false, reason: "VERIFICATION_REQUIRED" };
    }

    const user = await User.findOneAndUpdate({ _id: id }, {
        $set: { status: ACCOUNT_STATUS.ACTIVE, deactivatedAt: null, deactivatedBy: null, statusReason: "" }
    }, { returnDocument: "after" });

    await audit("account_activated", user._id, {
        actorId: actorId ?? user._id,
        targetId: user._id,
        targetType: "user",
        metadata: { role: user.role }
    });
    return { ok: true, user };
};

export const verifyMfaFactor = async ({ user, config, code, allowRecovery = true }) => {
    const raw = String(code || "").trim();
    if (!raw) return { ok: false, method: null };

    if (/^\d{6}$/.test(raw) && user.mfaSecretEnc) {
        const secret = decryptSecret(config.secret, user.mfaSecretEnc);
        const result = verifyTotpCode(secret, raw, { lastUsedStep: user.mfaLastUsedStep ?? null });
        if (!result.valid) return { ok: false, method: "totp" };
        const updated = await User.updateOne({
            _id: user._id,
            $or: [{ mfaLastUsedStep: null }, { mfaLastUsedStep: condition("$lt", result.step) }]
        }, { $set: { mfaLastUsedStep: result.step } });
        return updated.matchedCount ? { ok: true, method: "totp" } : { ok: false, method: "totp" };
    }

    if (allowRecovery && Array.isArray(user.mfaRecoveryHashes) && user.mfaRecoveryHashes.length > 0) {
        const normalized = normalizeRecoveryCode(raw);
        if (normalized.length >= 8) {
            const hash = sign(config.secret, "mfa-recovery", String(user._id), normalized);
            const pulled = await User.updateOne(
                { _id: user._id, mfaRecoveryHashes: hash },
                { $pull: { mfaRecoveryHashes: hash } }
            );
            if (pulled.matchedCount) return { ok: true, method: "recovery" };
        }
    }

    return { ok: false, method: null };
};

export const verifyAdminReauth = async ({ userId, config, currentPassword, mfaCode }) => {
    const user = await User.findById(userId)
        .select("+passwordHash +authVersion +mfaSecretEnc +mfaRecoveryHashes +mfaLastUsedStep +bootstrapAdmin");
    if (!user) return { ok: false, status: 404, code: "NOT_FOUND", message: "Account not found." };

    const passwordOk = await verifyPassword(currentPassword, user.passwordHash);
    if (!passwordOk) {
        await audit("reauth_failed", user._id, { summary: "Invalid current password during sensitive action" });
        return { ok: false, status: 403, code: "INVALID_CURRENT_PASSWORD", message: "Current password is incorrect." };
    }

    if (user.mfaEnabled) {
        if (!mfaCode) {
            return { ok: false, status: 403, code: "MFA_CODE_REQUIRED", message: "Enter your authenticator or recovery code to continue." };
        }
        const mfa = await verifyMfaFactor({ user, config, code: mfaCode, allowRecovery: true });
        if (!mfa.ok) {
            await audit("reauth_mfa_failed", user._id, { summary: "Invalid MFA code during sensitive action" });
            return { ok: false, status: 403, code: "INVALID_MFA_CODE", message: "Invalid authenticator or recovery code." };
        }
        if (mfa.method === "recovery") {
            await audit("mfa_recovery_used", user._id, { summary: "Recovery code used for sensitive action verification" });
        }
    }

    return { ok: true, user };
};
