import { useCallback, useEffect, useState } from "react";
import {
    CalendarDays, CarFront, CheckCircle2, ClipboardCheck, Clock, Eye, FileText, History, MapPin, Phone, RefreshCw, Search, ShieldCheck, UserCheck, UsersRound, Wrench
} from "lucide-react";
import { InvoiceBillModal } from "@/components/InvoiceBillModal";
import { TechnicianPicker } from "@/components/TechnicianPicker";
import { toast } from "@/components/AppAlerts";
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading, Modal } from "@/components/ui/primitives";
import { formatCurrency, formatDate } from "@/features/admin/constants";
import { api } from "@/lib/api";

const STATUS_META = {
    inspector_offered: ["info", "Awaiting inspector acceptance"],
    inspector_assigned: ["info", "Inspector assigned"],
    no_inspector_available: ["warning", "No inspector available"],
    awaiting_customer_approval: ["warning", "Awaiting customer approval"],
    quotation_rejected: ["neutral", "Quotation declined"],
    technician_offered: ["info", "Awaiting technician acceptance"],
    technician_assigned: ["info", "Technician assigned"],
    no_technician_available: ["warning", "No technician available"],
    completed: ["success", "Completed"],
    cancelled: ["neutral", "Cancelled"]
};

const OFFER_BADGE = {
    pending: "warning",
    accepted: "info",
    completed: "success",
    rejected: "danger",
    expired: "neutral",
    cancelled: "neutral"
};

function StaffMiniAvatar({ staff, fallbackIcon: Icon }) {
    if (staff?.profilePhotoUrl) {
        return <img src={staff.profilePhotoUrl} alt={staff.name} className="size-10 shrink-0 rounded-full border border-border object-cover" />;
    }
    return (
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gold-soft text-primary">
            <Icon size={18} aria-hidden="true" />
        </span>
    );
}

function CaseDetailModal({ open, onOpenChange, item, initialFocus = "all", onViewBill }) {
    const [section, setSection] = useState(initialFocus);

    useEffect(() => {
        if (open) setSection(initialFocus || "all");
    }, [open, initialFocus, item?.id]);

    if (!item) {
        return (
            <Modal open={open} onOpenChange={onOpenChange} title="Assignment Details" size="max-w-4xl">
                <div />
            </Modal>
        );
    }

    const [badgeVariant, statusLabel] = STATUS_META[item.status] || ["neutral", item.status];
    const v = item.vehicle || {};
    const carImg = v.imageUrl || v.makeLogoUrl || "";
    const inspector = item.assignedInspector;
    const pendingInspector = !inspector ? item.pendingInspector : null;
    const technician = item.assignedTechnician;
    const pendingTechnician = !technician ? item.pendingTechnician : null;
    const activeInspector = inspector || pendingInspector;
    const activeTechnician = technician || pendingTechnician || item.preferredTechnician;
    const report = item.inspectionReport;

    const tabs = [
        ["all", "Complete Overview"],
        ["customer", "Customer & Vehicle"],
        ["inspector", "Inspector & Report"],
        ["technician", "Technician & Completion"]
    ];

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title={`Case ${item.bookingReference}`}
            description={`${item.package?.name || "Service"} · ${statusLabel}`}
            size="max-w-4xl"
        >
            <div className="grid gap-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                    <div className="flex flex-wrap gap-1.5">
                        {tabs.map(([key, label]) => (
                            <Button
                                key={key}
                                type="button"
                                variant={section === key ? "primary" : "outline"}
                                className="min-h-9 px-3 text-xs"
                                onClick={() => setSection(key)}
                            >
                                {label}
                            </Button>
                        ))}
                    </div>
                    <div className="flex items-center gap-2">
                        <Badge variant={badgeVariant}>{statusLabel}</Badge>
                        {item.invoice && (
                            <Button type="button" variant="outline" className="min-h-9 px-3 text-xs" onClick={() => onViewBill(item.invoice)}>
                                <FileText size={14} /> View Bill
                            </Button>
                        )}
                    </div>
                </div>

                {(section === "all" || section === "customer") && (
                    <Card className="grid gap-4 p-4">
                        <div className="flex items-center gap-2 font-semibold text-sm">
                            <UsersRound size={16} className="text-primary" aria-hidden="true" /> Customer &amp; Vehicle Profile
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2 text-xs">
                            <div className="grid gap-1.5 rounded-lg border border-border bg-muted/25 p-3">
                                <div className="text-sm font-semibold text-foreground">{item.customer?.name || "Unknown Customer"}</div>
                                <div><strong>Email:</strong> {item.customer?.email || "—"} {item.customer?.isEmailVerified ? "(Verified)" : ""}</div>
                                <div><strong>Phone:</strong> {item.customer?.phone || "—"}</div>
                                <div><strong>Account Status:</strong> {item.customer?.status || "—"}</div>
                                <div><strong>Customer Since:</strong> {item.customer?.createdAt ? formatDate(item.customer.createdAt) : "—"}</div>
                                <div className="mt-1 border-t border-border pt-1.5">
                                    <strong>Service Location:</strong> {item.location?.label} — {item.location?.formattedAddress}
                                    {item.location?.landmark ? ` (Landmark: ${item.location.landmark})` : ""}
                                </div>
                                <div><strong>Schedule:</strong> {item.scheduledDate} · {item.timeSlot}</div>
                                {item.customerNotes && <div><strong>Customer Notes:</strong> {item.customerNotes}</div>}
                            </div>

                            <div className="grid content-start gap-2.5 rounded-lg border border-border bg-muted/25 p-3">
                                <div className="flex items-center gap-3">
                                    {carImg ? (
                                        <img src={carImg} alt={`${v.makeName || ""} ${v.modelName || ""}`} className="h-16 w-24 shrink-0 rounded-lg border border-border bg-white object-cover" />
                                    ) : (
                                        <div className="grid h-16 w-24 shrink-0 place-items-center rounded-lg border border-border bg-white text-muted-foreground">
                                            <CarFront size={22} aria-hidden="true" />
                                        </div>
                                    )}
                                    <div>
                                        <div className="text-sm font-semibold">{v.makeName} {v.modelName}</div>
                                        <div className="text-muted-foreground">{v.registrationNumber || "No plate added"}</div>
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                    <div><strong>Category:</strong> {String(v.vehicleCategory || "—").toUpperCase()}</div>
                                    <div><strong>Fuel:</strong> {String(v.fuelType || "—").toUpperCase()}</div>
                                    <div><strong>Year:</strong> {v.year || "—"}</div>
                                    <div><strong>Color:</strong> {v.color || "—"}</div>
                                    <div><strong>Nickname:</strong> {v.nickname || "—"}</div>
                                    <div><strong>Ownership:</strong> {v.ownershipType || "—"}</div>
                                </div>
                                <div className="border-t border-border pt-1.5">
                                    <strong>Selected Package:</strong> {item.package?.name} ({item.package?.code}) · {formatCurrency(item.package?.basePrice || 0, item.package?.currency)}
                                </div>
                            </div>
                        </div>
                    </Card>
                )}

                {(section === "all" || section === "inspector") && (
                    <Card className="grid gap-4 p-4">
                        <div className="flex items-center gap-2 font-semibold text-sm">
                            <UserCheck size={16} className="text-primary" aria-hidden="true" /> Inspector Assignment &amp; Report
                        </div>
                        {activeInspector ? (
                            <div className="grid gap-3 rounded-lg border border-border bg-muted/25 p-3 text-xs sm:grid-cols-2">
                                <div className="flex items-start gap-3">
                                    <StaffMiniAvatar staff={activeInspector} fallbackIcon={UserCheck} />
                                    <div className="grid gap-0.5">
                                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                                            <span>{activeInspector.name}</span>
                                            <Badge variant="info">{activeInspector.employeeId}</Badge>
                                            {pendingInspector && <Badge variant="warning">Offer Pending Acceptance</Badge>}
                                        </div>
                                        <div>{activeInspector.email}</div>
                                        <div>Phone: {activeInspector.phone || "—"}</div>
                                        <div>Distance at dispatch: {activeInspector.distanceKm !== null ? `${activeInspector.distanceKm} km` : "—"}</div>
                                    </div>
                                </div>
                                <div className="grid gap-1">
                                    <div><strong>Experience:</strong> {activeInspector.yearsOfExperience ?? 0} yr(s) · Availability: {activeInspector.availabilityStatus || "—"}</div>
                                    <div><strong>Service Areas:</strong> {activeInspector.serviceAreas?.length ? activeInspector.serviceAreas.join(", ") : "—"}</div>
                                    <div><strong>Skills:</strong> {activeInspector.skills?.length ? activeInspector.skills.join(", ") : "—"}</div>
                                    <div>
                                        <strong>{pendingInspector ? "Offered At:" : "Assigned At:"}</strong>{" "}
                                        {activeInspector.assignedAt ? formatDate(activeInspector.assignedAt, true) : "—"}
                                    </div>
                                    {pendingInspector?.expiresAt && (
                                        <div className="text-warning">
                                            <strong>Accept Before:</strong> {formatDate(pendingInspector.expiresAt, true)}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <p className="notice text-xs">No inspector is currently assigned on this case.</p>
                        )}

                        {report ? (
                            <div className="grid gap-2 rounded-lg border border-border bg-card p-3.5 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <strong className="text-sm">Inspection Findings</strong>
                                    <Badge variant={
                                        item.quotationDecision?.decision === "approved" ? "success"
                                            : item.quotationDecision?.decision === "rejected" ? "neutral" : "warning"
                                    }>
                                        Quotation: {item.quotationDecision?.decision || "pending"}
                                    </Badge>
                                </div>
                                <p className="text-muted-foreground">{report.findings}</p>
                                {report.recommendedServices?.length > 0 && (
                                    <div><strong>Recommended:</strong> {report.recommendedServices.join(", ")}</div>
                                )}
                                {report.requiresParts && report.requiredParts?.length > 0 && (
                                    <div className="overflow-x-auto rounded border border-border">
                                        <table className="w-full text-left text-xs">
                                            <thead className="bg-muted/50">
                                                <tr>
                                                    <th className="px-2.5 py-1.5">Part</th>
                                                    <th className="px-2.5 py-1.5">Qty</th>
                                                    <th className="px-2.5 py-1.5">Unit Cost</th>
                                                    <th className="px-2.5 py-1.5 text-right">Subtotal</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-border">
                                                {report.requiredParts.map((part, idx) => (
                                                    <tr key={idx}>
                                                        <td className="px-2.5 py-1.5">{part.name}{part.notes ? ` (${part.notes})` : ""}</td>
                                                        <td className="px-2.5 py-1.5">{part.quantity}</td>
                                                        <td className="px-2.5 py-1.5">{formatCurrency(part.estimatedUnitCost, item.package?.currency)}</td>
                                                        <td className="px-2.5 py-1.5 text-right font-semibold">
                                                            {formatCurrency(part.quantity * part.estimatedUnitCost, item.package?.currency)}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                                <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
                                    <span>Labor Estimate: {formatCurrency(report.estimatedLaborCost, item.package?.currency)}</span>
                                    <span>Inspection Total Estimate: <strong>{formatCurrency(report.estimatedTotalCost, item.package?.currency)}</strong></span>
                                </div>
                            </div>
                        ) : (
                            <p className="text-xs text-muted-foreground">Inspection report has not been submitted yet.</p>
                        )}
                    </Card>
                )}

                {(section === "all" || section === "technician") && (
                    <Card className="grid gap-4 p-4">
                        <div className="flex items-center gap-2 font-semibold text-sm">
                            <Wrench size={16} className="text-primary" aria-hidden="true" /> Technician Assignment &amp; Service Completion
                        </div>
                        {activeTechnician ? (
                            <div className="grid gap-3 rounded-lg border border-border bg-muted/25 p-3 text-xs sm:grid-cols-2">
                                <div className="flex items-start gap-3">
                                    <StaffMiniAvatar staff={activeTechnician} fallbackIcon={Wrench} />
                                    <div className="grid gap-0.5">
                                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                                            <span>{activeTechnician.name}</span>
                                            <Badge variant="info">{activeTechnician.employeeId}</Badge>
                                            {pendingTechnician && <Badge variant="warning">Offer Pending Acceptance</Badge>}
                                        </div>
                                        <div>{activeTechnician.email}</div>
                                        <div>Phone: {activeTechnician.phone || "—"}</div>
                                        <div>Distance at dispatch: {activeTechnician.distanceKm !== null ? `${activeTechnician.distanceKm} km` : "—"}</div>
                                    </div>
                                </div>
                                <div className="grid gap-1">
                                    <div><strong>Experience:</strong> {activeTechnician.yearsOfExperience ?? 0} yr(s) · Availability: {activeTechnician.availabilityStatus || "—"}</div>
                                    <div><strong>Service Areas:</strong> {activeTechnician.serviceAreas?.length ? activeTechnician.serviceAreas.join(", ") : "—"}</div>
                                    <div><strong>Skills:</strong> {activeTechnician.skills?.length ? activeTechnician.skills.join(", ") : "—"}</div>
                                    <div>
                                        <strong>{pendingTechnician ? "Offered At:" : "Assigned At:"}</strong>{" "}
                                        {activeTechnician.assignedAt ? formatDate(activeTechnician.assignedAt, true) : "—"}
                                    </div>
                                    {pendingTechnician?.expiresAt && (
                                        <div className="text-warning">
                                            <strong>Accept Before:</strong> {formatDate(pendingTechnician.expiresAt, true)}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <p className="notice text-xs">
                                {item.status === "awaiting_customer_approval"
                                    ? "Waiting for customer to approve the inspection quotation before dispatching a technician."
                                    : item.status === "quotation_rejected"
                                        ? "Customer declined the quotation; no technician was dispatched."
                                        : "No technician assigned yet."}
                            </p>
                        )}

                        {item.completedAt && (
                            <div className="rounded-lg border border-success-border bg-success-soft p-3 text-xs text-success">
                                <strong>Completed:</strong> {formatDate(item.completedAt, true)}
                                {item.serviceNotes && <p className="mt-1">Service notes: {item.serviceNotes}</p>}
                            </div>
                        )}
                    </Card>
                )}

                {item.offerHistory?.length > 0 && (
                    <Card className="grid gap-2.5 p-4">
                        <div className="flex items-center gap-2 font-semibold text-sm">
                            <History size={16} className="text-primary" aria-hidden="true" /> Offer Dispatch Log
                        </div>
                        <ul className="divide-y divide-border text-xs">
                            {item.offerHistory.map((offer) => (
                                <li key={offer.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                                    <div>
                                        <span className="font-semibold capitalize">{offer.role}:</span>{" "}
                                        <span>{offer.staffName || "Staff"}</span>
                                        {offer.staffEmployeeId && <span className="text-muted-foreground"> ({offer.staffEmployeeId})</span>}
                                        {offer.distanceKm !== null && <span className="text-muted-foreground"> · {offer.distanceKm} km</span>}
                                        {offer.rejectionReason && <span className="block text-destructive">Reason: {offer.rejectionReason}</span>}
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Badge variant={OFFER_BADGE[offer.status] || "neutral"}>{offer.status}</Badge>
                                        <span className="text-muted-foreground">{formatDate(offer.createdAt, true)}</span>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </Card>
                )}
            </div>
        </Modal>
    );
}

export function AdminAssignmentsPage() {
    const [scope, setScope] = useState("active");
    const [statusFilter, setStatusFilter] = useState("all");
    const [searchInput, setSearchInput] = useState("");
    const [query, setQuery] = useState("");
    const [page, setPage] = useState(1);
    const [data, setData] = useState({
        items: [],
        pagination: { page: 1, pages: 1, total: 0 },
        summary: { active: 0, withInspector: 0, awaitingApproval: 0, withTechnician: 0, completed: 0, closed: 0, total: 0 }
    });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [detailModal, setDetailModal] = useState({ open: false, item: null, focus: "all" });
    const [billModal, setBillModal] = useState({ open: false, invoice: null });
    const [techOptions, setTechOptions] = useState([]);
    const [reassignModal, setReassignModal] = useState({ open: false, item: null, technicianId: "", saving: false });

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const params = new URLSearchParams();
            params.set("scope", scope);
            if (statusFilter !== "all") params.set("status", statusFilter);
            if (query) params.set("q", query);
            params.set("page", String(page));
            params.set("limit", "15");
            const [res, techRes] = await Promise.all([
                api.get(`/admin/service-requests?${params.toString()}`),
                api.get("/admin/technicians/options").catch(() => ({ items: [] }))
            ]);
            setData(res);
            setTechOptions(techRes?.items || []);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [scope, statusFilter, query, page]);

    const openReassignModal = (item) => {
        const currentId = item.assignedTechnician?.id || item.pendingTechnician?.id || item.preferredTechnician?.id || "";
        setReassignModal({ open: true, item, technicianId: currentId, saving: false });
    };

    const submitReassignTechnician = async (e) => {
        e.preventDefault();
        if (!reassignModal.item || !reassignModal.technicianId) return;
        setReassignModal((p) => ({ ...p, saving: true }));
        try {
            const res = await api.post(`/admin/service-requests/${reassignModal.item.id}/assign-technician`, {
                technicianId: reassignModal.technicianId
            });
            toast.success(res.message);
            setReassignModal({ open: false, item: null, technicianId: "", saving: false });
            await load();
        } catch (err) {
            toast.error(err.message);
            setReassignModal((p) => ({ ...p, saving: false }));
        }
    };

    useEffect(() => {
        void load();
    }, [load]);

    const onSearchSubmit = (e) => {
        e.preventDefault();
        setPage(1);
        setQuery(searchInput.trim());
    };

    const items = data.items || [];
    const fallbackSummary = {
        active: items.filter((b) => !["completed", "quotation_rejected", "cancelled"].includes(b.status)).length,
        withInspector: items.filter((b) => ["inspector_offered", "inspector_assigned", "no_inspector_available"].includes(b.status)).length,
        awaitingApproval: items.filter((b) => b.status === "awaiting_customer_approval").length,
        withTechnician: items.filter((b) => ["technician_offered", "technician_assigned", "no_technician_available"].includes(b.status)).length,
        completed: items.filter((b) => b.status === "completed").length,
        closed: items.filter((b) => ["completed", "quotation_rejected", "cancelled"].includes(b.status)).length,
        total: data.pagination?.total ?? items.length
    };
    const summary = data.summary || fallbackSummary;
    const pagination = data.pagination || { page: 1, pages: 1, total: items.length };

    return (
        <div className="grid gap-6">
            {/* Live KPI summary strip */}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Card className="flex items-center justify-between gap-3 p-4">
                    <div>
                        <p className="text-xs font-medium text-muted-foreground">Non-Completed (Active)</p>
                        <p className="mt-1 text-2xl font-bold tabular-nums">{summary.active}</p>
                    </div>
                    <span className="grid size-10 place-items-center rounded-lg bg-warning-soft text-warning">
                        <Clock size={19} aria-hidden="true" />
                    </span>
                </Card>
                <Card className="flex items-center justify-between gap-3 p-4">
                    <div>
                        <p className="text-xs font-medium text-muted-foreground">Inspector Stage</p>
                        <p className="mt-1 text-2xl font-bold tabular-nums">{summary.withInspector}</p>
                    </div>
                    <span className="grid size-10 place-items-center rounded-lg bg-gold-soft text-primary">
                        <UserCheck size={19} aria-hidden="true" />
                    </span>
                </Card>
                <Card className="flex items-center justify-between gap-3 p-4">
                    <div>
                        <p className="text-xs font-medium text-muted-foreground">Approval &amp; Technician</p>
                        <p className="mt-1 text-2xl font-bold tabular-nums">{summary.awaitingApproval + summary.withTechnician}</p>
                    </div>
                    <span className="grid size-10 place-items-center rounded-lg bg-gold-soft text-primary">
                        <Wrench size={19} aria-hidden="true" />
                    </span>
                </Card>
                <Card className="flex items-center justify-between gap-3 p-4">
                    <div>
                        <p className="text-xs font-medium text-muted-foreground">All Assignment Cases</p>
                        <p className="mt-1 text-2xl font-bold tabular-nums">{summary.total}</p>
                        <p className="text-[11px] text-muted-foreground">{summary.completed} completed</p>
                    </div>
                    <span className="grid size-10 place-items-center rounded-lg bg-success-soft text-success">
                        <CheckCircle2 size={19} aria-hidden="true" />
                    </span>
                </Card>
            </div>

            {/* Scope tabs & search bar */}
            <Card className="grid gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Assignment view filter">
                        {[
                            ["active", `Non-Completed (${summary.active})`],
                            ["all", `All Cases (${summary.total})`],
                            ["closed", `Completed & Closed (${summary.closed})`]
                        ].map(([key, label]) => (
                            <Button
                                key={key}
                                type="button"
                                role="tab"
                                aria-selected={scope === key}
                                variant={scope === key ? "primary" : "outline"}
                                onClick={() => {
                                    setScope(key);
                                    setStatusFilter("all");
                                    setPage(1);
                                }}
                            >
                                {label}
                            </Button>
                        ))}
                    </div>
                    <Button type="button" variant="outline" onClick={() => void load()}>
                        <RefreshCw size={15} /> Refresh
                    </Button>
                </div>

                <form className="flex flex-wrap items-center gap-2.5" onSubmit={onSearchSubmit}>
                    <div className="relative min-w-[16rem] flex-1">
                        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                        <Input
                            aria-label="Search assignments"
                            className="pl-9"
                            placeholder="Search booking ref, customer name/phone, inspector, technician, vehicle…"
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                        />
                    </div>
                    <select
                        aria-label="Filter assignment stage"
                        className="input w-auto min-w-[13rem]"
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(e.target.value);
                            setPage(1);
                        }}
                    >
                        <option value="all">All stages in tab</option>
                        {Object.entries(STATUS_META).map(([val, [, label]]) => (
                            <option key={val} value={val}>{label}</option>
                        ))}
                    </select>
                    <Button type="submit">Search</Button>
                    {(query || statusFilter !== "all") && (
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                                setSearchInput("");
                                setQuery("");
                                setStatusFilter("all");
                                setPage(1);
                            }}
                        >
                            Clear
                        </Button>
                    )}
                </form>
            </Card>

            <ErrorBanner message={error} onRetry={() => void load()} />

            {loading ? (
                <Loading label="Loading assignments…" />
            ) : items.length === 0 ? (
                <EmptyState
                    icon={ClipboardCheck}
                    title={scope === "active" ? "No non-completed assignments right now" : "No assignment cases found"}
                    description={scope === "active" ? "Switch to All Cases to browse completed and closed bookings." : "Try clearing your search filter."}
                    action={scope === "active" ? (
                        <Button type="button" variant="outline" onClick={() => setScope("all")}>View All Cases</Button>
                    ) : undefined}
                />
            ) : (
                <div className="grid gap-5">
                    {items.map((item) => {
                        const [badgeVariant, statusLabel] = STATUS_META[item.status] || ["neutral", item.status];
                        const c = item.customer;
                        const v = item.vehicle || {};
                        const carImg = v.imageUrl || v.makeLogoUrl || "";
                        const insp = item.assignedInspector;
                        const tech = item.assignedTechnician;
                        const pendingInspOffer = !insp ? item.offerHistory?.find((o) => (!o.role || o.role === "inspector") && o.status === "pending") : null;
                        const pendingTechOffer = !tech ? item.offerHistory?.find((o) => o.role === "technician" && o.status === "pending") : null;
                        const pendingInsp = item.pendingInspector || (pendingInspOffer ? {
                            id: pendingInspOffer.staffId,
                            name: pendingInspOffer.staffName,
                            email: pendingInspOffer.staffEmail,
                            phone: pendingInspOffer.staffPhone,
                            employeeId: pendingInspOffer.staffEmployeeId,
                            distanceKm: pendingInspOffer.distanceKm,
                            expiresAt: pendingInspOffer.expiresAt
                        } : null);
                        const pendingTech = item.pendingTechnician || (pendingTechOffer ? {
                            id: pendingTechOffer.staffId,
                            name: pendingTechOffer.staffName,
                            email: pendingTechOffer.staffEmail,
                            phone: pendingTechOffer.staffPhone,
                            employeeId: pendingTechOffer.staffEmployeeId,
                            distanceKm: pendingTechOffer.distanceKm,
                            expiresAt: pendingTechOffer.expiresAt
                        } : null);
                        const shownInsp = insp || pendingInsp;
                        const shownTech = tech || pendingTech || item.preferredTechnician;
                        const rejectedTechOffer = item.offerHistory?.find((o) => o.role === "technician" && o.status === "rejected");
                        const canChangeTech = !["completed", "cancelled", "quotation_rejected"].includes(item.status);

                        return (
                            <Card key={item.id} className="grid gap-4">
                                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-mono text-xs font-bold text-primary">{item.bookingReference}</span>
                                            <Badge variant={badgeVariant}>{statusLabel}</Badge>
                                            {item.invoice && <Badge variant="success">{item.invoice.invoiceNumber}</Badge>}
                                        </div>
                                        <h3 className="mt-1 text-lg font-semibold">
                                            {item.package?.name} ({item.package?.code})
                                        </h3>
                                        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                            <span className="inline-flex items-center gap-1">
                                                <CalendarDays size={13} aria-hidden="true" /> {item.scheduledDate} · {item.timeSlot}
                                            </span>
                                            <span>·</span>
                                            <span>{formatCurrency(item.package?.basePrice || 0, item.package?.currency)}</span>
                                            <span>·</span>
                                            <span>Booked {formatDate(item.createdAt, true)}</span>
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {item.invoice && (
                                            <Button type="button" variant="outline" className="min-h-9 px-3 text-xs"
                                                onClick={() => setBillModal({ open: true, invoice: item.invoice })}>
                                                <FileText size={14} /> View Bill
                                            </Button>
                                        )}
                                        <Button type="button" className="min-h-9 px-3 text-xs"
                                            onClick={() => setDetailModal({ open: true, item, focus: "all" })}>
                                            <Eye size={14} /> View Case &amp; Profiles
                                        </Button>
                                    </div>
                                </div>

                                {/* 3-Column Customer -> Inspector -> Technician Pipeline */}
                                <div className="grid gap-4 lg:grid-cols-3">
                                    {/* Customer */}
                                    <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-muted/20 p-4 text-xs">
                                        <div className="grid gap-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="inline-flex items-center gap-1.5 font-semibold text-sm text-foreground">
                                                    <UsersRound size={15} className="text-primary" aria-hidden="true" /> Customer
                                                </span>
                                                <Badge variant="neutral">{c?.status || "active"}</Badge>
                                            </div>
                                            <div>
                                                <div className="text-sm font-semibold">{c?.name || "Customer"}</div>
                                                <div className="text-muted-foreground">{c?.email}</div>
                                                {c?.phone && (
                                                    <a href={`tel:${c.phone}`} className="mt-0.5 inline-flex items-center gap-1 font-medium text-primary hover:underline">
                                                        <Phone size={12} /> {c.phone}
                                                    </a>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-card p-2">
                                                {carImg ? (
                                                    <img src={carImg} alt={`${v.makeName || ""} ${v.modelName || ""}`} className="h-10 w-14 shrink-0 rounded border border-border object-cover" />
                                                ) : (
                                                    <span className="grid h-10 w-12 shrink-0 place-items-center rounded border border-border bg-muted/40 text-muted-foreground">
                                                        <CarFront size={16} aria-hidden="true" />
                                                    </span>
                                                )}
                                                <div className="min-w-0">
                                                    <div className="truncate font-semibold">{v.makeName} {v.modelName}</div>
                                                    <div className="truncate text-muted-foreground">
                                                        {v.registrationNumber || String(v.vehicleCategory || "").toUpperCase()} · {String(v.fuelType || "").toUpperCase()}
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex items-start gap-1.5 text-muted-foreground">
                                                <MapPin size={13} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                                                <span className="line-clamp-2">{item.location?.label}: {item.location?.formattedAddress}</span>
                                            </div>
                                        </div>
                                        <Button type="button" variant="outline" className="min-h-8 w-full justify-center text-xs bg-white"
                                            onClick={() => setDetailModal({ open: true, item, focus: "customer" })}>
                                            View Customer Data
                                        </Button>
                                    </div>

                                    {/* Inspector */}
                                    <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-muted/20 p-4 text-xs">
                                        <div className="grid gap-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="inline-flex items-center gap-1.5 font-semibold text-sm text-foreground">
                                                    <UserCheck size={15} className="text-primary" aria-hidden="true" /> Inspector
                                                </span>
                                                {item.inspectionCompletedAt ? (
                                                    <Badge variant="success">Report Submitted</Badge>
                                                ) : insp ? (
                                                    <Badge variant="info">Assigned</Badge>
                                                ) : pendingInsp ? (
                                                    <Badge variant="warning">Pending Acceptance</Badge>
                                                ) : (
                                                    <Badge variant="neutral">Unassigned</Badge>
                                                )}
                                            </div>

                                            {shownInsp ? (
                                                <div className="grid gap-1.5">
                                                    {!insp && pendingInsp && (
                                                        <div className="rounded-lg border border-warning-border bg-warning-soft px-2.5 py-1.5 text-[11px] font-medium text-warning">
                                                            Assigned / offered — awaiting acceptance{pendingInsp.expiresAt ? ` (expires ${formatDate(pendingInsp.expiresAt, true)})` : ""}
                                                        </div>
                                                    )}
                                                    <div className="flex items-center gap-2.5">
                                                        <StaffMiniAvatar staff={shownInsp} fallbackIcon={UserCheck} />
                                                        <div className="min-w-0">
                                                            <div className="truncate text-sm font-semibold">{shownInsp.name || "Nearby inspector"}</div>
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                {shownInsp.employeeId && <Badge variant="info">{shownInsp.employeeId}</Badge>}
                                                                {shownInsp.distanceKm !== null && shownInsp.distanceKm !== undefined && (
                                                                    <span className="text-muted-foreground">{shownInsp.distanceKm} km</span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    {shownInsp.email && <div className="text-muted-foreground">{shownInsp.email}</div>}
                                                    {shownInsp.phone && (
                                                        <a href={`tel:${shownInsp.phone}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                                                            <Phone size={12} /> {shownInsp.phone}
                                                        </a>
                                                    )}
                                                    {(shownInsp.yearsOfExperience !== undefined || shownInsp.skills?.length > 0) && (
                                                        <div className="text-muted-foreground">
                                                            <ShieldCheck size={12} className="mr-1 inline text-success" />
                                                            {shownInsp.yearsOfExperience ?? 0} yr(s) exp · {shownInsp.skills?.slice(0, 3).join(", ") || "General"}
                                                        </div>
                                                    )}
                                                    {item.inspectionReport && (
                                                        <div className="rounded border border-border bg-card p-2 text-muted-foreground">
                                                            <strong className="text-foreground">Est. Quote:</strong> {formatCurrency(item.inspectionReport.estimatedTotalCost, item.package?.currency)}
                                                            {" · "}Decision: <strong className="capitalize text-foreground">{item.quotationDecision?.decision || "pending"}</strong>
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <p className="text-muted-foreground">No inspector assigned yet.</p>
                                            )}
                                        </div>
                                        <Button type="button" variant="outline" className="min-h-8 w-full justify-center text-xs bg-white"
                                            onClick={() => setDetailModal({ open: true, item, focus: "inspector" })}>
                                            View Inspector Data
                                        </Button>
                                    </div>

                                    {/* Technician */}
                                    <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-muted/20 p-4 text-xs">
                                        <div className="grid gap-2">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="inline-flex items-center gap-1.5 font-semibold text-sm text-foreground">
                                                    <Wrench size={15} className="text-primary" aria-hidden="true" /> Technician
                                                </span>
                                                <div className="flex flex-wrap items-center gap-1">
                                                    {item.technicianSelectionSource === "inspector" && (
                                                        <Badge variant="info">Selected by Inspector</Badge>
                                                    )}
                                                    {item.technicianSelectionSource === "admin" && (
                                                        <Badge variant="info">Assigned by Admin</Badge>
                                                    )}
                                                    {item.completedAt ? (
                                                        <Badge variant="success">Completed</Badge>
                                                    ) : tech ? (
                                                        <Badge variant="info">Assigned</Badge>
                                                    ) : pendingTech ? (
                                                        <Badge variant="warning">Pending Acceptance</Badge>
                                                    ) : item.preferredTechnician ? (
                                                        <Badge variant="neutral">Pre-selected</Badge>
                                                    ) : (
                                                        <Badge variant="neutral">Waiting</Badge>
                                                    )}
                                                </div>
                                            </div>

                                            {rejectedTechOffer && (
                                                <div className="rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1.5 text-[11px] font-medium text-destructive">
                                                    Rejected by {rejectedTechOffer.staffName || "Technician"}
                                                    {rejectedTechOffer.rejectionReason ? ` — "${rejectedTechOffer.rejectionReason}"` : ""} · Reassign recommended
                                                </div>
                                            )}

                                            {shownTech ? (
                                                <div className="grid gap-1.5">
                                                    {!tech && pendingTech && (
                                                        <div className="rounded-lg border border-warning-border bg-warning-soft px-2.5 py-1.5 text-[11px] font-medium text-warning">
                                                            Assigned / offered — awaiting acceptance{pendingTech.expiresAt ? ` (expires ${formatDate(pendingTech.expiresAt, true)})` : ""}
                                                        </div>
                                                    )}
                                                    {!tech && !pendingTech && item.preferredTechnician && (
                                                        <div className="rounded-lg border border-gold-border bg-cream px-2.5 py-1.5 text-[11px] font-medium text-primary">
                                                            {item.technicianSelectionSource === "inspector"
                                                                ? "Inspector chose this technician (dispatches after customer approval)."
                                                                : "Admin pre-selected this technician."}
                                                        </div>
                                                    )}
                                                    <div className="flex items-center gap-2.5">
                                                        <StaffMiniAvatar staff={shownTech} fallbackIcon={Wrench} />
                                                        <div className="min-w-0">
                                                            <div className="truncate text-sm font-semibold">{shownTech.name || "Nearby technician"}</div>
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                {shownTech.employeeId && <Badge variant="info">{shownTech.employeeId}</Badge>}
                                                                {shownTech.activeCasesCount > 0 && (
                                                                    <Badge variant="warning">{shownTech.activeCasesCount} active case(s)</Badge>
                                                                )}
                                                                {shownTech.distanceKm !== null && shownTech.distanceKm !== undefined && (
                                                                    <span className="text-muted-foreground">{shownTech.distanceKm} km</span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    {shownTech.email && <div className="text-muted-foreground">{shownTech.email}</div>}
                                                    {shownTech.phone && (
                                                        <a href={`tel:${shownTech.phone}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                                                            <Phone size={12} /> {shownTech.phone}
                                                        </a>
                                                    )}
                                                    {(shownTech.yearsOfExperience !== undefined || shownTech.skills?.length > 0) && (
                                                        <div className="text-muted-foreground">
                                                            <ShieldCheck size={12} className="mr-1 inline text-success" />
                                                            {shownTech.yearsOfExperience ?? 0} yr(s) exp · {shownTech.skills?.slice(0, 3).join(", ") || "General"}
                                                        </div>
                                                    )}
                                                    {item.completedAt && (
                                                        <div className="rounded border border-success-border bg-success-soft p-2 text-success">
                                                            Completed {formatDate(item.completedAt, true)}
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <p className="text-muted-foreground">
                                                    {item.status === "awaiting_customer_approval"
                                                        ? "Awaiting customer approval of inspection quotation."
                                                        : item.status === "quotation_rejected"
                                                            ? "Quotation declined by customer."
                                                            : "Technician will be dispatched after inspection & customer approval."}
                                                </p>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            <Button type="button" variant="outline" className="min-h-8 flex-1 justify-center text-xs bg-white"
                                                onClick={() => setDetailModal({ open: true, item, focus: "technician" })}>
                                                View Technician Data
                                            </Button>
                                            {canChangeTech && (
                                                <Button type="button" variant="outline" className="min-h-8 flex-1 justify-center text-xs bg-white"
                                                    onClick={() => openReassignModal(item)}>
                                                    Change Technician
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </Card>
                        );
                    })}
                </div>
            )}

            {pagination.pages > 1 && (
                <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">Page {pagination.page} of {pagination.pages}</span>
                    <div className="flex gap-2">
                        <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                        <Button type="button" variant="outline" disabled={page >= pagination.pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
                    </div>
                </div>
            )}

            <CaseDetailModal
                open={detailModal.open}
                onOpenChange={(open) => setDetailModal((p) => ({ ...p, open }))}
                item={detailModal.item}
                initialFocus={detailModal.focus}
                onViewBill={(invoice) => setBillModal({ open: true, invoice })}
            />

            <InvoiceBillModal
                open={billModal.open}
                onOpenChange={(open) => setBillModal((p) => ({ ...p, open }))}
                invoice={billModal.invoice}
                pdfPath={billModal.invoice ? `/admin/invoices/${billModal.invoice.id}/pdf` : ""}
            />

            <Modal
                open={reassignModal.open}
                onOpenChange={(open) => setReassignModal((p) => ({ ...p, open }))}
                title="Change Assigned Technician"
                description={reassignModal.item ? `Select a technician for ${reassignModal.item.bookingReference} (${reassignModal.item.vehicle?.makeName || ""} ${reassignModal.item.vehicle?.modelName || ""}).` : ""}
                size="max-w-lg"
            >
                <form className="grid gap-4" onSubmit={submitReassignTechnician}>
                    <TechnicianPicker
                        id="admin-reassign-tech"
                        label="Choose technician (with skills & active workload)"
                        technicians={techOptions}
                        allowAuto={false}
                        value={reassignModal.technicianId}
                        onChange={(techId) => setReassignModal((p) => ({ ...p, technicianId: techId }))}
                    />
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setReassignModal({ open: false, item: null, technicianId: "", saving: false })}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={!reassignModal.technicianId || reassignModal.saving}>
                            {reassignModal.saving ? "Updating…" : "Assign Technician"}
                        </Button>
                    </div>
                </form>
            </Modal>
        </div>
    );
}
