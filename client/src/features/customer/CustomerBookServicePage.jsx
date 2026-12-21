import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, CalendarDays, CarFront, Check, Clock3, MapPin, MapPinOff, Package } from "lucide-react";
import { ServicePhoto } from "@/components/ServicePhoto";
import { toast } from "@/components/AppAlerts";
import { LocationPickerMap, isValidCoord } from "@/components/LocationPickerMap";
import { Button, Card, EmptyState, ErrorBanner, Input, Loading, RequiredMark, Select, Textarea } from "@/components/ui/primitives";
import { formatCurrency } from "@/features/admin/constants";
import { api } from "@/lib/api";
import { resolvePackagePricing } from "@/lib/pricing";
import { CustomerVehiclesPage } from "./CustomerVehiclesPage";
import { BookingPackageDetails } from "./BookingPackageDetails";
import { formatInspectionDate, formatInspectionWindow, inspectionWindow } from "./bookingSchedule";

const steps = ["Vehicle & package", "Service address", "Inspection time", "Review booking"];
const blankLocation = { label: "Home", formattedAddress: "", landmark: "", city: "", postalCode: "", lat: null, lng: null };
const bookingLocation = (address) => Object.fromEntries(
    Object.entries(blankLocation).map(([field, fallback]) => [field, address[field] ?? fallback])
);
const vehicleName = (vehicle) => [vehicle.makeName, vehicle.modelName, vehicle.registrationNumber].filter(Boolean).join(" · ");

function PackageOptions({ packages, vehicle, selected, select, showDetails }) {
    if (!packages.length) {
        return <p className="notice">No packages match this vehicle. Choose another vehicle to see its packages.</p>;
    }

    return (
        <fieldset className="min-w-0">
            <legend className="mb-3 text-sm font-semibold">Service package {vehicle ? `for ${vehicle.makeName} ${vehicle.modelName}` : ""}<RequiredMark /></legend>
            <div className="grid gap-3 sm:grid-cols-2">
                {packages.map((pkg) => {
                    const pricing = resolvePackagePricing(pkg, vehicle);
                    return (
                        <div key={pkg.id} className={`booking-choice min-w-0 rounded-xl border ${selected === pkg.id ? "border-primary bg-ivory" : "border-border"}`}>
                            <ServicePhoto service={pkg} />
                            <label className="flex cursor-pointer items-start gap-3 p-4">
                                <input type="radio" name="package" checked={selected === pkg.id} onChange={() => select(pkg.id)}
                                    className="mt-1 size-4 shrink-0 accent-primary" aria-label={pkg.name} />
                                <span className="min-w-0">
                                    <span className="block break-words font-semibold">{pkg.name}</span>
                                    <span className="mt-1 block text-sm text-muted-foreground">{pkg.categoryName}</span>
                                    <span className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
                                        <strong>{formatCurrency(pricing.finalPrice, pkg.currency)}</strong>
                                        {pricing.discountAmount > 0 && (
                                            <span className="text-xs line-through text-muted-foreground">{formatCurrency(pricing.subtotal, pkg.currency)}</span>
                                        )}
                                        <span className="text-muted-foreground">{pkg.estimatedDurationMinutes} min estimated</span>
                                    </span>
                                </span>
                            </label>
                            <button type="button" className="text-link mx-4 mb-3 min-h-9 text-sm"
                                aria-label={`View full package: ${pkg.name}`} onClick={() => showDetails(pkg)}>
                                View full package
                            </button>
                        </div>
                    );
                })}
            </div>
        </fieldset>
    );
}

function useAddressCoverage(location) {
    const { lat, lng } = location ?? {};
    const [result, setResult] = useState(null);
    const [attempt, setAttempt] = useState(0);
    const retry = () => {
        setResult(null);
        setAttempt((value) => value + 1);
    };

    useEffect(() => {
        setResult(null);
        if (!isValidCoord(lat, lng)) return;
        const controller = new AbortController();
        const { signal } = controller;
        const timer = window.setTimeout(async () => {
            try {
                const { covered } = await api.post("/customer/bookings/check-coverage", { lat, lng }, { signal });
                if (!signal.aborted) setResult({ lat, lng, status: covered ? "covered" : "outside" });
            } catch {
                if (!signal.aborted) setResult({ lat, lng, status: "error" });
            }
        }, 300);
        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [lat, lng, attempt]);

    if (!isValidCoord(lat, lng)) return { status: "idle" };
    const matches = result?.lat === lat && result?.lng === lng;
    return { status: matches ? result.status : "checking", retry };
}

function AddressStep({ addresses, savedAddress, form, update, coverage, onLookupChange }) {
    const updateLocation = (field, value) => update({ location: { ...form.location, [field]: value } });
    const fields = [
        ["label", "Address label", 40, "Home or office"],
        ["landmark", "Landmark (optional)", 120, "Near a gate or landmark"],
        ["city", "City", 80, ""],
        ["postalCode", "Postal code", 20, ""]
    ];

    return (
        <div className="grid gap-4">
            {addresses.length > 0 && (
                <div className="field">
                    <label htmlFor="bk-address">Saved address</label>
                    <Select id="bk-address" value={form.addressId} onChange={(event) => update({ addressId: event.target.value })}>
                        {addresses.map((item) => (
                            <option key={item.id} value={item.id}>{item.label}{item.isDefault ? " (Default)" : ""} — {item.formattedAddress}</option>
                        ))}
                        <option value="">Use a different address</option>
                    </Select>
                </div>
            )}
            {savedAddress ? (
                <div className="flex gap-3 rounded-lg bg-muted p-4 text-sm">
                    <MapPin size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                    <div className="min-w-0"><p className="font-semibold">{savedAddress.label}</p><p className="mt-1 break-words">{savedAddress.formattedAddress}</p></div>
                </div>
            ) : (
                <>
                    <div className="field">
                        <label htmlFor="bk-addr-full">Full street address<RequiredMark /></label>
                        <Input id="bk-addr-full" required minLength={3} maxLength={300}
                            placeholder="House or flat number, street and locality" value={form.location.formattedAddress}
                            onChange={(event) => updateLocation("formattedAddress", event.target.value)} />
                    </div>
                    <p className="text-sm text-muted-foreground">Search or drop a pin to show the inspector where to find the vehicle.</p>
                    <LocationPickerMap value={form.location} onChange={(location) => update({ location })} onLookupChange={onLookupChange} />
                </>
            )}
            {coverage.status === "checking" && <p role="status" className="text-sm text-muted-foreground">Checking service availability…</p>}
            {coverage.status === "outside" && (
                <div role="alert" className="notice notice-error flex items-start gap-3">
                    <MapPinOff size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                        <p className="font-semibold">Sorry, we don’t serve this area yet.</p>
                        <p>We hope to be here soon. Please choose another service location.</p>
                    </div>
                </div>
            )}
            {coverage.status === "covered" && (
                <p role="status" className="flex items-center gap-2 text-sm font-medium text-emerald-800">
                    <Check size={16} aria-hidden="true" /> We serve this location.
                </p>
            )}
            {coverage.status === "error" && <ErrorBanner message="We couldn’t check service availability. Please try again." onRetry={coverage.retry} />}
            {!savedAddress && (
                <>
                    <div className="grid gap-4 sm:grid-cols-2">
                        {fields.map(([field, label, maxLength, placeholder]) => (
                            <div className="field" key={field}>
                                <label htmlFor={`bk-${field}`}>{label}</label>
                                <Input id={`bk-${field}`} maxLength={maxLength} placeholder={placeholder}
                                    value={form.location[field]} onChange={(event) => updateLocation(field, event.target.value)} />
                            </div>
                        ))}
                    </div>
                    <div className="flex flex-wrap gap-x-5 gap-y-3 text-sm">
                        <label className="inline-flex items-center gap-2">
                            <input type="checkbox" className="accent-primary" checked={form.saveAddress}
                                onChange={(event) => update({ saveAddress: event.target.checked })} /> Save this address
                        </label>
                        {form.saveAddress && (
                            <label className="inline-flex items-center gap-2">
                                <input type="checkbox" className="accent-primary" checked={form.setAsDefaultAddress}
                                    onChange={(event) => update({ setAsDefaultAddress: event.target.checked })} /> Make this my default
                            </label>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}

export function CustomerBookServicePage() {
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [loadError, setLoadError] = useState("");
    const [error, setError] = useState("");
    const [step, setStep] = useState(0);
    const [details, setDetails] = useState(null);
    const [schedule, setSchedule] = useState(null);
    const [scheduleError, setScheduleError] = useState("");
    const [scheduleRetry, setScheduleRetry] = useState(0);
    const [submitting, setSubmitting] = useState(false);
    const [findingLocation, setFindingLocation] = useState(false);
    const busy = useRef(false);
    const stepHeading = useRef(null);
    const shouldFocus = useRef(false);
    const pendingSlotPick = useRef("");
    const [form, setForm] = useState({
        vehicleId: "", packageId: "", addressId: "", location: blankLocation,
        saveAddress: false, setAsDefaultAddress: false, scheduledDate: "", timeSlot: "", customerNotes: ""
    });
    const update = (change) => setForm((previous) => ({ ...previous, ...change }));
    const savedAddress = data?.addresses.find((item) => item.id === form.addressId);
    const location = savedAddress ? bookingLocation(savedAddress) : form.location;
    const coverage = useAddressCoverage(step === 1 && !findingLocation ? location : null);
    const addressBlocked = step === 1 && (findingLocation || !["idle", "covered"].includes(coverage.status));

    const load = useCallback(async () => {
        setLoadError("");
        try {
            const [vehicleResult, serviceResult, addressResult] = await Promise.all([
                api.get("/customer/vehicles"), api.get("/public/services"), api.get("/customer/addresses")
            ]);
            const vehicles = vehicleResult.items ?? [];
            const addresses = addressResult.items ?? [];
            const primary = vehicles.find((vehicle) => vehicle.isPrimary) ?? vehicles[0];
            const defaultAddress = addresses.find((address) => address.isDefault) ?? addresses[0];
            setForm((previous) => ({ ...previous, vehicleId: primary?.id ?? "", addressId: defaultAddress?.id ?? "" }));
            setData({ vehicles, packages: serviceResult.packages ?? [], addresses });
        } catch (failure) {
            setLoadError(failure.message);
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    useEffect(() => {
        if (step !== 2) return;
        const controller = new AbortController();
        setSchedule(null);
        setScheduleError("");
        api.get("/customer/bookings/schedule", {
            signal: controller.signal,
            params: form.scheduledDate ? { date: form.scheduledDate } : undefined
        }).then((result) => {
            if (controller.signal.aborted) return;
            setSchedule(result);
            if (pendingSlotPick.current) {
                const picked = pendingSlotPick.current;
                pendingSlotPick.current = "";
                if (result?.slots?.some((s) => s.value === picked && s.selectable)) {
                    setForm((prev) => ({ ...prev, scheduledDate: result.date, timeSlot: picked }));
                }
            }
        }).catch((failure) => {
            if (!controller.signal.aborted) setScheduleError(failure.message);
        });
        return () => controller.abort();
    }, [step, form.scheduledDate, scheduleRetry]);

    useEffect(() => {
        if (shouldFocus.current) {
            shouldFocus.current = false;
            window.scrollTo(0, 0);
            stepHeading.current?.focus({ preventScroll: true });
        }
    }, [step]);

    if (loadError) return <ErrorBanner message={loadError} onRetry={() => void load()} />;
    if (!data) return <Loading label="Preparing booking…" />;
    const { vehicles, packages, addresses } = data;

    const vehicle = vehicles.find((item) => item.id === form.vehicleId);
    const compatiblePackages = packages.filter((pkg) => pkg.vehicleCategories.includes(vehicle?.vehicleCategory));
    const selectedPackage = compatiblePackages.find((pkg) => pkg.id === form.packageId);
    const selectedPricing = selectedPackage && vehicle ? resolvePackagePricing(selectedPackage, vehicle) : null;

    const goTo = (next, message = "") => {
        if (next !== step) shouldFocus.current = true;
        setError(message);
        setStep(next);
    };

    const syncVehicles = (updatedVehicles) => {
        setData((previous) => ({ ...previous, vehicles: updatedVehicles }));
        if (!updatedVehicles.some(({ id }) => id === form.vehicleId)) goTo(0);
        setForm((previous) => {
            if (updatedVehicles.some(({ id }) => id === previous.vehicleId)) return previous;
            const primary = updatedVehicles.find(({ isPrimary }) => isPrimary) ?? updatedVehicles[0];
            return { ...previous, vehicleId: primary?.id ?? "", packageId: "" };
        });
    };

    const selectVehicle = (id) => {
        const next = vehicles.find((item) => item.id === id);
        if (!next || id === form.vehicleId) return;
        update({
            vehicleId: id,
            packageId: selectedPackage?.vehicleCategories.includes(next.vehicleCategory) ? form.packageId : ""
        });
        goTo(0);
    };

    const submit = async (event) => {
        event.preventDefault();
        if (busy.current || addressBlocked) return;
        if (!selectedPackage) return goTo(0, "Choose a service package to continue.");
        if (step === 1 && !isValidCoord(location.lat, location.lng)) {
            return setError("Search for the address or pin the service location on the map.");
        }
        if (step === 2) {
            if (!schedule?.slots.some((slot) => slot.value === form.timeSlot && slot.selectable)) {
                return setError("Choose an available inspection time.");
            }
            update({ scheduledDate: schedule.date });
        }
        if (step < steps.length - 1) return goTo(step + 1);

        busy.current = true;
        setSubmitting(true);
        setError("");
        try {
            const result = await api.post("/customer/bookings", {
                ...form,
                location,
                saveAddress: !savedAddress && form.saveAddress,
                setAsDefaultAddress: !savedAddress && form.saveAddress && form.setAsDefaultAddress
            });
            window.dispatchEvent(new Event("carsarthi:counts-dirty"));
            toast.success(result.message);
            navigate("/customer/my-bookings", { replace: true });
        } catch (failure) {
            if (failure.code === "OUTSIDE_SERVICE_AREA") {
                goTo(1);
            } else if (failure.code === "INVALID_SCHEDULE" || failure.code === "SLOT_FULL") {
                update({ timeSlot: "" });
                setSchedule(null);
                setScheduleRetry((value) => value + 1);
                goTo(2, failure.message);
            } else {
                setError(failure.message);
            }
        } finally {
            busy.current = false;
            setSubmitting(false);
        }
    };

    const bookingForm = (
        <div className="grid min-w-0 gap-5">
            <nav aria-label="Booking steps" className="rounded-lg border border-border bg-card p-3 sm:p-4">
                <ol className="grid grid-cols-4 gap-1 sm:gap-3">
                    {steps.map((name, index) => (
                        <li key={name} aria-current={step === index ? "step" : undefined}>
                            <button type="button" disabled={submitting || index >= step} onClick={() => goTo(index)}
                                className={`flex min-h-12 w-full flex-col items-center justify-center gap-1 rounded-md px-1 text-center text-xs sm:flex-row sm:gap-2 sm:text-sm ${step === index
                                    ? "bg-ivory font-semibold text-primary" : index < step
                                        ? "font-medium text-foreground hover:bg-muted" : "text-muted-foreground"}`}>
                                <span className="grid size-6 shrink-0 place-items-center rounded-full border border-current" aria-hidden="true">
                                    {index < step ? <Check size={14} /> : index + 1}
                                </span>
                                {name}
                            </button>
                        </li>
                    ))}
                </ol>
            </nav>

            {selectedPackage && (step === 1 || step === 2) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3">
                    <div className="flex min-w-0 items-start gap-3 text-sm">
                        <Package size={17} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                        <div>
                            <p className="break-words font-semibold">{selectedPackage.name}</p>
                            <p className="text-muted-foreground">
                                {formatCurrency(selectedPricing?.finalPrice ?? selectedPackage.basePrice, selectedPackage.currency)} package price
                                {selectedPricing?.discountAmount > 0 ? ` (includes ${formatCurrency(selectedPricing.discountAmount, selectedPackage.currency)} package discount)` : ""}
                            </p>
                        </div>
                    </div>
                    <button type="button" className="text-link min-h-9 text-sm" onClick={() => setDetails(selectedPackage)}>View full package</button>
                </div>
            )}

            <form onSubmit={submit}>
                <Card className="grid gap-5">
                    <h2 className="text-xl font-semibold focus:outline-none" ref={stepHeading} tabIndex={-1}>{steps[step]}</h2>
                    {step === 0 && (
                        <>
                            <div className="field sm:max-w-sm">
                                <label htmlFor="bk-vehicle">Vehicle<RequiredMark /></label>
                                <Select id="bk-vehicle" value={form.vehicleId} onChange={(event) => selectVehicle(event.target.value)}>
                                    {vehicles.map((item) => <option key={item.id} value={item.id}>{vehicleName(item)}</option>)}
                                </Select>
                            </div>
                            <PackageOptions packages={compatiblePackages} vehicle={vehicle} selected={form.packageId}
                                select={(packageId) => { update({ packageId }); setError(""); }} showDetails={setDetails} />
                        </>
                    )}

                    {step === 1 && <AddressStep addresses={addresses} savedAddress={savedAddress} form={form}
                        update={(change) => { setError(""); update(change); }} coverage={coverage} onLookupChange={setFindingLocation} />}

                    {step === 2 && (
                        <>
                            <p className="copy text-sm">Choose a preferred window for the inspector’s first visit. Times are shown in India Standard Time (IST).</p>
                            <div className="field sm:max-w-xs">
                                <label htmlFor="bk-date">Preferred inspection date<RequiredMark /></label>
                                <Input id="bk-date" type="date" required min={schedule?.earliestDate ?? undefined}
                                    value={form.scheduledDate || schedule?.date || ""} onChange={(event) => {
                                        setSchedule(null);
                                        update({ scheduledDate: event.target.value, timeSlot: "" });
                                        setError("");
                                    }} />
                            </div>
                            {scheduleError ? <ErrorBanner message={scheduleError} onRetry={() => setScheduleRetry((value) => value + 1)} />
                                : !schedule ? <Loading label="Checking inspection times…" /> : (
                                    <div className="grid gap-4">
                                        <fieldset className="min-w-0">
                                            <legend className="mb-3 text-sm font-semibold">Preferred time window<RequiredMark /></legend>
                                            <div className="grid gap-2 sm:grid-cols-3">
                                                {schedule.slots.map(({ value, label: slotLabel, selectable, isFull, reason, remaining, bookedCount, maxBookings }) => {
                                                    const [label, time] = inspectionWindow(value, slotLabel);
                                                    return (
                                                        <label key={value} className={`flex gap-2 rounded-lg border p-3 ${!selectable
                                                            ? "border-border bg-muted text-muted-foreground" : form.timeSlot === value
                                                                ? "cursor-pointer border-primary bg-[#f2f6ff]" : "cursor-pointer border-border"}`}>
                                                            <input type="radio" className="mt-1 size-4 shrink-0 accent-primary" name="timeSlot"
                                                                checked={form.timeSlot === value && selectable} disabled={!selectable}
                                                                onChange={() => { update({ timeSlot: value }); setError(""); }} />
                                                            <span className="text-sm"><strong className="block">{label}</strong>{time}
                                                                {reason === "passed" && <span className="block text-xs">Window has passed</span>}
                                                                {isFull && (
                                                                    <span className="block text-xs font-medium text-destructive">
                                                                        Slot full ({bookedCount}/{maxBookings} booked)
                                                                    </span>
                                                                )}
                                                                {selectable && remaining !== null && (
                                                                    <span className="block text-xs text-primary">
                                                                        {remaining} spot{remaining === 1 ? "" : "s"} left
                                                                    </span>
                                                                )}
                                                            </span>
                                                        </label>
                                                    );
                                                })}
                                            </div>
                                        </fieldset>

                                        {(schedule.slots.some((s) => s.isFull) || schedule.slots.every((s) => !s.selectable)) && (
                                            <div className="grid gap-2.5 rounded-xl border border-[#f0d59b] bg-[#fff9ea] p-4" role="region" aria-label="Suggested alternative time slots">
                                                <div className="text-sm font-semibold text-[#855800]">
                                                    {schedule.slots.every((s) => !s.selectable)
                                                        ? "All time slots for this date are unavailable — suggested alternative slots:"
                                                        : "Some slots have reached their booking limit — available alternative slots:"}
                                                </div>
                                                {schedule.suggestedAlternatives?.length > 0 ? (
                                                    <div className="flex flex-wrap gap-2">
                                                        {schedule.suggestedAlternatives.map((alt) => {
                                                            const [altTitle, altTime] = inspectionWindow(alt.value, alt.label);
                                                            return (
                                                                <Button
                                                                    key={`${alt.date}-${alt.value}`}
                                                                    type="button"
                                                                    variant="outline"
                                                                    className="min-h-9 bg-white px-3 text-xs"
                                                                    onClick={() => {
                                                                        setError("");
                                                                        if (alt.date === schedule.date) {
                                                                            update({ scheduledDate: alt.date, timeSlot: alt.value });
                                                                        } else {
                                                                            pendingSlotPick.current = alt.value;
                                                                            setSchedule(null);
                                                                            update({ scheduledDate: alt.date, timeSlot: "" });
                                                                        }
                                                                    }}
                                                                >
                                                                    <span>
                                                                        {alt.isSameDay ? "Same day" : formatInspectionDate(alt.date)} · {altTitle} ({altTime})
                                                                        {alt.remaining !== null ? ` · ${alt.remaining} left` : ""}
                                                                    </span>
                                                                </Button>
                                                            );
                                                        })}
                                                    </div>
                                                ) : (
                                                    <p className="text-xs text-muted-foreground">Try picking a later date from the calendar above.</p>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}
                            <div className="field">
                                <label htmlFor="bk-notes">Additional notes for the inspector (optional)</label>
                                <Textarea id="bk-notes" maxLength={1000} placeholder="Vehicle issues, access or parking instructions"
                                    value={form.customerNotes} onChange={(event) => update({ customerNotes: event.target.value })} />
                            </div>
                        </>
                    )}

                    {step === 3 && selectedPackage && vehicle && (
                        <>
                            <dl className="divide-y divide-border rounded-lg border border-border px-4 text-sm">
                                {[
                                    [CarFront, "Vehicle", vehicleName(vehicle), 0],
                                    [Package, "Service package", `${selectedPackage.name} · ${formatCurrency(selectedPricing?.finalPrice ?? selectedPackage.basePrice, selectedPackage.currency)}`, 0],
                                    [MapPin, "Service address", location.formattedAddress, 1],
                                    [CalendarDays, "Preferred inspection date", formatInspectionDate(form.scheduledDate), 2],
                                    [Clock3, "Preferred time", formatInspectionWindow(form.timeSlot, schedule?.slots.find((s) => s.value === form.timeSlot)?.label), 2]
                                ].map(([Icon, label, value, index]) => (
                                    <div key={label} className="flex items-start gap-3 py-3">
                                        <Icon size={17} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                                        <div className="min-w-0 flex-1"><dt className="text-muted-foreground">{label}</dt><dd className="break-words font-semibold">{value}</dd></div>
                                        <button type="button" disabled={submitting} onClick={() => goTo(index)} className="text-link" aria-label={`Edit ${label.toLowerCase()}`}>Edit</button>
                                    </div>
                                ))}
                            </dl>
                            <button type="button" className="text-link justify-self-start text-sm" onClick={() => setDetails(selectedPackage)}>View full package</button>
                            {form.customerNotes.trim() && <p className="notice break-words">Inspector notes: {form.customerNotes.trim()}</p>}
                            <p className="copy text-sm">We’ll request an inspector for your preferred window. You’ll review and approve any additional work after the inspection.</p>
                        </>
                    )}

                    <ErrorBanner message={error} />
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                        {step > 0 ? (
                            <Button type="button" variant="outline" disabled={submitting} onClick={() => goTo(step - 1)}><ArrowLeft size={16} aria-hidden="true" /> Back</Button>
                        ) : <span />}
                        <Button type="submit" disabled={submitting || addressBlocked || (step === 2 && !schedule)}>
                            {submitting ? "Submitting booking…" : step === 3 ? "Confirm Booking" : "Continue"}
                            {step < 3 && <ArrowRight size={16} aria-hidden="true" />}
                        </Button>
                    </div>
                </Card>
            </form>
            <BookingPackageDetails service={details} vehicle={vehicle} onClose={() => setDetails(null)} />
        </div>
    );

    const bookingContent = !vehicles.length
        ? <EmptyState icon={CarFront} title="Add a vehicle first" description="Save a car in My Cars to see compatible service packages." />
        : !packages.length
            ? <EmptyState icon={Package} title="No service packages available" description="Check back when packages are published." />
            : bookingForm;

    return (
        <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(17rem,22%)] xl:gap-6">
            <aside aria-labelledby="booking-cars-title"
                className={`min-w-0 xl:sticky xl:top-20 xl:col-start-2 xl:row-start-1 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto ${step > 0 ? "order-last" : ""}`}>
                <CustomerVehiclesPage vehicles={vehicles} selectedVehicleId={form.vehicleId} onSelect={selectVehicle}
                    onChanged={syncVehicles} canManage={step === 0} disabled={submitting} />
            </aside>
            <div className="min-w-0 xl:col-start-1 xl:row-start-1">{bookingContent}</div>
        </div>
    );
}

