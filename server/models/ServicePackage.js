import mongoose from "mongoose";
import { CURRENCIES, VEHICLE_CATEGORIES } from "./constants.js";

const packageIncludedItemSchema = new mongoose.Schema({
    catalogItemId: { type: mongoose.Schema.Types.ObjectId, ref: "CatalogItem", default: null },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    itemType: { type: String, enum: ["part", "service"], default: "service" },
    unitPrice: { type: Number, required: true, min: 0, max: 10_000_000 },
    quantity: { type: Number, required: true, min: 1, max: 100, default: 1 }
}, { _id: false });

const servicePackageSchema = new mongoose.Schema({
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 32 },
    name: { type: String, required: true, trim: true, minlength: 3, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 140 },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: "ServiceCategory", required: true },
    summary: { type: String, trim: true, maxlength: 240, default: "" },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 2000 },
    vehicleCategories: {
        type: [{ type: String, enum: VEHICLE_CATEGORIES }],
        validate: [(items) => Array.isArray(items) && items.length > 0, "Select at least one vehicle category."]
    },
    basePrice: { type: Number, default: 0, min: 0, max: 10_000_000 },
    discountType: { type: String, enum: ["percent", "fixed"], default: "percent" },
    discountValue: { type: Number, default: 0, min: 0, max: 10_000_000 },
    currency: { type: String, enum: CURRENCIES, default: "INR" },
    estimatedDurationMinutes: { type: Number, required: true, min: 15, max: 1440 },
    requiresInspection: { type: Boolean, default: true },
    includedChecklist: { type: [{ type: String, trim: true, maxlength: 160 }], default: [] },
    includedItems: { type: [packageIncludedItemSchema], default: [] },
    calculatedItemsTotal: { type: Number, min: 0, max: 100_000_000, default: 0 },
    recommendedIntervalKm: { type: Number, min: 0, max: 500_000, default: null },
    recommendedIntervalMonths: { type: Number, min: 0, max: 240, default: null },
    warrantyDays: { type: Number, min: 0, max: 3650, default: 0 },
    isActive: { type: Boolean, default: true },
    isFeatured: { type: Boolean, default: false },
    hasBookings: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
}, {
    timestamps: true,
    strict: "throw"
});

servicePackageSchema.index({ categoryId: 1, isActive: 1 });
servicePackageSchema.index({ isActive: 1, isFeatured: -1, createdAt: -1 });
servicePackageSchema.index({ vehicleCategories: 1 });

export const ServicePackage = mongoose.model("ServicePackage", servicePackageSchema);
