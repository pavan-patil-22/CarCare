import { BOOKING_STATUS, ServiceRequest, TIME_SLOTS } from "../models/ServiceRequest.js";
import { DEFAULT_BOOKING_SLOTS, readBookingSlots } from "../models/ServiceSettings.js";
import { condition } from "../utills/auth.js";

const timeZone = "Asia/Kolkata";
const indiaClock = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
});

const getIndiaClockParts = (now = new Date()) => {
    const { year, month, day, hour, minute } = Object.fromEntries(
        indiaClock.formatToParts(now).map(({ type, value }) => [type, value])
    );
    const today = `${year}-${month}-${day}`;
    const time = `${hour}:${minute}`;
    const addDays = (baseDate, days) => {
        const [y, m, d] = baseDate.split("-").map(Number);
        return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
    };
    return { today, time, nextDay: addDays(today, 1), addDays };
};

export const isBookingDate = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const time = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
};

const normalizeSlotList = (configuredSlots) => {
    if (Array.isArray(configuredSlots) && configuredSlots.length > 0) {
        return configuredSlots.filter((s) => s.isActive !== false);
    }
    return TIME_SLOTS.map((value) => {
        const preset = DEFAULT_BOOKING_SLOTS.find((s) => s.value === value);
        return preset ? { ...preset } : { value, label: value, maxBookings: null, isActive: true };
    });
};

export const evaluateSlotsForDate = (date, { today, time, slotsList, countMap = {} }) =>
    slotsList.map((slot) => {
        const bookedCount = Number(countMap[`${date}|${slot.value}`] ?? countMap[slot.value] ?? 0);
        const maxBookings = slot.maxBookings ?? null;
        const remaining = maxBookings !== null ? Math.max(0, maxBookings - bookedCount) : null;
        const isFull = maxBookings !== null && bookedCount >= maxBookings;
        const timeAvailable = date > today || (date === today && slot.value.slice(0, 5) > time);
        const selectable = timeAvailable && !isFull;
        const reason = !timeAvailable ? "passed" : isFull ? "full" : "available";
        return {
            value: slot.value,
            label: slot.label,
            maxBookings,
            bookedCount,
            remaining,
            isFull,
            selectable,
            reason
        };
    });

export const inspectionSchedule = (requestedDate, now = new Date(), configuredSlots = null, bookedCounts = {}) => {
    const { today, time, nextDay } = getIndiaClockParts(now);
    const slotsList = normalizeSlotList(configuredSlots);
    const selectSlots = (date) => evaluateSlotsForDate(date, { today, time, slotsList, countMap: bookedCounts });
    const earliestDate = selectSlots(today).some((slot) => slot.selectable) ? today : nextDay;
    const date = requestedDate ?? earliestDate;

    return { date, earliestDate, timeZone, slots: selectSlots(date) };
};

export const computeLiveSchedule = async (requestedDate, { now = new Date(), session = null } = {}) => {
    const { today, time, nextDay, addDays } = getIndiaClockParts(now);
    const configured = await readBookingSlots(session);
    const activeSlots = normalizeSlotList(configured);
    const slotsList = activeSlots.length > 0 ? activeSlots : normalizeSlotList(null);

    const anchorDays = Array.from({ length: 8 }, (_, idx) => addDays(today, idx));
    const reqLookahead = requestedDate && isBookingDate(requestedDate)
        ? Array.from({ length: 8 }, (_, idx) => addDays(requestedDate, idx))
        : [];
    const candidateDates = [...new Set([...anchorDays, ...reqLookahead])];

    const aggQuery = ServiceRequest.aggregate([
        {
            $match: {
                scheduledDate: condition("$in", candidateDates),
                status: condition("$ne", BOOKING_STATUS.CANCELLED)
            }
        },
        {
            $group: {
                _id: { date: "$scheduledDate", slot: "$timeSlot" },
                count: { $sum: 1 }
            }
        }
    ]);
    if (session) aggQuery.session(session);
    const counts = await aggQuery;
    const countMap = Object.fromEntries(counts.map((row) => [`${row._id.date}|${row._id.slot}`, row.count]));

    const earliestDate = anchorDays.find((d) =>
        evaluateSlotsForDate(d, { today, time, slotsList, countMap }).some((s) => s.selectable)
    ) ?? nextDay;
    const date = requestedDate ?? earliestDate;
    const slots = evaluateSlotsForDate(date, { today, time, slotsList, countMap });

    const suggestedAlternatives = [];
    const hasBlockedSlot = slots.some((s) => s.isFull || !s.selectable);
    if (hasBlockedSlot) {
        for (const s of slots) {
            if (s.selectable) {
                suggestedAlternatives.push({
                    date,
                    value: s.value,
                    label: s.label,
                    remaining: s.remaining,
                    maxBookings: s.maxBookings,
                    isSameDay: true
                });
            }
        }
        for (let offset = 1; offset <= 7 && suggestedAlternatives.length < 4; offset += 1) {
            const altDate = addDays(date, offset);
            const altSlots = evaluateSlotsForDate(altDate, { today, time, slotsList, countMap });
            for (const s of altSlots) {
                if (s.selectable && suggestedAlternatives.length < 4) {
                    suggestedAlternatives.push({
                        date: altDate,
                        value: s.value,
                        label: s.label,
                        remaining: s.remaining,
                        maxBookings: s.maxBookings,
                        isSameDay: false
                    });
                }
            }
        }
    }

    return {
        date,
        earliestDate,
        timeZone,
        slots,
        suggestedAlternatives: suggestedAlternatives.slice(0, 4)
    };
};
