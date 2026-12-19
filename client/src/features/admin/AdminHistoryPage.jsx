import { useCallback, useEffect, useState } from "react";
import { FileText, Receipt, RefreshCw, Search, UserCheck, UsersRound, Wrench } from "lucide-react";
import { InvoiceBillModal } from "@/components/InvoiceBillModal";
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading } from "@/components/ui/primitives";
import { formatCurrency, formatDate } from "@/features/admin/constants";
import { api } from "@/lib/api";

const STATUS_OPTIONS = [
    ["all", "All statuses"],
    ["inspector_offered", "Inspector offered"],
    ["inspector_assigned", "Inspector assigned"],
    ["no_inspector_available", "No inspector available"],
    ["awaiting_customer_approval", "Awaiting customer approval"],
    ["quotation_rejected", "Quotation declined"],
    ["technician_offered", "Technician offered"],
    ["technician_assigned", "Technician assigned"],
    ["no_technician_available", "No technician available"],
    ["completed", "Completed"],
    ["cancelled", "Cancelled"]
];

const STATUS_BADGE = {
    inspector_offered: "info",
    inspector_assigned: "info",
    no_inspector_available: "warning",
    awaiting_customer_approval: "warning",
    quotation_rejected: "neutral",
    technician_offered: "info",
    technician_assigned: "info",
    no_technician_available: "warning",
    completed: "success",
    cancelled: "neutral"
};

export function AdminHistoryPage({ mode = "requests" }) {
    const isInvoices = mode === "invoices";
    const [searchInput, setSearchInput] = useState("");
    const [query, setQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [page, setPage] = useState(1);
    const [data, setData] = useState({ items: [], pagination: { page: 1, pages: 1, total: 0 } });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [billModal, setBillModal] = useState({ open: false, invoice: null });

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const params = new URLSearchParams();
            if (query) params.set("q", query);
            if (!isInvoices && statusFilter && statusFilter !== "all") params.set("status", statusFilter);
            params.set("page", String(page));
            params.set("limit", "15");
            const endpoint = isInvoices ? "/admin/invoices" : "/admin/service-requests";
            const res = await api.get(`${endpoint}?${params.toString()}`);
            setData(res);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [isInvoices, page, query, statusFilter]);

    useEffect(() => {
        void load();
    }, [load]);

    const onSearchSubmit = (e) => {
        e.preventDefault();
        setPage(1);
        setQuery(searchInput.trim());
    };

    const items = data.items || [];
    const pagination = data.pagination || { page: 1, pages: 1, total: items.length };

    return (
        <div className="grid gap-6">
            <Card className="grid gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 className="text-lg font-semibold">
                            {isInvoices ? "Generated Invoice Bills" : "Complete Service Request History"}
                        </h2>
                        <p className="text-sm text-muted-foreground">
                            {isInvoices
                                ? "Search and download PDF invoice bills by invoice number, booking reference, customer, or vehicle."
                                : "Search complete booking records across customer details, vehicle, inspector report, parts, technician assignment, and final invoice bill."}
                        </p>
                    </div>
                    <Badge variant="info">{pagination.total} record(s)</Badge>
                </div>

                <form className="flex flex-wrap items-center gap-2.5" onSubmit={onSearchSubmit}>
                    <div className="relative min-w-[16rem] flex-1">
                        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                        <Input
                            aria-label="Search history"
                            className="pl-9"
                            placeholder={isInvoices
                                ? "Search invoice #, booking ref, customer name/email/phone, vehicle…"
                                : "Search booking ref, customer, phone, car, inspector, technician, parts, invoice #…"}
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                        />
                    </div>
                    {!isInvoices && (
                        <select
                            aria-label="Filter by status"
                            className="input w-auto min-w-[12rem]"
                            value={statusFilter}
                            onChange={(e) => {
                                setPage(1);
                                setStatusFilter(e.target.value);
                            }}
                        >
                            {STATUS_OPTIONS.map(([val, label]) => (
                                <option key={val} value={val}>{label}</option>
                            ))}
                        </select>
                    )}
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
                    <Button type="button" variant="outline" onClick={() => void load()}>
                        <RefreshCw size={15} /> Refresh
                    </Button>
                </form>
            </Card>

            <ErrorBanner message={error} onRetry={() => void load()} />

            {loading ? (
                <Loading label={isInvoices ? "Loading invoices…" : "Loading service history…"} />
            ) : items.length === 0 ? (
                <EmptyState
                    icon={isInvoices ? Receipt : FileText}
                    title={isInvoices ? "No invoices match your search" : "No service requests match your search"}
                    description="Try clearing the search query or status filter."
                />
            ) : isInvoices ? (
                <div className="grid gap-4">
                    {items.map((inv) => (
                        <Card key={inv.id} className="flex flex-wrap items-center justify-between gap-4">
                            <div className="grid gap-1 text-sm">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono font-bold text-primary">{inv.invoiceNumber}</span>
                                    <span className="font-mono text-xs text-muted-foreground">({inv.bookingReference})</span>
                                    <Badge variant={inv.emailDeliveryStatus === "sent" ? "success" : "neutral"}>
                                        {inv.emailDeliveryStatus === "sent" ? "Emailed to customer" : inv.emailDeliveryStatus}
                                    </Badge>
                                </div>
                                <div className="font-semibold">
                                    {inv.customerSnapshot?.name} · {inv.customerSnapshot?.email}
                                    {inv.customerSnapshot?.phone ? ` · ${inv.customerSnapshot.phone}` : ""}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                    {inv.vehicleSnapshot?.makeName} {inv.vehicleSnapshot?.modelName}
                                    {inv.vehicleSnapshot?.registrationNumber ? ` (${inv.vehicleSnapshot.registrationNumber})` : ""} ·{" "}
                                    {inv.packageLineItem?.name} · Issued {formatDate(inv.issuedAt, true)}
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                                <div className="text-right">
                                    <div className="text-lg font-bold">{formatCurrency(inv.totalAmount, inv.currency)}</div>
                                    <div className="text-[11px] text-muted-foreground">
                                        Pkg {formatCurrency(inv.packageAmount, inv.currency)} + Labor {formatCurrency(inv.laborAmount, inv.currency)} + Parts {formatCurrency(inv.partsAmount, inv.currency)}
                                    </div>
                                </div>
                                <Button type="button" variant="outline" onClick={() => setBillModal({ open: true, invoice: inv })}>
                                    <FileText size={15} /> View Bill
                                </Button>
                            </div>
                        </Card>
                    ))}
                </div>
            ) : (
                <div className="grid gap-5">
                    {items.map((item) => (
                        <Card key={item.id} className="grid gap-4">
                            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                                <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-mono text-xs font-bold text-primary">{item.bookingReference}</span>
                                        <Badge variant={STATUS_BADGE[item.status] || "neutral"}>{item.status.replaceAll("_", " ")}</Badge>
                                        {item.invoice && (
                                            <Badge variant="success">{item.invoice.invoiceNumber}</Badge>
                                        )}
                                    </div>
                                    <h3 className="mt-1 text-lg font-semibold">
                                        {item.package?.name} ({item.package?.code})
                                    </h3>
                                    <p className="text-xs text-muted-foreground">
                                        {item.vehicle?.makeName} {item.vehicle?.modelName}
                                        {item.vehicle?.registrationNumber ? ` (${item.vehicle.registrationNumber})` : ""} ·{" "}
                                        {formatCurrency(item.package?.basePrice || 0, item.package?.currency || "INR")} ·{" "}
                                        Scheduled {item.scheduledDate} ({item.timeSlot}) · Created {formatDate(item.createdAt, true)}
                                    </p>
                                </div>
                                {item.invoice && (
                                    <Button type="button" variant="outline" className="min-h-9 px-3 text-xs"
                                        onClick={() => setBillModal({ open: true, invoice: item.invoice })}>
                                        <FileText size={14} /> View Bill
                                    </Button>
                                )}
                            </div>

                            <div className="grid gap-4 lg:grid-cols-3">
                                {/* Customer */}
                                <div className="rounded-lg border border-border bg-muted/25 p-3.5 text-xs">
                                    <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-sm">
                                        <UsersRound size={15} className="text-primary" aria-hidden="true" /> Customer Data
                                    </div>
                                    {item.customer ? (
                                        <div className="grid gap-1">
                                            <div className="font-semibold text-foreground">{item.customer.name}</div>
                                            <div className="text-muted-foreground">{item.customer.email}</div>
                                            {item.customer.phone && <div className="text-muted-foreground">Phone: {item.customer.phone}</div>}
                                        </div>
                                    ) : (
                                        <div className="text-muted-foreground">Customer record unavailable</div>
                                    )}
                                    <div className="mt-2 border-t border-border pt-2 text-muted-foreground">
                                        <strong className="text-foreground">Location:</strong> {item.location?.label} — {item.location?.formattedAddress}
                                    </div>
                                    {item.customerNotes && (
                                        <div className="mt-1 text-muted-foreground">
                                            <strong className="text-foreground">Notes:</strong> {item.customerNotes}
                                        </div>
                                    )}
                                </div>

                                {/* Inspector & Report */}
                                <div className="rounded-lg border border-border bg-muted/25 p-3.5 text-xs">
                                    <div className="mb-1.5 flex items-center justify-between gap-2">
                                        <span className="flex items-center gap-1.5 font-semibold text-sm">
                                            <UserCheck size={15} className="text-primary" aria-hidden="true" /> Inspector &amp; Report
                                        </span>
                                        {item.inspectionReport && (
                                            <Badge variant={
                                                item.quotationDecision?.decision === "approved" ? "success"
                                                    : item.quotationDecision?.decision === "rejected" ? "neutral" : "warning"
                                            }>
                                                {item.quotationDecision?.decision === "approved"
                                                    ? "Approved"
                                                    : item.quotationDecision?.decision === "rejected"
                                                        ? "Declined"
                                                        : "Pending approval"}
                                            </Badge>
                                        )}
                                    </div>
                                    {item.assignedInspector ? (
                                        <div className="grid gap-0.5">
                                            <div className="font-semibold text-foreground">
                                                {item.assignedInspector.name} ({item.assignedInspector.employeeId})
                                            </div>
                                            <div className="text-muted-foreground">{item.assignedInspector.email}</div>
                                        </div>
                                    ) : (
                                        <div className="text-muted-foreground">No inspector assigned</div>
                                    )}

                                    {item.inspectionReport ? (
                                        <div className="mt-2 grid gap-1 border-t border-border pt-2">
                                            <div><strong>Findings:</strong> {item.inspectionReport.findings}</div>
                                            {item.inspectionReport.recommendedServices?.length > 0 && (
                                                <div><strong>Recommended:</strong> {item.inspectionReport.recommendedServices.join(", ")}</div>
                                            )}
                                            {item.inspectionReport.requiresParts && item.inspectionReport.requiredParts?.length > 0 && (
                                                <div>
                                                    <strong>Parts:</strong>{" "}
                                                    {item.inspectionReport.requiredParts
                                                        .map((p) => `${p.name} x${p.quantity} (${formatCurrency(p.estimatedUnitCost, item.package?.currency)})`)
                                                        .join(", ")}
                                                </div>
                                            )}
                                            <div>
                                                <strong>Est. Total:</strong>{" "}
                                                {formatCurrency(item.inspectionReport.estimatedTotalCost, item.package?.currency)}
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="mt-2 border-t border-border pt-2 text-muted-foreground">No inspection report submitted yet.</div>
                                    )}
                                </div>

                                {/* Technician & Invoice */}
                                <div className="rounded-lg border border-border bg-muted/25 p-3.5 text-xs">
                                    <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-sm">
                                        <Wrench size={15} className="text-primary" aria-hidden="true" /> Technician &amp; Bill
                                    </div>
                                    {item.assignedTechnician ? (
                                        <div className="grid gap-0.5">
                                            <div className="font-semibold text-foreground">
                                                {item.assignedTechnician.name} ({item.assignedTechnician.employeeId})
                                            </div>
                                            <div className="text-muted-foreground">{item.assignedTechnician.email}</div>
                                        </div>
                                    ) : (
                                        <div className="text-muted-foreground">No technician assigned</div>
                                    )}

                                    {item.serviceNotes && (
                                        <div className="mt-2 border-t border-border pt-2">
                                            <strong>Service notes:</strong> {item.serviceNotes}
                                        </div>
                                    )}
                                    {item.completedAt && (
                                        <div className="mt-1 text-muted-foreground">Completed {formatDate(item.completedAt, true)}</div>
                                    )}
                                    {item.invoice ? (
                                        <div className="mt-2 rounded border border-success-border bg-success-soft p-2 text-success">
                                            <div className="font-semibold">
                                                Bill {item.invoice.invoiceNumber}: {formatCurrency(item.invoice.totalAmount, item.invoice.currency)}
                                            </div>
                                            <div>Email delivery: {item.invoice.emailDeliveryStatus}</div>
                                        </div>
                                    ) : (
                                        <div className="mt-2 border-t border-border pt-2 text-muted-foreground">No invoice generated yet.</div>
                                    )}
                                </div>
                            </div>
                        </Card>
                    ))}
                </div>
            )}

            {pagination.pages > 1 && (
                <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                        Page {pagination.page} of {pagination.pages}
                    </span>
                    <div className="flex gap-2">
                        <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                        <Button type="button" variant="outline" disabled={page >= pagination.pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
                    </div>
                </div>
            )}

            <InvoiceBillModal
                open={billModal.open}
                onOpenChange={(open) => setBillModal((p) => ({ ...p, open }))}
                invoice={billModal.invoice}
                pdfPath={billModal.invoice ? `/admin/invoices/${billModal.invoice.id}/pdf` : ""}
            />
        </div>
    );
}
