const dateFormat = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
});

const slotLabels = {
    "09:00-12:00": ["Morning", "9:00 AM – 12:00 PM"],
    "12:00-15:00": ["Early afternoon", "12:00 PM – 3:00 PM"],
    "15:00-18:00": ["Late afternoon", "3:00 PM – 6:00 PM"]
};

const formatClock12h = (hhmm) => {
    const [hStr, mStr] = String(hhmm || "").split(":");
    const hour = Number(hStr);
    const min = Number(mStr);
    if (!Number.isFinite(hour) || !Number.isFinite(min)) return hhmm;
    const period = hour >= 12 ? "PM" : "AM";
    const h12 = hour % 12 === 0 ? 12 : hour % 12;
    return `${h12}:${String(min).padStart(2, "0")} ${period}`;
};

export const formatSlotRange = (slot) => {
    if (!slot) return "";
    if (slotLabels[slot]) return slotLabels[slot][1];
    const [start, end] = String(slot).split("-");
    if (!start || !end) return slot;
    return `${formatClock12h(start)} – ${formatClock12h(end)}`;
};

export const formatInspectionDate = (date) => {
    if (!date) return "";
    const parsed = new Date(`${date}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) ? dateFormat.format(parsed) : date;
};

export const inspectionWindow = (slot, customLabel = null) => {
    if (slotLabels[slot] && !customLabel) return slotLabels[slot];
    const label = customLabel || slotLabels[slot]?.[0] || "Inspection window";
    return [label, formatSlotRange(slot)];
};

export const formatInspectionWindow = (slot, customLabel = null) => slot ? `${inspectionWindow(slot, customLabel)[1]} IST` : "";
