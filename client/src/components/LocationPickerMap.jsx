import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ExternalLink, LocateFixed, MapPin, Navigation, Search } from "lucide-react";
import { Button, Input } from "@/components/ui/primitives";

// Start near the Mumbai workshop on the contact page without selecting a location.
const DEFAULT_CENTER = [19.1175, 72.8837];

export const isValidCoord = (lat, lng) => (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
);

// Trace the same great-circle distance as the booking check. The shared ring
// leaves a hole in the outer tint, so the two fills never overlap.
const drawCoverage = (map, lat, lng, radiusKm) => {
    const rad = Math.PI / 180;
    const distance = radiusKm / (L.CRS.Earth.R / 1000);
    const sinLat = Math.sin(lat * rad);
    const cosLat = Math.cos(lat * rad);
    const sinD = Math.sin(distance);
    const cosD = Math.cos(distance);
    const ring = Array.from({ length: 180 }, (_, i) => {
        const bearing = i * 2 * rad;
        const sinY = sinLat * cosD + cosLat * sinD * Math.cos(bearing);
        const y = Math.asin(Math.max(-1, Math.min(1, sinY)));
        const x = Math.atan2(Math.sin(bearing) * sinD * cosLat, cosD - sinLat * Math.sin(y));
        return [y / rad, lng + x / rad];
    });
    const world = [[-90, -540], [-90, 540], [90, 540], [90, -540]];
    const options = { interactive: false, smoothFactor: 0 };
    const global = distance >= Math.PI;
    const outside = global ? null : L.polygon([world, ring], {
        ...options, stroke: false, fillColor: "var(--danger)", fillOpacity: 0.16, fillRule: "evenodd", className: "coverage-outside"
    }).addTo(map);
    const area = L.polygon(global ? world : ring, {
        ...options, color: "var(--success)", weight: 2.5, fillColor: "var(--success)", fillOpacity: 0.2,
        className: "coverage-area"
    }).addTo(map);
    const fit = () => map.fitBounds(global ? [[-85, lng - 180], [85, lng + 180]] : area.getBounds(),
        { padding: [24, 24], maxZoom: 18, animate: false });
    fit();
    map.on("resize", fit);
    return () => {
        map.off("resize", fit);
        area.remove();
        outside?.remove();
    };
};

const formatStraightLineDistance = (meters) => {
    if (typeof meters !== "number" || !Number.isFinite(meters)) return "";
    if (meters < 1000) return `${Math.round(meters)} m`;
    return `${(meters / 1000).toFixed(1)} km`;
};

export const buildGoogleMapsLinks = ({ lat, lng, originLat = null, originLng = null }) => {
    if (!isValidCoord(lat, lng)) return null;
    const dest = `${lat},${lng}`;
    const hasOrigin = isValidCoord(originLat, originLng);
    const originParam = hasOrigin ? `&origin=${encodeURIComponent(`${originLat},${originLng}`)}` : "";
    return {
        searchUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(dest)}`,
        directionsUrl: `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(dest)}&travelmode=driving`
    };
};

const makePinIcon = (color, label) =>
    L.divIcon({
        className: "carsarthi-map-pin",
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
            <span style="background:${color};color:var(--text-white);font-size:11px;font-weight:700;padding:2px 7px;border-radius:999px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.28);">${label}</span>
            <span style="width:12px;height:12px;border-radius:999px;background:${color};border:2px solid var(--text-white);margin-top:2px;box-shadow:0 1px 4px rgba(0,0,0,0.35);"></span>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, -6]
    });

export function LocationPickerMap({
    value,
    onChange,
    readOnly = false,
    heightClass = "h-64",
    primaryLabel = "Service location",
    secondaryLocation = null,
    secondaryLabel = "Inspector",
    showGoogleDirections = false,
    coverageRadiusKm,
    onLookupChange
}) {
    const containerRef = useRef(null);
    const mapRef = useRef(null);
    const primaryMarkerRef = useRef(null);
    const secondaryMarkerRef = useRef(null);
    const lineRef = useRef(null);
    const selectionRef = useRef(null);
    const lookupId = useRef(0);

    const [searchText, setSearchText] = useState("");
    const [lookup, setLookup] = useState("");
    const [locationError, setLocationError] = useState("");

    const coverageMode = coverageRadiusKm !== undefined;
    const hasValidPrimary = isValidCoord(value?.lat, value?.lng);
    const lat = hasValidPrimary ? value.lat : DEFAULT_CENTER[0];
    const lng = hasValidPrimary ? value.lng : DEFAULT_CENTER[1];
    const hasValidSecondary = isValidCoord(secondaryLocation?.lat, secondaryLocation?.lng);
    const secLat = hasValidSecondary ? secondaryLocation.lat : null;
    const secLng = hasValidSecondary ? secondaryLocation.lng : null;

    const straightLineMeters = (hasValidPrimary && hasValidSecondary)
        ? L.latLng(lat, lng).distanceTo(L.latLng(secLat, secLng))
        : null;
    const googleLinks = (readOnly && showGoogleDirections && hasValidPrimary)
        ? buildGoogleMapsLinks({ lat, lng, originLat: secLat, originLng: secLng })
        : null;

    const selectLocation = (changes) => {
        // A pin placed manually takes precedence over a pending GPS or search result.
        lookupId.current++;
        setLookup("");
        setLocationError("");
        onChange?.({ ...value, ...changes });
    };

    useEffect(() => { selectionRef.current = selectLocation; });
    useEffect(() => { onLookupChange?.(Boolean(lookup)); }, [lookup, onLookupChange]);
    useEffect(() => () => onLookupChange?.(false), [onLookupChange]);

    useEffect(() => {
        if (!containerRef.current || mapRef.current) return;
        const map = L.map(containerRef.current, { zoomSnap: coverageMode ? 0.25 : 1 }).setView([lat, lng], 13);
        if (coverageMode) L.control.scale({ imperial: false, maxWidth: 72, position: "topleft" }).addTo(map);

        L.tileLayer("https://tile.openstreetmap.de/{z}/{x}/{y}.png", {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
            maxZoom: 18
        }).addTo(map);

        const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);
        const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
        observer.observe(containerRef.current);

        const marker = L.marker([lat, lng], {
            draggable: !readOnly,
            icon: makePinIcon("var(--primary)", primaryLabel),
            title: primaryLabel
        });

        if (!readOnly) {
            const emitCoords = (point) => {
                const next = point.wrap();
                selectionRef.current({
                    lat: Number(next.lat.toFixed(6)),
                    lng: Number(next.lng.toFixed(6))
                });
            };
            marker.on("dragend", () => emitCoords(marker.getLatLng()));
            map.on("click", (event) => emitCoords(event.latlng));
        }

        mapRef.current = map;
        primaryMarkerRef.current = marker;

        return () => {
            lookupId.current++;
            window.clearTimeout(resizeTimer);
            observer.disconnect();
            map.remove();
            mapRef.current = null;
            primaryMarkerRef.current = null;
            secondaryMarkerRef.current = null;
            lineRef.current = null;
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const map = mapRef.current;
        const marker = primaryMarkerRef.current;
        if (!map || !marker) return;
        if (!hasValidPrimary) {
            marker.remove();
            return;
        }
        marker.setLatLng([lat, lng]);
        if (!map.hasLayer(marker)) marker.addTo(map);

        if (secondaryMarkerRef.current) {
            secondaryMarkerRef.current.remove();
            secondaryMarkerRef.current = null;
        }
        if (lineRef.current) {
            lineRef.current.remove();
            lineRef.current = null;
        }

        if (coverageRadiusKm > 0) {
            return drawCoverage(map, lat, lng, coverageRadiusKm);
        }

        if (hasValidSecondary) {
            const sec = L.marker([secLat, secLng], {
                icon: makePinIcon("var(--success)", secondaryLabel)
            }).addTo(map);
            secondaryMarkerRef.current = sec;
            lineRef.current = L.polyline([[lat, lng], [secLat, secLng]], {
                color: "var(--primary)",
                dashArray: "6 6",
                weight: 2.5
            }).addTo(map);
            const bounds = L.latLngBounds([[lat, lng], [secLat, secLng]]);
            map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
        } else {
            map.panTo([lat, lng]);
        }
    }, [lat, lng, hasValidPrimary, hasValidSecondary, secLat, secLng, secondaryLabel, coverageRadiusKm]);

    const searchLocation = async () => {
        if (!searchText.trim() || lookup) return;
        const id = ++lookupId.current;
        setLookup("search");
        setLocationError("");
        try {
            const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(searchText.trim())}`;
            const response = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(12000) });
            if (!response.ok) throw new Error();
            const items = await response.json();
            if (id !== lookupId.current) return;
            const nextLat = Number(items[0]?.lat);
            const nextLng = Number(items[0]?.lon);
            if (!isValidCoord(nextLat, nextLng)) {
                setLocationError("No place found. Try a different search or tap the map.");
                return;
            }
            selectionRef.current({
                lat: Number(nextLat.toFixed(6)),
                lng: Number(nextLng.toFixed(6)),
                ...(items[0].display_name && { formattedAddress: items[0].display_name })
            });
        } catch {
            if (id === lookupId.current) setLocationError("Search is unavailable. Tap the map to place the pin.");
        } finally {
            if (id === lookupId.current) setLookup("");
        }
    };

    const useDeviceLocation = () => {
        if (!navigator.geolocation) {
            setLocationError("Location is unavailable in this browser. Search or tap the map to place the pin.");
            return;
        }
        const id = ++lookupId.current;
        setLookup("gps");
        setLocationError("");
        navigator.geolocation.getCurrentPosition((pos) => {
            if (id !== lookupId.current) return;
            selectionRef.current({
                lat: Number(pos.coords.latitude.toFixed(6)),
                lng: Number(pos.coords.longitude.toFixed(6))
            });
        }, (failure) => {
            if (id !== lookupId.current) return;
            setLookup("");
            setLocationError(failure.code === 1
                ? "Location access was denied. Search or tap the map to place the pin."
                : "Could not get your location. Try again or tap the map to place the pin.");
        }, { enableHighAccuracy: true, timeout: 12000 });
    };

    return (
        <div className="grid min-w-0 gap-2.5">
            {!readOnly && (
                <div className="flex flex-wrap gap-2">
                    <div className="relative min-w-0 basis-full grow sm:basis-52">
                        <Search size={15} className="pointer-events-none absolute left-3 top-3.5 text-muted-foreground" />
                        <Input
                            className="pl-9"
                            placeholder="Search area or street…"
                            aria-label="Search for a service location"
                            value={searchText}
                            onChange={(e) => setSearchText(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    void searchLocation();
                                }
                            }}
                        />
                    </div>
                    <Button type="button" variant="outline" className="grow px-3 sm:grow-0" onClick={() => void searchLocation()} disabled={Boolean(lookup) || !searchText.trim()}>
                        {lookup === "search" ? "Searching…" : "Find on map"}
                    </Button>
                    <Button type="button" variant="outline" className="grow px-3 sm:grow-0" onClick={useDeviceLocation} disabled={Boolean(lookup)}>
                        <LocateFixed size={15} /> {lookup === "gps" ? "Locating…" : "Use my location"}
                    </Button>
                </div>
            )}

            {locationError && <p role="alert" className="field-error">{locationError}</p>}

            <div
                ref={containerRef}
                className={`${heightClass} relative z-0 isolate w-full overflow-hidden rounded-xl border border-border bg-muted`}
                aria-label="OpenStreetMap location selector"
            />

            {straightLineMeters !== null && (
                <div className="flex items-center gap-1.5 rounded-lg border border-border bg-white px-3.5 py-2 text-xs text-foreground">
                    <MapPin size={13} className="shrink-0 text-primary" aria-hidden="true" />
                    <span>
                        <strong>Distance:</strong> {formatStraightLineDistance(straightLineMeters)}
                    </span>
                </div>
            )}

            {googleLinks && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-white px-3.5 py-2.5 text-xs">
                    <span className="font-mono text-muted-foreground">
                        GPS: {lat.toFixed(6)}, {lng.toFixed(6)}
                    </span>
                    <div className="flex flex-wrap gap-2">
                        <Button asChild variant="outline" className="min-h-8 px-3 py-1 text-xs">
                            <a href={googleLinks.searchUrl} target="_blank" rel="noopener noreferrer">
                                <ExternalLink size={13} aria-hidden="true" /> Search in Google Maps
                            </a>
                        </Button>
                        <Button asChild className="min-h-8 px-3 py-1 text-xs">
                            <a href={googleLinks.directionsUrl} target="_blank" rel="noopener noreferrer">
                                <Navigation size={13} aria-hidden="true" /> Start Directions
                            </a>
                        </Button>
                    </div>
                </div>
            )}

            {!readOnly && (
                <div className={coverageMode ? "grid grid-cols-2 gap-2" : "grid gap-2 sm:grid-cols-2"}>
                    <div className="field min-w-0">
                        <label htmlFor="map-lat" className="text-xs">Latitude</label>
                        <Input id="map-lat" type="number" step="any" min={-90} max={90} value={value?.lat ?? ""}
                            onChange={(e) => selectLocation({ lat: e.target.value === "" ? null : Number(e.target.value) })} />
                    </div>
                    <div className="field min-w-0">
                        <label htmlFor="map-lng" className="text-xs">Longitude</label>
                        <Input id="map-lng" type="number" step="any" min={-180} max={180} value={value?.lng ?? ""}
                            onChange={(e) => selectLocation({ lng: e.target.value === "" ? null : Number(e.target.value) })} />
                    </div>
                </div>
            )}
        </div>
    );
}
