import mongoose from "mongoose";
import { VEHICLE_CATEGORIES } from "./constants.js";
import { FUEL_TYPES } from "./VehicleModel.js";

const vehicleSuggestionSchema = new mongoose.Schema({
    makeId: { type: mongoose.Schema.Types.ObjectId, ref: "VehicleMake", default: null },
    requestedMakeName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    requestedModelName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    vehicleCategory: { type: String, enum: VEHICLE_CATEGORIES, default: "sedan" },
    fuelType: { type: String, enum: FUEL_TYPES, default: "petrol" },
    sourceRole: { type: String, enum: ["guest", "customer"], required: true },
    requestedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    status: { type: String, enum: ["pending", "approved", "dismissed"], default: "pending", index: true },
    approvedMakeId: { type: mongoose.Schema.Types.ObjectId, ref: "VehicleMake", default: null },
    approvedModelId: { type: mongoose.Schema.Types.ObjectId, ref: "VehicleModel", default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    adminNotes: { type: String, trim: true, maxlength: 400, default: "" }
}, {
    timestamps: true,
    strict: "throw"
});

vehicleSuggestionSchema.index({ status: 1, createdAt: -1 });

export const VehicleSuggestion = mongoose.model("VehicleSuggestion", vehicleSuggestionSchema);
