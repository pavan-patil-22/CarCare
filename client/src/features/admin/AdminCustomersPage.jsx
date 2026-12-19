import { useCallback, useEffect, useState } from "react";
import { Search, ShieldOff, UserCheck, UsersRound, UserX } from "lucide-react";
import { toast } from "@/components/AppAlerts";
import {
    Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading, Modal, RequiredMark, Select
} from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { ACCOUNT_STATUS_BADGE, ConfirmActionModal, formatDate } from "./constants";

export function AdminCustomersPage() {
    const [items, setItems] = useState([]);
    const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [filters, setFilters] = useState({ q: "", status: "", verified: "", page: 1 });

    const [detailModal, setDetailModal] = useState({ open: false, loading: false, data: null });
    const [editModal, setEditModal] = useState({ open: false, id: null, name: "", phone: "", saving: false });
    const [confirmModal, setConfirmModal] = useState({ open: false, action: null, customer: null, busy: false });

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ""));
            const res = await api.get("/admin/customers", { params });
            setItems(res.items);
            setPagination(res.pagination);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [filters]);

    useEffect(() => {
        void load();
    }, [load]);

    const openDetails = async (customer) => {
        setDetailModal({ open: true, loading: true, data: null });
        try {
            const res = await api.get(`/admin/customers/${customer.id}`);
            setDetailModal({ open: true, loading: false, data: res });
        } catch (err) {
            toast.error(err.message);
            setDetailModal({ open: false, loading: false, data: null });
        }
    };

    const submitEdit = async (e) => {
        e.preventDefault();
        setEditModal((p) => ({ ...p, saving: true }));
        try {
            await api.patch(`/admin/customers/${editModal.id}`, { name: editModal.name, phone: editModal.phone });
            toast.success("Customer updated.");
            setEditModal({ open: false, id: null, name: "", phone: "", saving: false });
            await load();
        } catch (err) {
            toast.error(err.message);
            setEditModal((p) => ({ ...p, saving: false }));
        }
    };

    const runAction = async (reason) => {
        const { action, customer } = confirmModal;
        if (!customer || !action) return;
        setConfirmModal((p) => ({ ...p, busy: true }));
        try {
            const body = action === "activate" ? {} : { reason };
            const res = await api.post(`/admin/customers/${customer.id}/${action}`, body);
            toast.success(res.message);
            setConfirmModal({ open: false, action: null, customer: null, busy: false });
            setDetailModal({ open: false, loading: false, data: null });
            await load();
        } catch (err) {
            toast.error(err.message);
            setConfirmModal((p) => ({ ...p, busy: false }));
        }
    };

    const actionMeta = {
        suspend: { title: "Suspend Customer", desc: "Revokes active sessions and blocks customer sign-in.", label: "Suspend", destructive: true, reason: true },
        activate: { title: "Activate Customer", desc: "Restores customer access.", label: "Activate", destructive: false, reason: false },
        deactivate: { title: "Deactivate Customer", desc: "Marks customer account inactive and revokes active sessions.", label: "Deactivate", destructive: true, reason: true }
    }[confirmModal.action] || {};

    return (
        <div className="grid gap-6">
            <p className="text-sm text-muted-foreground">
                Search registered customers, review verification status, update permitted details, and manage account access.
            </p>

            <Card className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="relative lg:col-span-2">
                    <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-muted-foreground" />
                    <Input className="pl-9" placeholder="Search customers by name, email, or phone…"
                        value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value, page: 1 })} />
                </div>
                <Select aria-label="Filter by status" value={filters.status}
                    onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}>
                    <option value="">All account statuses</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="inactive">Inactive</option>
                    <option value="pending">Pending</option>
                </Select>
                <Select aria-label="Filter by verification" value={filters.verified}
                    onChange={(e) => setFilters({ ...filters, verified: e.target.value, page: 1 })}>
                    <option value="">All email states</option>
                    <option value="true">Email verified</option>
                    <option value="false">Unverified</option>
                </Select>
            </Card>

            <ErrorBanner message={error} onRetry={() => void load()} />

            {loading ? <Loading label="Loading customers…" /> : items.length === 0 ? (
                <EmptyState icon={UsersRound} title="No customers found" description="No customer accounts match your current filters." />
            ) : (
                <Card className="p-0 overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="border-b border-border bg-muted/60 text-xs uppercase text-muted-foreground">
                                <tr>
                                    <th className="px-4 py-3">Customer</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-4 py-3">Registered</th>
                                    <th className="px-4 py-3">Last Login</th>
                                    <th className="px-4 py-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                                {items.map((c) => {
                                    const [accVar, accLabel] = ACCOUNT_STATUS_BADGE[c.status] || ["neutral", c.status];
                                    return (
                                        <tr key={c.id} className="hover:bg-muted/30">
                                            <td className="px-4 py-3.5">
                                                <div className="font-semibold">{c.name}</div>
                                                <div className="text-xs text-muted-foreground">{c.email} {c.phone ? `· ${c.phone}` : ""}</div>
                                            </td>
                                            <td className="px-4 py-3.5">
                                                <div className="flex flex-wrap gap-1.5">
                                                    <Badge variant={accVar}>{accLabel}</Badge>
                                                    <Badge variant={c.isEmailVerified ? "success" : "warning"}>
                                                        {c.isEmailVerified ? "Verified" : "Unverified"}
                                                    </Badge>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3.5 text-xs text-muted-foreground">{formatDate(c.createdAt)}</td>
                                            <td className="px-4 py-3.5 text-xs text-muted-foreground">{formatDate(c.lastLoginAt, true)}</td>
                                            <td className="px-4 py-3.5 text-right">
                                                <div className="flex justify-end gap-1.5">
                                                    <Button type="button" variant="outline" className="min-h-9 px-3 text-xs" onClick={() => void openDetails(c)}>View</Button>
                                                    <Button type="button" variant="outline" className="min-h-9 px-3 text-xs"
                                                        onClick={() => setEditModal({ open: true, id: c.id, name: c.name, phone: c.phone, saving: false })}>Edit</Button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    {pagination.pages > 1 && (
                        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm">
                            <span className="text-muted-foreground">Page {pagination.page} of {pagination.pages} ({pagination.total} total)</span>
                            <div className="flex gap-2">
                                <Button type="button" variant="outline" disabled={pagination.page <= 1}
                                    onClick={() => setFilters({ ...filters, page: pagination.page - 1 })}>Previous</Button>
                                <Button type="button" variant="outline" disabled={pagination.page >= pagination.pages}
                                    onClick={() => setFilters({ ...filters, page: pagination.page + 1 })}>Next</Button>
                            </div>
                        </div>
                    )}
                </Card>
            )}

            <Modal open={editModal.open} onOpenChange={(open) => setEditModal((p) => ({ ...p, open }))} title="Edit Customer Details" size="max-w-md">
                <form className="grid gap-4" onSubmit={submitEdit}>
                    <div className="field">
                        <label htmlFor="cust-name">Full name<RequiredMark /></label>
                        <Input id="cust-name" required minLength={2} maxLength={100} value={editModal.name}
                            onChange={(e) => setEditModal((p) => ({ ...p, name: e.target.value }))} />
                    </div>
                    <div className="field">
                        <label htmlFor="cust-phone">Phone number</label>
                        <Input id="cust-phone" placeholder="+919876543210" value={editModal.phone}
                            onChange={(e) => setEditModal((p) => ({ ...p, phone: e.target.value }))} />
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setEditModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={editModal.saving}>{editModal.saving ? "Saving…" : "Save"}</Button>
                    </div>
                </form>
            </Modal>

            <Modal open={detailModal.open} onOpenChange={(open) => setDetailModal((p) => ({ ...p, open }))}
                title={detailModal.data ? detailModal.data.customer.name : "Customer Details"} size="max-w-2xl">
                {detailModal.loading ? <Loading /> : detailModal.data && (() => {
                    const c = detailModal.data.customer;
                    const [accVar, accLabel] = ACCOUNT_STATUS_BADGE[c.status] || ["neutral", c.status];
                    return (
                        <div className="grid gap-4 text-sm">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex gap-2">
                                    <Badge variant={accVar}>{accLabel}</Badge>
                                    <Badge variant={c.isEmailVerified ? "success" : "warning"}>{c.isEmailVerified ? "Email verified" : "Unverified"}</Badge>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {c.status === "active" && (
                                        <Button type="button" variant="outline" className="min-h-9 px-3 text-xs text-destructive border-danger-border"
                                            onClick={() => setConfirmModal({ open: true, action: "suspend", customer: c, busy: false })}>
                                            <ShieldOff size={14} /> Suspend
                                        </Button>
                                    )}
                                    {(c.status === "suspended" || c.status === "inactive") && c.isEmailVerified && (
                                        <Button type="button" variant="outline" className="min-h-9 px-3 text-xs"
                                            onClick={() => setConfirmModal({ open: true, action: "activate", customer: c, busy: false })}>
                                            <UserCheck size={14} /> Activate
                                        </Button>
                                    )}
                                    {c.status !== "inactive" && (
                                        <Button type="button" variant="outline" className="min-h-9 px-3 text-xs"
                                            onClick={() => setConfirmModal({ open: true, action: "deactivate", customer: c, busy: false })}>
                                            <UserX size={14} /> Deactivate
                                        </Button>
                                    )}
                                </div>
                            </div>
                            <div className="grid gap-2 rounded-lg border border-border bg-muted/30 p-4 sm:grid-cols-2">
                                <div><span className="font-semibold">Email:</span> {c.email}</div>
                                <div><span className="font-semibold">Phone:</span> {c.phone || "—"}</div>
                                <div><span className="font-semibold">Registered:</span> {formatDate(c.createdAt, true)}</div>
                                <div><span className="font-semibold">Last login:</span> {formatDate(c.lastLoginAt, true)}</div>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="rounded-lg border border-border p-3"><strong className="text-xs">Vehicles</strong><p className="mt-1 text-xs text-muted-foreground">{detailModal.data.vehicles.reason}</p></div>
                                <div className="rounded-lg border border-border p-3"><strong className="text-xs">Service Requests</strong><p className="mt-1 text-xs text-muted-foreground">{detailModal.data.bookings.reason}</p></div>
                            </div>
                        </div>
                    );
                })()}
            </Modal>

            <ConfirmActionModal
                open={confirmModal.open}
                onOpenChange={(open) => setConfirmModal((p) => ({ ...p, open }))}
                title={actionMeta.title || "Confirm"}
                description={actionMeta.desc}
                confirmLabel={actionMeta.label}
                destructive={actionMeta.destructive}
                requireReason={actionMeta.reason}
                busy={confirmModal.busy}
                onConfirm={runAction}
            />
        </div>
    );
}
