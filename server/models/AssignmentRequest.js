import mongoose from "mongoose";
import { STAFF_ROLES } from "../middleware/role.js";

export const ASSIGNMENT_STATUS = Object.freeze({
    PENDING: "pending",
    ACCEPTED: "accepted",
    COMPLETED: "completed",
    REJECTED: "rejected",
    EXPIRED: "expired",
    CANCELLED: "cancelled"
});

const assignmentRequestSchema = new mongoose.Schema({
    serviceRequestId: { type: mongoose.Schema.Types.ObjectId, ref: "ServiceRequest", required: true, index: true },
    inspectorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    role: { type: String, enum: STAFF_ROLES, default: "inspector", required: true, index: true },
    status: {
        type: String,
        enum: Object.values(ASSIGNMENT_STATUS),
        default: ASSIGNMENT_STATUS.PENDING,
        index: true
    },
    distanceKm: { type: Number, default: null },
    expiresAt: { type: Date, required: true },
    respondedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 300, default: "" }
}, {
    timestamps: true,
    strict: "throw"
});

assignmentRequestSchema.index({ inspectorId: 1, role: 1, status: 1, createdAt: -1 });
assignmentRequestSchema.index({ status: 1, expiresAt: 1 });
assignmentRequestSchema.index(
    { serviceRequestId: 1, role: 1, status: 1 },
    { unique: true, partialFilterExpression: { status: ASSIGNMENT_STATUS.PENDING } }
);

export const AssignmentRequest = mongoose.model("AssignmentRequest", assignmentRequestSchema);
