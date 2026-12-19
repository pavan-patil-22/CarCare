import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    Activity, ArrowRight, ClipboardCheck, Clock, Lock, Package, ShieldAlert, UsersRound, Wrench
} from "lucide-react";
import { DashboardFilterBar } from "@/components/DashboardFilterBar";
import { Badge, Button, Card, EmptyState, ErrorBanner, Loading } from "@/components/ui/primitives";
import { useAuth } from "@/features/auth/AuthProvider";
import { DashboardShortcut } from "@/features/dashboard/DashboardShortcut";
import { useDashboardCountRefresh } from "@/features/dashboard/useDashboardAlerts";
import { api } from "@/lib/api";
import { getIndiaTodayIso, getPeriodDateBounds } from "@/lib/dashboardFilter";
import { AVAILABILITY_BADGE, formatCurrency, formatDate } from "./constants";

function MetricCard({ title, value, subtitle, icon: Icon, to }) {
    return (
        <Card className="metric-panel flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="text-sm font-medium text-muted-foreground">{title}</p>
                    <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
                </div>
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-gold-soft text-primary">
                    <Icon size={20} aria-hidden="true" />
                </span>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                <span>{subtitle}</span>
                {to && <Link to={to} className="text-link inline-flex items-center gap-1 whitespace-nowrap">Manage <ArrowRight size={13} /></Link>}
            </div>
        </Card>
    );
}

export function AdminOverviewPage() {
    const { user } = useAuth();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const todayIso = getIndiaTodayIso();
    const [filters, setFilters] = useState({
        period: "all",
        date: todayIso,
        month: todayIso.slice(0, 7),
        q: "",
        availability: ""
    });

    const load = useCallback(async (silent = false, signal) => {
        if (!silent) {
            setLoading(true);
            setError("");
        }
        try {
            const params = {
                period: filters.period,
                ...(filters.period === "date" || filters.period === "week" ? { date: filters.date } : {}),
                ...(filters.period === "month" ? { month: filters.month } : {})
            };
            const response = await api.get("/admin/dashboard", { params, signal });
            if (!signal?.aborted) setData(response);
        } catch (err) {
            if (!silent && !signal?.aborted) setError(err.message);
        } finally {
            if (!silent && !signal?.aborted) setLoading(false);
        }
    }, [filters.date, filters.month, filters.period]);

    useEffect(() => {
        const controller = new AbortController();
        void load(false, controller.signal);
        return () => controller.abort();
    }, [load]);
    useDashboardCountRefresh(load);

    const metrics = data?.metrics;
    const packages = metrics?.catalog;
    const bounds = getPeriodDateBounds(filters);
    const periodLabel = data?.filter?.label || bounds.label;
    const q = filters.q.trim().toLowerCase();
    const hasActiveFilters = Boolean(filters.period !== "all" || filters.q || filters.availability);

    const filteredInspectors = (data?.inspectorPerformance || []).filter((insp) => {
        if (filters.availability && insp.availabilityStatus !== filters.availability) return false;
        if (q && ![insp.name, insp.employeeId, insp.email].some((v) => String(v || "").toLowerCase().includes(q))) {
            return false;
        }
        return true;
    });

    const filteredActivity = (data?.recentActivity || []).filter((item) => {
        if (!q) return true;
        return [item.summary, item.actorName, item.event].some((v) => String(v || "").toLowerCase().includes(q));
    });

    return (
        <div className="grid gap-6">
            <Card className="welcome-panel flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h2 className="text-xl font-semibold">Welcome, {user.name}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Manage CarSarthi customers, inspectors, technicians, service packages, and administrator security from one workspace.
                    </p>
                </div>
                <div role="group" aria-label="Dashboard shortcuts" className="flex flex-wrap gap-2">
                    <DashboardShortcut to="/admin/assignments" count={metrics?.bookings?.active} unit="active">Assignments</DashboardShortcut>
                    <DashboardShortcut to="/admin/enquiries" count={metrics?.enquiries?.total}>Guest Enquiries</DashboardShortcut>
                    <DashboardShortcut to="/admin/service-requests" count={metrics?.bookings?.total}>Service History</DashboardShortcut>
                    <DashboardShortcut to="/admin/invoices" count={metrics?.invoices?.total}>Invoices</DashboardShortcut>
                    <DashboardShortcut to="/admin/reports" count={metrics?.bookings?.total} unit="cases">Operational Reports</DashboardShortcut>
                    <DashboardShortcut to="/admin/service-packages" count={packages && packages.activePackages + packages.inactivePackages}>Service Packages</DashboardShortcut>
                    <DashboardShortcut to="/admin/parts" count={metrics?.partsCatalog?.items}>Parts &amp; Prices</DashboardShortcut>
                    <DashboardShortcut to="/admin/vehicles" count={metrics?.vehicleCatalog?.totalModels}>Car Catalog</DashboardShortcut>
                    <DashboardShortcut to="/admin/customers" count={metrics?.customers?.total}>Customers</DashboardShortcut>
                    <DashboardShortcut to="/admin/inspectors" count={metrics?.inspectors?.total}>Inspectors</DashboardShortcut>
                    <DashboardShortcut to="/admin/technicians" count={metrics?.technicians?.total}>Technicians</DashboardShortcut>
                    <Button asChild><Link to="/admin/settings">Security & MFA</Link></Button>
                </div>
            </Card>

            <ErrorBanner message={error} onRetry={() => void load()} />

            <DashboardFilterBar
                period={filters.period}
                date={filters.date}
                month={filters.month}
                q={filters.q}
                periodLabel={periodLabel}
                hasActiveFilters={hasActiveFilters}
                searchPlaceholder="Search inspector name, ID, email, or activity…"
                searchAriaLabel="Search admin dashboard"
                onPeriodChange={(period) => setFilters((p) => ({ ...p, period }))}
                onDateChange={(date) => setFilters((p) => ({ ...p, date }))}
                onMonthChange={(month) => setFilters((p) => ({ ...p, month }))}
                onQueryChange={(qVal) => setFilters((p) => ({ ...p, q: qVal }))}
                onReset={() => setFilters({ period: "all", date: todayIso, month: todayIso.slice(0, 7), q: "", availability: "" })}
                selects={[
                    {
                        id: "admin-dash-avail",
                        ariaLabel: "Filter inspectors by availability",
                        value: filters.availability,
                        onChange: (availability) => setFilters((p) => ({ ...p, availability })),
                        options: [
                            ["", "All inspector availability"],
                            ["available", "Available"],
                            ["busy", "Busy"],
                            ["offline", "Offline"],
                            ["on_leave", "On leave"]
                        ]
                    }
                ]}
            />

            {loading ? <Loading summary label="Loading administrative metrics…" /> : data && (
                <>
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <MetricCard
                            title="Customers"
                            value={data.metrics.customers.total}
                            subtitle={`${data.metrics.customers.active} active · ${data.metrics.customers.suspended} suspended`}
                            icon={UsersRound}
                            to="/admin/customers"
                        />
                        <MetricCard
                            title="Inspectors"
                            value={data.metrics.inspectors.total}
                            subtitle={`${data.metrics.inspectors.active} active · ${data.metrics.inspectors.available} available`}
                            icon={ClipboardCheck}
                            to="/admin/inspectors"
                        />
                        <MetricCard
                            title="Technicians"
                            value={data.metrics.technicians.total}
                            subtitle={`${data.metrics.technicians.active} active · ${data.metrics.technicians.available} available`}
                            icon={Wrench}
                            to="/admin/technicians"
                        />
                        <MetricCard
                            title="Service Packages"
                            value={data.metrics.catalog.activePackages}
                            subtitle={`${data.metrics.catalog.inactivePackages} inactive · ${data.metrics.catalog.totalCategories} categories`}
                            icon={Package}
                            to="/admin/service-packages"
                        />
                    </div>

                    {data.metrics.bookings && (
                        <Card className="flex flex-wrap items-center justify-between gap-4">
                            <div>
                                <h3 className="text-base font-semibold">Service Bookings &amp; Billing History</h3>
                                <p className="text-sm text-muted-foreground">
                                    <strong>{data.metrics.bookings.total}</strong> total service request(s) ·{" "}
                                    <strong>{data.metrics.bookings.completed ?? 0}</strong> completed ·{" "}
                                    <strong>{data.metrics.invoices?.total ?? 0}</strong> generated PDF invoice(s)
                                    {data.metrics.invoices?.totalRevenue !== undefined && (
                                        <> · Revenue: <strong>{formatCurrency(data.metrics.invoices.totalRevenue, "INR")}</strong></>
                                    )}
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Button asChild variant="outline"><Link to="/admin/assignments">Manage Assignments</Link></Button>
                                <Button asChild variant="outline"><Link to="/admin/service-requests">Search Service History</Link></Button>
                                <Button asChild variant="outline"><Link to="/admin/invoices">View All Invoices</Link></Button>
                            </div>
                        </Card>
                    )}

                    {data.metrics.enquiries && (
                        <Card className="flex flex-wrap items-center justify-between gap-4">
                            <div>
                                <h3 className="text-base font-semibold">Guest Enquiries Inbox</h3>
                                <p className="text-sm text-muted-foreground">
                                    <strong>{data.metrics.enquiries.total}</strong> total enquiry(ies) ·{" "}
                                    <strong>{data.metrics.enquiries.pending}</strong> awaiting reply
                                </p>
                            </div>
                            <Button asChild variant={data.metrics.enquiries.pending > 0 ? "primary" : "outline"}>
                                <Link to="/admin/enquiries">Open Enquiries</Link>
                            </Button>
                        </Card>
                    )}

                    {data.metrics.vehicleCatalog && (
                        <Card className="flex flex-wrap items-center justify-between gap-4">
                            <div>
                                <h3 className="text-base font-semibold">Car Catalog &amp; Guest Requests</h3>
                                <p className="text-sm text-muted-foreground">
                                    {data.metrics.vehicleCatalog.totalMakes} car company(ies) · {data.metrics.vehicleCatalog.totalModels} car model(s) ·{" "}
                                    <strong>{data.metrics.vehicleCatalog.pendingCarRequests}</strong> pending new car request(s)
                                </p>
                            </div>
                            <Button asChild variant={data.metrics.vehicleCatalog.pendingCarRequests > 0 ? "primary" : "outline"}>
                                <Link to="/admin/vehicles">Review Car Catalog</Link>
                            </Button>
                        </Card>
                    )}

                    <Card className="grid gap-4" aria-labelledby="inspector-perf-heading">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <div className="flex items-center gap-2">
                                    <ClipboardCheck size={18} className="text-primary" aria-hidden="true" />
                                    <h3 id="inspector-perf-heading" className="text-base font-semibold">Inspector Performance</h3>
                                </div>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                    Number of inspection bookings accepted and rejected by each inspector.
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {filteredInspectors.length > 0 && (
                                    <>
                                        <Badge variant="success">
                                            Total Accepted: {filteredInspectors.reduce((sum, item) => sum + item.acceptedCount, 0)}
                                        </Badge>
                                        <Badge variant="danger">
                                            Total Rejected: {filteredInspectors.reduce((sum, item) => sum + item.rejectedCount, 0)}
                                        </Badge>
                                    </>
                                )}
                                <Button asChild variant="outline" className="min-h-9 px-3 text-xs">
                                    <Link to="/admin/inspectors">Manage Inspectors</Link>
                                </Button>
                            </div>
                        </div>

                        {filteredInspectors.length === 0 ? (
                            <EmptyState
                                title={(data.inspectorPerformance || []).length === 0 ? "No inspectors registered yet" : "No inspectors match these filters"}
                                description={(data.inspectorPerformance || []).length === 0
                                    ? "Invite inspectors to track their accepted and rejected booking counts."
                                    : "Try adjusting your search or availability filter."}
                            />
                        ) : (
                            <div className="overflow-x-auto rounded-lg border border-border">
                                <table className="w-full text-left text-sm">
                                    <thead className="border-b border-border bg-muted/60 text-xs uppercase text-muted-foreground">
                                        <tr>
                                            <th className="px-4 py-2.5">Inspector</th>
                                            <th className="px-4 py-2.5 text-center">Accepted Bookings</th>
                                            <th className="px-4 py-2.5 text-center">Rejected Bookings</th>
                                            <th className="px-4 py-2.5 text-center">Completed Reports</th>
                                            <th className="px-4 py-2.5 text-right">Availability</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {filteredInspectors.map((insp) => {
                                            const [availVar, availLabel] = AVAILABILITY_BADGE[insp.availabilityStatus] || ["neutral", insp.availabilityStatus];
                                            const decided = insp.acceptedCount + insp.rejectedCount;
                                            const acceptRate = decided > 0 ? Math.round((insp.acceptedCount / decided) * 100) : null;
                                            return (
                                                <tr key={insp.id} data-inspector-id={insp.employeeId || insp.id} className="hover:bg-muted/30">
                                                    <td className="px-4 py-3">
                                                        <div className="flex flex-wrap items-center gap-2 font-semibold">
                                                            <span>{insp.name}</span>
                                                            {insp.employeeId && <Badge variant="info">{insp.employeeId}</Badge>}
                                                        </div>
                                                        <div className="text-xs text-muted-foreground">{insp.email}</div>
                                                    </td>
                                                    <td className="px-4 py-3 text-center">
                                                        <div className="inline-flex flex-col items-center gap-0.5">
                                                            <Badge variant="success" className="tabular-nums text-xs">
                                                                {insp.acceptedCount} accepted
                                                            </Badge>
                                                            {acceptRate !== null && (
                                                                <span className="text-[11px] text-muted-foreground tabular-nums">{acceptRate}% acceptance</span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3 text-center">
                                                        <Badge variant={insp.rejectedCount > 0 ? "danger" : "neutral"} className="tabular-nums text-xs">
                                                            {insp.rejectedCount} rejected
                                                        </Badge>
                                                    </td>
                                                    <td className="px-4 py-3 text-center font-semibold tabular-nums">
                                                        {insp.completedCount}
                                                    </td>
                                                    <td className="px-4 py-3 text-right">
                                                        <Badge variant={availVar}>{availLabel}</Badge>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </Card>

                    <div className="grid gap-6 lg:grid-cols-2">
                        <Card className="grid content-start gap-4">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <Clock size={18} className="text-primary" aria-hidden="true" />
                                    <h3 className="text-base font-semibold">Pending Staff Invitations</h3>
                                </div>
                                <Badge variant={data.metrics.pendingInvitationsCount > 0 ? "info" : "neutral"}>
                                    {data.metrics.pendingInvitationsCount}
                                </Badge>
                            </div>
                            {data.pendingInvitations.length === 0 ? (
                                <EmptyState title="No pending invitations" description="All invited inspectors and technicians have onboarded or no invitations are outstanding." />
                            ) : (
                                <ul className="divide-y divide-border">
                                    {data.pendingInvitations.map((invite) => (
                                        <li key={invite.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                                            <div>
                                                <p className="text-sm font-semibold">{invite.name} <span className="font-normal text-muted-foreground">({invite.employeeId})</span></p>
                                                <p className="text-xs text-muted-foreground">{invite.email} · {invite.role}</p>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <Badge variant={invite.expired ? "warning" : "info"}>
                                                    {invite.expired ? "Expired" : "Pending"}
                                                </Badge>
                                                <Link to={invite.role === "inspector" ? "/admin/inspectors" : "/admin/technicians"} className="text-link text-xs">
                                                    Review
                                                </Link>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Card>

                        <Card className="grid content-start gap-4">
                            <div className="flex items-center gap-2">
                                <Activity size={18} className="text-primary" aria-hidden="true" />
                                <h3 className="text-base font-semibold">Recent Administrative Activity</h3>
                            </div>
                            {filteredActivity.length === 0 ? (
                                <EmptyState
                                    title={data.recentActivity.length === 0 ? "No recent activity" : "No matching activity"}
                                    description={data.recentActivity.length === 0
                                        ? "Administrative actions such as staff invitations, package updates, and security changes appear here."
                                        : "Try expanding your date range or clearing your search query."}
                                />
                            ) : (
                                <ul className="divide-y divide-border">
                                    {filteredActivity.map((item) => (
                                        <li key={item.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                                            <div className="min-w-0">
                                                <p className="text-sm font-medium">{item.summary}</p>
                                                <p className="text-xs text-muted-foreground">By {item.actorName}</p>
                                            </div>
                                            <span className="shrink-0 text-xs text-muted-foreground">{formatDate(item.createdAt, true)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Card>
                    </div>

                    <Card className="grid gap-4">
                        <div className="flex items-center gap-2">
                            <ShieldAlert size={18} className="text-muted-foreground" aria-hidden="true" />
                            <h3 className="text-base font-semibold">Modules Pending Implementation</h3>
                        </div>
                        <p className="text-sm text-muted-foreground">
                            Online payment gateway verification is pending implementation.
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {data.unavailableModules.map((mod) => (
                                <div key={mod.key} className="rounded-lg border border-border bg-muted/60 p-3.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-sm font-semibold">{mod.label}</span>
                                        <Badge variant="neutral"><Lock size={11} className="mr-1" /> Unavailable</Badge>
                                    </div>
                                    <p className="mt-1.5 text-xs text-muted-foreground">{mod.reason}</p>
                                </div>
                            ))}
                        </div>
                    </Card>
                </>
            )}
        </div>
    );
}
