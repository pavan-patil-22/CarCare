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

export const formatInspectionDate = (date) => {
    if (!date) return "";
    const parsed = new Date(`${date}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) ? dateFormat.format(parsed) : date;
};

export const inspectionWindow = (slot) => slotLabels[slot] ?? ["Inspection window", slot];

export const formatInspectionWindow = (slot) => slot ? `${inspectionWindow(slot)[1]} IST` : "";
