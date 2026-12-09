import mongoose from "mongoose";
import { STAFF_ROLES } from "../middleware/role.js";
import {
    ALL_AVAILABILITY_STATUS,
    ALL_EMPLOYMENT_STATUS,
    AVAILABILITY_STATUS,
    EMPLOYMENT_STATUS,
    VEHICLE_CATEGORIES,
    WORKING_DAYS
} from "./constants.js";

const addressSchema = new mongoose.Schema({
    line1: { type: String, trim: true, maxlength: 160, default: "" },
    line2: { type: String, trim: true, maxlength: 160, default: "" },
    city: { type: String, trim: true, maxlength: 80, default: "" },
    state: { type: String, trim: true, maxlength: 80, default: "" },
    postalCode: { type: String, trim: true, maxlength: 20, default: "" },
    country: { type: String, trim: true, maxlength: 80, default: "" }
}, { _id: false });

const scheduleSchema = new mongoose.Schema({
    workingDays: {
        type: [{ type: String, enum: WORKING_DAYS }],
        default: ["mon", "tue", "wed", "thu", "fri", "sat"]
    },
    startTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: "09:00" },
    endTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: "18:00" },
    timezone: { type: String, trim: true, maxlength: 64, default: "Asia/Kolkata" }
}, { _id: false });

const locationSchema = new mongoose.Schema({
    label: { type: String, trim: true, maxlength: 160, default: "" },
    lat: { type: Number, min: -90, max: 90, default: null },
    lng: { type: Number, min: -180, max: 180, default: null },
    updatedAt: { type: Date, default: null }
}, { _id: false });

const staffProfileSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    role: { type: String, enum: STAFF_ROLES, required: true },
    employeeId: { type: String, required: true, unique: true, trim: true, maxlength: 32 },
    profilePhotoUrl: { type: String, trim: true, maxlength: 512, default: "" },
    address: { type: addressSchema, default: () => ({}) },
    qualifications: { type: [{ type: String, trim: true, maxlength: 120 }], default: [] },
    certifications: { type: [{ type: String, trim: true, maxlength: 120 }], default: [] },
    yearsOfExperience: { type: Number, min: 0, max: 60, default: 0 },
    skills: { type: [{ type: String, trim: true, maxlength: 80 }], default: [] },
    specializations: { type: [{ type: String, trim: true, maxlength: 80 }], default: [] },
    supportedVehicleCategories: { type: [{ type: String, enum: VEHICLE_CATEGORIES }], default: [] },
    serviceAreas: { type: [{ type: String, trim: true, maxlength: 100 }], default: [] },
    workSchedule: { type: scheduleSchema, default: () => ({}) },
    joiningDate: { type: Date, default: Date.now },
    employmentStatus: { type: String, enum: ALL_EMPLOYMENT_STATUS, default: EMPLOYMENT_STATUS.INVITED },
    availabilityStatus: { type: String, enum: ALL_AVAILABILITY_STATUS, default: AVAILABILITY_STATUS.OFFLINE },
    lastKnownLocation: { type: locationSchema, default: null },
    notes: { type: String, trim: true, maxlength: 1000, default: "" },
    hasBusinessRecords: { type: Boolean, default: false }
}, {
    timestamps: true,
    strict: "throw"
});

staffProfileSchema.index({ role: 1, employmentStatus: 1 });
staffProfileSchema.index({ role: 1, availabilityStatus: 1 });
staffProfileSchema.index({ skills: 1 });
staffProfileSchema.index({ serviceAreas: 1 });
staffProfileSchema.index({ supportedVehicleCategories: 1 });

export const StaffProfile = mongoose.model("StaffProfile", staffProfileSchema);
