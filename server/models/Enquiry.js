import mongoose from "mongoose";

const emailReplySchema = new mongoose.Schema({
    attemptId: { type: String, required: true },
    status: { type: String, enum: ["sending", "accepted", "unconfirmed"], required: true },
    message: { type: String, required: true, maxlength: 2500 },
    at: { type: Date, required: true }
}, { _id: false });

const enquirySchema = new mongoose.Schema({
    name: { type: String, required: true, maxlength: 100 },
    email: { type: String, required: true, maxlength: 254 },
    phone: { type: String, default: "" },
    subject: { type: String, required: true, maxlength: 120 },
    message: { type: String, required: true, maxlength: 2500 },
    emailReply: { type: emailReplySchema, default: undefined }
}, { timestamps: true, strict: "throw" });

enquirySchema.index({ createdAt: -1 });

export const Enquiry = mongoose.model("Enquiry", enquirySchema);
