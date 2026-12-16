import { useCallback, useEffect, useState } from "react";
import { Check, Plus, Power, Search, Sparkles, Tag, Trash2, Wrench, X } from "lucide-react";
import { toast } from "@/components/AppAlerts";
import {
    Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading, Modal, Select, Textarea
} from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { ConfirmActionModal, formatCurrency, formatDate } from "./constants";

const EMPTY_ITEM = {
    name: "",
    itemType: "part",
    unitPrice: 0,
    currency: "INR",
    unit: "unit",
    sku: "",
    description: "",
    isActive: true
};

export function AdminPartsPage() {
    const [tab, setTab] = useState("catalog");
    const [items, setItems] = useState([]);
    const [requests, setRequests] = useState([]);
    const [pendingCount, setPendingCount] = useState(0);
    const [filters, setFilters] = useState({ q: "", itemType: "", isActive: "" });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [itemModal, setItemModal] = useState({ open: false, id: null, data: EMPTY_ITEM, saving: false });
    const [deleteModal, setDeleteModal] = useState({ open: false, item: null, busy: false });
    const [acceptModal, setAcceptModal] = useState({
        open: false,
        request: null,
        name: "",
        itemType: "part",
        unitPrice: 0,
        currency: "INR",
        unit: "unit",
        sku: "",
        description: "",
        adminNotes: "",
        saving: false
    });

    const loadAll = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ""));
            const [itemsRes, reqRes] = await Promise.all([
                api.get("/admin/parts", { params }),
                api.get("/admin/parts/requests")
            ]);
            setItems(itemsRes.items || []);
            setRequests(reqRes.items || []);
            setPendingCount(reqRes.pendingCount ?? 0);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [filters]);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    const openCreate = () => setItemModal({ open: true, id: null, data: EMPTY_ITEM, saving: false });
    const openEdit = (item) => setItemModal({
        open: true,
        id: item.id,
        saving: false,
        data: {
            name: item.name,
            itemType: item.itemType,
            unitPrice: item.unitPrice,
            currency: item.currency || "INR",
            unit: item.unit || "unit",
            sku: item.sku || "",
            description: item.description || "",
            isActive: item.isActive
        }
    });

    const saveItem = async (e) => {
        e.preventDefault();
        setItemModal((p) => ({ ...p, saving: true }));
        const d = itemModal.data;
        const payload = {
            name: d.name.trim(),
            itemType: d.itemType,
            unitPrice: Number(d.unitPrice) || 0,
            currency: d.currency || "INR",
            unit: d.unit.trim() || (d.itemType === "service" ? "service" : "unit"),
            sku: d.sku.trim(),
            description: d.description.trim(),
            isActive: Boolean(d.isActive)
        };
        try {
            const isEdit = Boolean(itemModal.id);
            if (isEdit) {
                await api.put(`/admin/parts/${itemModal.id}`, payload);
            } else {
                await api.post("/admin/parts", payload);
            }
            setItemModal({ open: false, id: null, data: EMPTY_ITEM, saving: false });
            await loadAll();
            window.dispatchEvent(new Event("carsarthi:counts-dirty"));
            toast.success(isEdit ? "Catalog item updated." : "Catalog item added.");
        } catch (err) {
            toast.error(err.message);
            setItemModal((p) => ({ ...p, saving: false }));
        }
    };

    const toggleStatus = async (item) => {
        try {
            await api.patch(`/admin/parts/${item.id}/status`, { isActive: !item.isActive });
            await loadAll();
            window.dispatchEvent(new Event("carsarthi:counts-dirty"));
            toast.success(`${item.name} ${item.isActive ? "deactivated" : "activated"}.`);
        } catch (err) {
            toast.error(err.message);
        }
    };

    const deleteItem = async () => {
        if (!deleteModal.item) return;
        setDeleteModal((p) => ({ ...p, busy: true }));
        try {
            await api.delete(`/admin/parts/${deleteModal.item.id}`);
            setDeleteModal({ open: false, item: null, busy: false });
            await loadAll();
            window.dispatchEvent(new Event("carsarthi:counts-dirty"));
            toast.success("Catalog item deleted.");
        } catch (err) {
            toast.error(err.message);
            setDeleteModal((p) => ({ ...p, busy: false }));
        }
    };

    const openAcceptModal = (reqItem) => {
        setAcceptModal({
            open: true,
            request: reqItem,
            name: reqItem.name,
            itemType: reqItem.itemType || "part",
            unitPrice: reqItem.suggestedPrice ?? 0,
            currency: reqItem.currency || "INR",
            unit: reqItem.unit || (reqItem.itemType === "service" ? "service" : "unit"),
            sku: "",
            description: reqItem.notes || "",
            adminNotes: "",
            saving: false
        });
    };

    const submitAcceptRequest = async (e) => {
        e.preventDefault();
        if (!acceptModal.request) return;
        setAcceptModal((p) => ({ ...p, saving: true }));
        try {
            const res = await api.post(`/admin/parts/requests/${acceptModal.request.id}/accept`, {
                name: acceptModal.name.trim(),
                itemType: acceptModal.itemType,
                unitPrice: Number(acceptModal.unitPrice) || 0,
                currency: acceptModal.currency || "INR",
                unit: acceptModal.unit.trim() || "unit",
                sku: acceptModal.sku.trim(),
                description: acceptModal.description.trim(),
                adminNotes: acceptModal.adminNotes.trim()
            });
            setAcceptModal((p) => ({ ...p, open: false, request: null, saving: false }));
            await loadAll();
            window.dispatchEvent(new Event("carsarthi:counts-dirty"));
            toast.success(res.message);
        } catch (err) {
            toast.error(err.message);
            setAcceptModal((p) => ({ ...p, saving: false }));
        }
    };

    const dismissRequest = async (id) => {
        try {
            const res = await api.post(`/admin/parts/requests/${id}/dismiss`, { adminNotes: "Dismissed by admin" });
            await loadAll();
            window.dispatchEvent(new Event("carsarthi:counts-dirty"));
            toast.info(res.message);
        } catch (err) {
            toast.error(err.message);
        }
    };

    const d = itemModal.data;

    return (
        <div className="grid gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                <div className="flex flex-wrap gap-2">
                    <Button type="button" variant={tab === "catalog" ? "primary" : "outline"} onClick={() => setTab("catalog")}>
                        <Tag size={16} /> Parts &amp; Services ({items.length})
                    </Button>
                    <Button type="button" variant={tab === "requests" ? "primary" : "outline"} onClick={() => setTab("requests")}>
                        <Sparkles size={16} /> New Item Requests ({pendingCount} pending)
                    </Button>
                </div>
                <Button type="button" onClick={openCreate}><Plus size={16} /> Add Part / Service</Button>
            </div>

            <ErrorBanner message={error} onRetry={() => void loadAll()} />

            {loading ? <Loading label="Loading parts & services catalog…" /> : tab === "requests" ? (
                requests.length === 0 ? (
                    <EmptyState icon={Sparkles} title="No manual item requests yet"
                        description="When an inspector submits a part or service not listed in your catalog, it appears here so you can edit prices and approve it." />
                ) : (
                    <div className="grid gap-4">
                        {requests.map((r) => (
                            <Card key={r.id} className="flex flex-wrap items-center justify-between gap-4">
                                <div className="grid gap-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Badge variant={r.status === "pending" ? "warning" : r.status === "approved" ? "success" : "neutral"}>
                                            {r.status}
                                        </Badge>
                                        <Badge variant={r.itemType === "part" ? "info" : "neutral"}>
                                            {r.itemType === "part" ? "Part" : "Service"}
                                        </Badge>
                                        {r.bookingReference && (
                                            <span className="font-mono text-xs text-primary">{r.bookingReference}</span>
                                        )}
                                        <span className="text-xs text-muted-foreground">Submitted {formatDate(r.createdAt, true)}</span>
                                    </div>
                                    <h3 className="text-base font-semibold">
                                        {r.name} · {formatCurrency(r.suggestedPrice, r.currency)} / {r.unit}
                                    </h3>
                                    <p className="text-xs text-muted-foreground">
                                        Requested by {r.requestedByName || "Inspector"}
                                        {r.notes ? ` · Note: ${r.notes}` : ""}
                                        {r.adminNotes ? ` · Admin: ${r.adminNotes}` : ""}
                                    </p>
                                </div>
                                {r.status === "pending" && (
                                    <div className="flex flex-wrap gap-2">
                                        <Button type="button" variant="outline" className="min-h-9 px-3 text-xs text-destructive border-[#ebc9ce]"
                                            onClick={() => void dismissRequest(r.id)}>
                                            <X size={14} /> Dismiss
                                        </Button>
                                        <Button type="button" className="min-h-9 px-3 text-xs" onClick={() => openAcceptModal(r)}>
                                            <Check size={14} /> Edit &amp; Accept
                                        </Button>
                                    </div>
                                )}
                            </Card>
                        ))}
                    </div>
                )
            ) : (
                <>
                    <Card className="grid gap-3 sm:grid-cols-3">
                        <div className="relative">
                            <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-muted-foreground" />
                            <Input className="pl-9" placeholder="Search part or service name, SKU…" value={filters.q}
                                onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
                        </div>
                        <Select aria-label="Filter by item type" value={filters.itemType}
                            onChange={(e) => setFilters({ ...filters, itemType: e.target.value })}>
                            <option value="">All items (Parts &amp; Services)</option>
                            <option value="part">Parts only</option>
                            <option value="service">Services only</option>
                        </Select>
                        <Select aria-label="Filter by status" value={filters.isActive}
                            onChange={(e) => setFilters({ ...filters, isActive: e.target.value })}>
                            <option value="">All statuses</option>
                            <option value="true">Active items</option>
                            <option value="false">Inactive items</option>
                        </Select>
                    </Card>

                    {items.length === 0 ? (
                        <EmptyState icon={Wrench} title="No parts or services configured"
                            description="Add standard spare parts and workshop services with per-unit prices so packages and inspectors can select them directly."
                            action={<Button type="button" onClick={openCreate}><Plus size={16} /> Add Part / Service</Button>} />
                    ) : (
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {items.map((item) => (
                                <Card key={item.id} className="flex flex-col justify-between gap-4">
                                    <div className="grid gap-1.5">
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <Badge variant={item.itemType === "part" ? "info" : "neutral"}>
                                                        {item.itemType === "part" ? "Part" : "Service"}
                                                    </Badge>
                                                    <Badge variant={item.isActive ? "success" : "neutral"}>
                                                        {item.isActive ? "Active" : "Inactive"}
                                                    </Badge>
                                                </div>
                                                <h3 className="mt-1.5 text-base font-semibold">{item.name}</h3>
                                            </div>
                                        </div>
                                        <p className="text-lg font-bold text-primary">
                                            {formatCurrency(item.unitPrice, item.currency)}
                                            <span className="text-xs font-normal text-muted-foreground"> / {item.unit || "unit"}</span>
                                        </p>
                                        {item.sku && <p className="font-mono text-xs text-muted-foreground">SKU: {item.sku}</p>}
                                        {item.description && <p className="text-xs text-muted-foreground">{item.description}</p>}
                                    </div>
                                    <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-border pt-3">
                                        <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" onClick={() => openEdit(item)}>Edit</Button>
                                        <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" onClick={() => void toggleStatus(item)}>
                                            <Power size={13} /> {item.isActive ? "Deactivate" : "Activate"}
                                        </Button>
                                        <Button type="button" variant="outline" className="min-h-8 px-2 text-xs text-destructive border-[#ebc9ce]"
                                            aria-label={`Delete ${item.name}`}
                                            onClick={() => setDeleteModal({ open: true, item, busy: false })}>
                                            <Trash2 size={13} />
                                        </Button>
                                    </div>
                                </Card>
                            ))}
                        </div>
                    )}
                </>
            )}

            {/* Add / Edit Part or Service Modal */}
            <Modal open={itemModal.open} onOpenChange={(open) => setItemModal((p) => ({ ...p, open }))}
                title={itemModal.id ? "Edit Part / Service" : "Add Part / Service"} size="max-w-lg">
                <form className="grid gap-4" onSubmit={saveItem}>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="part-name">Item name</label>
                            <Input id="part-name" required minLength={2} maxLength={140} placeholder="e.g. Synthetic Engine Oil 5W-30"
                                value={d.name} onChange={(e) => setItemModal((p) => ({ ...p, data: { ...p.data, name: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="part-type">Category type</label>
                            <Select id="part-type" value={d.itemType}
                                onChange={(e) => setItemModal((p) => ({
                                    ...p,
                                    data: {
                                        ...p.data,
                                        itemType: e.target.value,
                                        unit: p.data.unit === "unit" || p.data.unit === "service"
                                            ? (e.target.value === "service" ? "service" : "unit")
                                            : p.data.unit
                                    }
                                }))}>
                                <option value="part">Spare Part</option>
                                <option value="service">Labor / Service Item</option>
                            </Select>
                        </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                        <div className="field">
                            <label htmlFor="part-price">Price per unit</label>
                            <Input id="part-price" type="number" min={0} step="0.01" required value={d.unitPrice}
                                onChange={(e) => setItemModal((p) => ({ ...p, data: { ...p.data, unitPrice: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="part-unit">Unit label</label>
                            <Input id="part-unit" maxLength={30} placeholder="unit, set, liter, service" value={d.unit}
                                onChange={(e) => setItemModal((p) => ({ ...p, data: { ...p.data, unit: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="part-currency">Currency</label>
                            <Select id="part-currency" value={d.currency}
                                onChange={(e) => setItemModal((p) => ({ ...p, data: { ...p.data, currency: e.target.value } }))}>
                                <option value="INR">INR</option>
                                <option value="USD">USD</option>
                            </Select>
                        </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="part-sku">SKU / Code (optional)</label>
                            <Input id="part-sku" maxLength={40} placeholder="e.g. OIL-5W30-4L" value={d.sku}
                                onChange={(e) => setItemModal((p) => ({ ...p, data: { ...p.data, sku: e.target.value } }))} />
                        </div>
                        <label className="flex items-center gap-2 self-end pb-2.5 text-sm font-medium">
                            <input type="checkbox" className="accent-primary" checked={d.isActive}
                                onChange={(e) => setItemModal((p) => ({ ...p, data: { ...p.data, isActive: e.target.checked } }))} />
                            Item is active
                        </label>
                    </div>

                    <div className="field">
                        <label htmlFor="part-desc">Description (optional)</label>
                        <Textarea id="part-desc" maxLength={400} value={d.description}
                            onChange={(e) => setItemModal((p) => ({ ...p, data: { ...p.data, description: e.target.value } }))} />
                    </div>

                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setItemModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={itemModal.saving}>{itemModal.saving ? "Saving…" : "Save item"}</Button>
                    </div>
                </form>
            </Modal>

            {/* Edit & Accept Inspector Request Modal */}
            <Modal open={acceptModal.open} onOpenChange={(open) => setAcceptModal((p) => ({ ...p, open }))}
                title="Accept Inspector Item Request"
                description="Review or adjust the item name and per-unit price before adding it to the official Parts & Services catalog."
                size="max-w-lg">
                <form className="grid gap-4" onSubmit={submitAcceptRequest}>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="acc-item-name">Item name</label>
                            <Input id="acc-item-name" required minLength={2} maxLength={140} value={acceptModal.name}
                                onChange={(e) => setAcceptModal((p) => ({ ...p, name: e.target.value }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="acc-item-type">Type</label>
                            <Select id="acc-item-type" value={acceptModal.itemType}
                                onChange={(e) => setAcceptModal((p) => ({ ...p, itemType: e.target.value }))}>
                                <option value="part">Spare Part</option>
                                <option value="service">Service Item</option>
                            </Select>
                        </div>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-3">
                        <div className="field">
                            <label htmlFor="acc-item-price">Price per unit</label>
                            <Input id="acc-item-price" type="number" min={0} step="0.01" required value={acceptModal.unitPrice}
                                onChange={(e) => setAcceptModal((p) => ({ ...p, unitPrice: e.target.value }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="acc-item-unit">Unit</label>
                            <Input id="acc-item-unit" maxLength={30} value={acceptModal.unit}
                                onChange={(e) => setAcceptModal((p) => ({ ...p, unit: e.target.value }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="acc-item-sku">SKU (optional)</label>
                            <Input id="acc-item-sku" maxLength={40} value={acceptModal.sku}
                                onChange={(e) => setAcceptModal((p) => ({ ...p, sku: e.target.value }))} />
                        </div>
                    </div>
                    <div className="field">
                        <label htmlFor="acc-item-desc">Description</label>
                        <Textarea id="acc-item-desc" maxLength={400} value={acceptModal.description}
                            onChange={(e) => setAcceptModal((p) => ({ ...p, description: e.target.value }))} />
                    </div>
                    <div className="field">
                        <label htmlFor="acc-item-notes">Admin notes (optional)</label>
                        <Input id="acc-item-notes" maxLength={400} value={acceptModal.adminNotes}
                            onChange={(e) => setAcceptModal((p) => ({ ...p, adminNotes: e.target.value }))} />
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setAcceptModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={acceptModal.saving}>{acceptModal.saving ? "Approving…" : "Approve & Add to Catalog"}</Button>
                    </div>
                </form>
            </Modal>

            <ConfirmActionModal
                open={deleteModal.open}
                onOpenChange={(open) => setDeleteModal((p) => ({ ...p, open }))}
                title="Delete Catalog Item"
                description={deleteModal.item ? `Remove ${deleteModal.item.name} from the Parts & Services catalog?` : ""}
                confirmLabel="Delete item"
                destructive
                busy={deleteModal.busy}
                onConfirm={deleteItem}
            />
        </div>
    );
}
