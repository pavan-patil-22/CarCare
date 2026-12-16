import mongoose from "mongoose";
import { CURRENCIES } from "./constants.js";

export const CATALOG_ITEM_TYPES = Object.freeze(["part", "service"]);

const catalogItemSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 140 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 160 },
    itemType: { type: String, enum: CATALOG_ITEM_TYPES, required: true, default: "part", index: true },
    unitPrice: { type: Number, required: true, min: 0, max: 10_000_000 },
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
