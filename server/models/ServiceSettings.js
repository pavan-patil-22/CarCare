import mongoose from "mongoose";

export const DEFAULT_BOOKING_SLOTS = Object.freeze([
    { value: "09:00-12:00", label: "Morning", maxBookings: null, isActive: true },
    { value: "12:00-15:00", label: "Early afternoon", maxBookings: null, isActive: true },
    { value: "15:00-18:00", label: "Late afternoon", maxBookings: null, isActive: true }
]);

const centerSchema = new mongoose.Schema({
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 }
}, { _id: false, strict: "throw" });

const bookingSlotSchema = new mongoose.Schema({
    value: { type: String, required: true, trim: true, match: /^\d{2}:\d{2}-\d{2}:\d{2}$/ },
    label: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
    maxBookings: { type: Number, default: null, min: 1, max: 500 },
    isActive: { type: Boolean, default: true }
}, { _id: false, strict: "throw" });

const settingsSchema = new mongoose.Schema({
    _id: String,
    maxServiceRadiusKm: { type: Number, default: null, min: 0 },
    serviceCenter: { type: centerSchema, default: null },
    bookingTimeSlots: { type: [bookingSlotSchema], default: undefined }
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

export const readBookingSlots = async (session = null) => {
    const settings = await ServiceSettings.findById(settingsId).select("bookingTimeSlots").session(session).lean();
    const raw = settings?.bookingTimeSlots;
    if (!Array.isArray(raw) || raw.length === 0) {
        return DEFAULT_BOOKING_SLOTS.map((slot) => ({ ...slot }));
    }
    return raw.map((slot) => ({
        value: slot.value,
        label: slot.label,
        maxBookings: slot.maxBookings ?? null,
        isActive: slot.isActive !== false
    }));
};

export const updateBookingSlots = (bookingTimeSlots) =>
    ServiceSettings.updateOne({ _id: settingsId }, { $set: { bookingTimeSlots } }, { upsert: true, runValidators: true });
