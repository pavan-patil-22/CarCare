import { useCallback, useEffect, useMemo, useState } from "react";
import {
    CalendarDays,
    CarFront,
    ClipboardCheck,
    Download,
    FileSpreadsheet,
    FileText,
    Printer,
    Receipt,
    RefreshCw,
    Search,
    UserCheck,
    UsersRound,
    Wrench
} from "lucide-react";
import { InvoiceBillModal } from "@/components/InvoiceBillModal";
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading } from "@/components/ui/primitives";
import { formatCurrency, formatDate } from "@/features/admin/constants";
import { api } from "@/lib/api";

const PERIOD_OPTIONS = [
    ["today", "Today"],
    ["date", "Specific Date"],
    ["week", "Week"],
    ["month", "Month"],
    ["all", "All Time"]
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

const todayIsoLocal = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
};

const monthIsoLocal = () => todayIsoLocal().slice(0, 7);

export function AdminReportsPage() {
    const [period, setPeriod] = useState("today");
    const [dateValue, setDateValue] = useState(todayIsoLocal);
    const [monthValue, setMonthValue] = useState(monthIsoLocal);
    const [searchInput, setSearchInput] = useState("");
    const [appliedQuery, setAppliedQuery] = useState("");
    const [appliedFilter, setAppliedFilter] = useState(() => ({
        period: "today",
        date: todayIsoLocal(),
        month: monthIsoLocal(),
        q: ""
    }));
    const [report, setReport] = useState(null);
    const [loading, setLoading] = useState(true);
    const [downloadingPdf, setDownloadingPdf] = useState(false);
    const [downloadingExcel, setDownloadingExcel] = useState(false);
    const [error, setError] = useState("");
    const [billModal, setBillModal] = useState({ open: false, invoice: null });

    const queryString = useMemo(() => {
        const params = new URLSearchParams();
        params.set("period", appliedFilter.period);
        if ((appliedFilter.period === "date" || appliedFilter.period === "week") && appliedFilter.date) {
            params.set("date", appliedFilter.date);
        }
        if (appliedFilter.period === "month" && appliedFilter.month) {
            params.set("month", appliedFilter.month);
        }
        if (appliedFilter.q) {
            params.set("q", appliedFilter.q);
        }
        return params.toString();
    }, [appliedFilter]);

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const data = await api.get(`/admin/reports?${queryString}`);
            setReport(data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [queryString]);

    useEffect(() => {
        void load();
    }, [load]);

    const applyFilters = (nextPeriod = period, nextDate = dateValue, nextMonth = monthValue, nextQ = searchInput.trim()) => {
        setAppliedQuery(nextQ);
        setAppliedFilter({ period: nextPeriod, date: nextDate, month: nextMonth, q: nextQ });
    };

    const onSelectPeriod = (nextPeriod) => {
        setPeriod(nextPeriod);
        applyFilters(nextPeriod, dateValue, monthValue, searchInput.trim());
    };

    const onSubmit = (e) => {
        e.preventDefault();
        applyFilters(period, dateValue, monthValue, searchInput.trim());
    };

    const onReset = () => {
        const today = todayIsoLocal();
        const month = monthIsoLocal();
        setPeriod("today");
        setDateValue(today);
        setMonthValue(month);
        setSearchInput("");
        applyFilters("today", today, month, "");
    };

    const summary = report?.summary;
    const bills = report?.bills || [];
    const cases = report?.cases || [];
    const rangeInfo = report?.range;

    const downloadBlob = async (endpoint, mime, ext, label, setBusy) => {
        setBusy(true);
        setError("");
        try {
            const file = await api.get(`${endpoint}?${queryString}`, {
                responseType: "blob",
                headers: { accept: mime }
            });
            if (!(file instanceof Blob) || !file.size) {
                throw new Error(`CarSarthi did not receive a valid report ${label}. Please try again.`);
            }
            const tag = (appliedFilter.date || appliedFilter.month || appliedFilter.period || "report").replace(/[^a-zA-Z0-9_-]/g, "-");
            const url = URL.createObjectURL(file);
            const link = document.createElement("a");
            link.href = url;
            link.download = `CarSarthi-Report-${tag}.${ext}`;
            link.hidden = true;
            document.body.appendChild(link);
            try {
                link.click();
            } finally {
                link.remove();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const downloadPdf = () => {
        if (downloadingPdf) return;
        return downloadBlob("/admin/reports/pdf", "application/pdf", "pdf", "PDF", setDownloadingPdf);
    };

    const downloadExcel = () => {
        if (downloadingExcel) return;
        return downloadBlob(
            "/admin/reports/excel",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "xlsx",
            "Excel file",
            setDownloadingExcel
        );
    };

    return (
        <div className="grid gap-6">
            <Card className="grid gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h2 className="text-lg font-semibold flex items-center gap-2">
                            <FileText className="size-5 text-primary" /> Operational &amp; Billing Reports
                        </h2>
                        <p className="text-sm text-muted-foreground">
                            Review bills, inspector checks, technician visits, and customer records by day, specific date, week, or month—or download a formatted PDF report.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 print:hidden">
                        <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                            <RefreshCw className="size-4" /> Refresh
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
                            <Printer className="size-4" /> Print Report
                        </Button>
                        <Button type="button" variant="outline" size="sm" aria-busy={downloadingExcel} onClick={() => void downloadExcel()}>
                            <FileSpreadsheet className="size-4" /> Export Excel
                        </Button>
                        <Button type="button" size="sm" aria-busy={downloadingPdf} onClick={() => void downloadPdf()}>
                            <Download className="size-4" /> Download PDF Report
                        </Button>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 print:hidden" role="group" aria-label="Report period">
                    {PERIOD_OPTIONS.map(([val, label]) => (
                        <Button
                            key={val}
                            type="button"
                            size="sm"
                            variant={period === val ? "primary" : "outline"}
                            onClick={() => onSelectPeriod(val)}
                        >
                            {label}
                        </Button>
                    ))}
                </div>

                <form onSubmit={onSubmit} className="grid gap-3 md:grid-cols-[auto_1fr_auto_auto] items-end print:hidden">
                    {(period === "date" || period === "week") && (
                        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                            <span>{period === "week" ? "Any date in week (Mon–Sun)" : "Select Date"}</span>
                            <input
                                type="date"
                                aria-label="Report date"
                                value={dateValue}
                                onChange={(e) => {
                                    setDateValue(e.target.value);
                                    if (e.target.value) applyFilters(period, e.target.value, monthValue, searchInput.trim());
                                }}
                                className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                            />
                        </label>
                    )}

                    {period === "month" && (
                        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                            <span>Select Month</span>
                            <input
                                type="month"
                                aria-label="Report month"
                                value={monthValue}
                                onChange={(e) => {
                                    setMonthValue(e.target.value);
                                    if (e.target.value) applyFilters("month", dateValue, e.target.value, searchInput.trim());
                                }}
                                className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                            />
                        </label>
                    )}

                    <div className="relative md:col-span-1">
                        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            aria-label="Search report records"
                            className="pl-9"
                            placeholder="Search customer, inspector, technician, invoice #, or plate…"
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                        />
                    </div>

                    <Button type="submit" variant="outline">Apply Filter</Button>
                    {(appliedQuery || appliedFilter.period !== "today") && (
                        <Button type="button" variant="ghost" onClick={onReset}>Reset</Button>
                    )}
                </form>

                {rangeInfo && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5 font-medium text-foreground">
                            <CalendarDays className="size-4 text-primary" /> Showing: {rangeInfo.label}
                        </span>
                        <span>
                            {cases.length} service case(s) • {bills.length} generated bill(s)
                            {rangeInfo.q ? ` • Filter: "${rangeInfo.q}"` : ""}
                        </span>
                    </div>
                )}
            </Card>

            <ErrorBanner message={error} onRetry={() => void load()} />

            {loading ? <Loading label="Compiling report data…" /> : report && summary && (
                <>
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <Card className="grid gap-1">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>Service Cases</span>
                                <UsersRound className="size-4 text-primary" />
                            </div>
                            <p className="text-2xl font-bold">{summary.totalCases}</p>
                            <p className="text-xs text-muted-foreground">
                                {summary.completedServices} completed
                            </p>
                        </Card>

                        <Card className="grid gap-1">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>Inspector Checks</span>
                                <ClipboardCheck className="size-4 text-primary" />
                            </div>
                            <p className="text-2xl font-bold">{summary.inspectionsDone}</p>
                            <p className="text-xs text-muted-foreground">Inspections recorded in period</p>
                        </Card>

                        <Card className="grid gap-1">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>Technician Visits</span>
                                <Wrench className="size-4 text-primary" />
                            </div>
                            <p className="text-2xl font-bold">{summary.technicianVisits}</p>
                            <p className="text-xs text-muted-foreground">Assigned or completed jobs</p>
                        </Card>

                        <Card className="grid gap-1">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>Bills &amp; Total Revenue</span>
                                <Receipt className="size-4 text-primary" />
                            </div>
                            <p className="text-2xl font-bold">
                                {formatCurrency(summary.totalRevenue, summary.currency)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                                {summary.billsCount} bill(s) • Pkg {formatCurrency(summary.packageRevenue, summary.currency)} + Parts {formatCurrency(summary.partsRevenue, summary.currency)}
                            </p>
                        </Card>
                    </div>

                    <section className="grid gap-3">
                        <div className="flex items-center justify-between">
                            <h3 className="text-base font-semibold flex items-center gap-2">
                                <Receipt className="size-4 text-primary" /> Section 1 — All Bills in Period ({bills.length})
                            </h3>
                        </div>

                        {bills.length === 0 ? (
                            <EmptyState
                                icon={Receipt}
                                title="No bills generated in this period"
                                description="Select another date, week, or month, or switch to All Time to review historical invoices."
                            />
                        ) : (
                            <Card className="overflow-x-auto p-0">
                                <table className="w-full text-left text-sm">
                                    <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                                        <tr>
                                            <th className="px-4 py-3">Invoice / Booking</th>
                                            <th className="px-4 py-3">Customer</th>
                                            <th className="px-4 py-3">Vehicle</th>
                                            <th className="px-4 py-3">Inspector &amp; Technician</th>
                                            <th className="px-4 py-3 text-right">Breakdown</th>
                                            <th className="px-4 py-3 text-right">Total</th>
                                            <th className="px-4 py-3 text-right print:hidden">Bill</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {bills.map((bill) => (
                                            <tr key={bill.id} className="align-top hover:bg-muted/20">
                                                <td className="px-4 py-3">
                                                    <p className="font-mono text-xs font-semibold text-primary">{bill.invoiceNumber}</p>
                                                    <p className="text-xs text-muted-foreground">{bill.bookingReference}</p>
                                                    <p className="text-[11px] text-muted-foreground">{formatDate(bill.issuedAt)}</p>
                                                </td>
                                                <td className="px-4 py-3 text-xs">
                                                    <p className="font-medium text-foreground">{bill.customerSnapshot?.name || "—"}</p>
                                                    <p className="text-muted-foreground">{bill.customerSnapshot?.phone || "No phone"}</p>
                                                    <p className="text-muted-foreground">{bill.customerSnapshot?.email || ""}</p>
                                                </td>
                                                <td className="px-4 py-3 text-xs">
                                                    <p className="font-medium text-foreground">
                                                        {bill.vehicleSnapshot?.makeName} {bill.vehicleSnapshot?.modelName}
                                                    </p>
                                                    <p className="text-muted-foreground">
                                                        {bill.vehicleSnapshot?.registrationNumber || "No plate"}
                                                        {bill.vehicleSnapshot?.year ? ` • ${bill.vehicleSnapshot.year}` : ""}
                                                    </p>
                                                </td>
                                                <td className="px-4 py-3 text-xs">
                                                    <p>
                                                        <span className="text-muted-foreground">Insp:</span>{" "}
                                                        {bill.inspectorSnapshot?.name
                                                            ? `${bill.inspectorSnapshot.name} (${bill.inspectorSnapshot.employeeId || "—"})`
                                                            : "Unassigned"}
                                                    </p>
                                                    <p>
                                                        <span className="text-muted-foreground">Tech:</span>{" "}
                                                        {bill.technicianSnapshot?.name
                                                            ? `${bill.technicianSnapshot.name} (${bill.technicianSnapshot.employeeId || "—"})`
                                                            : "Unassigned"}
                                                    </p>
                                                </td>
                                                <td className="px-4 py-3 text-right text-xs text-muted-foreground whitespace-nowrap">
                                                    <div>Pkg: {formatCurrency(bill.packageAmount, bill.currency)}</div>
                                                    <div>Labor: {formatCurrency(bill.laborAmount, bill.currency)}</div>
                                                    <div>Parts: {formatCurrency(bill.partsAmount, bill.currency)}</div>
                                                </td>
                                                <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">
                                                    {formatCurrency(bill.totalAmount, bill.currency)}
                                                </td>
                                                <td className="px-4 py-3 text-right print:hidden">
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={() => setBillModal({ open: true, invoice: bill })}
                                                    >
                                                        View Bill
                                                    </Button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </Card>
                        )}
                    </section>

                    <section className="grid gap-3">
                        <h3 className="text-base font-semibold flex items-center gap-2">
                            <ClipboardCheck className="size-4 text-primary" /> Section 2 — Inspector Checks, Technician Visits &amp; Participant Data ({cases.length})
                        </h3>

                        {cases.length === 0 ? (
                            <EmptyState
                                icon={FileText}
                                title="No service cases found for this filter"
                                description="Try widening the report filter to Week, Month, or All Time."
                            />
                        ) : (
                            <div className="grid gap-4">
                                {cases.map((item) => (
                                    <Card key={item.id} className="grid gap-4">
                                        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                                            <div className="flex items-start gap-3">
                                                {item.vehicle?.imageUrl ? (
                                                    <img
                                                        src={item.vehicle.imageUrl}
                                                        alt={`${item.vehicle.makeName || ""} ${item.vehicle.modelName || "Vehicle"}`}
                                                        className="h-14 w-20 rounded-md border border-border object-cover"
                                                    />
                                                ) : (
                                                    <div className="flex h-14 w-20 items-center justify-center rounded-md border border-border bg-muted/40">
                                                        <CarFront className="size-6 text-muted-foreground" />
                                                    </div>
                                                )}
                                                <div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-mono text-xs font-semibold text-primary">
                                                            {item.bookingReference}
                                                        </span>
                                                        <Badge variant={STATUS_BADGE[item.status] || "neutral"}>
                                                            {item.status.replace(/_/g, " ")}
                                                        </Badge>
                                                    </div>
                                                    <p className="mt-1 font-semibold">
                                                        {item.vehicle?.makeName} {item.vehicle?.modelName}{" "}
                                                        <span className="text-sm font-normal text-muted-foreground">
                                                            ({item.vehicle?.registrationNumber || "No plate"})
                                                        </span>
                                                    </p>
                                                    <p className="text-xs text-muted-foreground">
                                                        Package: {item.package?.name} ({formatCurrency(item.package?.basePrice ?? item.package?.price ?? 0, item.package?.currency)}) • Scheduled {item.scheduledDate} ({item.timeSlot})
                                                    </p>
                                                    {item.location?.formattedAddress && (
                                                        <p className="text-xs text-muted-foreground">
                                                            Location: {item.location.formattedAddress}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                            {item.invoice && (
                                                <div className="text-right">
                                                    <p className="font-mono text-xs font-semibold text-primary">
                                                        {item.invoice.invoiceNumber}
                                                    </p>
                                                    <p className="text-sm font-bold">
                                                        {formatCurrency(item.invoice.totalAmount, item.invoice.currency)}
                                                    </p>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        className="mt-1 print:hidden"
                                                        onClick={() => setBillModal({ open: true, invoice: item.invoice })}
                                                    >
                                                        View Bill
                                                    </Button>
                                                </div>
                                            )}
                                        </div>

                                        <div className="grid gap-4 lg:grid-cols-3">
                                            <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs grid gap-1.5 content-start">
                                                <p className="font-semibold flex items-center gap-1.5 text-foreground">
                                                    <UsersRound className="size-4 text-primary" /> Customer Data
                                                </p>
                                                {item.customer ? (
                                                    <>
                                                        <p><span className="text-muted-foreground">Name:</span> {item.customer.name}</p>
                                                        <p><span className="text-muted-foreground">Email:</span> {item.customer.email}</p>
                                                        <p><span className="text-muted-foreground">Phone:</span> {item.customer.phone || "Not set"}</p>
                                                        <p><span className="text-muted-foreground">Account:</span> {item.customer.status}</p>
                                                        <p>
                                                            <span className="text-muted-foreground">Vehicle:</span>{" "}
                                                            {[item.vehicle?.year, item.vehicle?.color, item.vehicle?.ownershipType].filter(Boolean).join(" • ")}
                                                        </p>
                                                        {item.customerNotes && (
                                                            <p className="mt-1 rounded bg-background p-2 text-muted-foreground">
                                                                Note: {item.customerNotes}
                                                            </p>
                                                        )}
                                                    </>
                                                ) : (
                                                    <p className="text-muted-foreground">Customer record unavailable</p>
                                                )}
                                            </div>

                                            <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs grid gap-1.5 content-start">
                                                <p className="font-semibold flex items-center gap-1.5 text-foreground">
                                                    <UserCheck className="size-4 text-primary" /> Inspector Check &amp; Data
                                                </p>
                                                {item.assignedInspector ? (
                                                    <>
                                                        <p>
                                                            <span className="text-muted-foreground">Inspector:</span>{" "}
                                                            {item.assignedInspector.name} ({item.assignedInspector.employeeId || "No ID"})
                                                        </p>
                                                        <p><span className="text-muted-foreground">Phone:</span> {item.assignedInspector.phone || "Not set"}</p>
                                                        <p><span className="text-muted-foreground">Email:</span> {item.assignedInspector.email}</p>
                                                        <p>
                                                            <span className="text-muted-foreground">Experience:</span>{" "}
                                                            {item.assignedInspector.yearsOfExperience} yrs
                                                            {item.assignedInspector.distanceKm != null ? ` • ${item.assignedInspector.distanceKm} km away` : ""}
                                                        </p>
                                                        {item.assignedInspector.skills?.length > 0 && (
                                                            <p><span className="text-muted-foreground">Skills:</span> {item.assignedInspector.skills.join(", ")}</p>
                                                        )}
                                                    </>
                                                ) : (
                                                    <p className="text-muted-foreground">No inspector assigned yet</p>
                                                )}

                                                {item.inspectionReport ? (
                                                    <div className="mt-1 rounded bg-background p-2 grid gap-1">
                                                        <p className="font-medium text-foreground">
                                                            Findings ({item.inspectionReport.requiresParts ? "Parts Required" : "No Parts Required"})
                                                        </p>
                                                        <p className="text-muted-foreground">{item.inspectionReport.findings}</p>
                                                        {item.inspectionReport.requiredParts?.length > 0 && (
                                                            <ul className="list-disc pl-4 text-muted-foreground">
                                                                {item.inspectionReport.requiredParts.map((part, idx) => {
                                                                    const unitPrice = Number(part.estimatedUnitCost ?? part.unitCost ?? 0);
                                                                    return (
                                                                        <li key={idx}>
                                                                            {part.name} × {part.quantity} — {formatCurrency(unitPrice * Number(part.quantity || 1), item.package?.currency)}
                                                                        </li>
                                                                    );
                                                                })}
                                                            </ul>
                                                        )}
                                                        <p className="text-[11px] text-muted-foreground">
                                                            Estimated total: {formatCurrency(item.inspectionReport.estimatedTotalCost ?? item.inspectionReport.estimatedTotal ?? 0, item.package?.currency)} • Customer decision: {item.quotationDecision?.decision || "pending"}
                                                        </p>
                                                    </div>
                                                ) : (
                                                    <p className="text-muted-foreground italic">Inspection report pending</p>
                                                )}
                                            </div>

                                            <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs grid gap-1.5 content-start">
                                                <p className="font-semibold flex items-center gap-1.5 text-foreground">
                                                    <Wrench className="size-4 text-primary" /> Technician Visit &amp; Data
                                                </p>
                                                {item.assignedTechnician ? (
                                                    <>
                                                        <p>
                                                            <span className="text-muted-foreground">Technician:</span>{" "}
                                                            {item.assignedTechnician.name} ({item.assignedTechnician.employeeId || "No ID"})
                                                        </p>
                                                        <p><span className="text-muted-foreground">Phone:</span> {item.assignedTechnician.phone || "Not set"}</p>
                                                        <p><span className="text-muted-foreground">Email:</span> {item.assignedTechnician.email}</p>
                                                        <p>
                                                            <span className="text-muted-foreground">Experience:</span>{" "}
                                                            {item.assignedTechnician.yearsOfExperience} yrs
                                                            {item.assignedTechnician.distanceKm != null ? ` • ${item.assignedTechnician.distanceKm} km away` : ""}
                                                        </p>
                                                        {item.assignedTechnician.skills?.length > 0 && (
                                                            <p><span className="text-muted-foreground">Skills:</span> {item.assignedTechnician.skills.join(", ")}</p>
                                                        )}
                                                        {item.assignedTechnician.assignedAt && (
                                                            <p><span className="text-muted-foreground">Visit assigned:</span> {formatDate(item.assignedTechnician.assignedAt)}</p>
                                                        )}
                                                        {item.completedAt && (
                                                            <p><span className="text-muted-foreground">Completed:</span> {formatDate(item.completedAt)}</p>
                                                        )}
                                                        {item.serviceNotes && (
                                                            <p className="mt-1 rounded bg-background p-2 text-muted-foreground">
                                                                Visit notes: {item.serviceNotes}
                                                            </p>
                                                        )}
                                                    </>
                                                ) : (
                                                    <p className="text-muted-foreground">No technician assigned yet</p>
                                                )}
                                            </div>
                                        </div>
                                    </Card>
                                ))}
                            </div>
                        )}
                    </section>
                </>
            )}

            <InvoiceBillModal
                open={billModal.open}
                onOpenChange={(open) => setBillModal((prev) => ({ ...prev, open }))}
                invoice={billModal.invoice}
                pdfPath={billModal.invoice ? `/admin/invoices/${billModal.invoice.id}/pdf` : undefined}
            />
        </div>
    );
}
