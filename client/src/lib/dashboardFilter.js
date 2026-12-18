const INDIA_CLOCK = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
});

export const DASHBOARD_PERIODS = [
    ["all", "All Time"],
    ["today", "Today"],
    ["date", "Specific Date"],
    ["week", "This Week"],
    ["month", "This Month"]
];

export const getIndiaTodayIso = (now = new Date()) => INDIA_CLOCK.format(now);

const addDaysIso = (dateStr, days) => {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

export const toIndiaIsoDate = (value) => {
    if (!value) return "";
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "" : INDIA_CLOCK.format(d);
};

export const getPeriodDateBounds = ({ period = "all", date = "", month = "" } = {}, now = new Date()) => {
    const today = getIndiaTodayIso(now);
    if (period === "all") {
        return { period: "all", label: "All Time", startDate: null, endDate: null };
    }
    if (period === "today" || period === "date") {
        const target = period === "date" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;
        return {
            period,
            date: target,
            label: period === "today" ? `Today (${target})` : `Date (${target})`,
            startDate: target,
            endDate: target
        };
    }
    if (period === "week") {
        const anchor = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;
        const [y, m, d] = anchor.split("-").map(Number);
        const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
        const diffFromMonday = weekday === 0 ? -6 : 1 - weekday;
        const startDate = addDaysIso(anchor, diffFromMonday);
        const endDate = addDaysIso(startDate, 6);
        return { period: "week", date: anchor, label: `Week (${startDate} – ${endDate})`, startDate, endDate };
    }
    const monthStr = /^\d{4}-\d{2}$/.test(month) ? month : today.slice(0, 7);
    const [yearNum, monthNum] = monthStr.split("-").map(Number);
    const lastDay = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();
    const startDate = `${monthStr}-01`;
    const endDate = `${monthStr}-${String(lastDay).padStart(2, "0")}`;
    return { period: "month", month: monthStr, label: `Month (${monthStr})`, startDate, endDate };
};

export const matchesPeriodBounds = (dateValues, bounds) => {
    if (!bounds?.startDate || !bounds?.endDate) return true;
    const candidates = (Array.isArray(dateValues) ? dateValues : [dateValues])
        .map(toIndiaIsoDate)
        .filter(Boolean);
    if (!candidates.length) return false;
    return candidates.some((iso) => iso >= bounds.startDate && iso <= bounds.endDate);
};
