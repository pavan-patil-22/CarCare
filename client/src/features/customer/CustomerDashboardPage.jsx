import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    AlertCircle, ArrowRight, CalendarDays, CarFront, CheckCircle2, ClipboardList, FileText, KeyRound, Receipt, RefreshCw, Wrench
} from "lucide-react";
import { BarChartCard, DonutChartCard } from "@/components/DashboardCharts";
import { InvoiceBillModal } from "@/components/InvoiceBillModal";
import { Badge, Button, Card, EmptyState, ErrorBanner, Loading } from "@/components/ui/primitives";
import { formatCurrency, formatDate } from "@/features/admin/constants";
import { useAuth } from "@/features/auth/AuthProvider";
import { DashboardShortcut } from "@/features/dashboard/DashboardShortcut";
import { useDashboardCountRefresh } from "@/features/dashboard/useDashboardAlerts";
import { api } from "@/lib/api";
import { formatInspectionDate, formatInspectionWindow } from "./bookingSchedule";

function MetricTile({ title, value, subtitle, icon: Icon, to, linkLabel = "View" }) {
    return (
        <Card className="flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="text-sm font-medium text-muted-foreground">{title}</p>
                    <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
                </div>
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#eef4fd] text-primary">
                    <Icon size={20} aria-hidden="true" />
                </span>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                <span>{subtitle}</span>
                {to && (
                    <Link to={to} className="text-link inline-flex items-center gap-1 whitespace-nowrap">
                        {linkLabel} <ArrowRight size={13} />
                    </Link>
                )}
            </div>
        </Card>
    );
}

export function CustomerDashboardPage() {
    const { user } = useAuth();
    const [bookings, setBookings] = useState([]);
    const [vehicles, setVehicles] = useState([]);
    const [invoices, setInvoices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [billModal, setBillModal] = useState({ open: false, invoice: null });

    const load = useCallback(async (silent = false, signal) => {
        if (!silent) {
            setLoading(true);
            setError("");
        }
        try {
            const [bRes, vRes, iRes] = await Promise.all([
                api.get("/customer/bookings", signal),
                api.get("/customer/vehicles", signal),
                api.get("/customer/invoices", signal)
            ]);
            if (signal?.aborted) return;
            setBookings(bRes.items || []);
            setVehicles(vRes.items || []);
            setInvoices(iRes.items || []);
        } catch (err) {
            if (!silent && !signal?.aborted) setError(err.message);
        } finally {
            if (!silent && !signal?.aborted) setLoading(false);
        }
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        void load(false, controller.signal);
        return () => controller.abort();
    }, [load]);
    useDashboardCountRefresh(load);

    const showCounts = !loading && !error;
    const inspectionCount = bookings.filter((booking) => booking.inspectionCompletedAt).length;
    const quotationCount = bookings.filter((booking) => booking.status === "awaiting_customer_approval"
        || ["approved", "rejected"].includes(booking.quotationDecision?.decision)).length;
    const awaitingApproval = bookings.filter((b) => b.status === "awaiting_customer_approval");
    const activeInspection = bookings.filter((b) => ["inspector_offered", "inspector_assigned", "no_inspector_available"].includes(b.status));
    const activeTech = bookings.filter((b) => ["technician_offered", "technician_assigned", "no_technician_available"].includes(b.status));
    const completed = bookings.filter((b) => b.status === "completed");
    const closedOther = bookings.filter((b) => ["cancelled", "quotation_rejected"].includes(b.status));
    const totalSpend = invoices.reduce((sum, inv) => sum + Number(inv.totalAmount || 0), 0);
    const currency = invoices[0]?.currency || bookings[0]?.packageSnapshot?.currency || "INR";

    const activeOtpBookings = bookings.filter((b) => b.inspectionOtp || b.serviceOtp);
    const primaryVehicle = vehicles.find((v) => v.isPrimary) || vehicles[0] || null;

    const statusSegments = [
        { label: "Inspector Stage", value: activeInspection.length, color: "#2157ad" },
        { label: "Approval Needed", value: awaitingApproval.length, color: "#d97706" },
        { label: "Technician Stage", value: activeTech.length, color: "#0ea5e9" },
        { label: "Completed", value: completed.length, color: "#176439" },
        { label: "Closed / Declined", value: closedOther.length, color: "#64748b" }
    ];

    const recentInvoiceBars = invoices.slice(0, 6).reverse().map((inv) => ({
        label: inv.invoiceNumber.replace("CC-INV-", "#"),
        value: Number(inv.totalAmount || 0),
        color: "#2157ad",
        hint: `${inv.invoiceNumber}: ${formatCurrency(inv.totalAmount, inv.currency)}`
    }));

    return (
        <div className="grid gap-6">
            {/* Hero Welcome Bar */}
            <Card className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h2 className="text-xl font-semibold">Welcome, {user.name}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Track your bookings, share verification OTPs, approve inspection quotations, and review your vehicles and PDF bills.
                    </p>
                </div>
                <div role="group" aria-label="Dashboard shortcuts" className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => void load()}><RefreshCw size={15} /> Refresh</Button>
                    <DashboardShortcut to="/customer/my-vehicles" count={showCounts ? vehicles.length : null}>Manage Vehicles</DashboardShortcut>
                    <DashboardShortcut to="/customer/my-bookings" count={showCounts ? bookings.length : null}>View Bookings</DashboardShortcut>
                    <DashboardShortcut to="/customer/inspection-reports" count={showCounts ? inspectionCount : null}>Inspection Reports</DashboardShortcut>
                    <DashboardShortcut to="/customer/quotations" count={showCounts ? quotationCount : null}>Quotations</DashboardShortcut>
                    <DashboardShortcut to="/customer/invoices" count={showCounts ? invoices.length : null}>Invoices</DashboardShortcut>
                    <Button asChild><Link to="/customer/book-service">Request Service</Link></Button>
                </div>
            </Card>

            <ErrorBanner message={error} onRetry={() => void load()} />

            {loading ? (
                <Loading label="Loading your garage & booking dashboard…" />
            ) : (
                <>
                    {/* KPI Tiles */}
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <MetricTile
                            title="Total Bookings"
                            value={bookings.length}
                            subtitle={`${completed.length} completed · ${activeInspection.length + activeTech.length} active`}
                            icon={ClipboardList}
                            to="/customer/my-bookings"
                            linkLabel="View all"
                        />
                        <MetricTile
                            title="Approval Needed"
                            value={awaitingApproval.length}
                            subtitle={awaitingApproval.length > 0 ? "Review inspection quote" : "No pending quotations"}
                            icon={AlertCircle}
                            to="/customer/quotations"
                            linkLabel="Review"
                        />
                        <MetricTile
                            title="Saved Vehicles"
                            value={vehicles.length}
                            subtitle={primaryVehicle ? `Primary: ${primaryVehicle.makeName} ${primaryVehicle.modelName}` : "Add your first vehicle"}
                            icon={CarFront}
                            to="/customer/book-service"
                            linkLabel="Vehicles & Book"
                        />
                        <MetricTile
                            title="Total Billed"
                            value={formatCurrency(totalSpend, currency)}
                            subtitle={`${invoices.length} invoice(s) generated`}
                            icon={Receipt}
                            to="/customer/invoices"
                            linkLabel="Bills"
                        />
                    </div>

                    {/* Urgent Action Alerts: Approvals & Active OTPs */}
                    {(awaitingApproval.length > 0 || activeOtpBookings.length > 0) && (
                        <div className="grid gap-4 lg:grid-cols-2">
                            {awaitingApproval.map((b) => (
                                <Card key={`app-${b.id}`} className="flex flex-wrap items-center justify-between gap-3 border-[#f0d59b] bg-[#fffaf0]">
                                    <div className="grid gap-1 text-sm">
                                        <div className="flex items-center gap-2 font-semibold text-[#855800]">
                                            <AlertCircle size={16} /> Quotation Approval Required · {b.bookingReference}
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            {b.vehicleSnapshot.makeName} {b.vehicleSnapshot.modelName} · Est. Total{" "}
                                            <strong className="text-foreground">
                                                {b.quote ? formatCurrency(b.quote.totalAmount, b.quote.currency) : "Pending"}
                                            </strong>
                                        </p>
                                    </div>
                                    <Button asChild className="min-h-9 px-3 text-xs">
                                        <Link to="/customer/my-bookings">Review &amp; Approve</Link>
                                    </Button>
                                </Card>
                            ))}

                            {activeOtpBookings.map((b) => {
                                const code = b.inspectionOtp || b.serviceOtp;
                                const isTech = Boolean(b.serviceOtp);
                                return (
                                    <Card key={`otp-${b.id}`} className="flex flex-wrap items-center justify-between gap-3 border-[#bed6fa] bg-[#eef4fd]">
                                        <div className="flex items-center gap-2.5 text-sm">
                                            <KeyRound size={18} className="shrink-0 text-primary" aria-hidden="true" />
                                            <div>
                                                <div className="font-semibold">
                                                    {isTech ? "Technician Completion OTP" : "Inspector Verification OTP"} · {b.bookingReference}
                                                </div>
                                                <div className="text-xs text-muted-foreground">
                                                    {b.vehicleSnapshot.makeName} {b.vehicleSnapshot.modelName}
                                                </div>
                                            </div>
                                        </div>
                                        <span className="rounded-lg border border-[#bed6fa] bg-white px-3 py-1 font-mono text-lg font-bold tracking-[0.2em] text-primary">
                                            {code}
                                        </span>
                                    </Card>
                                );
                            })}
                        </div>
                    )}

                    {/* Analytics Charts */}
                    <div className="grid gap-6 lg:grid-cols-2">
                        <DonutChartCard
                            title="Booking Pipeline Breakdown"
                            subtitle="Live distribution across inspection, approval, technician, and completion stages."
                            totalLabel="Bookings"
                            segments={statusSegments}
                        />
                        <BarChartCard
                            title="Recent Invoice Totals"
                            subtitle="Itemized bill totals across your completed CarSarthi services."
                            bars={recentInvoiceBars}
                            emptyText="Invoice cost bars appear here after your first completed service."
                            valueFormatter={(v) => formatCurrency(v, currency)}
                        />
                    </div>

                    {/* Recent Bookings & Recent Invoices */}
                    <div className="grid gap-6 lg:grid-cols-2">
                        <Card className="grid content-start gap-4">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 font-semibold">
                                    <CalendarDays size={18} className="text-primary" aria-hidden="true" /> Recent Bookings
                                </div>
                                <Link to="/customer/my-bookings" className="text-link text-xs">View all</Link>
                            </div>
                            {bookings.length === 0 ? (
                                <EmptyState
                                    icon={ClipboardList}
                                    title="No bookings yet"
                                    description="Book your first doorstep inspection and maintenance check."
                                    action={<Button asChild><Link to="/customer/book-service">Book a Service</Link></Button>}
                                />
                            ) : (
                                <ul className="divide-y divide-border text-sm">
                                    {bookings.slice(0, 5).map((b) => (
                                        <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                                            <div>
                                                <div className="font-semibold">
                                                    <span className="mr-1.5 font-mono text-xs text-primary">{b.bookingReference}</span>
                                                    {b.packageSnapshot.name}
                                                </div>
                                                <div className="text-xs text-muted-foreground">
                                                    {b.vehicleSnapshot.makeName} {b.vehicleSnapshot.modelName} · {formatInspectionDate(b.scheduledDate)} · {formatInspectionWindow(b.timeSlot)}
                                                </div>
                                            </div>
                                            <Badge variant={
                                                b.status === "completed" ? "success"
                                                    : b.status === "awaiting_customer_approval" ? "warning"
                                                        : ["cancelled", "quotation_rejected"].includes(b.status) ? "neutral" : "info"
                                            }>
                                                {b.status.replaceAll("_", " ")}
                                            </Badge>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Card>

                        <Card className="grid content-start gap-4">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 font-semibold">
                                    <Wrench size={18} className="text-primary" aria-hidden="true" /> Recent Service Bills
                                </div>
                                <Link to="/customer/invoices" className="text-link text-xs">All invoices</Link>
                            </div>
                            {invoices.length === 0 ? (
                                <EmptyState
                                    icon={Receipt}
                                    title="No invoices generated yet"
                                    description="Completed services automatically generate an itemized bill and emailed PDF."
                                />
                            ) : (
                                <ul className="divide-y divide-border text-sm">
                                    {invoices.slice(0, 5).map((inv) => (
                                        <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                                            <div>
                                                <div className="flex items-center gap-2 font-semibold">
                                                    <span className="font-mono text-xs text-primary">{inv.invoiceNumber}</span>
                                                    <span>{formatCurrency(inv.totalAmount, inv.currency)}</span>
                                                </div>
                                                <div className="text-xs text-muted-foreground">
                                                    {inv.vehicleSnapshot?.makeName} {inv.vehicleSnapshot?.modelName} · Issued {formatDate(inv.issuedAt)}
                                                </div>
                                            </div>
                                            <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs"
                                                onClick={() => setBillModal({ open: true, invoice: inv })}>
                                                <FileText size={13} /> View Bill
                                            </Button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Card>
                    </div>
                </>
            )}

            <InvoiceBillModal
                open={billModal.open}
                onOpenChange={(open) => setBillModal((p) => ({ ...p, open }))}
                invoice={billModal.invoice}
                pdfPath={billModal.invoice ? `/customer/invoices/${billModal.invoice.id}/pdf` : ""}
            />
        </div>
    );
}
