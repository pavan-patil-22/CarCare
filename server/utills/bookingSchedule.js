import { TIME_SLOTS } from "../models/ServiceRequest.js";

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

export const isBookingDate = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const time = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
};

export const inspectionSchedule = (requestedDate, now = new Date()) => {
    const { year, month, day, hour, minute } = Object.fromEntries(
        indiaClock.formatToParts(now).map(({ type, value }) => [type, value])
    );
    const today = `${year}-${month}-${day}`;
    const time = `${hour}:${minute}`;
    const nextDay = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day) + 1)).toISOString().slice(0, 10);
    const selectSlots = (date) => TIME_SLOTS.map((value) => ({
        value,
        selectable: date > today || (date === today && value.slice(0, 5) > time)
    }));
    const earliestDate = selectSlots(today).some((slot) => slot.selectable) ? today : nextDay;
    const date = requestedDate ?? earliestDate;

    return { date, earliestDate, timeZone, slots: selectSlots(date) };
};
