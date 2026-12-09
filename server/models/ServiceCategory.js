import mongoose from "mongoose";

const serviceCategorySchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 96 },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    displayOrder: { type: Number, min: 0, max: 9999, default: 0 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
}, {
    timestamps: true,
    strict: "throw"
});

serviceCategorySchema.index({ isActive: 1, displayOrder: 1 });

export const ServiceCategory = mongoose.model("ServiceCategory", serviceCategorySchema);
