import { useCallback, useEffect, useState } from "react";
import { Clock, Plus, Trash2 } from "lucide-react";
import { toast } from "@/components/AppAlerts";
import { Badge, Button, Card, ErrorBanner, Input, Loading, RequiredMark } from "@/components/ui/primitives";
import { api } from "@/lib/api";

const splitSlot = (value = "09:00-12:00") => {
    const [start = "09:00", end = "12:00"] = String(value).split("-");
    return { start, end };
};

export function BookingSlotsSettings() {
    const [slots, setSlots] = useState([]);
    const [todayDate, setTodayDate] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const res = await api.get("/admin/settings/booking-slots");
            setSlots((res.slots || []).map((s) => {
                const { start, end } = splitSlot(s.value);
                return {
                    label: s.label || "",
                    startTime: start,
                    endTime: end,
                    maxBookings: s.maxBookings === null || s.maxBookings === undefined ? "" : String(s.maxBookings),
                    isActive: s.isActive !== false,
                    todayBookedCount: s.todayBookedCount ?? 0
                };
            }));
            setTodayDate(res.todayDate || "");
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const addSlot = () => {
        setSlots((prev) => [
            ...prev,
            { label: "", startTime: "18:00", endTime: "20:00", maxBookings: "", isActive: true, todayBookedCount: 0 }
        ]);
    };

    const removeSlot = (idx) => {
        if (slots.length <= 1) return;
        setSlots((prev) => prev.filter((_, i) => i !== idx));
    };

    const updateSlot = (idx, patch) => {
        setSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
    };

    const save = async (e) => {
        e.preventDefault();
        if (saving) return;

        const seen = new Set();
        const payloadSlots = [];
        for (const row of slots) {
            const label = row.label.trim();
            if (!label) {
                toast.error("Each booking time slot must have a label.");
                return;
            }
            if (!row.startTime || !row.endTime || row.startTime >= row.endTime) {
                toast.error(`Start time must be before end time for "${label}".`);
                return;
            }
            const value = `${row.startTime}-${row.endTime}`;
            if (seen.has(value)) {
                toast.error(`Duplicate time window "${value}" is not allowed.`);
                return;
            }
            seen.add(value);

            const maxRaw = row.maxBookings.trim();
            const maxBookings = maxRaw === "" ? null : Number(maxRaw);
            if (maxBookings !== null && (!Number.isInteger(maxBookings) || maxBookings < 1 || maxBookings > 500)) {
                toast.error(`Booking limit for "${label}" must be a whole number from 1 to 500 (or blank for unlimited).`);
                return;
            }

            payloadSlots.push({
                value,
                label,
                maxBookings,
                isActive: Boolean(row.isActive)
            });
        }

        if (!payloadSlots.some((s) => s.isActive)) {
            toast.error("Keep at least one active booking time slot.");
            return;
        }

        setSaving(true);
        try {
            const res = await api.put("/admin/settings/booking-slots", { slots: payloadSlots });
            toast.success(res.message);
            await load();
        } catch (err) {
            toast.error(err.message);
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <Loading label="Loading booking time slots…" />;
    if (error) return <ErrorBanner message={error} onRetry={() => void load()} />;

    return (
        <Card className="grid gap-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="text-lg font-semibold flex items-center gap-2">
                        <Clock size={18} className="text-primary" aria-hidden="true" /> Booking Time Slots &amp; Daily Limits
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Configure available inspection time windows and optional per-slot booking limits (IST). When a slot reaches its limit, customers automatically see alternative available slots.
                    </p>
                </div>
                {todayDate && <Badge variant="info">Live usage for {todayDate}</Badge>}
            </div>

            <form className="grid gap-4" onSubmit={save}>
                <div className="grid gap-3">
                    {slots.map((slot, idx) => (
                        <div key={idx} className="grid gap-3 rounded-xl border border-border bg-muted/20 p-3.5 sm:grid-cols-[1.4fr_0.9fr_0.9fr_0.95fr_auto] sm:items-end">
                            <div className="field">
                                <label htmlFor={`slot-label-${idx}`} className="text-xs">Slot label<RequiredMark /></label>
                                <Input
                                    id={`slot-label-${idx}`}
                                    required
                                    maxLength={60}
                                    placeholder="e.g. Morning"
                                    value={slot.label}
                                    onChange={(e) => updateSlot(idx, { label: e.target.value })}
                                />
                            </div>
                            <div className="field">
                                <label htmlFor={`slot-start-${idx}`} className="text-xs">Start time<RequiredMark /></label>
                                <Input
                                    id={`slot-start-${idx}`}
                                    type="time"
                                    required
                                    value={slot.startTime}
                                    onChange={(e) => updateSlot(idx, { startTime: e.target.value })}
                                />
                            </div>
                            <div className="field">
                                <label htmlFor={`slot-end-${idx}`} className="text-xs">End time<RequiredMark /></label>
                                <Input
                                    id={`slot-end-${idx}`}
                                    type="time"
                                    required
                                    value={slot.endTime}
                                    onChange={(e) => updateSlot(idx, { endTime: e.target.value })}
                                />
                            </div>
                            <div className="field">
                                <label htmlFor={`slot-limit-${idx}`} className="text-xs">Max bookings / day</label>
                                <Input
                                    id={`slot-limit-${idx}`}
                                    type="number"
                                    min={1}
                                    max={500}
                                    placeholder="Unlimited"
                                    value={slot.maxBookings}
                                    onChange={(e) => updateSlot(idx, { maxBookings: e.target.value })}
                                />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                                <label className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium cursor-pointer">
                                    <input
                                        type="checkbox"
                                        className="accent-primary"
                                        checked={slot.isActive}
                                        onChange={(e) => updateSlot(idx, { isActive: e.target.checked })}
                                    />
                                    Active
                                </label>
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="min-h-11 px-2.5 text-destructive border-[#ebc9ce]"
                                    aria-label={`Remove slot ${slot.label || idx + 1}`}
                                    disabled={slots.length <= 1}
                                    onClick={() => removeSlot(idx)}
                                >
                                    <Trash2 size={15} />
                                </Button>
                            </div>
                            <div className="sm:col-span-full flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground border-t border-border/60 pt-2">
                                <span>Window key: <strong className="font-mono text-foreground">{slot.startTime}–{slot.endTime}</strong></span>
                                <span>Booked today: <strong className="text-foreground tabular-nums">{slot.todayBookedCount}</strong>{slot.maxBookings ? ` / ${slot.maxBookings}` : " (unlimited)"}</span>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                    <Button type="button" variant="outline" onClick={addSlot}>
                        <Plus size={16} aria-hidden="true" /> Add Time Slot
                    </Button>
                    <Button type="submit" disabled={saving}>
                        {saving ? "Saving slots…" : "Save Booking Time Slots"}
                    </Button>
                </div>
            </form>
        </Card>
    );
}
