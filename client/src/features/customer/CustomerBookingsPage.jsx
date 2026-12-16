import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
    CalendarDays, Check, CheckCircle2, ClipboardList, Download, FileText, KeyRound, MapPin, Phone, RefreshCw, ShieldCheck, UserCheck, Wrench, X
} from "lucide-react";
import { toast } from "@/components/AppAlerts";
import { InvoiceBillModal } from "@/components/InvoiceBillModal";
import { LocationPickerMap } from "@/components/LocationPickerMap";
import { Badge, Button, Card, EmptyState, ErrorBanner, Loading } from "@/components/ui/primitives";
import { ConfirmActionModal, formatCurrency, formatDate } from "@/features/admin/constants";
import { api } from "@/lib/api";
import { BookingPackageDetails } from "./BookingPackageDetails";
import { formatInspectionDate, formatInspectionWindow } from "./bookingSchedule";

const STATUS_DISPLAY = {
    inspector_offered: ["info", "Finding / awaiting inspector confirmation"],
    inspector_assigned: ["info", "Inspector assigned"],
    no_inspector_available: ["warning", "No nearby inspector available"],
    awaiting_customer_approval: ["warning", "Awaiting your approval"],
    quotation_rejected: ["neutral", "Quotation declined"],
    inspection_completed: ["info", "Inspection complete"],
    technician_offered: ["info", "Finding / awaiting technician confirmation"],
    technician_assigned: ["info", "Technician assigned"],
    no_technician_available: ["warning", "No nearby technician available"],
    completed: ["success", "Service completed"],
    cancelled: ["neutral", "Cancelled"]
};

const BOOKING_FILTERS = [
    { label: "All" },
    { label: "In process", statuses: ["awaiting_customer_approval", "inspection_completed"] },
    { label: "Under inspection", statuses: ["inspector_offered", "inspector_assigned", "no_inspector_available"] },
    { label: "With technician", statuses: ["technician_offered", "technician_assigned", "no_technician_available"] },
    { label: "Completed", statuses: ["completed"] },
    { label: "Closed", statuses: ["cancelled", "quotation_rejected"] }
];

function QuoteBreakdown({ quote }) {
    const money = (amount) => formatCurrency(amount, quote.currency);
    return (
        <div className="rounded-xl border border-border bg-muted/40 p-4 sm:p-5">
            <h4 className="mb-3 text-base font-semibold">Quotation breakdown</h4>
            <dl className="grid gap-2 text-sm">
                <div className="flex justify-between gap-3">
                    <dt>{quote.originalPackageAmount === quote.packageAmount ? "Selected package" : "Revised package"}</dt>
                    <dd className="text-right font-semibold tabular-nums">
                        {money(quote.packageAmount)}
                        {quote.originalPackageAmount !== quote.packageAmount && (
                            <span className="block text-xs font-normal text-muted-foreground">Originally {money(quote.originalPackageAmount)}</span>
                        )}
                    </dd>
                </div>
                {[
                    ["Additional services", quote.customServicesAmount],
                    ["Parts", quote.partsAmount],
                    ["Labor", quote.laborAmount]
                ].map(([label, amount]) => (
                    <div key={label} className="flex justify-between gap-3">
                        <dt>{label}</dt>
                        <dd className="shrink-0 tabular-nums">{money(amount)}</dd>
                    </div>
                ))}
                <div className="mt-1 flex justify-between gap-3 border-t border-border pt-3 text-base font-bold">
                    <dt>Estimated total</dt>
                    <dd className="shrink-0 text-primary tabular-nums">{money(quote.totalAmount)}</dd>
                </div>
            </dl>
        </div>
    );
}

function BookingProgressFlow({ booking }) {
    const s = booking.status;
    if (s === "cancelled") {
        return <p className="notice text-xs">This booking was cancelled.</p>;
    }

    const inspectionDone = Boolean(booking.inspectionCompletedAt || booking.inspectionReport);
    const techStarted = ["technician_offered", "technician_assigned", "no_technician_available", "completed"].includes(s);
    const quotationApproved = booking.quotationDecision?.decision === "approved" || techStarted;
    const quotationRejected = s === "quotation_rejected" || booking.quotationDecision?.decision === "rejected";
    const isCompleted = s === "completed";

    const steps = [
        {
            key: "booked",
            label: "Booked",
            sub: formatDate(booking.createdAt),
            state: "done"
        },
        {
            key: "inspector",
            label: "Inspector",
            sub: inspectionDone
                ? "Report submitted"
                : booking.assignedInspector
                    ? `${booking.assignedInspector.name}`
                    : s === "no_inspector_available"
                        ? "Unavailable"
                        : "Matching nearby…",
            state: inspectionDone ? "done" : "active"
        },
        {
            key: "approval",
            label: "Approval",
            sub: quotationRejected
                ? "Declined"
                : quotationApproved
                    ? "Approved"
                    : s === "awaiting_customer_approval"
                        ? "Action needed"
                        : "After inspection",
            state: quotationRejected ? "rejected" : quotationApproved ? "done" : s === "awaiting_customer_approval" ? "active" : "pending"
        },
        {
            key: "technician",
            label: "Technician",
            sub: isCompleted
                ? "Service done"
                : booking.assignedTechnician
                    ? `${booking.assignedTechnician.name}`
                    : s === "no_technician_available"
                        ? "Unavailable"
                        : techStarted
                            ? "Matching nearby…"
                            : quotationRejected
                                ? "Skipped"
                                : "After approval",
            state: isCompleted ? "done" : techStarted ? "active" : "pending"
        },
        {
            key: "completed",
            label: "Completed",
            sub: isCompleted ? formatDate(booking.completedAt) : quotationRejected ? "Closed" : "Pending",
            state: isCompleted ? "done" : "pending"
        }
    ];

    return (
        <div aria-label="Booking progress" className="rounded-xl border border-border bg-muted/25 p-4">
            <div className="grid gap-3 sm:grid-cols-5 sm:gap-0">
                {steps.map((step, idx) => {
                    const isDone = step.state === "done";
                    const isActive = step.state === "active";
                    const isRejected = step.state === "rejected";
                    const dotClass = isDone
                        ? "border-[#176439] bg-[#176439] text-white"
                        : isActive
                            ? "border-primary bg-primary text-white"
                            : isRejected
                                ? "border-[#b42336] bg-[#b42336] text-white"
                                : "border-input bg-card text-muted-foreground";
                    const lineDone = isDone && idx < steps.length - 1;
                    return (
                        <div key={step.key} className="relative flex items-center gap-3 sm:flex-col sm:text-center">
                            {idx < steps.length - 1 && (
                                <div
                                    aria-hidden="true"
                                    className={`hidden sm:block absolute left-1/2 top-4 h-0.5 w-full ${lineDone ? "bg-[#176439]" : "bg-border"}`}
                                />
                            )}
                            <span className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-full border-2 text-xs font-bold ${dotClass}`}>
                                {isDone ? <CheckCircle2 size={15} /> : isRejected ? <X size={15} /> : idx + 1}
                            </span>
                            <div className="min-w-0 sm:mt-2">
                                <div className={`text-xs font-semibold ${isDone ? "text-[#176439]" : isActive ? "text-primary" : isRejected ? "text-destructive" : "text-muted-foreground"}`}>
                                    {step.label}
                                </div>
                                <div className="truncate text-[11px] text-muted-foreground">{step.sub}</div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function StaffAssignedCard({ title, icon: Icon, staff, bookingLocation, otp, otpLabel, mapLabel }) {
    return (
        <div className="grid gap-4 rounded-xl border border-[#b7e2c7] bg-[#f4fbf7] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    {staff.profilePhotoUrl ? (
                        <img src={staff.profilePhotoUrl} alt={staff.name} className="size-12 rounded-full object-cover border border-border" />
                    ) : (
                        <span className="grid size-12 place-items-center rounded-full bg-primary text-white">
                            <Icon size={22} aria-hidden="true" />
                        </span>
                    )}
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-base font-semibold">{staff.name}</span>
                            <Badge variant="success">{staff.employeeId}</Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            {title} · {staff.yearsOfExperience} yr(s) experience
                            {staff.distanceKm !== null && staff.distanceKm !== undefined ? ` · ${staff.distanceKm} km away` : ""}
                        </p>
                    </div>
                </div>
                {staff.phone && (
                    <Button asChild variant="outline" className="min-h-9 px-3 text-xs bg-white">
                        <a href={`tel:${staff.phone}`}><Phone size={14} /> {staff.phone}</a>
                    </Button>
                )}
            </div>

            {otp && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#bed6fa] bg-white px-4 py-3">
                    <div className="flex items-center gap-2 text-xs">
                        <KeyRound size={16} className="shrink-0 text-primary" aria-hidden="true" />
                        <span>{otpLabel}</span>
                    </div>
                    <span className="rounded-md bg-[#eef4fd] px-3 py-1 font-mono text-lg font-bold tracking-[0.2em] text-primary">
                        {otp}
                    </span>
                </div>
            )}

            {staff.skills?.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <ShieldCheck size={14} className="text-[#176439]" aria-hidden="true" />
                    <span className="font-medium">Skills:</span>
                    {staff.skills.map((skill) => <Badge key={skill} variant="neutral">{skill}</Badge>)}
                </div>
            )}

            <LocationPickerMap
                readOnly
                heightClass="h-44"
                value={{ lat: bookingLocation.lat, lng: bookingLocation.lng }}
                primaryLabel="Your location"
                secondaryLocation={staff.location}
                secondaryLabel={mapLabel || staff.name}
            />
        </div>
    );
}

export function CustomerBookingsPage() {
    const [bookings, setBookings] = useState([]);
    const [filter, setFilter] = useState("All");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [approvingId, setApprovingId] = useState(null);
    const [rejectModal, setRejectModal] = useState({ open: false, booking: null, busy: false });
    const [cancelModal, setCancelModal] = useState({ open: false, booking: null, busy: false });
    const [billModal, setBillModal] = useState({ open: false, invoice: null });
    const [packageDetails, setPackageDetails] = useState(null);
    const pollNotBefore = useRef(0);

    const load = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        setError("");
        try {
            const res = await api.get("/customer/bookings");
            setBookings(res.items || []);
        } catch (err) {
            if (err.status === 429) pollNotBefore.current = Date.now() + (err.retryAfterSeconds ?? 60) * 1000;
            if (!silent) setError(err.message);
        } finally {
            if (!silent) setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load(false);
    }, [load]);

    useEffect(() => {
        const offering = bookings.some((b) => ["inspector_offered", "technician_offered"].includes(b.status));
        const activeTracking = bookings.some((b) => ["inspector_assigned", "technician_assigned"].includes(b.status));
        if (!offering && !activeTracking) return;
        let pending = false;
        const refresh = async () => {
            if (pending || document.hidden || Date.now() < pollNotBefore.current) return;
            pending = true;
            try {
                await load(true);
            } finally {
                pending = false;
            }
        };
        const timer = window.setInterval(refresh, offering ? 8000 : 25000);
        document.addEventListener("visibilitychange", refresh);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener("visibilitychange", refresh);
        };
    }, [bookings, load]);

    const retryAssignment = async (id) => {
        try {
            const res = await api.post(`/customer/bookings/${id}/retry-assignment`, {});
            toast.info(res.message);
            await load(true);
        } catch (err) {
            toast.error(err.message);
        }
    };

    const approveQuotation = async (id) => {
        setApprovingId(id);
        try {
            const res = await api.post(`/customer/bookings/${id}/approve-quotation`, {});
            toast.success(res.message);
            window.dispatchEvent(new Event("carsarthi:counts-dirty"));
            await load(true);
        } catch (err) {
            toast.error(err.message);
        } finally {
            setApprovingId(null);
        }
    };

    const rejectQuotation = async (reason) => {
        if (!rejectModal.booking) return;
        setRejectModal((p) => ({ ...p, busy: true }));
        try {
            const res = await api.post(`/customer/bookings/${rejectModal.booking.id}/reject-quotation`, { reason });
            toast.info(res.message);
            setRejectModal({ open: false, booking: null, busy: false });
            await load(true);
        } catch (err) {
            toast.error(err.message);
            setRejectModal((p) => ({ ...p, busy: false }));
        }
    };

    const cancelBooking = async (reason) => {
        if (!cancelModal.booking) return;
        setCancelModal((p) => ({ ...p, busy: true }));
        try {
            const res = await api.post(`/customer/bookings/${cancelModal.booking.id}/cancel`, { reason });
            toast.success(res.message);
            setCancelModal({ open: false, booking: null, busy: false });
            window.dispatchEvent(new Event("carsarthi:counts-dirty"));
            await load(true);
        } catch (err) {
            toast.error(err.message);
            setCancelModal((p) => ({ ...p, busy: false }));
        }
    };

    if (loading) return <Loading label="Loading your bookings…" />;

    const selectedStatuses = BOOKING_FILTERS.find(({ label }) => label === filter)?.statuses;
    const visibleBookings = selectedStatuses ? bookings.filter(({ status }) => selectedStatuses.includes(status)) : bookings;

    return (
        <div className="grid gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                    Track each step from booking, inspector verification OTP and report, to technician service completion.
                </p>
                <div className="flex gap-2">
                    <Button type="button" variant="outline" onClick={() => void load(false)}><RefreshCw size={15} /> Refresh</Button>
                    <Button asChild><Link to="/customer/book-service">Book Service</Link></Button>
                </div>
            </div>

            <ErrorBanner message={error} onRetry={() => void load(false)} />

            {bookings.length > 0 && (
                <div role="group" aria-label="Filter bookings by stage" className="flex flex-wrap gap-2">
                    {BOOKING_FILTERS.map(({ label, statuses }) => (
                        <Button key={label} type="button" aria-pressed={filter === label}
                            variant={filter === label ? "primary" : "outline"} onClick={() => setFilter(label)}>
                            {label} <span className="tabular-nums">{statuses
                                ? bookings.filter(({ status }) => statuses.includes(status)).length
                                : bookings.length}</span>
                        </Button>
                    ))}
                </div>
            )}

            {visibleBookings.length === 0 && filter !== "All" ? (
                <EmptyState icon={ClipboardList} title="No bookings in this stage"
                    action={<Button type="button" variant="outline" onClick={() => setFilter("All")}>View all bookings</Button>} />
            ) : bookings.length === 0 ? (
                <EmptyState icon={ClipboardList} title="No bookings yet"
                    description="Book your first doorstep vehicle inspection and service."
                    action={<Button asChild><Link to="/customer/book-service">Book a service</Link></Button>} />
            ) : (
                <div className="grid gap-5">
                    {visibleBookings.map((b) => {
                        const [badgeVariant, statusLabel] = STATUS_DISPLAY[b.status] || ["neutral", b.status];
                        const inspector = b.assignedInspector;
                        const technician = b.assignedTechnician;
                        const report = b.inspectionReport;
                        return (
                            <Card key={b.id} className="grid gap-4">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div>
                                        <span className="font-mono text-xs font-semibold text-primary">{b.bookingReference}</span>
                                        <h3 className="text-lg font-semibold">{b.packageSnapshot.name}</h3>
                                        <p className="text-sm text-muted-foreground">
                                            {b.vehicleSnapshot.makeName} {b.vehicleSnapshot.modelName}
                                            {b.vehicleSnapshot.registrationNumber ? ` (${b.vehicleSnapshot.registrationNumber})` : ""} ·{" "}
                                            {b.quote ? "Quoted package " : "Package "}
                                            {formatCurrency(b.quote?.packageAmount ?? b.packageSnapshot.basePrice, b.packageSnapshot.currency)}
                                        </p>
                                        <button type="button" className="text-link mt-2 text-sm" onClick={() => setPackageDetails(b.packageSnapshot)}>
                                            View package details
                                        </button>
                                    </div>
                                    <Badge variant={badgeVariant}>{statusLabel}</Badge>
                                </div>

                                <BookingProgressFlow booking={b} />

                                <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3.5 text-sm sm:grid-cols-2">
                                    <div className="flex items-start gap-2">
                                        <CalendarDays size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                                        <div>
                                            <div className="text-xs text-muted-foreground">Preferred inspection window</div>
                                            <div className="font-semibold">{formatInspectionDate(b.scheduledDate)} · {formatInspectionWindow(b.timeSlot)}</div>
                                            <div className="text-xs text-muted-foreground">Booked {formatDate(b.createdAt, true)}</div>
                                        </div>
                                    </div>
                                    <div className="flex items-start gap-2">
                                        <MapPin size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                                        <div>
                                            <div className="font-semibold">{b.location.label}</div>
                                            <div className="text-xs text-muted-foreground">{b.location.formattedAddress}</div>
                                        </div>
                                    </div>
                                    {b.customerNotes && (
                                        <div className="sm:col-span-2 border-t border-border pt-2 text-xs">
                                            <span className="font-semibold">Your notes:</span> {b.customerNotes}
                                        </div>
                                    )}
                                </div>

                                {b.status === "inspector_offered" && (
                                    <p className="notice text-sm">
                                        Request sent to the nearest available inspector
                                        {b.pendingOffer?.distanceKm !== null && b.pendingOffer?.distanceKm !== undefined
                                            ? ` (~${b.pendingOffer.distanceKm} km away)`
                                            : ""}. Their contact details will appear here as soon as they accept.
                                    </p>
                                )}

                                {inspector && !report && b.status === "inspector_assigned" && (
                                    <StaffAssignedCard
                                        title="Verified Inspector"
                                        icon={UserCheck}
                                        staff={inspector}
                                        bookingLocation={b.location}
                                        otp={b.inspectionOtp}
                                        otpLabel="Share this 6-digit OTP with your inspector only after the inspection is complete:"
                                        mapLabel={inspector.name}
                                    />
                                )}

                                {report && (
                                    <div className="grid gap-3 rounded-xl border border-border bg-card p-4 text-sm">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 font-semibold">
                                                <FileText size={16} className="text-primary" aria-hidden="true" />
                                                <span>Inspection Report</span>
                                                {inspector && <span className="text-xs font-normal text-muted-foreground">by {inspector.name} ({inspector.employeeId})</span>}
                                            </div>
                                        </div>
                                        {b.quote && <QuoteBreakdown quote={b.quote} />}
                                        <p className="text-sm text-muted-foreground">
                                            <strong className="text-foreground">Findings:</strong> {report.findings}
                                        </p>
                                        {report.recommendedServices?.length > 0 && (
                                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                                <span className="font-semibold">Recommended:</span>
                                                {report.recommendedServices.map((svc) => <Badge key={svc} variant="neutral">{svc}</Badge>)}
                                            </div>
                                        )}
                                        {report.planModified && (
                                            <div className="grid gap-2 rounded-lg border border-[#bed6fa] bg-[#f4f8ff] p-3 text-xs">
                                                <h4 className="font-semibold text-primary">Changes to your service plan</h4>
                                                {report.retainedChecklistItems?.length > 0 && (
                                                    <div><strong className="text-foreground">Included package items:</strong> {report.retainedChecklistItems.join(", ")}</div>
                                                )}
                                                {report.removedChecklistItems?.length > 0 && (
                                                    <div className="text-muted-foreground"><strong className="text-foreground">Removed from package:</strong> {report.removedChecklistItems.join(", ")}</div>
                                                )}
                                                {report.addedCustomServices?.length > 0 && (
                                                    <div className="grid gap-1">
                                                        <strong className="text-foreground">Added Custom Services:</strong>
                                                        <ul className="divide-y divide-border rounded border border-border bg-white">
                                                            {report.addedCustomServices.map((svc, idx) => (
                                                                <li key={idx} className="flex justify-between gap-2 px-3 py-1.5">
                                                                    <span>{svc.name}{svc.notes ? ` (${svc.notes})` : ""}</span>
                                                                    <span className="font-medium">{formatCurrency(svc.estimatedCost, b.packageSnapshot.currency)}</span>
                                                                </li>
                                                            ))}
                                                        </ul>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                        {report.requiresParts && report.requiredParts?.length > 0 && (
                                            <div className="grid gap-1.5">
                                                <span className="text-xs font-semibold">Required Parts</span>
                                                <div className="overflow-x-auto rounded-lg border border-border">
                                                    <table className="w-full text-left text-xs">
                                                        <thead className="bg-muted/50 text-muted-foreground">
                                                            <tr>
                                                                <th className="px-3 py-2">Part</th>
                                                                <th className="px-3 py-2">Qty</th>
                                                                <th className="px-3 py-2">Unit Cost</th>
                                                                <th className="px-3 py-2 text-right">Subtotal</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody className="divide-y divide-border">
                                                            {report.requiredParts.map((part, idx) => (
                                                                <tr key={idx}>
                                                                    <td className="px-3 py-2">{part.name}{part.notes ? ` (${part.notes})` : ""}</td>
                                                                    <td className="px-3 py-2">{part.quantity}</td>
                                                                    <td className="px-3 py-2">{formatCurrency(part.estimatedUnitCost, b.packageSnapshot.currency)}</td>
                                                                    <td className="px-3 py-2 text-right font-medium">
                                                                        {formatCurrency(part.quantity * part.estimatedUnitCost, b.packageSnapshot.currency)}
                                                                    </td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            </div>
                                        )}
                                        <p className="text-xs text-muted-foreground">
                                            Report submitted {formatDate(report.submittedAt, true)}
                                        </p>

                                        {b.status === "awaiting_customer_approval" && (
                                            <div className="mt-1 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#f5d38c] bg-[#fffaf0] p-3.5">
                                                <div className="text-xs">
                                                    <div className="font-semibold text-foreground">Customer approval required before technician dispatch</div>
                                                    <p className="text-muted-foreground">
                                                        Review the quotation total and the work listed above before approving a technician visit.
                                                    </p>
                                                </div>
                                                <div className="flex flex-wrap gap-2">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        className="border-[#ebc9ce] bg-white text-destructive"
                                                        disabled={approvingId === b.id}
                                                        onClick={() => setRejectModal({ open: true, booking: b, busy: false })}
                                                    >
                                                        <X size={14} /> Decline Quotation
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        disabled={approvingId === b.id}
                                                        onClick={() => void approveQuotation(b.id)}
                                                    >
                                                        <Check size={14} /> {approvingId === b.id ? "Approving…" : "Approve Quotation & Dispatch Technician"}
                                                    </Button>
                                                </div>
                                            </div>
                                        )}

                                        {b.quotationDecision?.decision === "rejected" && (
                                            <p className="notice text-xs">
                                                Quotation declined{b.quotationDecision.reason ? `: ${b.quotationDecision.reason}` : "."} No technician was dispatched.
                                            </p>
                                        )}
                                    </div>
                                )}

                                {b.status === "technician_offered" && (
                                    <p className="notice text-sm">
                                        Quotation approved! Sending job details to the nearest available technician
                                        {b.pendingOffer?.distanceKm !== null && b.pendingOffer?.distanceKm !== undefined
                                            ? ` (~${b.pendingOffer.distanceKm} km away)`
                                            : ""}.
                                    </p>
                                )}

                                {technician && (
                                    <StaffAssignedCard
                                        title="Assigned Technician"
                                        icon={Wrench}
                                        staff={technician}
                                        bookingLocation={b.location}
                                        otp={b.status === "technician_assigned" ? b.serviceOtp : null}
                                        otpLabel="Share this 6-digit completion OTP with your technician only after the service is complete:"
                                        mapLabel={technician.name}
                                    />
                                )}

                                {b.status === "completed" && (
                                    <div className="grid gap-3 rounded-lg border border-[#b7e2c7] bg-[#eefaf2] px-4 py-3 text-sm text-[#176439]">
                                        <div>
                                            <strong>Service completed</strong> on {formatDate(b.completedAt, true)}.
                                            {b.serviceNotes && <p className="mt-1 text-xs">Technician notes: {b.serviceNotes}</p>}
                                        </div>
                                        {b.invoice && (
                                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#b7e2c7] bg-white px-3.5 py-2.5 text-foreground">
                                                <div className="text-xs">
                                                    <div className="flex flex-wrap items-center gap-2 font-semibold">
                                                        <span className="font-mono text-primary">{b.invoice.invoiceNumber}</span>
                                                        <span>· Total: {formatCurrency(b.invoice.totalAmount, b.invoice.currency)}</span>
                                                        <Badge variant={b.invoice.emailDeliveryStatus === "sent" ? "success" : "neutral"}>
                                                            {b.invoice.emailDeliveryStatus === "sent" ? "Emailed to you" : "Invoice generated"}
                                                        </Badge>
                                                    </div>
                                                    <div className="mt-0.5 text-muted-foreground">
                                                        Package {formatCurrency(b.invoice.packageAmount, b.invoice.currency)}
                                                        {" + Additional services "}{formatCurrency(b.invoice.customServicesAmount, b.invoice.currency)}
                                                        {" + Labor "}{formatCurrency(b.invoice.laborAmount, b.invoice.currency)}
                                                        {" + Parts "}{formatCurrency(b.invoice.partsAmount, b.invoice.currency)}
                                                    </div>
                                                </div>
                                                <Button type="button" variant="outline" className="min-h-9 px-3 text-xs"
                                                    onClick={() => setBillModal({ open: true, invoice: b.invoice })}>
                                                    <FileText size={14} /> View Bill
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                )}

                                <div className="flex flex-wrap justify-end gap-2">
                                    {["no_inspector_available", "no_technician_available", "inspection_completed"].includes(b.status) && (
                                        <Button type="button" onClick={() => void retryAssignment(b.id)}>
                                            {b.status === "no_inspector_available" ? "Retry Inspector Search" : "Retry Technician Search"}
                                        </Button>
                                    )}
                                    {!["cancelled", "completed", "quotation_rejected"].includes(b.status) && (
                                        <Button type="button" variant="outline" className="text-destructive border-[#ebc9ce]"
                                            onClick={() => setCancelModal({ open: true, booking: b, busy: false })}>
                                            Cancel Booking
                                        </Button>
                                    )}
                                </div>
                            </Card>
                        );
                    })}
                </div>
            )}

            <ConfirmActionModal
                open={rejectModal.open}
                onOpenChange={(open) => setRejectModal((p) => ({ ...p, open }))}
                title="Decline Inspection Quotation"
                description={rejectModal.booking ? `Declining quotation for ${rejectModal.booking.bookingReference} closes the booking without dispatching a technician.` : ""}
                confirmLabel="Decline quotation"
                destructive
                busy={rejectModal.busy}
                onConfirm={rejectQuotation}
            />

            <ConfirmActionModal
                open={cancelModal.open}
                onOpenChange={(open) => setCancelModal((p) => ({ ...p, open }))}
                title="Cancel Service Booking"
                description={cancelModal.booking ? `Cancel booking ${cancelModal.booking.bookingReference}?` : ""}
                confirmLabel="Cancel booking"
                destructive
                requireReason
                busy={cancelModal.busy}
                onConfirm={cancelBooking}
            />

            <BookingPackageDetails service={packageDetails} onClose={() => setPackageDetails(null)} />

            <InvoiceBillModal
                open={billModal.open}
                onOpenChange={(open) => setBillModal((p) => ({ ...p, open }))}
                invoice={billModal.invoice}
                pdfPath={billModal.invoice ? `/customer/invoices/${billModal.invoice.id}/pdf` : ""}
            />
        </div>
    );
}
