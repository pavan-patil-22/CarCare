import mongoose from "mongoose";
import { CURRENCIES, VEHICLE_CATEGORIES } from "./constants.js";

export const BOOKING_STATUS = Object.freeze({
    INSPECTOR_OFFERED: "inspector_offered",
    INSPECTOR_ASSIGNED: "inspector_assigned",
    NO_INSPECTOR_AVAILABLE: "no_inspector_available",
    AWAITING_CUSTOMER_APPROVAL: "awaiting_customer_approval",
    QUOTATION_REJECTED: "quotation_rejected",
    INSPECTION_COMPLETED: "inspection_completed",
    TECHNICIAN_OFFERED: "technician_offered",
    TECHNICIAN_ASSIGNED: "technician_assigned",
    NO_TECHNICIAN_AVAILABLE: "no_technician_available",
    COMPLETED: "completed",
    CANCELLED: "cancelled"
});

export const TIME_SLOTS = Object.freeze([
    "09:00-12:00",
    "12:00-15:00",
    "15:00-18:00"
]);

const requiredPartSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    quantity: { type: Number, required: true, min: 1, max: 100 },
    estimatedUnitCost: { type: Number, required: true, min: 0, max: 1_000_000 },
    notes: { type: String, trim: true, maxlength: 200, default: "" }
}, { _id: false });

const inspectionReportSchema = new mongoose.Schema({
    findings: { type: String, required: true, trim: true, minlength: 5, maxlength: 2000 },
    recommendedServices: { type: [{ type: String, trim: true, maxlength: 160 }], default: [] },
    requiresParts: { type: Boolean, default: false },
    requiredParts: { type: [requiredPartSchema], default: [] },
    estimatedLaborCost: { type: Number, min: 0, max: 10_000_000, default: 0 },
    estimatedTotalCost: { type: Number, min: 0, max: 10_000_000, default: 0 },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    submittedAt: { type: Date, required: true }
}, { _id: false });

const serviceRequestSchema = new mongoose.Schema({
    bookingReference: { type: String, required: true, unique: true, uppercase: true, trim: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    vehicleId: { type: mongoose.Schema.Types.ObjectId, ref: "CustomerVehicle", required: true },
    packageId: { type: mongoose.Schema.Types.ObjectId, ref: "ServicePackage", required: true },
    vehicleSnapshot: {
        makeName: { type: String, required: true },
        modelName: { type: String, required: true },
        vehicleCategory: { type: String, enum: VEHICLE_CATEGORIES, required: true },
        fuelType: { type: String, required: true },
        registrationNumber: { type: String, default: "" },
        year: { type: Number, default: null },
        color: { type: String, default: "" },
        nickname: { type: String, default: "" },
        ownershipType: { type: String, default: "own" },
        imageUrl: { type: String, default: "" },
        makeLogoUrl: { type: String, default: "" }
    },
    packageSnapshot: {
        code: { type: String, required: true },
        name: { type: String, required: true },
        basePrice: { type: Number, required: true },
        currency: { type: String, enum: CURRENCIES, default: "INR" },
        estimatedDurationMinutes: { type: Number, required: true },
        categoryName: String,
        summary: String,
        description: String,
        vehicleCategories: { type: [String], default: undefined },
        requiresInspection: Boolean,
        includedChecklist: { type: [String], default: undefined },
        recommendedIntervalKm: Number,
        recommendedIntervalMonths: Number,
        warrantyDays: Number
    },
    location: {
        label: { type: String, trim: true, maxlength: 40, default: "Selected location" },
        formattedAddress: { type: String, required: true, trim: true, maxlength: 300 },
        landmark: { type: String, trim: true, maxlength: 120, default: "" },
        city: { type: String, trim: true, maxlength: 80, default: "" },
        postalCode: { type: String, trim: true, maxlength: 20, default: "" },
        lat: { type: Number, required: true, min: -90, max: 90 },
        lng: { type: Number, required: true, min: -180, max: 180 }
    },
    scheduledDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    timeSlot: { type: String, enum: TIME_SLOTS, required: true },
    customerNotes: { type: String, trim: true, maxlength: 1000, default: "" },
    status: {
        type: String,
        enum: Object.values(BOOKING_STATUS),
        default: BOOKING_STATUS.INSPECTOR_OFFERED,
        index: true
    },
    assignedInspectorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    assignedInspectorDistanceKm: { type: Number, default: null },
    inspectorAssignedAt: { type: Date, default: null },
    triedInspectorIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], default: [] },

    inspectionOtpHash: { type: String, select: false },
    inspectionOtpEnc: { type: String, select: false },
    inspectionOtpAttempts: { type: Number, default: 5, select: false },
    inspectionCompletedAt: { type: Date, default: null },
    inspectionReport: { type: inspectionReportSchema, default: null },
    quotationDecision: {
        decision: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
        decidedAt: { type: Date, default: null },
        reason: { type: String, trim: true, maxlength: 300, default: "" }
    },

    assignedTechnicianId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    assignedTechnicianDistanceKm: { type: Number, default: null },
    technicianAssignedAt: { type: Date, default: null },
    triedTechnicianIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }], default: [] },

    serviceOtpHash: { type: String, select: false },
    serviceOtpEnc: { type: String, select: false },
    serviceOtpAttempts: { type: Number, default: 5, select: false },
    serviceNotes: { type: String, trim: true, maxlength: 1000, default: "" },
    completedAt: { type: Date, default: null },

    cancelledAt: { type: Date, default: null },
    cancellationReason: { type: String, trim: true, maxlength: 300, default: "" }
}, {
    timestamps: true,
    strict: "throw"
});

serviceRequestSchema.index({ customerId: 1, createdAt: -1 });
serviceRequestSchema.index({ assignedInspectorId: 1, status: 1 });
serviceRequestSchema.index({ assignedTechnicianId: 1, status: 1 });

export const ServiceRequest = mongoose.model("ServiceRequest", serviceRequestSchema);
