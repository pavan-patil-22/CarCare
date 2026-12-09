import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import mongoose from "mongoose";
import { AuthAudit, AuthLimit } from "../models/auth.js";

export const randomToken = () => randomBytes(32).toString("base64url");
export const isToken = (value) => typeof value === "string" && /^[a-zA-Z\d_-]{43}$/.test(value);
export const digest = (value) => createHash("sha256").update(value).digest("hex");
export const sign = (secret, ...parts) =>
    createHmac("sha256", secret).update(JSON.stringify(parts)).digest("hex");
export const condition = (operator, value) => mongoose.trusted({ [operator]: value });
export const equal = (left, right) => typeof left === "string" && typeof right === "string" &&
    Buffer.byteLength(left) === Buffer.byteLength(right) &&
    timingSafeEqual(Buffer.from(left), Buffer.from(right));

export const fail = (res, status, code, message) =>
    res.status(status).json({ success: false, code, message });

export const publicUser = (user) => ({
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role
});

export const audit = async (event, userId, details = {}) => {
    try {
        await AuthAudit.create({
            event,
            userId,
            actorId: details.actorId ?? userId,
            targetId: details.targetId,
            targetType: details.targetType,
            summary: details.summary,
            metadata: details.metadata,
            createdAt: new Date()
        });
    } catch {
        console.error("Could not record authentication audit event");
    }
};

export const withinLimit = async (secret, scope, principal, maximum, interval) => {
    const end = (Math.floor(Date.now() / interval) + 1) * interval;
    const id = sign(secret, "rate", scope, principal, end);
    const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(end) } };
    let bucket;
    try {
        bucket = await AuthLimit.findOneAndUpdate({ _id: id }, update, { upsert: true, returnDocument: "after" }).lean();
    } catch (error) {
        if (error.code !== 11000) throw error;
        bucket = await AuthLimit.findOneAndUpdate({ _id: id }, update, { returnDocument: "after" }).lean();
    }
    return Boolean(bucket && bucket.count <= maximum);
};
