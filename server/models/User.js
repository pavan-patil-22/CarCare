import mongoose from "mongoose";

import {
    ALL_ROLES
} from "../middleware/role.js";

import {
    ACCOUNT_STATUS,
    ALL_ACCOUNT_STATUS
} from "../accountStatus.js";

const userSchema = new mongoose.Schema({

    name: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 100
    },

    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        maxlength: 254
    },

    phone: {
        type: String,
        trim: true,
        match: /^\+[1-9]\d{7,14}$/
    },

    passwordHash: {
        type: String,
        required: true,
        select: false,
        match: /^\$argon2id\$/
    },

    role: {
        type: String,
        enum: ALL_ROLES,
        required: true
    },

    status: {
        type: String,
        enum: ALL_ACCOUNT_STATUS,
        default: ACCOUNT_STATUS.PENDING
    },

    isEmailVerified: {
        type: Boolean,
        default: false
    },

    isPhoneVerified: {
        type: Boolean,
        default: false
    },

    lastLoginAt: {
        type: Date,
        default: null
    },

    passwordChangedAt: {
        type: Date,
        default: null
    },

    authVersion: { type: Number, default: 0, select: false },
    resetTokenHash: { type: String, select: false },
    resetExpiresAt: { type: Date, select: false },
    bootstrapAdmin: { type: Boolean, select: false },
    consentAcceptedAt: { type: Date, select: false },
    consentVersion: { type: String, select: false },

    mfaEnabled: { type: Boolean, default: false },
    mfaEnrolledAt: { type: Date, default: null },
    mfaSecretEnc: { type: String, select: false },
    mfaTempSecretEnc: { type: String, select: false },
    mfaRecoveryHashes: { type: [String], select: false, default: undefined },
    mfaLastUsedStep: { type: Number, select: false, default: null },

    pendingEmail: { type: String, lowercase: true, trim: true, maxlength: 254, select: false },
    pendingEmailTokenHash: { type: String, select: false },
    pendingEmailExpiresAt: { type: Date, select: false },

    invitationStatus: {
        type: String,
        enum: ["none", "pending", "accepted", "revoked", "expired"],
        default: "none"
    },
    invitationTokenHash: { type: String, select: false },
    invitationExpiresAt: { type: Date, select: false },
    invitedAt: { type: Date, default: null },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    invitationAcceptedAt: { type: Date, default: null },

    deactivatedAt: { type: Date, default: null },
    deactivatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    statusReason: { type: String, trim: true, maxlength: 300, default: "" },

    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    }

}, {

    timestamps: true,

    strict: "throw",

    toJSON: {
        transform: function (doc, ret) {
            delete ret.passwordHash;
            delete ret.authVersion;
            delete ret.resetTokenHash;
            delete ret.resetExpiresAt;
            delete ret.bootstrapAdmin;
            delete ret.consentAcceptedAt;
            delete ret.consentVersion;
            delete ret.mfaSecretEnc;
            delete ret.mfaTempSecretEnc;
            delete ret.mfaRecoveryHashes;
            delete ret.mfaLastUsedStep;
            delete ret.pendingEmail;
            delete ret.pendingEmailTokenHash;
            delete ret.pendingEmailExpiresAt;
            delete ret.invitationTokenHash;
            delete ret.invitationExpiresAt;
            delete ret.__v;
            return ret;
        }
    },

    toObject: {
        transform: function (doc, ret) {
            delete ret.passwordHash;
            delete ret.authVersion;
            delete ret.resetTokenHash;
            delete ret.resetExpiresAt;
            delete ret.bootstrapAdmin;
            delete ret.consentAcceptedAt;
            delete ret.consentVersion;
            delete ret.mfaSecretEnc;
            delete ret.mfaTempSecretEnc;
            delete ret.mfaRecoveryHashes;
            delete ret.mfaLastUsedStep;
            delete ret.pendingEmail;
            delete ret.pendingEmailTokenHash;
            delete ret.pendingEmailExpiresAt;
            delete ret.invitationTokenHash;
            delete ret.invitationExpiresAt;
            delete ret.__v;
            return ret;
        }
    }

});

userSchema.index({ resetTokenHash: 1 }, { unique: true, sparse: true });
userSchema.index({ invitationTokenHash: 1 }, { unique: true, sparse: true });
userSchema.index({ pendingEmailTokenHash: 1 }, { unique: true, sparse: true });
userSchema.index({ role: 1, status: 1 });
userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ bootstrapAdmin: 1 }, {
    unique: true,
    partialFilterExpression: { bootstrapAdmin: true }
});

const User = mongoose.model("User", userSchema);

export default User;
