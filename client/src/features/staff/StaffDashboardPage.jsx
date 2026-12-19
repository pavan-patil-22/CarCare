import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowRight, CalendarDays, Check, CheckCircle2, ClipboardCheck, Clock, FileText, History, Inbox, ListOrdered, MapPin, Navigation, Phone, RefreshCw, Wrench, X
} from "lucide-react";
import { toast } from "@/components/AppAlerts";
import { BarChartCard, DonutChartCard } from "@/components/DashboardCharts";
import { DashboardFilterBar } from "@/components/DashboardFilterBar";
import { InvoiceBillModal } from "@/components/InvoiceBillModal";
import { buildGoogleMapsLinks } from "@/components/LocationPickerMap";
import { Badge, Button, Card, EmptyState, ErrorBanner, Loading } from "@/components/ui/primitives";
import { ConfirmActionModal, formatCurrency, formatDate, VEHICLE_CATEGORY_OPTIONS } from "@/features/admin/constants";
import { useAuth } from "@/features/auth/AuthProvider";
import { DashboardShortcut } from "@/features/dashboard/DashboardShortcut";
import { useDashboardCountRefresh } from "@/features/dashboard/useDashboardAlerts";
import { api } from "@/lib/api";
import { getIndiaTodayIso, getPeriodDateBounds, matchesPeriodBounds } from "@/lib/dashboardFilter";

function MetricTile({ title, value, subtitle, icon: Icon, active, onClick }) {
    return (
        <button type="button" onClick={onClick} className="text-left">
            <Card className={`metric-panel flex h-full flex-col justify-between gap-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 ${active ? "border-primary bg-cream" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <p className="text-sm font-medium text-muted-foreground">{title}</p>
                        <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
                    </div>
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-gold-soft text-primary">
                        <Icon size={20} aria-hidden="true" />
                    </span>
                </div>
                <div className="border-t border-border pt-3 text-xs text-muted-foreground">
                    {subtitle}
                </div>
            </Card>
        </button>
    );
}

export function StaffDashboardPage({ role = "inspector" }) {
    const isInspector = role === "inspector";
    const { user } = useAuth();
    const [availability, setAvailability] = useState(null);
    const [assignments, setAssignments] = useState({ incoming: [], assigned: [], history: [] });
    const [tab, setTab] = useState("queue");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [busyId, setBusyId] = useState(null);
    const [rejectModal, setRejectModal] = useState({ open: false, offer: null, busy: false });
    const [billModal, setBillModal] = useState({ open: false, invoice: null });
    const todayIso = getIndiaTodayIso();
    const [filters, setFilters] = useState({
        period: "all",
        date: todayIso,
        month: todayIso.slice(0, 7),
        q: "",
        timeSlot: "",
        vehicleCategory: ""
    });

    const load = useCallback(async (silent = false, signal) => {
        if (!silent) {
            setLoading(true);
            setError("");
        }
        try {
            const [availRes, assignRes] = await Promise.all([
                api.get(`/${role}/availability`, signal),
                api.get(`/${role}/assignments`, signal)
            ]);
            if (signal?.aborted) return;
            setAvailability(availRes.availability || null);
            const nextData = assignRes || { incoming: [], assigned: [], history: [] };
            setAssignments(nextData);
            if (!silent && (nextData.assigned?.length || 0) === 0 && (nextData.incoming?.length || 0) > 0) {
                setTab("pending");
            }
        } catch (err) {
            if (!silent && !signal?.aborted) setError(err.message);
        } finally {
            if (!silent && !signal?.aborted) setLoading(false);
        }
    }, [role]);

    useEffect(() => {
        const controller = new AbortController();
        void load(false, controller.signal);
        return () => controller.abort();
    }, [load]);
    useDashboardCountRefresh(load);

    const accept = async (offerId) => {
        setBusyId(offerId);
        try {
            const res = await api.post(`/${role}/assignments/${offerId}/accept`, {});
            toast.success(res.message);
            setTab("queue");
            await load(true);
        } catch (err) {
            toast.error(err.message);
        } finally {
            setBusyId(null);
        }
    };

    const reject = async (reason) => {
        if (!rejectModal.offer) return;
        setRejectModal((p) => ({ ...p, busy: true }));
        try {
            const res = await api.post(`/${role}/assignments/${rejectModal.offer.id}/reject`, { reason });
            toast.info(res.message);
            setRejectModal({ open: false, offer: null, busy: false });
            await load(true);
        } catch (err) {
            toast.error(err.message);
            setRejectModal((p) => ({ ...p, busy: false }));
        }
    };

    const allPending = assignments.incoming || [];
    const allInProcessQueue = assignments.assigned || [];
    const allHistory = assignments.history || [];
    const bounds = getPeriodDateBounds(filters);
    const q = filters.q.trim().toLowerCase();

    const matchesOffer = (item) => {
        const b = item.booking;
        if (!matchesPeriodBounds([b?.scheduledDate, item.respondedAt, item.createdAt, b?.completedAt], bounds)) return false;
        if (filters.timeSlot && b?.timeSlot !== filters.timeSlot) return false;
        if (filters.vehicleCategory && b?.vehicleSnapshot?.vehicleCategory !== filters.vehicleCategory) return false;
        if (q) {
            const hay = [
                b?.bookingReference,
                b?.customer?.name,
                b?.packageSnapshot?.name,
                b?.vehicleSnapshot?.makeName,
                b?.vehicleSnapshot?.modelName,
                b?.location?.label,
                b?.location?.formattedAddress
            ].join(" ").toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    };

    const pending = allPending.filter(matchesOffer);
    const inProcessQueue = allInProcessQueue.filter(matchesOffer);
    const history = allHistory.filter(matchesOffer);
    const showCounts = !loading && !error;
    const completed = history.filter((item) => item.status === "completed");
    const closedOther = history.filter((item) => item.status !== "completed");
    const hasActiveFilters = Boolean(filters.period !== "all" || filters.q || filters.timeSlot || filters.vehicleCategory);

    const totalCompletedValue = isInspector
        ? completed.reduce((sum, item) => sum + Number(item.booking?.inspectionReport?.estimatedTotalCost || 0), 0)
        : completed.reduce((sum, item) => sum + Number(item.booking?.invoice?.totalAmount || 0), 0);

    const segments = [
        { label: "Pending Offers", value: pending.length, color: "var(--accent)" },
        { label: "In-Process Queue", value: inProcessQueue.length, color: "var(--primary)" },
        { label: "Completed", value: completed.length, color: "var(--success)" },
        { label: "Declined / Expired", value: closedOther.length, color: "var(--text-muted)" }
    ];

    const stageBars = [
        { label: "Pending", value: pending.length, color: "var(--accent)", hint: `${pending.length} pending request(s)` },
        { label: "In-Process", value: inProcessQueue.length, color: "var(--primary)", hint: `${inProcessQueue.length} queued active job(s)` },
        { label: "Completed", value: completed.length, color: "var(--success)", hint: `${completed.length} completed job(s)` },
        { label: "Declined", value: closedOther.length, color: "var(--text-muted)", hint: `${closedOther.length} declined/expired` }
    ];

    const assignedPath = isInspector ? "/inspector/assigned-inspections" : "/technician/assigned-services";
    const incomingPath = `/${role}/incoming-requests`;
    const historyPath = isInspector ? "/inspector/inspection-history" : "/technician/service-history";

    const availStatus = availability?.availabilityStatus || "offline";
    const availVariant = availStatus === "available" ? "success" : availStatus === "busy" ? "warning" : "neutral";

    return (
        <div className="grid gap-6">
            {/* Hero Welcome & Quick Status */}
            <Card className="welcome-panel flex flex-wrap items-center justify-between gap-4">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-semibold">Welcome, {user.name}</h2>
                        {availability?.employeeId && <Badge variant="info">{availability.employeeId}</Badge>}
                        <Badge variant={availVariant} className="capitalize">{availStatus}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Monitor pending offers, manage your numbered in-process work queue, and review completed {isInspector ? "inspections" : "services"}.
                    </p>
                </div>
                <div role="group" aria-label="Dashboard shortcuts" className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => void load(false)}><RefreshCw size={15} /> Refresh</Button>
                    <Button asChild variant="outline"><Link to={`/${role}/availability`}>Set Work Location</Link></Button>
                    <DashboardShortcut to={incomingPath} count={showCounts ? allPending.length : null}>Incoming</DashboardShortcut>
                    <DashboardShortcut to={assignedPath} count={showCounts ? allInProcessQueue.length : null}>Open Active Queue</DashboardShortcut>
                    <DashboardShortcut to={historyPath} count={showCounts ? allHistory.length : null}>{isInspector ? "Inspection History" : "Service History"}</DashboardShortcut>
                </div>
            </Card>

            <ErrorBanner message={error} onRetry={() => void load(false)} />

            {loading ? (
                <Loading summary label={`Loading ${role} workload & queue…`} />
            ) : (
                <>
                    <DashboardFilterBar
                        period={filters.period}
                        date={filters.date}
                        month={filters.month}
                        q={filters.q}
                        periodLabel={bounds.label}
                        hasActiveFilters={hasActiveFilters}
                        searchPlaceholder="Search booking ref, customer, car, or area…"
                        searchAriaLabel={`Search ${role} dashboard`}
                        onPeriodChange={(period) => setFilters((p) => ({ ...p, period }))}
                        onDateChange={(date) => setFilters((p) => ({ ...p, date }))}
                        onMonthChange={(month) => setFilters((p) => ({ ...p, month }))}
                        onQueryChange={(qVal) => setFilters((p) => ({ ...p, q: qVal }))}
                        onReset={() => setFilters({ period: "all", date: todayIso, month: todayIso.slice(0, 7), q: "", timeSlot: "", vehicleCategory: "" })}
                        selects={[
                            {
                                id: `${role}-dash-slot`,
                                ariaLabel: "Filter by time slot",
                                value: filters.timeSlot,
                                onChange: (timeSlot) => setFilters((p) => ({ ...p, timeSlot })),
                                options: [
                                    ["", "All time slots"],
                                    ["09:00-12:00", "Morning (09:00–12:00)"],
                                    ["12:00-15:00", "Afternoon (12:00–15:00)"],
                                    ["15:00-18:00", "Evening (15:00–18:00)"]
                                ]
                            },
                            {
                                id: `${role}-dash-category`,
                                ariaLabel: "Filter by vehicle type",
                                value: filters.vehicleCategory,
                                onChange: (vehicleCategory) => setFilters((p) => ({ ...p, vehicleCategory })),
                                options: [
                                    ["", "All vehicle types"],
                                    ...VEHICLE_CATEGORY_OPTIONS
                                ]
                            }
                        ]}
                    />

                    {/* 4 Interactive KPI Cards */}
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <MetricTile
                            title="Pending Cases"
                            value={pending.length}
                            subtitle="Incoming offers awaiting decision"
                            icon={Inbox}
                            active={tab === "pending"}
                            onClick={() => setTab("pending")}
                        />
                        <MetricTile
                            title="In-Process Queue"
                            value={inProcessQueue.length}
                            subtitle={inProcessQueue.length > 1 ? "Multiple accepted jobs queued in order" : "Active accepted jobs"}
                            icon={ListOrdered}
                            active={tab === "queue"}
                            onClick={() => setTab("queue")}
                        />
                        <MetricTile
                            title="Completed Cases"
                            value={completed.length}
                            subtitle={`Verified & finished ${isInspector ? "reports" : "services"}`}
                            icon={CheckCircle2}
                            active={tab === "completed"}
                            onClick={() => setTab("completed")}
                        />
                        <MetricTile
                            title={isInspector ? "Quoted Value" : "Billed Total"}
                            value={formatCurrency(totalCompletedValue, "INR")}
                            subtitle={`${completed.length} completed case(s)`}
                            icon={isInspector ? ClipboardCheck : Wrench}
                            active={false}
                            onClick={() => setTab("completed")}
                        />
                    </div>

                    {/* Visual Analytics Charts */}
                    <div className="grid gap-6 lg:grid-cols-2">
                        <DonutChartCard
                            title="Case Queue Breakdown"
                            subtitle="Live split across pending, queued in-process, completed, and declined assignments."
                            totalLabel="Total Cases"
                            segments={segments}
                        />
                        <BarChartCard
                            title="Queue & Completion Volume"
                            subtitle={`Overview of your ${isInspector ? "inspection" : "service"} pipeline activity.`}
                            bars={stageBars}
                            emptyText="No assignments received yet."
                        />
                    </div>

                    {/* Tabbed Queue Console */}
                    <Card className="grid gap-5">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Staff case queue views">
                                {[
                                    ["queue", `In-Process Queue (${inProcessQueue.length})`],
                                    ["pending", `Pending (${pending.length})`],
                                    ["completed", `Completed (${completed.length})`]
                                ].map(([key, label]) => (
                                    <Button
                                        key={key}
                                        type="button"
                                        role="tab"
                                        aria-selected={tab === key}
                                        variant={tab === key ? "primary" : "outline"}
                                        className="min-h-9 px-3.5 text-xs"
                                        onClick={() => setTab(key)}
                                    >
                                        {label}
                                    </Button>
                                ))}
                            </div>
                            <Link to={historyPath} className="text-link inline-flex items-center gap-1 text-xs">
                                Full History <ArrowRight size={13} />
                            </Link>
                        </div>

                        {tab === "queue" && (
                            inProcessQueue.length === 0 ? (
                                <EmptyState
                                    icon={ListOrdered}
                                    title="Your in-process queue is clear"
                                    description={pending.length > 0
                                        ? "You have pending requests waiting—accept one to add it to your active work queue."
                                        : "Make sure your Availability is set to Available with a location pin to receive nearby jobs."}
                                    action={pending.length > 0 ? (
                                        <Button type="button" onClick={() => setTab("pending")}>Review Pending ({pending.length})</Button>
                                    ) : (
                                        <Button asChild variant="outline"><Link to={`/${role}/availability`}>Update Work Status</Link></Button>
                                    )}
                                />
                            ) : (
                                <div className="grid gap-3.5">
                                    {inProcessQueue.map((item, idx) => {
                                        const b = item.booking;
                                        if (!b) return null;
                                        const isHead = idx === 0;
                                        return (
                                            <div
                                                key={item.id}
                                                className={`grid gap-3 rounded-xl border p-4 transition-colors sm:grid-cols-[1fr_auto] sm:items-center ${isHead
                                                    ? "border-primary/45 bg-cream"
                                                    : "border-border bg-muted/20"}`}
                                            >
                                                <div className="grid gap-1.5 text-xs">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <Badge variant={isHead ? "info" : "neutral"}>
                                                            {isHead ? `Queue #${idx + 1} · Active Now` : `Queue #${idx + 1} · Up Next`}
                                                        </Badge>
                                                        <span className="font-mono font-bold text-primary">{b.bookingReference}</span>
                                                        {item.distanceKm !== null && item.distanceKm !== undefined && (
                                                            <Badge variant="neutral">{item.distanceKm} km</Badge>
                                                        )}
                                                    </div>
                                                    <div className="text-sm font-semibold text-foreground">
                                                        {b.packageSnapshot.name} · {b.vehicleSnapshot.makeName} {b.vehicleSnapshot.modelName}
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
                                                        <span><strong>Customer:</strong> {b.customer?.name}</span>
                                                        {b.customer?.phone && (
                                                            <a href={`tel:${b.customer.phone}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                                                                <Phone size={12} /> {b.customer.phone}
                                                            </a>
                                                        )}
                                                        <span className="inline-flex items-center gap-1"><CalendarDays size={12} /> {b.scheduledDate} · {b.timeSlot}</span>
                                                        <span className="inline-flex items-center gap-1"><MapPin size={12} /> {b.location.label} — {b.location.formattedAddress}</span>
                                                    </div>
                                                </div>
                                                <div className="flex flex-wrap gap-2">
                                                    {(() => {
                                                        const mapsLinks = buildGoogleMapsLinks({
                                                            lat: b.location?.lat,
                                                            lng: b.location?.lng,
                                                            originLat: availability?.lastKnownLocation?.lat,
                                                            originLng: availability?.lastKnownLocation?.lng
                                                        });
                                                        return mapsLinks && (
                                                            <Button asChild variant="outline" className="min-h-9 bg-white px-3 text-xs">
                                                                <a href={mapsLinks.directionsUrl} target="_blank" rel="noopener noreferrer">
                                                                    <Navigation size={14} aria-hidden="true" /> Start Directions
                                                                </a>
                                                            </Button>
                                                        );
                                                    })()}
                                                    <Button asChild className="min-h-9 px-3.5 text-xs">
                                                        <Link to={assignedPath}>
                                                            {isInspector ? "Open Report & OTP" : "Complete & Verify OTP"} <ArrowRight size={14} />
                                                        </Link>
                                                    </Button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )
                        )}

                        {tab === "pending" && (
                            pending.length === 0 ? (
                                <EmptyState
                                    icon={Inbox}
                                    title={`No pending ${isInspector ? "inspection" : "service"} requests`}
                                    description="New nearby requests matching your vehicle skills appear here automatically."
                                />
                            ) : (
                                <div className="grid gap-3.5">
                                    {pending.map((item) => {
                                        const b = item.booking;
                                        if (!b) return null;
                                        return (
                                            <div key={item.id} className="grid gap-3 rounded-xl border border-warning-border bg-warning-soft p-4 sm:grid-cols-[1fr_auto] sm:items-center">
                                                <div className="grid gap-1 text-xs">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <Badge variant="warning">Pending Decision</Badge>
                                                        <span className="font-mono font-bold text-primary">{b.bookingReference}</span>
                                                        {item.distanceKm !== null && item.distanceKm !== undefined && (
                                                            <Badge variant="info">{item.distanceKm} km away</Badge>
                                                        )}
                                                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                                                            <Clock size={12} /> Expires {formatDate(item.expiresAt, true)}
                                                        </span>
                                                    </div>
                                                    <div className="text-sm font-semibold text-foreground">
                                                        {b.packageSnapshot.name} · {b.vehicleSnapshot.makeName} {b.vehicleSnapshot.modelName} ({b.vehicleSnapshot.vehicleCategory})
                                                    </div>
                                                    <div className="text-muted-foreground">
                                                        {b.scheduledDate} · {b.timeSlot} · {b.location.label} — {b.location.formattedAddress}
                                                    </div>
                                                </div>
                                                <div className="flex flex-wrap gap-2">
                                                    <Button type="button" variant="outline" className="min-h-9 px-3 text-xs border-danger-border bg-white text-destructive"
                                                        disabled={busyId === item.id}
                                                        onClick={() => setRejectModal({ open: true, offer: item, busy: false })}>
                                                        <X size={14} /> Decline
                                                    </Button>
                                                    <Button type="button" className="min-h-9 px-3 text-xs"
                                                        disabled={busyId === item.id}
                                                        onClick={() => void accept(item.id)}>
                                                        <Check size={14} /> {busyId === item.id ? "Accepting…" : "Accept into Queue"}
                                                    </Button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )
                        )}

                        {tab === "completed" && (
                            completed.length === 0 ? (
                                <EmptyState
                                    icon={History}
                                    title={`No completed ${isInspector ? "inspections" : "services"} yet`}
                                    description="Your finished jobs, findings, and generated bills appear here."
                                />
                            ) : (
                                <div className="grid gap-3.5">
                                    {completed.map((item) => {
                                        const b = item.booking;
                                        if (!b) return null;
                                        return (
                                            <div key={item.id} className="grid gap-3 rounded-xl border border-border bg-muted/20 p-4 sm:grid-cols-[1fr_auto] sm:items-center">
                                                <div className="grid gap-1 text-xs">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <Badge variant="success">Completed</Badge>
                                                        <span className="font-mono font-bold text-primary">{b.bookingReference}</span>
                                                        {b.invoice && <Badge variant="info">{b.invoice.invoiceNumber}</Badge>}
                                                    </div>
                                                    <div className="text-sm font-semibold text-foreground">
                                                        {b.packageSnapshot.name} · {b.vehicleSnapshot.makeName} {b.vehicleSnapshot.modelName}
                                                    </div>
                                                    <div className="text-muted-foreground">
                                                        Customer: {b.customer?.name} · Completed {formatDate(item.respondedAt || b.completedAt, true)}
                                                        {b.invoice ? ` · Bill Total: ${formatCurrency(b.invoice.totalAmount, b.invoice.currency)}` : ""}
                                                    </div>
                                                </div>
                                                <div className="flex flex-wrap gap-2">
                                                    {!isInspector && b.invoice && (
                                                        <Button type="button" variant="outline" className="min-h-9 px-3 text-xs bg-white"
                                                            onClick={() => setBillModal({ open: true, invoice: b.invoice })}>
                                                            <FileText size={14} /> View Bill
                                                        </Button>
                                                    )}
                                                    <Button asChild variant="outline" className="min-h-9 px-3 text-xs bg-white">
                                                        <Link to={historyPath}>Details</Link>
                                                    </Button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )
                        )}
                    </Card>
                </>
            )}

            <ConfirmActionModal
                open={rejectModal.open}
                onOpenChange={(open) => setRejectModal((p) => ({ ...p, open }))}
                title={`Decline ${isInspector ? "Inspection" : "Service"} Request`}
                description={`This request will automatically be routed to the next nearest eligible ${role}.`}
                confirmLabel="Decline & Reassign"
                destructive
                requireReason
                busy={rejectModal.busy}
                onConfirm={reject}
            />

            <InvoiceBillModal
                open={billModal.open}
                onOpenChange={(open) => setBillModal((p) => ({ ...p, open }))}
                invoice={billModal.invoice}
                pdfPath={billModal.invoice ? `/technician/invoices/${billModal.invoice.id}/pdf` : ""}
            />
        </div>
    );
}
