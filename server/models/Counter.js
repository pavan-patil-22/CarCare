import mongoose from "mongoose";

const counterSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 }
}, { versionKey: false });

export const Counter = mongoose.model("Counter", counterSchema);

export const nextSequenceCode = async (key, prefix, width = 4, session = null) => {
    const doc = await Counter.findOneAndUpdate(
        { _id: key },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: "after", session }
    ).lean();
    return `${prefix}-${String(doc.seq).padStart(width, "0")}`;
};
