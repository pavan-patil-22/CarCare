import mongoose from "mongoose";
import { CURRENCIES } from "./constants.js";

export const CATALOG_ITEM_TYPES = Object.freeze(["part", "service"]);

const catalogItemVehiclePriceSchema = new mongoose.Schema({
    makeId: { type: mongoose.Schema.Types.ObjectId, ref: "VehicleMake", required: true },
    modelId: { type: mongoose.Schema.Types.ObjectId, ref: "VehicleModel", required: true },
    makeName: { type: String, required: true, trim: true, maxlength: 80 },
    modelName: { type: String, required: true, trim: true, maxlength: 80 },
    unitPrice: { type: Number, required: true, min: 0, max: 10_000_000 }
}, { _id: false });

const catalogItemSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 140 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 160 },
    itemType: { type: String, enum: CATALOG_ITEM_TYPES, required: true, default: "part", index: true },
    unitPrice: { type: Number, default: 0, min: 0, max: 10_000_000 },
    vehiclePrices: { type: [catalogItemVehiclePriceSchema], default: [] },
    currency: { type: String, enum: CURRENCIES, default: "INR" },
    unit: { type: String, trim: true, maxlength: 30, default: "unit" },
    sku: { type: String, trim: true, maxlength: 40, default: "" },
    description: { type: String, trim: true, maxlength: 400, default: "" },
    isActive: { type: Boolean, default: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
}, {
    timestamps: true,
    strict: "throw"
});

catalogItemSchema.index({ itemType: 1, name: 1 });
catalogItemSchema.index({ isActive: 1, itemType: 1, name: 1 });

export const CatalogItem = mongoose.model("CatalogItem", catalogItemSchema);
