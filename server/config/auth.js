import path from "node:path";
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const OTP_LIFETIME = 5 * MINUTE;
export const OTP_COOLDOWN = MINUTE;
export const REGISTRATION_LIFETIME = 30 * MINUTE;
export const STAFF_INVITATION_LIFETIME = 72 * HOUR;
export const MFA_CHALLENGE_LIFETIME = 5 * MINUTE;
export const EMAIL_CHANGE_LIFETIME = 30 * MINUTE;
export const CONSENT_VERSION = "draft-v1";
export const IDLE_SESSION = 30 * MINUTE;
export const ABSOLUTE_SESSION = 8 * 60 * MINUTE;

export const getAuthConfig = (env) => {
    const production = env.NODE_ENV === "production";
    const secret = env.AUTH_SECRET;
    const origin = URL.parse(env.CLIENT_URL ?? "");
    const sameSite = env.SESSION_SAME_SITE || "lax";

    if (
        !secret || !/^[a-f\d]{64}$/i.test(secret) ||
        !origin || origin.origin !== env.CLIENT_URL ||
        (production && origin.protocol !== "https:") ||
        !["lax", "strict", "none"].includes(sameSite) ||
        (sameSite === "none" && !production)
    ) {
        throw new Error("Invalid auth environment configuration");
    }

    const name = (suffix) => `${production ? "__Host-" : ""}carsarthi.${suffix}`;
    const cloudName = typeof env.CLOUDINARY_CLOUD_NAME === "string" ? env.CLOUDINARY_CLOUD_NAME.trim() : "";
    const apiKey = typeof env.CLOUDINARY_API_KEY === "string" ? env.CLOUDINARY_API_KEY.trim() : "";
    const apiSecret = typeof env.CLOUDINARY_API_SECRET === "string" ? env.CLOUDINARY_API_SECRET.trim() : "";
    const folder = typeof env.CLOUDINARY_FOLDER === "string" && env.CLOUDINARY_FOLDER.trim()
        ? env.CLOUDINARY_FOLDER.trim()
        : "carsarthi";

    return {
        production,
        development: env.NODE_ENV === "development",
        appName: env.APP_NAME || "CarSarthi",
        secret: Buffer.from(secret, "hex"),
        origin: origin.origin,
        trustProxy: env.TRUST_PROXY || false,
        uploadsDir: path.resolve(env.UPLOADS_DIR || path.join(process.cwd(), "uploads")),
        cloudinary: cloudName && apiKey && apiSecret
            ? { cloudName, apiKey, apiSecret, folder }
            : null,
        sessionCookie: name("session"),
        csrfCookie: name("csrf"),
        registrationCookie: name("registration"),
        mfaCookie: name("mfa"),
        cookieOptions: { httpOnly: true, secure: production, sameSite, path: "/" }
    };
};
