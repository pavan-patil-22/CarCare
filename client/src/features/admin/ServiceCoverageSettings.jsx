import { useCallback, useEffect, useState } from "react";
import { Button, Card, ErrorBanner, Input, Loading } from "@/components/ui/primitives";
import { api } from "@/lib/api";

export function ServiceCoverageSettings() {
    const [radius, setRadius] = useState("");
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError("");
        try {
            const result = await api.get("/admin/settings/service");
            setRadius(result.maxServiceRadiusKm === null ? "" : String(result.maxServiceRadiusKm));
        } catch (failure) {
            setLoadError(failure.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    const save = async (event) => {
        event.preventDefault();
        if (saving) return;
        const value = radius === "" ? null : Number(radius);
        setNotice("");
        if (value !== null && (!Number.isFinite(value) || value <= 0)) {
            setError("Enter a distance greater than zero, or leave the field blank.");
            return;
        }
        setError("");
        setSaving(true);
        try {
            const result = await api.patch("/admin/settings/service", { maxServiceRadiusKm: value });
            setNotice(result.message);
        } catch (failure) {
            setError(failure.message);
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <Loading label="Loading service coverage…" />;
    if (loadError) return <ErrorBanner message={loadError} onRetry={() => void load()} />;

    return (
        <Card className="max-w-xl">
            <form onSubmit={save} className="grid gap-4">
                <div>
                    <h2 className="text-lg font-semibold">Service coverage</h2>
                    <p id="coverage-help" className="copy mt-1 text-sm">
                        Limit new inspector and technician offers by straight-line distance from the booking address to the staff member’s last known location.
                    </p>
                </div>
                <div className="field max-w-xs">
                    <label htmlFor="service-radius">Maximum service distance (km)</label>
                    <Input id="service-radius" type="number" inputMode="decimal" min="0" step="any" placeholder="No limit" value={radius}
                        disabled={saving} aria-describedby="coverage-help coverage-unlimited" onChange={(event) => {
                            setRadius(event.target.value);
                            setNotice("");
                        }} />
                    <p id="coverage-unlimited" className="text-xs text-muted-foreground">Leave blank for unlimited distance.</p>
                </div>
                <ErrorBanner message={error} />
                {notice && <p role="status" className="notice">{notice}</p>}
                <Button type="submit" className="justify-self-start" disabled={saving}>{saving ? "Saving…" : "Save service coverage"}</Button>
            </form>
        </Card>
    );
}
