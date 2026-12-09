import mongoose from "mongoose";
import { VEHICLE_CATEGORIES } from "./constants.js";

export const FUEL_TYPES = Object.freeze(["petrol", "diesel", "cng", "ev", "hybrid"]);

const vehicleModelSchema = new mongoose.Schema({
    makeId: { type: mongoose.Schema.Types.ObjectId, ref: "VehicleMake", required: true, index: true },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    slug: { type: String, required: true, lowercase: true, trim: true, maxlength: 96 },
    vehicleCategory: { type: String, enum: VEHICLE_CATEGORIES, required: true },
    fuelTypes: { type: [{ type: String, enum: FUEL_TYPES }], default: ["petrol"] },
    imageUrl: { type: String, trim: true, maxlength: 300, default: "" },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
}, {
    timestamps: true,
    strict: "throw"
});

vehicleModelSchema.index({ makeId: 1, slug: 1 }, { unique: true });
vehicleModelSchema.index({ makeId: 1, isActive: 1, name: 1 });

export const VehicleModel = mongoose.model("VehicleModel", vehicleModelSchema);
