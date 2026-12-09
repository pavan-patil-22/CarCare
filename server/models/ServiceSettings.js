import mongoose from "mongoose";

const settingsSchema = new mongoose.Schema({
    _id: String,
    maxServiceRadiusKm: { type: Number, default: null, min: 0 }
}, { timestamps: true, strict: "throw" });

const ServiceSettings = mongoose.model("ServiceSettings", settingsSchema);
const settingsId = "service";

export const readServiceRadius = async (session = null) => {
    const settings = await ServiceSettings.findById(settingsId).select("maxServiceRadiusKm").session(session).lean();
    return settings?.maxServiceRadiusKm ?? null;
};

export const updateServiceRadius = (maxServiceRadiusKm) =>
    ServiceSettings.updateOne({ _id: settingsId }, { $set: { maxServiceRadiusKm } }, { upsert: true, runValidators: true });
