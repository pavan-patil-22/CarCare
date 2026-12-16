import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    Activity, ArrowRight, ClipboardCheck, Clock, Lock, Package, ShieldAlert, UsersRound, Wrench
} from "lucide-react";
import { Badge, Button, Card, EmptyState, ErrorBanner, Loading } from "@/components/ui/primitives";
import { useAuth } from "@/features/auth/AuthProvider";
import { DashboardShortcut } from "@/features/dashboard/DashboardShortcut";
import { useDashboardCountRefresh } from "@/features/dashboard/useDashboardAlerts";
import { api } from "@/lib/api";
import { formatDate } from "./constants";

function MetricCard({ title, value, subtitle, icon: Icon, to }) {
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

    const load = useCallback(async (silent = false, signal) => {
        if (!silent) {
            setLoading(true);
            setError("");
        }
        try {
            const response = await api.get("/admin/dashboard", { signal });
            if (!signal?.aborted) setData(response);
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

    const metrics = data?.metrics;
    const packages = metrics?.catalog;

    return (
        <div className="grid gap-6">
            <Card className="flex flex-wrap items-center justify-between gap-4">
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

            {loading ? <Loading label="Loading administrative metrics…" /> : data && (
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
                                    <strong>{data.metrics.invoices?.total ?? 0}</strong> generated PDF invoice(s)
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
                            {data.recentActivity.length === 0 ? (
                                <EmptyState title="No recent activity" description="Administrative actions such as staff invitations, package updates, and security changes appear here." />
                            ) : (
                                <ul className="divide-y divide-border">
                                    {data.recentActivity.map((item) => (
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
