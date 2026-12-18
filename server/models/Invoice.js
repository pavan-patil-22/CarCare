import mongoose from "mongoose";
import { CURRENCIES } from "./constants.js";

const invoicePartSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 120 },
    quantity: { type: Number, required: true, min: 1 },
    unitCost: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 }
}, { _id: false });

const invoiceCustomServiceSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 160 },
    notes: { type: String, trim: true, maxlength: 200, default: "" },
    amount: { type: Number, required: true, min: 0 }
}, { _id: false });

const invoiceSchema = new mongoose.Schema({
    invoiceNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    serviceRequestId: { type: mongoose.Schema.Types.ObjectId, ref: "ServiceRequest", required: true, unique: true },
    bookingReference: { type: String, required: true, uppercase: true, trim: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    inspectorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    technicianId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    customerSnapshot: {
        name: { type: String, required: true },
        email: { type: String, required: true },
        phone: { type: String, default: "" },
        address: { type: String, required: true }
    },
    vehicleSnapshot: {
        makeId: { type: mongoose.Schema.Types.ObjectId, default: null },
        modelId: { type: mongoose.Schema.Types.ObjectId, default: null },
        makeName: { type: String, required: true },
        modelName: { type: String, required: true },
        vehicleCategory: { type: String, required: true },
        fuelType: { type: String, required: true },
        registrationNumber: { type: String, default: "" },
        year: { type: Number, default: null },
        color: { type: String, default: "" },
        nickname: { type: String, default: "" },
        ownershipType: { type: String, default: "own" },
        imageUrl: { type: String, default: "" },
        makeLogoUrl: { type: String, default: "" }
    },
    inspectorSnapshot: {
        name: { type: String, default: "" },
        employeeId: { type: String, default: "" },
        phone: { type: String, default: "" }
    },
    technicianSnapshot: {
        name: { type: String, default: "" },
        employeeId: { type: String, default: "" },
        phone: { type: String, default: "" }
    },
    packageLineItem: {
        code: { type: String, required: true },
        name: { type: String, required: true },
        amount: { type: Number, required: true, min: 0 },
        originalAmount: { type: Number, min: 0, default: null },
        discountAmount: { type: Number, min: 0, default: 0 },
        planModified: { type: Boolean, default: false },
        retainedServices: { type: [String], default: [] },
        removedServices: { type: [String], default: [] }
    },
    customServicesLineItems: { type: [invoiceCustomServiceSchema], default: [] },
    partsLineItems: { type: [invoicePartSchema], default: [] },
    packageAmount: { type: Number, required: true, min: 0 },
    customServicesAmount: { type: Number, default: 0, min: 0 },
    laborAmount: { type: Number, required: true, min: 0 },
    partsAmount: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: CURRENCIES, default: "INR" },
    serviceNotes: { type: String, trim: true, maxlength: 1000, default: "" },
    issuedAt: { type: Date, required: true, default: Date.now },
    status: { type: String, enum: ["issued", "paid"], default: "issued" },
    emailDeliveryStatus: { type: String, enum: ["pending", "sent", "unconfirmed"], default: "pending" }
}, {
    timestamps: true,
    strict: "throw"
});

invoiceSchema.index({ issuedAt: -1 });
invoiceSchema.index({ customerId: 1, issuedAt: -1 });

export const Invoice = mongoose.model("Invoice", invoiceSchema);
