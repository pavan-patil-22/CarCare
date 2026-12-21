import { BOOKING_STATUS, ServiceRequest } from "../models/ServiceRequest.js";
import { readBookingSlots, readServiceCoverage, updateBookingSlots, updateServiceCoverage } from "../models/ServiceSettings.js";
import { audit, condition } from "../utills/auth.js";
import { inspectionSchedule } from "../utills/bookingSchedule.js";

export const getServiceSettings = async (req, res) =>
    res.json(await readServiceCoverage());

export const setServiceSettings = async (req, res) => {
    await updateServiceCoverage(req.input);
    await audit("service_radius_updated", req.user._id, {
        targetType: "service_settings",
        summary: "Updated the service coverage area",
        metadata: { maxServiceRadiusKm: req.input.maxServiceRadiusKm }
    });
    return res.json({ ...req.input, message: "Service coverage updated." });
};

export const getBookingSlots = async (req, res) => {
    const slots = await readBookingSlots();
    const { date: todayDate } = inspectionSchedule(undefined);
    const todayIso = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(new Date());

    const counts = await ServiceRequest.aggregate([
        {
            $match: {
                scheduledDate: todayIso,
                status: condition("$ne", BOOKING_STATUS.CANCELLED)
            }
        },
        {
            $group: {
                _id: "$timeSlot",
                count: { $sum: 1 }
            }
        }
    ]);
    const todayCounts = Object.fromEntries(counts.map((c) => [c._id, c.count]));
    return res.json({
        slots: slots.map((s) => ({ ...s, todayBookedCount: todayCounts[s.value] ?? 0 })),
        todayDate: todayIso || todayDate
    });
};

export const setBookingSlots = async (req, res) => {
    const sorted = [...req.input.slots].sort((a, b) => a.value.localeCompare(b.value));
    await updateBookingSlots(sorted);
    await audit("booking_slots_updated", req.user._id, {
        targetType: "service_settings",
        summary: `Updated ${sorted.length} booking time slot(s)`,
        metadata: { slotsCount: sorted.length }
    });
    return res.json({ slots: sorted, message: "Booking time slots updated." });
};
