import mongoose from "mongoose";

const vehicleMakeSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 96 },
    logoUrl: { type: String, trim: true, maxlength: 300, default: "" },
    displayOrder: { type: Number, min: 0, max: 9999, default: 0 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
}, {
    timestamps: true,
    strict: "throw"
});

vehicleMakeSchema.index({ isActive: 1, displayOrder: 1, name: 1 });

export const VehicleMake = mongoose.model("VehicleMake", vehicleMakeSchema);
