import { randomInt } from "node:crypto";
import User from "../models/User.js";
import { AuthMfaChallenge, AuthSession, PasswordChangeOtp } from "../models/auth.js";
import { ACCOUNT_STATUS } from "../accountStatus.js";
import { MFA_CHALLENGE_LIFETIME, MINUTE, OTP_COOLDOWN, OTP_LIFETIME } from "../config/auth.js";
import { ROLES } from "../middleware/role.js";
import { endSession, startSession } from "../middleware/auth.js";
import { revokeOlderSessions, verifyMfaFactor } from "../services/accountSecurity.js";
import { hashPassword, verifyPassword } from "../utills/password.js";
import { audit, condition, digest, equal, fail, isToken, publicUser, randomToken, sign, withinLimit } from "../utills/auth.js";

const INVALID_LOGIN = "The email or password is incorrect, or the account is unavailable.";
const INVALID_MFA = "The verification code is invalid or expired. Sign in again if needed.";

export const authHandlers = ({ config, send, dummyHash }) => ({
    login: async (req, res) => {
        const { email, password } = req.input;
        if (!await withinLimit(config.secret, "login", email, 8, 15 * MINUTE)) {
            return fail(res, 429, "RATE_LIMITED", "Too many attempts. Please try again later.");
        }

        const user = await User.findOne({ email }).select("+passwordHash +authVersion");
        const correct = await verifyPassword(password, user?.passwordHash ?? dummyHash);
        if (!user || !correct) {
            await audit("login_failed");
            return fail(res, 401, "INVALID_LOGIN", INVALID_LOGIN);
        }

        if (user.status === ACCOUNT_STATUS.SUSPENDED) {
            await AuthSession.deleteMany({ userId: user._id });
            await audit("suspended_login", user._id);
            return fail(res, 403, "ACCOUNT_SUSPENDED", "This account is suspended.");
        }

        if (user.status !== ACCOUNT_STATUS.ACTIVE || !user.isEmailVerified) {
            await audit("inactive_login", user._id);
            return fail(res, 401, "INVALID_LOGIN", INVALID_LOGIN);
        }

        if (config.production && user.role === ROLES.ADMIN && !user.mfaEnabled) {
            await audit("admin_mfa_required", user._id);
            return fail(res, 403, "ADMIN_MFA_REQUIRED", "Administrator sign-in requires MFA setup.");
        }

        if (user.mfaEnabled) {
            const challengeToken = randomToken();
            await AuthMfaChallenge.create({
                _id: digest(challengeToken),
                userId: user._id,
                attempts: 5,
                expiresAt: new Date(Date.now() + MFA_CHALLENGE_LIFETIME)
            });
            res.cookie(config.mfaCookie, challengeToken, { ...config.cookieOptions, maxAge: MFA_CHALLENGE_LIFETIME });
            await audit("login_mfa_challenged", user._id);
            return res.status(202).json({ mfaRequired: true, methods: ["totp", "recovery"] });
        }

        const updated = await User.findOneAndUpdate({
            _id: user._id,
            passwordHash: user.passwordHash,
            status: ACCOUNT_STATUS.ACTIVE,
            isEmailVerified: true,
            mfaEnabled: condition("$ne", true),
            role: user.role
        }, { $set: { lastLoginAt: new Date() } }, { returnDocument: "after" }).select("+authVersion");

        if (!updated) return fail(res, 401, "INVALID_LOGIN", INVALID_LOGIN);
        await startSession(req, res, config, updated);
        await audit("login", user._id);
        return res.json({ user: publicUser(updated) });
    },

    verifyMfaLogin: async (req, res) => {
        const challengeToken = req.authCookies[config.mfaCookie];
        if (!isToken(challengeToken) || !await withinLimit(config.secret, "mfa-login", challengeToken, 10, 15 * MINUTE)) {
            res.clearCookie(config.mfaCookie, config.cookieOptions);
            return fail(res, 401, "INVALID_MFA_CHALLENGE", INVALID_MFA);
        }

        const challengeId = digest(challengeToken);
        const challenge = await AuthMfaChallenge.findOne({
            _id: challengeId,
            attempts: condition("$gt", 0),
            expiresAt: condition("$gt", new Date())
        }).lean();

        if (!challenge) {
            res.clearCookie(config.mfaCookie, config.cookieOptions);
            return fail(res, 401, "INVALID_MFA_CHALLENGE", INVALID_MFA);
        }

        const user = await User.findOne({
            _id: challenge.userId,
            status: ACCOUNT_STATUS.ACTIVE,
            isEmailVerified: true,
            mfaEnabled: true
        }).select("+authVersion +mfaSecretEnc +mfaRecoveryHashes +mfaLastUsedStep");

        if (!user) {
            await AuthMfaChallenge.deleteOne({ _id: challengeId });
            res.clearCookie(config.mfaCookie, config.cookieOptions);
            return fail(res, 401, "INVALID_MFA_CHALLENGE", INVALID_MFA);
        }

        const verification = await verifyMfaFactor({ user, config, code: req.input.code, allowRecovery: true });
        if (!verification.ok) {
            const decremented = await AuthMfaChallenge.findOneAndUpdate(
                { _id: challengeId, attempts: condition("$gt", 0) },
                { $inc: { attempts: -1 } },
                { returnDocument: "after" }
            ).lean();
            await audit("mfa_login_failed", user._id);
            if (!decremented || decremented.attempts <= 0) {
                await AuthMfaChallenge.deleteOne({ _id: challengeId });
                res.clearCookie(config.mfaCookie, config.cookieOptions);
            }
            return fail(res, 401, "INVALID_MFA_CODE", INVALID_MFA);
        }

        const consumed = await AuthMfaChallenge.findOneAndDelete({ _id: challengeId });
        if (!consumed) {
            res.clearCookie(config.mfaCookie, config.cookieOptions);
            return fail(res, 401, "INVALID_MFA_CHALLENGE", INVALID_MFA);
        }

        const updated = await User.findOneAndUpdate({
            _id: user._id,
            status: ACCOUNT_STATUS.ACTIVE,
            isEmailVerified: true,
            mfaEnabled: true
        }, { $set: { lastLoginAt: new Date() } }, { returnDocument: "after" }).select("+authVersion");

        if (!updated) {
            res.clearCookie(config.mfaCookie, config.cookieOptions);
            return fail(res, 401, "INVALID_LOGIN", INVALID_LOGIN);
        }

        res.clearCookie(config.mfaCookie, config.cookieOptions);
        await startSession(req, res, config, updated);
        await audit(verification.method === "recovery" ? "login_mfa_recovery" : "login_mfa", updated._id);
        if (verification.method === "recovery") {
            void send("mfaSecurityNotice", updated.email, {
                name: updated.name,
                actionText: "A backup MFA recovery code was used to sign in"
            });
        }
        return res.json({ user: publicUser(updated) });
    },

    logout: async (req, res) => {
        await endSession(req, res, config);
        res.status(204).end();
    },

    me: (req, res) => res.json({ user: publicUser(req.user) }),

    forgot: async (req, res) => {
        const { email } = req.input;
        if (await withinLimit(config.secret, "forgot", email, 3, 60 * MINUTE)) {
            const token = randomToken();
            const user = await User.findOneAndUpdate({
                email,
                status: ACCOUNT_STATUS.ACTIVE,
                isEmailVerified: true,
                $or: [
                    { resetExpiresAt: condition("$exists", false) },
                    { resetExpiresAt: condition("$lte", new Date(Date.now() + 29 * MINUTE)) }
                ]
            }, {
                $set: {
                    resetTokenHash: digest(token),
                    resetExpiresAt: new Date(Date.now() + 30 * MINUTE)
                }
            }, { returnDocument: "after" });
            if (user) {
                void audit("password_reset_requested", user._id);
                void send("passwordReset", user.email, { name: user.name, actionUrl: `/reset-password#token=${token}` });
            }
        }
        res.status(202).json({ message: "If the account is eligible, password reset instructions will be emailed." });
    },

    reset: async (req, res) => {
        const { token, password } = req.input;
        const invalid = () => fail(res, 400, "INVALID_RESET", "This reset link is invalid or expired.");
        const tokenFilter = () => ({
            resetTokenHash: digest(token),
            resetExpiresAt: condition("$gt", new Date()),
            status: ACCOUNT_STATUS.ACTIVE,
            isEmailVerified: true
        });

        if (!await User.exists(tokenFilter())) return invalid();

        const passwordHash = await hashPassword(password);
        const user = await User.findOneAndUpdate(tokenFilter(), {
            $set: { passwordHash, passwordChangedAt: new Date() },
            $unset: { resetTokenHash: "", resetExpiresAt: "" },
            $inc: { authVersion: 1 }
        }, { returnDocument: "after" }).select("+authVersion");
        if (!user) return invalid();

        await revokeOlderSessions(user);
        await audit("password_reset_completed", user._id);
        void send("passwordChangeConfirmation", user.email, { name: user.name });
        res.json({ message: "Password updated. Sign in with your new password." });
    },

    confirmEmailChange: async (req, res) => {
        const { token } = req.input;
        const tokenHash = digest(token);
        const now = new Date();
        const candidate = await User.findOne({
            pendingEmailTokenHash: tokenHash,
            pendingEmailExpiresAt: condition("$gt", now),
            status: ACCOUNT_STATUS.ACTIVE
        }).select("+pendingEmail +authVersion").lean();

        if (!candidate || !candidate.pendingEmail) {
            return fail(res, 400, "INVALID_EMAIL_TOKEN", "This email confirmation link is invalid or expired.");
        }

        if (await User.exists({ email: candidate.pendingEmail, _id: condition("$ne", candidate._id) })) {
            return fail(res, 409, "EMAIL_IN_USE", "That email address is already associated with another account.");
        }

        const previousEmail = candidate.email;
        const newEmail = candidate.pendingEmail;

        const updated = await User.findOneAndUpdate({
            _id: candidate._id,
            pendingEmailTokenHash: tokenHash,
            pendingEmailExpiresAt: condition("$gt", now)
        }, {
            $set: { email: newEmail, isEmailVerified: true },
            $unset: { pendingEmail: "", pendingEmailTokenHash: "", pendingEmailExpiresAt: "" },
            $inc: { authVersion: 1 }
        }, { returnDocument: "after" }).select("+authVersion");

        if (!updated) {
            return fail(res, 400, "INVALID_EMAIL_TOKEN", "This email confirmation link is invalid or expired.");
        }

        await revokeOlderSessions(updated);
        await audit("email_changed", updated._id, { summary: "Account email address updated after verification" });
        void send("emailChangeNotice", previousEmail, { name: updated.name, newEmail, stage: "completed" });
        res.clearCookie(config.sessionCookie, config.cookieOptions);
        res.clearCookie(config.csrfCookie, config.cookieOptions);
        return res.json({ message: "Email address updated. Sign in with your new email address." });
    },

    requestPasswordChangeOtp: async (req, res) => {
        const userId = String(req.user._id);
        const now = Date.now();
        const existing = await PasswordChangeOtp.findById(userId).lean();
        if (existing && (now - new Date(existing.sentAt).getTime()) < OTP_COOLDOWN) {
            const waitSec = Math.max(1, Math.ceil((OTP_COOLDOWN - (now - new Date(existing.sentAt).getTime())) / 1000));
            return res.status(429).json({
                success: false,
                code: "OTP_COOLDOWN",
                message: `Please wait ${waitSec}s before requesting another verification code.`,
                resendAfterSeconds: waitSec
            });
        }
        if (!await withinLimit(config.secret, "pwd-otp-req", userId, 6, 60 * MINUTE)) {
            return fail(res, 429, "RATE_LIMITED", "Too many OTP requests. Please try again later.");
        }

        const otp = String(randomInt(1_000_000)).padStart(6, "0");
        const otpHash = sign(config.secret, "pwd-change-otp", userId, otp);
        await PasswordChangeOtp.findOneAndUpdate(
            { _id: userId },
            {
                _id: userId,
                userId: req.user._id,
                otpHash,
                attempts: 5,
                sentAt: new Date(now),
                expiresAt: new Date(now + OTP_LIFETIME)
            },
            { upsert: true }
        );

        if (config.development) {
            console.info(`[DEV OTP] password-change (${req.user.email}): ${otp}`);
        }
        await send("verificationOtp", req.user.email, {
            name: req.user.name,
            otp,
            expiresInMinutes: OTP_LIFETIME / MINUTE
        });
        await audit("password_change_otp_requested", req.user._id);

        return res.json({
            message: `A 6-digit verification code was sent to ${req.user.email}.`,
            resendAfterSeconds: OTP_COOLDOWN / 1000
        });
    },

    confirmPasswordChangeOtp: async (req, res) => {
        const userId = String(req.user._id);
        const { otp, password } = req.input;
        if (!await withinLimit(config.secret, "pwd-otp-confirm", userId, 12, 15 * MINUTE)) {
            return fail(res, 429, "RATE_LIMITED", "Too many verification attempts. Try again later.");
        }

        const challenge = await PasswordChangeOtp.findOne({
            _id: userId,
            expiresAt: condition("$gt", new Date())
        }).lean();

        if (!challenge || challenge.attempts <= 0) {
            return fail(res, 400, "INVALID_OTP", "Verification code is missing or expired. Request a new code.");
        }

        const expectedHash = sign(config.secret, "pwd-change-otp", userId, otp);
        if (!equal(expectedHash, challenge.otpHash)) {
            await PasswordChangeOtp.updateOne(
                { _id: userId, attempts: condition("$gt", 0) },
                { $inc: { attempts: -1 } }
            );
            return fail(res, 400, "INVALID_OTP", "Verification code does not match. Check the 6-digit code from your email.");
        }

        const consumed = await PasswordChangeOtp.findOneAndDelete({ _id: userId, otpHash: challenge.otpHash });
        if (!consumed) {
            return fail(res, 400, "INVALID_OTP", "Verification code was already used. Request a new code.");
        }

        const passwordHash = await hashPassword(password);
        const updated = await User.findByIdAndUpdate(
            req.user._id,
            { $set: { passwordHash, passwordChangedAt: new Date() }, $inc: { authVersion: 1 } },
            { returnDocument: "after" }
        ).select("+authVersion");

        if (!updated) {
            return fail(res, 404, "NOT_FOUND", "Account not found.");
        }

        if (req.sessionId) {
            await AuthSession.updateOne(
                { _id: req.sessionId },
                { $set: { authVersion: updated.authVersion } }
            );
            await AuthSession.deleteMany({
                userId: updated._id,
                _id: condition("$ne", req.sessionId)
            });
        }

        await audit("password_changed", updated._id, { summary: "Password updated via email OTP verification" });
        void send("passwordChangeConfirmation", updated.email, { name: updated.name });

        return res.json({ message: "Password updated successfully." });
    }
});
