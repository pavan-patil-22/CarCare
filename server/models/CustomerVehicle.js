import mongoose from "mongoose";
import { VEHICLE_CATEGORIES } from "./constants.js";
import { FUEL_TYPES } from "./VehicleModel.js";

export const OWNERSHIP_TYPES = Object.freeze(["own", "family", "company"]);

const customerVehicleSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    makeId: { type: mongoose.Schema.Types.ObjectId, ref: "VehicleMake", default: null },
    modelId: { type: mongoose.Schema.Types.ObjectId, ref: "VehicleModel", default: null },
    makeName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    modelName: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    vehicleCategory: { type: String, enum: VEHICLE_CATEGORIES, required: true },
    fuelType: { type: String, enum: FUEL_TYPES, default: "petrol" },
    registrationNumber: { type: String, trim: true, uppercase: true, maxlength: 24, default: "" },
    year: { type: Number, min: 1950, max: 2035, default: null },
    color: { type: String, trim: true, maxlength: 40, default: "" },
    nickname: { type: String, trim: true, maxlength: 60, default: "" },
    ownershipType: { type: String, enum: OWNERSHIP_TYPES, default: "own" },
    isPrimary: { type: Boolean, default: false },
    isCustomRequest: { type: Boolean, default: false },
    suggestionId: { type: mongoose.Schema.Types.ObjectId, ref: "VehicleSuggestion", default: null }
}, {
    timestamps: true,
    strict: "throw"
});

customerVehicleSchema.index({ userId: 1, isPrimary: -1, createdAt: -1 });
customerVehicleSchema.index(
    { userId: 1, isPrimary: 1 },
    { unique: true, partialFilterExpression: { isPrimary: true } }
);

export const CustomerVehicle = mongoose.model("CustomerVehicle", customerVehicleSchema);
