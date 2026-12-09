import mongoose from "mongoose";

const customerAddressSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    label: { type: String, trim: true, maxlength: 40, default: "Home" },
    formattedAddress: { type: String, required: true, trim: true, minlength: 3, maxlength: 300 },
    landmark: { type: String, trim: true, maxlength: 120, default: "" },
    city: { type: String, trim: true, maxlength: 80, default: "" },
    state: { type: String, trim: true, maxlength: 80, default: "" },
    postalCode: { type: String, trim: true, maxlength: 20, default: "" },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    isDefault: { type: Boolean, default: false }
}, {
    timestamps: true,
    strict: "throw"
});

customerAddressSchema.index({ userId: 1, isDefault: -1, createdAt: -1 });
customerAddressSchema.index(
    { userId: 1, isDefault: 1 },
    { unique: true, partialFilterExpression: { isDefault: true } }
);

export const CustomerAddress = mongoose.model("CustomerAddress", customerAddressSchema);
