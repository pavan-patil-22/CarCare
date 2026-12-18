import mongoose from "mongoose";
import { CURRENCIES } from "./constants.js";
import { CATALOG_ITEM_TYPES } from "./CatalogItem.js";

const catalogItemRequestSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 140 },
    itemType: { type: String, enum: CATALOG_ITEM_TYPES, required: true, default: "part" },
    suggestedPrice: { type: Number, required: true, min: 0, max: 10_000_000 },
    currency: { type: String, enum: CURRENCIES, default: "INR" },
    unit: { type: String, trim: true, maxlength: 30, default: "unit" },
    notes: { type: String, trim: true, maxlength: 400, default: "" },
    bookingId: { type: mongoose.Schema.Types.ObjectId, ref: "ServiceRequest", default: null },
    bookingReference: { type: String, trim: true, maxlength: 40, default: "" },
    vehicleModelId: { type: mongoose.Schema.Types.ObjectId, ref: "VehicleModel", default: null },
    vehicleMakeName: { type: String, trim: true, maxlength: 80, default: "" },
    vehicleModelName: { type: String, trim: true, maxlength: 80, default: "" },
    requestedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    requestedByName: { type: String, trim: true, maxlength: 120, default: "" },
    status: { type: String, enum: ["pending", "approved", "dismissed"], default: "pending", index: true },
    approvedCatalogItemId: { type: mongoose.Schema.Types.ObjectId, ref: "CatalogItem", default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    adminNotes: { type: String, trim: true, maxlength: 400, default: "" }
}, {
    timestamps: true,
    strict: "throw"
});

catalogItemRequestSchema.index({ status: 1, createdAt: -1 });
catalogItemRequestSchema.index({ bookingId: 1, name: 1, itemType: 1 });

export const CatalogItemRequest = mongoose.model("CatalogItemRequest", catalogItemRequestSchema);
