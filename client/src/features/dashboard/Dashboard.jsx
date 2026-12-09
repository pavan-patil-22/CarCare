import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Bell, ChevronDown, ChevronRight, CircleUserRound, LayoutPanelTop, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Brand } from "@/components/SiteShell";
import { Button, Loading } from "@/components/ui/primitives";
import { useAuth } from "@/features/auth/AuthProvider";
import { AdminOverviewPage } from "@/features/admin/AdminOverviewPage";
import { AdminPackagesPage } from "@/features/admin/AdminPackagesPage";
import { AdminVehiclesPage } from "@/features/admin/AdminVehiclesPage";
import { AdminCustomersPage } from "@/features/admin/AdminCustomersPage";
import { AdminStaffPage } from "@/features/admin/AdminStaffPage";
import { AdminAssignmentsPage } from "@/features/admin/AdminAssignmentsPage";
import { AdminHistoryPage } from "@/features/admin/AdminHistoryPage";
import { AdminReportsPage } from "@/features/admin/AdminReportsPage";
import { AdminSettingsPage } from "@/features/admin/AdminSettingsPage";
import { AdminEnquiriesPage } from "@/features/admin/AdminEnquiriesPage";
import { CustomerVehiclesPage } from "@/features/customer/CustomerVehiclesPage";
import { CustomerBookServicePage } from "@/features/customer/CustomerBookServicePage";
import { CustomerBookingsPage } from "@/features/customer/CustomerBookingsPage";
import { CustomerInvoicesPage } from "@/features/customer/CustomerInvoicesPage";
import { CustomerDashboardPage } from "@/features/customer/CustomerDashboardPage";
import { CustomerProfilePage } from "@/features/customer/CustomerProfilePage";
import { StaffAvailabilityPage } from "@/features/staff/StaffAvailabilityPage";
import { StaffAssignmentsPage } from "@/features/staff/StaffAssignmentsPage";
import { StaffDashboardPage } from "@/features/staff/StaffDashboardPage";
import { api } from "@/lib/api";

function Sidebar({ role, items, close, compact = false }) {
    return (
        <nav aria-label={`${role} dashboard navigation`} className="grid gap-1">
            {items.map(([path, label, Icon]) => (
                <NavLink key={label} end to={path ? `/${role}/${path}` : `/${role}`} onClick={close} title={compact ? label : undefined}
                    className={({ isActive }) => `flex min-h-11 items-center rounded-lg text-sm font-semibold ${compact
                        ? "justify-center" : "gap-3 px-3"} ${isActive
                        ? "bg-[#e9f0fd] text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
                    <Icon size={18} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                    <span className={compact ? "sr-only" : undefined}>{label}</span>
                </NavLink>
            ))}
        </nav>
    );
}

const readSidebarPreference = (key) => {
    try {
        return window.localStorage.getItem(key) === "collapsed";
    } catch {
        return false;
    }
};

function Actions({ user, role }) {
    const navigate = useNavigate();
    const { signOut } = useAuth();
    const busy = useRef(false);
    const [signingOut, setSigningOut] = useState(false);
    const logout = async () => {
        if (busy.current) return;
        busy.current = true;
        setSigningOut(true);
        try {
            await signOut();
            navigate("/login", { replace: true });
        } catch (error) {
            toast.error(error.message);
        } finally {
            busy.current = false;
            setSigningOut(false);
        }
    };

    return (
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild><Button type="button" variant="ghost" aria-label="Notifications"><Bell size={19} /></Button></DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                    <DropdownMenu.Content align="end" sideOffset={6} className="menu-popover">
                        <DropdownMenu.Label className="px-3 py-2 text-sm font-semibold">Notifications</DropdownMenu.Label>
                        <DropdownMenu.Label className="px-3 pb-2 text-sm text-muted-foreground">Notifications are unavailable.</DropdownMenu.Label>
                    </DropdownMenu.Content>
                </DropdownMenu.Portal>
            </DropdownMenu.Root>
            <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                    <Button variant="outline" type="button" aria-label="Account menu" disabled={signingOut}>
                        <CircleUserRound size={18} />
                        <span className="hidden max-w-36 truncate sm:inline">{user.name}</span>
                        <ChevronDown size={14} />
                    </Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                    <DropdownMenu.Content align="end" sideOffset={6} className="menu-popover">
                        <DropdownMenu.Label className="max-w-64 break-all px-3 py-2 text-sm text-muted-foreground">{user.email}</DropdownMenu.Label>
                        <DropdownMenu.Item asChild><Link to={role === "admin" ? "/admin/settings" : `/${role}/profile`} className="menu-item">
                            <CircleUserRound size={16} /> {role === "admin" ? "Settings" : "Profile"}
                        </Link></DropdownMenu.Item>
                        <DropdownMenu.Item className="menu-item cursor-pointer" onSelect={() => void logout()}><LogOut size={16} /> Sign out</DropdownMenu.Item>
                    </DropdownMenu.Content>
                </DropdownMenu.Portal>
            </DropdownMenu.Root>
        </div>
    );
}

export function DashboardLayout({ role, config }) {
    const { user } = useAuth();
    const { pathname } = useLocation();
    const [mobile, setMobile] = useState(false);
    const preferenceKey = `carcare.sidebar.${role}.${user.id}`;
    const [preference, setPreference] = useState(() => ({
        key: preferenceKey,
        collapsed: readSidebarPreference(preferenceKey)
    }));
    const collapsed = preference.key === preferenceKey ? preference.collapsed : readSidebarPreference(preferenceKey);
    const [request, setRequest] = useState({ path: "", state: "loading" });
    const [retry, setRetry] = useState(0);
    const page = config.items.find(([path]) => pathname.toLowerCase().replace(/\/$/, "") === [`/${role}`, path].filter(Boolean).join("/"));
    const label = page?.[1] ?? "Page not found";
    const state = request.path === pathname ? request.state : "loading";

    useEffect(() => {
        const desktop = window.matchMedia("(min-width: 64rem)");
        const closeDrawer = ({ matches }) => {
            if (matches) setMobile(false);
        };
        desktop.addEventListener("change", closeDrawer);
        return () => desktop.removeEventListener("change", closeDrawer);
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        api.get(`/dashboard/${role}`, controller.signal)
            .then(() => { if (!controller.signal.aborted) setRequest({ path: pathname, state: "ready" }); })
            .catch(() => { if (!controller.signal.aborted) setRequest({ path: pathname, state: "error" }); });
        return () => controller.abort();
    }, [pathname, role, retry]);

    const toggleSidebar = () => {
        const next = !collapsed;
        setPreference({ key: preferenceKey, collapsed: next });
        try {
            window.localStorage.setItem(preferenceKey, next ? "collapsed" : "expanded");
        } catch {
            // The current workspace still updates when storage is disabled.
        }
    };

    return (
        <div className={`min-h-screen lg:grid ${collapsed ? "lg:grid-cols-[4.5rem_minmax(0,1fr)]" : "lg:grid-cols-[15rem_minmax(0,1fr)]"}`}>
            <a className="skip-link button button-primary" href="#dashboard-main">Skip to dashboard content</a>
            <aside id="dashboard-sidebar" className="sticky top-0 hidden h-dvh self-start flex-col border-r border-border bg-card lg:flex">
                <div className={`shrink-0 border-b border-border py-4 ${collapsed ? "flex justify-center" : "px-4"}`}>
                    <Brand compact={collapsed} />
                    {!collapsed && <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{config.label} workspace</p>}
                </div>
                <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain py-3 ${collapsed ? "px-2" : "px-4"}`}>
                    <Sidebar role={role} items={config.items} compact={collapsed} />
                </div>
            </aside>
            <div className="min-w-0">
                <header className="sticky top-0 z-30 border-b border-border bg-card">
                    <div className="mx-auto flex min-h-[4.5rem] max-w-7xl items-center justify-between gap-2 px-4 sm:px-7">
                        <div className="flex min-w-0 items-center gap-2">
                            <Button type="button" variant="ghost" className="hidden shrink-0 px-2.5 lg:inline-flex"
                                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                                aria-expanded={!collapsed} aria-controls="dashboard-sidebar" onClick={toggleSidebar}>
                                {collapsed ? <PanelLeftOpen size={19} aria-hidden="true" /> : <PanelLeftClose size={19} aria-hidden="true" />}
                            </Button>
                            <div className="lg:hidden">
                                <Dialog.Root open={mobile} onOpenChange={setMobile}>
                                    <Dialog.Trigger asChild><Button variant="ghost" aria-label="Open dashboard menu"><Menu size={20} /></Button></Dialog.Trigger>
                                    <Dialog.Portal>
                                        <Dialog.Overlay className="drawer-overlay" />
                                        <Dialog.Content className="drawer-panel">
                                            <div className="mb-3 flex items-center justify-between border-b border-border pb-3">
                                                <Dialog.Title className="font-semibold">{config.label} workspace</Dialog.Title>
                                                <Dialog.Close asChild><Button variant="ghost" aria-label="Close dashboard menu"><X size={20} /></Button></Dialog.Close>
                                            </div>
                                            <Dialog.Description className="sr-only">Navigate your CarCare dashboard.</Dialog.Description>
                                            <Sidebar role={role} items={config.items} close={() => setMobile(false)} />
                                        </Dialog.Content>
                                    </Dialog.Portal>
                                </Dialog.Root>
                            </div>
                            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
                                <Link className="hidden whitespace-nowrap hover:underline sm:inline" to={`/${role}`}>{config.label}</Link>
                                <ChevronRight size={15} className="hidden shrink-0 sm:block" aria-hidden="true" />
                                <span aria-current="page" className="truncate font-semibold text-foreground">{label}</span>
                            </nav>
                        </div>
                        <Actions user={user} role={role} />
                    </div>
                </header>
                <main id="dashboard-main" tabIndex={-1} className="mx-auto max-w-7xl scroll-mt-20 px-4 py-8 sm:px-7">
                    <h1 className="section-title mb-5">{label}</h1>
                    {state === "loading" ? <Loading label="Loading your workspace…" /> : state === "error" ? (
                        <div role="alert" className="notice notice-error">
                            <p>CarCare could not load your workspace.</p>
                            <Button variant="outline" className="mt-3" onClick={() => {
                                setRequest({ path: pathname, state: "loading" });
                                setRetry((value) => value + 1);
                            }}>Try again</Button>
                        </div>
                    ) : <Outlet />}
                </main>
            </div>
        </div>
    );
}

export function DashboardPage({ role, section }) {
    const { user } = useAuth();
    if (role === "admin") {
        if (!section) return <AdminOverviewPage />;
        if (section === "service-packages") return <AdminPackagesPage />;
        if (section === "vehicles") return <AdminVehiclesPage />;
        if (section === "customers") return <AdminCustomersPage />;
        if (section === "inspectors") return <AdminStaffPage role="inspector" />;
        if (section === "technicians") return <AdminStaffPage role="technician" />;
        if (section === "assignments") return <AdminAssignmentsPage />;
        if (section === "service-requests") return <AdminHistoryPage mode="requests" />;
        if (section === "invoices") return <AdminHistoryPage mode="invoices" />;
        if (section === "reports") return <AdminReportsPage />;
        if (section === "enquiries") return <AdminEnquiriesPage />;
        if (section === "settings") return <AdminSettingsPage />;
    }
    if (role === "customer") {
        if (!section) return <CustomerDashboardPage />;
        if (section === "my-vehicles") return <CustomerVehiclesPage />;
        if (section === "book-service") return <CustomerBookServicePage />;
        if (section === "my-bookings" || section === "inspection-reports" || section === "quotations") {
            return <CustomerBookingsPage />;
        }
        if (section === "invoices") return <CustomerInvoicesPage />;
        if (section === "profile") return <CustomerProfilePage />;
    }
    if (role === "inspector") {
        if (!section) return <StaffDashboardPage role="inspector" />;
        if (section === "availability") return <StaffAvailabilityPage role="inspector" />;
        if (section === "incoming-requests") return <StaffAssignmentsPage role="inspector" mode="incoming" />;
        if (section === "assigned-inspections") return <StaffAssignmentsPage role="inspector" mode="assigned" />;
        if (section === "inspection-history") return <StaffAssignmentsPage role="inspector" mode="history" />;
    }
    if (role === "technician") {
        if (!section) return <StaffDashboardPage role="technician" />;
        if (section === "availability") return <StaffAvailabilityPage role="technician" />;
        if (section === "incoming-requests") return <StaffAssignmentsPage role="technician" mode="incoming" />;
        if (section === "assigned-services") return <StaffAssignmentsPage role="technician" mode="assigned" />;
        if (section === "service-history") return <StaffAssignmentsPage role="technician" mode="history" />;
    }
    if (section === "profile") return (
        <dl className="grid max-w-xl divide-y divide-border rounded-lg border border-border bg-card">
            {[["Full name", user.name], ["Email address", user.email], ["Role", user.role]].map(([label, value]) =>
                <div key={label} className="grid gap-1 px-5 py-4 sm:grid-cols-[9rem_1fr]"><dt className="text-sm font-semibold">{label}</dt><dd className="break-all text-sm text-muted-foreground">{value}</dd></div>
            )}
        </dl>
    );

    return (
        <div className="max-w-2xl rounded-lg border border-border bg-card p-5 sm:p-7">
            <LayoutPanelTop size={22} className="mb-3 text-primary" aria-hidden="true" />
            <h2 className="text-lg font-semibold">{section ? "This feature is unavailable" : `Welcome, ${user.name}`}</h2>
            <p className="copy mt-2 text-sm">{section ? "This workspace section has no active functionality yet." : "Your account is active. Service features will appear here when they become available."}</p>
        </div>
    );
}
