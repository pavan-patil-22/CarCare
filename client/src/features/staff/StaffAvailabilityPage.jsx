import { useCallback, useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { toast } from "@/components/AppAlerts";
import { LocationPickerMap } from "@/components/LocationPickerMap";
import { Badge, Button, Card, ErrorBanner, Input, Loading, RequiredMark, Select } from "@/components/ui/primitives";
import { api } from "@/lib/api";

export function StaffAvailabilityPage({ role }) {
    const isInspector = role === "inspector";
    const label = isInspector ? "Inspector" : "Technician";
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    const [data, setData] = useState(null);
    const [status, setStatus] = useState("available");
    const [location, setLocation] = useState({ label: "Active zone", lat: 12.9716, lng: 77.5946 });

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const res = await api.get(`/${role}/availability`);
            setData(res.availability);
            setStatus(res.availability.availabilityStatus || "offline");
            if (typeof res.availability.lastKnownLocation?.lat === "number") {
                setLocation({
                    label: res.availability.lastKnownLocation.label || "Current location",
                    lat: res.availability.lastKnownLocation.lat,
                    lng: res.availability.lastKnownLocation.lng
                });
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [role]);

    useEffect(() => {
        void load();
    }, [load]);

    const save = async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
            const res = await api.patch(`/${role}/availability`, {
                availabilityStatus: status,
                lastKnownLocation: {
                    label: location.label,
                    lat: Number(location.lat),
                    lng: Number(location.lng)
                }
            });
            toast.success(res.message);
            await load();
        } catch (err) {
            toast.error(err.message);
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <Loading label="Loading availability settings…" />;
    if (error) return <ErrorBanner message={error} onRetry={() => void load()} />;

    return (
        <form onSubmit={save} className="grid gap-6 max-w-3xl">
            <Card className="grid gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 className="text-lg font-semibold">{label} Duty &amp; Location</h2>
                        <p className="text-sm text-muted-foreground">
                            Set yourself Available and pin your current area on OpenStreetMap to receive nearby {isInspector ? "inspection" : "service"} requests.
                        </p>
                    </div>
                    <Badge variant={status === "available" ? "success" : status === "busy" ? "warning" : "neutral"}>
                        {data?.employeeId} · {status}
                    </Badge>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <div className="field">
                        <label htmlFor="staff-avail">Availability status<RequiredMark /></label>
                        <Select id="staff-avail" value={status} onChange={(e) => setStatus(e.target.value)}>
                            <option value="available">Available for nearby jobs</option>
                            <option value="busy">Busy</option>
                            <option value="offline">Offline</option>
                            <option value="on_leave">On leave</option>
                        </Select>
                    </div>
                    <div className="field">
                        <label htmlFor="staff-loc-label">Current area label</label>
                        <Input id="staff-loc-label" maxLength={160} value={location.label}
                            onChange={(e) => setLocation({ ...location, label: e.target.value })} />
                    </div>
                </div>

                <div className="grid gap-2">
                    <span className="flex items-center gap-1.5 text-sm font-semibold"><MapPin size={15} /> Current location pin</span>
                    <LocationPickerMap
                        value={location}
                        primaryLabel="Your location"
                        onChange={(next) => setLocation({ ...location, lat: next.lat, lng: next.lng })}
                    />
                </div>

                <div className="flex justify-end">
                    <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Update availability & location"}</Button>
                </div>
            </Card>
        </form>
    );
}
