import { useCallback, useEffect, useMemo, useState } from "react";
import { CarFront, Check, Plus, Power, Search, Sparkles, Tag, Trash2, Wrench, X } from "lucide-react";
import { toast } from "@/components/AppAlerts";
import {
    Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading, Modal, RequiredMark, Select, Textarea
} from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { getCarPriceSummary } from "@/lib/pricing";
import { ConfirmActionModal, formatCurrency, formatDate } from "./constants";

const EMPTY_ITEM = {
    name: "",
    itemType: "part",
    unitPrice: 0,
    vehiclePricesMap: {},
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
    const [makes, setMakes] = useState([]);
    const [models, setModels] = useState([]);
    const [filters, setFilters] = useState({ q: "", itemType: "", isActive: "" });
    const [carFilterMakeId, setCarFilterMakeId] = useState("");
    const [carFilterText, setCarFilterText] = useState("");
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
        vehiclePricesMap: {},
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
            const [itemsRes, reqRes, makesRes, modelsRes] = await Promise.all([
                api.get("/admin/parts", { params }),
                api.get("/admin/parts/requests"),
                api.get("/admin/vehicles/makes"),
                api.get("/admin/vehicles/models")
            ]);
            setItems(itemsRes.items || []);
            setRequests(reqRes.items || []);
            setPendingCount(reqRes.pendingCount ?? 0);
            setMakes(makesRes.items || []);
            setModels(modelsRes.items || []);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [filters]);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    const makeNameMap = useMemo(() => new Map(makes.map((m) => [m.id, m.name])), [makes]);

    const catalogCars = useMemo(() => (
        models
            .map((m) => ({
                id: m.id,
                makeId: m.makeId,
                makeName: m.makeName || makeNameMap.get(m.makeId) || "",
                modelName: m.name,
                vehicleCategory: m.vehicleCategory
            }))
            .sort((a, b) => `${a.makeName} ${a.modelName}`.localeCompare(`${b.makeName} ${b.modelName}`))
    ), [models, makeNameMap]);

    const filteredModalCars = useMemo(() => {
        const q = carFilterText.trim().toLowerCase();
        return catalogCars.filter((c) => (
            (!carFilterMakeId || c.makeId === carFilterMakeId) &&
            (!q || c.modelName.toLowerCase().includes(q) || c.makeName.toLowerCase().includes(q))
        ));
    }, [catalogCars, carFilterMakeId, carFilterText]);

    const openCreate = () => {
        setCarFilterMakeId("");
        setCarFilterText("");
        setItemModal({ open: true, id: null, data: EMPTY_ITEM, saving: false });
    };

    const openEdit = (item) => {
        setCarFilterMakeId("");
        setCarFilterText("");
        const vpMap = {};
        for (const vp of item.vehiclePrices || []) {
            if (vp.modelId) vpMap[vp.modelId] = String(vp.unitPrice ?? "");
        }
        setItemModal({
            open: true,
            id: item.id,
            saving: false,
            data: {
                name: item.name,
                itemType: item.itemType,
                unitPrice: item.unitPrice,
                vehiclePricesMap: vpMap,
                currency: item.currency || "INR",
                unit: item.unit || "unit",
                sku: item.sku || "",
                description: item.description || "",
                isActive: item.isActive
            }
        });
    };

    const mapToVehiclePricesPayload = (vpMap = {}) => (
        Object.entries(vpMap)
            .filter(([, val]) => val !== "" && val !== null && val !== undefined && Number.isFinite(Number(val)))
            .map(([modelId, val]) => ({ modelId, unitPrice: Number(val) }))
    );

    const fillEmptyCarsWithDefault = () => {
        setItemModal((p) => {
            const defVal = String(Number(p.data.unitPrice) || 0);
            const nextMap = { ...p.data.vehiclePricesMap };
            for (const car of catalogCars) {
                if (nextMap[car.id] === undefined || nextMap[car.id] === "") {
                    nextMap[car.id] = defVal;
                }
            }
            return { ...p, data: { ...p.data, vehiclePricesMap: nextMap } };
        });
    };

    const saveItem = async (e) => {
        e.preventDefault();
        setItemModal((p) => ({ ...p, saving: true }));
        const d = itemModal.data;
        const vehiclePrices = mapToVehiclePricesPayload(d.vehiclePricesMap);
        const fallbackPrice = Number(d.unitPrice) || (vehiclePrices[0]?.unitPrice ?? 0);
        const payload = {
            name: d.name.trim(),
            itemType: d.itemType,
            unitPrice: fallbackPrice,
            vehiclePrices,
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
        const vpMap = {};
        if (reqItem.vehicleModelId) {
            vpMap[reqItem.vehicleModelId] = String(reqItem.suggestedPrice ?? 0);
        }
        setAcceptModal({
            open: true,
            request: reqItem,
            name: reqItem.name,
            itemType: reqItem.itemType || "part",
            unitPrice: reqItem.suggestedPrice ?? 0,
            vehiclePricesMap: vpMap,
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
                vehiclePrices: mapToVehiclePricesPayload(acceptModal.vehiclePricesMap),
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
                        description="When an inspector submits a part or service not listed in your catalog, it appears here so you can set car-wise prices and approve it." />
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
                                        {(r.vehicleMakeName || r.vehicleModelName) && (
                                            <Badge variant="neutral">{[r.vehicleMakeName, r.vehicleModelName].filter(Boolean).join(" ")}</Badge>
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
                                        <Button type="button" variant="outline" className="min-h-9 px-3 text-xs text-destructive border-danger-border"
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
                            description="Add standard spare parts and workshop services with brand and car-specific prices from your Car Catalog."
                            action={<Button type="button" onClick={openCreate}><Plus size={16} /> Add Part / Service</Button>} />
                    ) : (
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {items.map((item) => {
                                const summary = getCarPriceSummary(item);
                                return (
                                    <Card key={item.id} className="flex flex-col justify-between gap-4">
                                        <div className="grid gap-2">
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
                                            {summary ? (
                                                <div className="text-sm">
                                                    <p className="font-bold text-primary">
                                                        {summary.min === summary.max
                                                            ? formatCurrency(summary.min, item.currency)
                                                            : `${formatCurrency(summary.min, item.currency)} – ${formatCurrency(summary.max, item.currency)}`}
                                                        <span className="text-xs font-normal text-muted-foreground"> / {item.unit || "unit"}</span>
                                                    </p>
                                                    <p className="text-xs text-muted-foreground">
                                                        {summary.count} car price(s) · Default: {formatCurrency(item.unitPrice, item.currency)}
                                                    </p>
                                                </div>
                                            ) : (
                                                <p className="text-lg font-bold text-primary">
                                                    {formatCurrency(item.unitPrice, item.currency)}
                                                    <span className="text-xs font-normal text-muted-foreground"> / {item.unit || "unit"} (Default)</span>
                                                </p>
                                            )}
                                            {(item.vehiclePrices || []).length > 0 && (
                                                <div className="flex flex-wrap gap-1">
                                                    {item.vehiclePrices.slice(0, 4).map((vp) => (
                                                        <span key={vp.modelId} className="rounded bg-muted px-2 py-0.5 text-[11px]">
                                                            {vp.makeName} {vp.modelName}: {formatCurrency(vp.unitPrice, item.currency)}
                                                        </span>
                                                    ))}
                                                    {item.vehiclePrices.length > 4 && (
                                                        <span className="text-[11px] text-muted-foreground">+{item.vehiclePrices.length - 4} more</span>
                                                    )}
                                                </div>
                                            )}
                                            {item.sku && <p className="font-mono text-xs text-muted-foreground">SKU: {item.sku}</p>}
                                            {item.description && <p className="text-xs text-muted-foreground">{item.description}</p>}
                                        </div>
                                        <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-border pt-3">
                                            <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" onClick={() => openEdit(item)}>Edit</Button>
                                            <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" onClick={() => void toggleStatus(item)}>
                                                <Power size={13} /> {item.isActive ? "Deactivate" : "Activate"}
                                            </Button>
                                            <Button type="button" variant="outline" className="min-h-8 px-2 text-xs text-destructive border-danger-border"
                                                aria-label={`Delete ${item.name}`}
                                                onClick={() => setDeleteModal({ open: true, item, busy: false })}>
                                                <Trash2 size={13} />
                                            </Button>
                                        </div>
                                    </Card>
                                );
                            })}
                        </div>
                    )}
                </>
            )}

            {/* Add / Edit Part or Service Modal */}
            <Modal open={itemModal.open} onOpenChange={(open) => setItemModal((p) => ({ ...p, open }))}
                title={itemModal.id ? "Edit Part / Service" : "Add Part / Service"} size="max-w-2xl">
                <form className="grid gap-4" onSubmit={saveItem}>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="part-name">Item name<RequiredMark /></label>
                            <Input id="part-name" required minLength={2} maxLength={140} placeholder="e.g. Synthetic Engine Oil 5W-30"
                                value={d.name} onChange={(e) => setItemModal((p) => ({ ...p, data: { ...p.data, name: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="part-type">Category type<RequiredMark /></label>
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
                            <label htmlFor="part-price">Default price (fallback)<RequiredMark /></label>
                            <Input id="part-price" type="number" min={0} step="0.01" value={d.unitPrice}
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

                    <div className="grid gap-3 rounded-lg border border-gold-border bg-cream p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                                    <CarFront size={16} className="text-primary" /> Car-Wise Prices (from Car Catalog)
                                </span>
                                <p className="text-xs text-muted-foreground">
                                    Set exact prices per brand &amp; car model. Guests and customers see the exact price for their selected car.
                                </p>
                            </div>
                            <Button type="button" variant="outline" className="min-h-8 bg-white px-2.5 text-xs"
                                onClick={fillEmptyCarsWithDefault}>
                                Fill Empty with Default
                            </Button>
                        </div>

                        {catalogCars.length === 0 ? (
                            <p className="text-xs text-muted-foreground">Add car companies &amp; models in Car Catalog to enter car-specific prices.</p>
                        ) : (
                            <>
                                <div className="grid gap-2 sm:grid-cols-2">
                                    <Select aria-label="Filter cars by company" className="bg-white" value={carFilterMakeId}
                                        onChange={(e) => setCarFilterMakeId(e.target.value)}>
                                        <option value="">All car companies ({makes.length})</option>
                                        {makes.map((mk) => <option key={mk.id} value={mk.id}>{mk.name}</option>)}
                                    </Select>
                                    <Input className="bg-white" placeholder="Filter car model…" value={carFilterText}
                                        onChange={(e) => setCarFilterText(e.target.value)} />
                                </div>
                                <div className="grid max-h-56 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                                    {filteredModalCars.map((car) => (
                                        <div key={car.id} className="flex items-center justify-between gap-2 rounded border border-border bg-white px-2.5 py-2 text-xs">
                                            <label htmlFor={`car-price-${car.id}`} className="min-w-0 flex-1 cursor-pointer">
                                                <span className="block truncate font-semibold">{car.makeName} {car.modelName}</span>
                                                <span className="text-[11px] uppercase text-muted-foreground">{car.vehicleCategory}</span>
                                            </label>
                                            <Input
                                                id={`car-price-${car.id}`}
                                                aria-label={`Price for ${car.makeName} ${car.modelName}`}
                                                type="number"
                                                min={0}
                                                step="0.01"
                                                placeholder={String(d.unitPrice || 0)}
                                                className="h-8 w-28 px-2 text-right text-xs"
                                                value={d.vehiclePricesMap?.[car.id] ?? ""}
                                                onChange={(e) => setItemModal((p) => ({
                                                    ...p,
                                                    data: {
                                                        ...p.data,
                                                        vehiclePricesMap: {
                                                            ...(p.data.vehiclePricesMap || {}),
                                                            [car.id]: e.target.value
                                                        }
                                                    }
                                                }))}
                                            />
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}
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
                description="Review or adjust the item name, default price, and car-specific prices before adding to the catalog."
                size="max-w-xl">
                <form className="grid gap-4" onSubmit={submitAcceptRequest}>
                    {(acceptModal.request?.vehicleMakeName || acceptModal.request?.vehicleModelName) && (
                        <p className="notice text-xs">
                            Requested during booking for{" "}
                            <strong>{[acceptModal.request.vehicleMakeName, acceptModal.request.vehicleModelName].filter(Boolean).join(" ")}</strong>.
                        </p>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="acc-item-name">Item name<RequiredMark /></label>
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
                            <label htmlFor="acc-item-price">Default price<RequiredMark /></label>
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
                    {catalogCars.length > 0 && (
                        <div className="grid gap-2 rounded-lg border border-border bg-muted/30 p-3">
                            <span className="text-xs font-semibold">Car-specific prices (optional)</span>
                            <div className="grid max-h-40 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                                {catalogCars.map((car) => (
                                    <div key={car.id} className="flex items-center justify-between gap-2 rounded border border-border bg-white px-2.5 py-1.5 text-xs">
                                        <span className="truncate font-medium">{car.makeName} {car.modelName}</span>
                                        <Input
                                            type="number"
                                            min={0}
                                            step="0.01"
                                            aria-label={`Accept price for ${car.makeName} ${car.modelName}`}
                                            placeholder={String(acceptModal.unitPrice || 0)}
                                            className="h-7 w-24 px-1.5 text-right text-xs"
                                            value={acceptModal.vehiclePricesMap?.[car.id] ?? ""}
                                            onChange={(e) => setAcceptModal((p) => ({
                                                ...p,
                                                vehiclePricesMap: { ...(p.vehiclePricesMap || {}), [car.id]: e.target.value }
                                            }))}
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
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
