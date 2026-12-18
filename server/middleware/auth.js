import { parse } from "cookie";
import User from "../models/User.js";
import { AuthSession } from "../models/auth.js";
import { ACCOUNT_STATUS } from "../accountStatus.js";
import { ROLES } from "./role.js";
import { ABSOLUTE_SESSION, IDLE_SESSION } from "../config/auth.js";
import { audit, condition, digest, equal, fail, isToken, randomToken, sign } from "../utills/auth.js";
import { describeUserAgent } from "../utills/mfa.js";

const CSRF_LIFETIME = IDLE_SESSION;
// Coalesce activity writes during page loads. Never cache account or session checks.
const SESSION_TOUCH_INTERVAL = 30_000;

export const readAuthCookies = (req, res, next) => {
    req.authCookies = parse(req.headers.cookie || "");
    res.set("Cache-Control", "no-store");
    next();
};

const sessionToken = (req, config) => {
    const token = req.authCookies[config.sessionCookie];
    return isToken(token) ? token : "";
};

const validCsrf = (value, session, config) => {
    if (typeof value !== "string" || value.length > 130) return false;
    const [expiry, nonce, signature, extra] = value.split(".");
    return extra === undefined && /^\d{13}$/.test(expiry) && Number(expiry) > Date.now() &&
        isToken(nonce) && equal(signature, sign(config.secret, "csrf", expiry, nonce, session));
};

export const sendCsrf = (config) => (req, res) => {
    if (req.get("origin") && req.get("origin") !== config.origin) {
        return fail(res, 403, "CSRF_INVALID", "The request could not be verified.");
    }
    const session = sessionToken(req, config);
    const existing = req.authCookies[config.csrfCookie];
    if (validCsrf(existing, session, config)) return res.json({ csrfToken: existing });

    const expiry = String(Date.now() + CSRF_LIFETIME);
    const nonce = randomToken();
    const csrfToken = [expiry, nonce, sign(config.secret, "csrf", expiry, nonce, session)].join(".");
    res.cookie(config.csrfCookie, csrfToken, { ...config.cookieOptions, maxAge: CSRF_LIFETIME });
    res.json({ csrfToken });
};

export const requireCsrf = (config, { allowMultipart = false } = {}) => (req, res, next) => {
    const header = req.get("x-csrf-token");
    const cookie = req.authCookies[config.csrfCookie];
    const validType = req.is("application/json") ||
        (req.method === "DELETE" && !req.get("content-type")) ||
        (allowMultipart && req.is("multipart/form-data"));
    if (
        req.get("origin") !== config.origin || !validType ||
        !validCsrf(cookie, sessionToken(req, config), config) || !equal(header, cookie)
    ) return fail(res, 403, "CSRF_INVALID", "The request could not be verified.");

    next();
};

export const startSession = async (req, res, config, user) => {
    const previous = sessionToken(req, config);
    if (previous) await AuthSession.deleteOne({ _id: digest(previous) });

    const token = randomToken();
    const now = Date.now();
    const userAgent = String(req.get("user-agent") || "").slice(0, 300);
    await AuthSession.create({
        _id: digest(token),
        userId: user._id,
        authVersion: user.authVersion ?? 0,
        deviceLabel: describeUserAgent(userAgent),
        userAgent,
        ipAddress: String(req.ip || "").slice(0, 64),
        createdAt: new Date(now),
        lastActiveAt: new Date(now),
        absoluteExpiresAt: new Date(now + ABSOLUTE_SESSION),
        expiresAt: new Date(now + IDLE_SESSION)
    });
    res.cookie(config.sessionCookie, token, { ...config.cookieOptions, maxAge: ABSOLUTE_SESSION });
    res.clearCookie(config.csrfCookie, config.cookieOptions);
};

export const endSession = async (req, res, config) => {
    const token = sessionToken(req, config);
    if (token) {
        const session = await AuthSession.findOneAndDelete({ _id: digest(token) });
        if (session) await audit("logout", session.userId);
    }
    res.clearCookie(config.sessionCookie, config.cookieOptions);
    res.clearCookie(config.csrfCookie, config.cookieOptions);
};

const rejectSession = (res, config, isSuspended = false) => {
    res.clearCookie(config.sessionCookie, config.cookieOptions);
    res.clearCookie(config.csrfCookie, config.cookieOptions);
    if (isSuspended) return fail(res, 403, "ACCOUNT_SUSPENDED", "This account is suspended.");
    return fail(res, 401, "SESSION_EXPIRED", "Your session ended. Sign in again.");
};

export const requireAuth = (config) => async (req, res, next) => {
    const token = sessionToken(req, config);
    if (!token) return fail(res, 401, "AUTH_REQUIRED", "Sign in to continue.");

    const now = new Date();
    // Aggregation bypasses schema select:false, so explicitly allow only the fields we use.
    const [session] = await AuthSession.aggregate([
        { $match: { _id: digest(token), expiresAt: { $gt: now }, absoluteExpiresAt: { $gt: now } } },
        { $lookup: { from: User.collection.name, localField: "userId", foreignField: "_id", as: "account" } },
        { $project: {
            userId: 1, authVersion: 1, lastActiveAt: 1, expiresAt: 1, absoluteExpiresAt: 1,
            "account._id": 1, "account.name": 1, "account.email": 1, "account.phone": 1,
            "account.role": 1, "account.status": 1, "account.isEmailVerified": 1,
            "account.mfaEnabled": 1, "account.authVersion": 1
        } }
    ]);

    const user = session?.account[0];
    const isSuspended = user?.status === ACCOUNT_STATUS.SUSPENDED;
    const isMfaGated = user?.role === ROLES.ADMIN && config.production && !user?.mfaEnabled;
    const sessionIsValid = user && user.status === ACCOUNT_STATUS.ACTIVE && user.isEmailVerified &&
        !isMfaGated && session.authVersion === (user.authVersion ?? 0);

    const checkedAt = new Date();
    if (sessionIsValid && session.expiresAt > checkedAt && session.absoluteExpiresAt > checkedAt) {
        if (!session.lastActiveAt || checkedAt - session.lastActiveAt >= SESSION_TOUCH_INTERVAL) {
            const expiresAt = new Date(Math.min(checkedAt.getTime() + IDLE_SESSION, session.absoluteExpiresAt.getTime()));
            const updated = await AuthSession.updateOne({
                _id: session._id,
                authVersion: session.authVersion,
                expiresAt: condition("$gt", checkedAt),
                absoluteExpiresAt: condition("$gt", checkedAt)
            }, { $max: { lastActiveAt: checkedAt, expiresAt } });
            if (!updated.matchedCount) return rejectSession(res, config);
        }
        req.user = user;
        req.sessionId = session._id;
        return next();
    }

    if (session && !sessionIsValid) {
        const filter = isSuspended ? { userId: session.userId } : { _id: session._id };
        await AuthSession.deleteMany(filter);
        await audit("session_revoked", session.userId);
    }
    return rejectSession(res, config, isSuspended);
};

export const allowRoles = (...roles) => (req, res, next) => {
    if (!req.user) return fail(res, 401, "AUTH_REQUIRED", "Sign in to continue.");
    if (!roles.includes(req.user.role)) {
        return fail(res, 403, "FORBIDDEN", "You do not have access to this page.");
    }
    next();
};
