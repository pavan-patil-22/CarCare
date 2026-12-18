import mongoose from "mongoose";

const { Schema, model } = mongoose;
const ttl = { type: Date, required: true, expires: 0 };

const pendingRegistration = new Schema({
    _id: String,
    name: { type: String, required: true },
    phone: { type: String, required: true },
    passwordHash: { type: String, required: true },
    consentAcceptedAt: { type: Date, required: true },
    flowHash: { type: String, required: true },
    issuance: { type: String, required: true },
    otpHash: { type: String, required: true },
    attempts: { type: Number, required: true },
    sentAt: { type: Date, required: true },
    otpExpiresAt: { type: Date, required: true },
    expiresAt: ttl
}, { versionKey: false });

const authSession = new Schema({
    _id: String,
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    authVersion: { type: Number, required: true },
    deviceLabel: { type: String, default: "Browser session" },
    userAgent: { type: String, default: "" },
    ipAddress: { type: String, default: "" },
    lastActiveAt: { type: Date, default: Date.now },
    createdAt: { type: Date, default: Date.now },
    absoluteExpiresAt: { type: Date, required: true },
    expiresAt: ttl
}, { versionKey: false });

const authMfaChallenge = new Schema({
    _id: String,
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    attempts: { type: Number, required: true, default: 5 },
    expiresAt: ttl
}, { versionKey: false });

const authLimit = new Schema({
    _id: String,
    count: { type: Number, required: true },
    expiresAt: ttl
}, { versionKey: false });

const authAudit = new Schema({
    event: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, index: true },
    actorId: { type: Schema.Types.ObjectId, index: true },
    targetId: { type: Schema.Types.ObjectId },
    targetType: { type: String },
    summary: { type: String },
    metadata: { type: Schema.Types.Mixed },
    createdAt: { type: Date, required: true, expires: 90 * 24 * 60 * 60 }
}, { versionKey: false });

const passwordChangeOtp = new Schema({
    _id: String,
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    otpHash: { type: String, required: true },
    attempts: { type: Number, required: true, default: 5 },
    sentAt: { type: Date, required: true },
    expiresAt: ttl
}, { versionKey: false });

authAudit.index({ createdAt: -1 });
authAudit.index({ event: 1, createdAt: -1 });

export const PendingRegistration = model("PendingRegistration", pendingRegistration);
export const AuthSession = model("AuthSession", authSession);
export const AuthMfaChallenge = model("AuthMfaChallenge", authMfaChallenge);
export const AuthLimit = model("AuthLimit", authLimit);
export const AuthAudit = model("AuthAudit", authAudit);
export const PasswordChangeOtp = model("PasswordChangeOtp", passwordChangeOtp);
