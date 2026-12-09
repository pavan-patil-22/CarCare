import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ExternalLink, LocateFixed, MapPin, Navigation, Search } from "lucide-react";
import { Button, Input } from "@/components/ui/primitives";

const DEFAULT_CENTER = [12.9716, 77.5946];

const isValidCoord = (lat, lng) => (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
);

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
        className: "carcare-map-pin",
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
            <span style="background:${color};color:#fff;font-size:11px;font-weight:700;padding:2px 7px;border-radius:999px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.28);">${label}</span>
            <span style="width:12px;height:12px;border-radius:999px;background:${color};border:2px solid #fff;margin-top:2px;box-shadow:0 1px 4px rgba(0,0,0,0.35);"></span>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0]
    });

export function LocationPickerMap({
    value,
    onChange,
    readOnly = false,
    heightClass = "h-64",
    primaryLabel = "Service location",
    secondaryLocation = null,
    secondaryLabel = "Inspector",
    showGoogleDirections = false
}) {
    const containerRef = useRef(null);
    const mapRef = useRef(null);
    const primaryMarkerRef = useRef(null);
    const secondaryMarkerRef = useRef(null);
    const lineRef = useRef(null);
    const selectionRef = useRef({ value, onChange });

    const [searchText, setSearchText] = useState("");
    const [searching, setSearching] = useState(false);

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

    useEffect(() => {
        selectionRef.current = { value, onChange };
    }, [value, onChange]);

    useEffect(() => {
        if (!containerRef.current || mapRef.current) return;
        const map = L.map(containerRef.current, { zoomControl: true }).setView([lat, lng], 13);

        L.tileLayer("https://tile.openstreetmap.de/{z}/{x}/{y}.png", {
            attribution: "&copy; OpenStreetMap contributors",
            maxZoom: 18
        }).addTo(map);

        const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);
        const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
        observer.observe(containerRef.current);

        const marker = L.marker([lat, lng], {
            draggable: !readOnly,
            icon: makePinIcon("#2157ad", primaryLabel)
        }).addTo(map);

        if (!readOnly) {
            const emitCoords = (nextLat, nextLng) => {
                selectionRef.current.onChange?.({
                    ...selectionRef.current.value,
                    lat: Number(nextLat.toFixed(6)),
                    lng: Number(nextLng.toFixed(6))
                });
            };
            marker.on("dragend", () => {
                const pos = marker.getLatLng();
                emitCoords(pos.lat, pos.lng);
            });
            map.on("click", (event) => {
                marker.setLatLng(event.latlng);
                emitCoords(event.latlng.lat, event.latlng.lng);
            });
        }

        mapRef.current = map;
        primaryMarkerRef.current = marker;

        return () => {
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
        marker.setLatLng([lat, lng]);

        if (secondaryMarkerRef.current) {
            secondaryMarkerRef.current.remove();
            secondaryMarkerRef.current = null;
        }
        if (lineRef.current) {
            lineRef.current.remove();
            lineRef.current = null;
        }

        if (hasValidSecondary) {
            const sec = L.marker([secLat, secLng], {
                icon: makePinIcon("#176439", secondaryLabel)
            }).addTo(map);
            secondaryMarkerRef.current = sec;
            lineRef.current = L.polyline([[lat, lng], [secLat, secLng]], {
                color: "#2157ad",
                dashArray: "6 6",
                weight: 2.5
            }).addTo(map);
            const bounds = L.latLngBounds([[lat, lng], [secLat, secLng]]);
            map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
        } else {
            map.panTo([lat, lng]);
        }
    }, [lat, lng, hasValidSecondary, secLat, secLng, secondaryLabel]);

    const searchLocation = async () => {
        if (!searchText.trim()) return;
        setSearching(true);
        try {
            const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(searchText.trim())}`;
            const response = await fetch(url, { headers: { accept: "application/json" } });
            const items = await response.json();
            if (Array.isArray(items) && items[0]) {
                const nextLat = Number(Number(items[0].lat).toFixed(6));
                const nextLng = Number(Number(items[0].lon).toFixed(6));
                selectionRef.current.onChange?.({
                    ...selectionRef.current.value,
                    lat: nextLat,
                    lng: nextLng,
                    formattedAddress: items[0].display_name || selectionRef.current.value?.formattedAddress || ""
                });
            }
        } catch {
            // Map search gracefully falls back to clicking/entering coordinates if offline.
        } finally {
            setSearching(false);
        }
    };

    const useDeviceLocation = () => {
        if (!navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition((pos) => {
            selectionRef.current.onChange?.({
                ...selectionRef.current.value,
                lat: Number(pos.coords.latitude.toFixed(6)),
                lng: Number(pos.coords.longitude.toFixed(6))
            });
        });
    };

    return (
        <div className="grid gap-2.5">
            {!readOnly && (
                <div className="flex flex-wrap gap-2">
                    <div className="relative flex-1 min-w-52">
                        <Search size={15} className="pointer-events-none absolute left-3 top-3.5 text-muted-foreground" />
                        <Input
                            className="pl-9"
                            placeholder="Search area or street on OpenStreetMap…"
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
                    <Button type="button" variant="outline" onClick={() => void searchLocation()} disabled={searching}>
                        {searching ? "Searching…" : "Find on map"}
                    </Button>
                    <Button type="button" variant="outline" onClick={useDeviceLocation}>
                        <LocateFixed size={15} /> Current GPS
                    </Button>
                </div>
            )}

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
                <div className="grid gap-2 sm:grid-cols-2">
                    <div className="field">
                        <label htmlFor="map-lat" className="text-xs">Latitude</label>
                        <Input id="map-lat" type="number" step="0.000001" min={-90} max={90} value={value?.lat ?? ""}
                            onChange={(e) => onChange?.({ ...value, lat: e.target.value === "" ? null : Number(e.target.value) })} />
                    </div>
                    <div className="field">
                        <label htmlFor="map-lng" className="text-xs">Longitude</label>
                        <Input id="map-lng" type="number" step="0.000001" min={-180} max={180} value={value?.lng ?? ""}
                            onChange={(e) => onChange?.({ ...value, lng: e.target.value === "" ? null : Number(e.target.value) })} />
                    </div>
                </div>
            )}
        </div>
    );
}
