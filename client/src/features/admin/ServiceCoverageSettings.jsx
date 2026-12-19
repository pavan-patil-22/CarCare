import { useCallback, useEffect, useState } from "react";
import { LocationPickerMap, isValidCoord } from "@/components/LocationPickerMap";
import { Button, Card, ErrorBanner, Input, Loading } from "@/components/ui/primitives";
import { api } from "@/lib/api";

export function ServiceCoverageSettings() {
    const [radius, setRadius] = useState("");
    const [center, setCenter] = useState(null);
    const [legacyLimit, setLegacyLimit] = useState(false);
    const [findingLocation, setFindingLocation] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [saving, setSaving] = useState(false);
    const radiusKm = radius === "" ? null : Number(radius);
    const hasCenter = isValidCoord(center?.lat, center?.lng);

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError("");
        try {
            const result = await api.get("/admin/settings/service");
            setRadius(result.maxServiceRadiusKm === null ? "" : String(result.maxServiceRadiusKm));
            setCenter(result.serviceCenter ?? null);
            setLegacyLimit(result.maxServiceRadiusKm !== null && !result.serviceCenter);
        } catch (failure) {
            setLoadError(failure.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    const changeCenter = ({ lat = null, lng = null }) => {
        setCenter(lat === null && lng === null ? null : { lat, lng });
        setNotice("");
        setError("");
    };

    const save = async (event) => {
        event.preventDefault();
        if (saving || findingLocation) return;
        setNotice("");
        if (radiusKm !== null && (!Number.isFinite(radiusKm) || radiusKm <= 0)) {
            setError("Enter a distance greater than zero, or leave the field blank.");
            return;
        }
        if ((radiusKm !== null || center) && !hasCenter) {
            setError("Choose a coverage centre using your location, the map or both coordinates.");
            return;
        }
        setError("");
        setSaving(true);
        try {
            const result = await api.patch("/admin/settings/service", { maxServiceRadiusKm: radiusKm, serviceCenter: center });
            setLegacyLimit(false);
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
        <Card className="min-w-0">
            <form onSubmit={save} className="grid min-w-0 items-start gap-5 xl:grid-cols-[18rem_minmax(0,1fr)] xl:gap-x-8">
                <div className="grid min-w-0 gap-3 sm:grid-cols-2 sm:gap-5 xl:grid-cols-1">
                    <div>
                        <h2 className="text-lg font-semibold">Service coverage</h2>
                        <p id="coverage-help" className="copy mt-1 text-sm">
                            New bookings must be within the straight-line radius of your pin.
                        </p>
                    </div>
                    <div className="field">
                        <label htmlFor="service-radius">Service radius (km)</label>
                        <Input id="service-radius" type="number" inputMode="decimal" min="0" step="any" placeholder="Unlimited"
                            value={radius} disabled={saving} aria-describedby="coverage-help coverage-unlimited" onChange={(event) => {
                                setRadius(event.target.value);
                                setNotice("");
                                setError("");
                            }} />
                        <p id="coverage-unlimited" className="text-xs text-muted-foreground">Leave blank for unlimited coverage.</p>
                    </div>
                    <div className="grid gap-1 text-sm">
                        <div className="flex min-h-8 items-center justify-between gap-2">
                            <h3 className="font-semibold">Coverage centre</h3>
                            {center && <Button type="button" variant="ghost" className="min-h-8 px-1 py-1 text-primary"
                                disabled={saving || findingLocation} onClick={() => changeCenter({})}>Clear pin</Button>}
                        </div>
                        <p className="copy text-sm">Use your location, search or tap the map. Drag the pin to adjust it.</p>
                    </div>
                    {legacyLimit && <p className="notice col-span-full">Your saved limit still applies to staff travel. Save a centre and radius to switch to a fixed service area.</p>}
                    <div aria-live="polite" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm sm:grid">
                        {radiusKm > 0 && hasCenter ? (
                            <>
                                <span className="flex items-center gap-2"><span className="size-3.5 rounded-full border-2 border-success bg-success-border" />
                                    Within {radiusKm} km</span>
                                <span className="flex items-center gap-2"><span className="size-3.5 rounded-full border border-destructive bg-danger-soft" />
                                    Outside coverage</span>
                            </>
                        ) : <span className="text-muted-foreground">{radiusKm === null ? "Unlimited coverage" :
                            radiusKm <= 0 ? "Enter a positive radius." : "Choose a centre to preview coverage."}</span>}
                    </div>
                </div>
                <div className="min-w-0 xl:col-start-2 xl:row-span-2 xl:row-start-1" inert={saving}>
                    <LocationPickerMap value={center} onChange={changeCenter} onLookupChange={setFindingLocation}
                        primaryLabel="Coverage centre" heightClass="h-80 sm:h-96" coverageRadiusKm={radiusKm} />
                </div>
                <div className="grid gap-3 xl:self-end">
                    <ErrorBanner message={error} />
                    {notice && <p role="status" className="notice">{notice}</p>}
                    <Button type="submit" disabled={saving || findingLocation}>{saving ? "Saving…" : "Save service coverage"}</Button>
                </div>
            </form>
        </Card>
    );
}
