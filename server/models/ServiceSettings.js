import mongoose from "mongoose";

const centerSchema = new mongoose.Schema({
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 }
}, { _id: false, strict: "throw" });

const settingsSchema = new mongoose.Schema({
    _id: String,
    maxServiceRadiusKm: { type: Number, default: null, min: 0 },
    serviceCenter: { type: centerSchema, default: null }
}, { timestamps: true, strict: "throw" });

const ServiceSettings = mongoose.model("ServiceSettings", settingsSchema);
const settingsId = "service";

export const readServiceCoverage = async (session = null) => {
    const settings = await ServiceSettings.findById(settingsId).select("maxServiceRadiusKm serviceCenter").session(session).lean();
    return {
        maxServiceRadiusKm: settings?.maxServiceRadiusKm ?? null,
        serviceCenter: settings?.serviceCenter ?? null
    };
};

export const updateServiceCoverage = ({ maxServiceRadiusKm, serviceCenter }) =>
    ServiceSettings.updateOne({ _id: settingsId }, { $set: { maxServiceRadiusKm, serviceCenter } }, { upsert: true, runValidators: true });
