import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const toBase32 = (buffer) => {
    let bits = 0;
    let value = 0;
    let output = "";
    for (const byte of buffer) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
    return output;
};

export const fromBase32 = (encoded) => {
    const clean = String(encoded || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
    let bits = 0;
    let value = 0;
    const bytes = [];
    for (const char of clean) {
        const index = BASE32_ALPHABET.indexOf(char);
        if (index === -1) throw new Error("Invalid Base32 character");
        value = (value << 5) | index;
        bits += 5;
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }
    return Buffer.from(bytes);
};

export const generateTotpSecret = () => toBase32(randomBytes(20));

export const buildTotpUri = ({ issuer, accountName, secret }) => {
    const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}`;
    return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
};

const hotp = (keyBuffer, counter) => {
    const counterBuf = Buffer.alloc(8);
    counterBuf.writeBigUInt64BE(BigInt(counter));
    const hmac = createHmac("sha1", keyBuffer).update(counterBuf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const binary =
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff);
    return String(binary % 1_000_000).padStart(6, "0");
};

export const verifyTotpCode = (secretBase32, code, { now = Date.now(), lastUsedStep = null, window = 1 } = {}) => {
    const normalized = String(code || "").replace(/\s+/g, "");
    if (!/^\d{6}$/.test(normalized)) return { valid: false, step: null };

    const keyBuffer = fromBase32(secretBase32);
    const currentStep = Math.floor(now / 30_000);
    const inputBuf = Buffer.from(normalized, "utf8");

    for (let offset = -window; offset <= window; offset++) {
        const step = currentStep + offset;
        if (step < 0 || (lastUsedStep !== null && step <= lastUsedStep)) continue;
        const expectedBuf = Buffer.from(hotp(keyBuffer, step), "utf8");
        if (timingSafeEqual(inputBuf, expectedBuf)) {
            return { valid: true, step };
        }
    }
    return { valid: false, step: null };
};

export const generateCurrentTotpCode = (secretBase32, now = Date.now()) => {
    const keyBuffer = fromBase32(secretBase32);
    return hotp(keyBuffer, Math.floor(now / 30_000));
};

const deriveEncryptionKey = (masterSecret) =>
    Buffer.from(hkdfSync("sha256", masterSecret, Buffer.from("carcare-mfa-salt"), Buffer.from("mfa-totp-v1"), 32));

export const encryptSecret = (masterSecret, plaintext) => {
    const key = deriveEncryptionKey(masterSecret);
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(".");
};

export const decryptSecret = (masterSecret, payload) => {
    const [ivB64, tagB64, dataB64] = String(payload || "").split(".");
    if (!ivB64 || !tagB64 || !dataB64) throw new Error("Invalid encrypted secret payload");
    const key = deriveEncryptionKey(masterSecret);
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64url")), decipher.final()]).toString("utf8");
};

export const generateRecoveryCodes = (count = 10) => {
    const codes = [];
    for (let i = 0; i < count; i++) {
        const bytes = randomBytes(10);
        let raw = "";
        for (const byte of bytes) raw += RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length];
        codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 10)}`);
    }
    return codes;
};

export const normalizeRecoveryCode = (value) =>
    String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export const describeUserAgent = (ua = "") => {
    const source = String(ua || "");
    if (!source) return "Browser session";
    const browser =
        source.includes("Edg/") ? "Edge" :
            source.includes("Chrome/") && !source.includes("Chromium/") ? "Chrome" :
                source.includes("Firefox/") ? "Firefox" :
                    source.includes("Safari/") && !source.includes("Chrome/") ? "Safari" :
                        "Browser";
    const os =
        source.includes("Windows") ? "Windows" :
            source.includes("Mac OS") || source.includes("Macintosh") ? "macOS" :
                source.includes("Android") ? "Android" :
                    source.includes("iPhone") || source.includes("iPad") ? "iOS" :
                        source.includes("Linux") ? "Linux" :
                            "Unknown device";
    return `${browser} on ${os}`;
};
