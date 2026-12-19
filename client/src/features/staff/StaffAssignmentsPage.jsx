import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Check, ClipboardCheck, FileText, Inbox, MapPin, Phone, Plus, RefreshCw, Trash2, Wrench, X } from "lucide-react";
import { toast } from "@/components/AppAlerts";
import { InvoiceBillModal } from "@/components/InvoiceBillModal";
import { LocationPickerMap } from "@/components/LocationPickerMap";
import { TechnicianPicker } from "@/components/TechnicianPicker";
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading, Modal, RequiredMark, Select, Textarea } from "@/components/ui/primitives";
import { ConfirmActionModal, formatCurrency, formatDate, parseCommaList } from "@/features/admin/constants";
import { api } from "@/lib/api";
import { computePackageDiscount, resolveCatalogItemPrice } from "@/lib/pricing";

const EMPTY_PART = { catalogItemId: null, name: "", quantity: 1, estimatedUnitCost: 0, isManualNewItem: true, notes: "" };
const EMPTY_CUSTOM_SERVICE = { catalogItemId: null, name: "", estimatedCost: 0, isManualNewItem: true, notes: "" };

const EMPTY_REPORT = {
    otp: "",
    findings: "",
    recommendedServices: "",
    planModified: false,
    modifiedPackagePrice: "",
    selectedChecklist: [],
    addedCustomServices: [],
    requiresParts: false,
    requiredParts: [{ ...EMPTY_PART }],
    estimatedLaborCost: 0,
    preferredTechnicianId: ""
};

export function StaffAssignmentsPage({ role = "inspector", mode = "incoming" }) {
    const isInspector = role === "inspector";
    const [data, setData] = useState({ incoming: [], assigned: [], history: [] });
    const [catalogItems, setCatalogItems] = useState([]);
    const [technicians, setTechnicians] = useState([]);
    const [staffLocation, setStaffLocation] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [busyId, setBusyId] = useState(null);
    const [rejectModal, setRejectModal] = useState({ open: false, offer: null, busy: false });

    // Inspector report + OTP modal
    const [reportModal, setReportModal] = useState({ open: false, offer: null, form: EMPTY_REPORT, saving: false });

    // Technician edit parts/package + complete OTP modals
    const [techEditModal, setTechEditModal] = useState({ open: false, offer: null, form: EMPTY_REPORT, saving: false });
    const [completeModal, setCompleteModal] = useState({ open: false, offer: null, otp: "", serviceNotes: "", saving: false });
    const [recentInvoice, setRecentInvoice] = useState(null);
    const [billModal, setBillModal] = useState({ open: false, invoice: null });

    const load = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        setError("");
        try {
            const [res, availRes, catalogRes, techRes] = await Promise.all([
                api.get(`/${role}/assignments`),
                api.get(`/${role}/availability`).catch(() => null),
                api.get(`/${role}/catalog-items`).catch(() => ({ items: [] })),
                isInspector ? api.get("/inspector/technicians").catch(() => ({ items: [] })) : Promise.resolve({ items: [] })
            ]);
            setData(res);
            setCatalogItems(catalogRes?.items || []);
            if (isInspector) {
                setTechnicians(techRes?.items || []);
            }
            if (availRes?.availability?.lastKnownLocation) {
                setStaffLocation(availRes.availability.lastKnownLocation);
            }
        } catch (err) {
            if (!silent) setError(err.message);
        } finally {
            if (!silent) setLoading(false);
        }
    }, [role]);

    useEffect(() => {
        void load(false);
    }, [load]);

    const accept = async (offerId) => {
        setBusyId(offerId);
        try {
            const res = await api.post(`/${role}/assignments/${offerId}/accept`, {});
            toast.success(res.message);
            window.dispatchEvent(new Event("carsarthi:counts-dirty"));
            await load(true);
        } catch (err) {
            toast.error(err.message);
        } finally {
            setBusyId(null);
        }
    };

    const reject = async (reason) => {
        if (!rejectModal.offer) return;
        setRejectModal((p) => ({ ...p, busy: true }));
        try {
            const res = await api.post(`/${role}/assignments/${rejectModal.offer.id}/reject`, { reason });
            toast.info(res.message);
            setRejectModal({ open: false, offer: null, busy: false });
            await load(true);
        } catch (err) {
            toast.error(err.message);
            setRejectModal((p) => ({ ...p, busy: false }));
        }
    };

    const buildPlanPartsPayload = (f, bookingPkg) => {
        const originalChecklist = bookingPkg?.includedChecklist || [];
        const customServices = f.planModified
            ? f.addedCustomServices.filter((s) => s.name.trim()).map((s) => ({
                catalogItemId: s.catalogItemId || null,
                name: s.name.trim(),
                estimatedCost: Number(s.estimatedCost) || 0,
                isManualNewItem: !s.catalogItemId,
                notes: s.notes.trim()
            }))
            : [];
        const parts = f.requiresParts
            ? f.requiredParts.filter((p) => p.name.trim()).map((p) => ({
                catalogItemId: p.catalogItemId || null,
                name: p.name.trim(),
                quantity: Number(p.quantity) || 1,
                estimatedUnitCost: Number(p.estimatedUnitCost) || 0,
                isManualNewItem: !p.catalogItemId,
                notes: p.notes.trim()
            }))
            : [];
        const retainedChecklistItems = f.planModified ? f.selectedChecklist : originalChecklist;
        const removedChecklistItems = f.planModified
            ? originalChecklist.filter((item) => !f.selectedChecklist.includes(item))
            : [];
        const modifiedPkgPrice = f.planModified && f.modifiedPackagePrice !== ""
            ? Number(f.modifiedPackagePrice)
            : null;
        return {
            parts,
            customServices,
            payload: {
                planModified: Boolean(f.planModified),
                ...(f.planModified ? {
                    modifiedPackagePrice: modifiedPkgPrice,
                    retainedChecklistItems,
                    removedChecklistItems,
                    addedCustomServices: customServices
                } : {}),
                requiresParts: Boolean(f.requiresParts && parts.length > 0),
                requiredParts: parts,
                estimatedLaborCost: Number(f.estimatedLaborCost) || 0
            }
        };
    };

    const submitReport = async (e) => {
        e.preventDefault();
        if (!reportModal.offer) return;
        const f = reportModal.form;
        const { parts, payload } = buildPlanPartsPayload(f, reportModal.offer?.booking?.packageSnapshot);

        if (f.requiresParts && parts.length === 0) {
            toast.error("Add at least one required part or uncheck 'Parts replacement required'.");
            return;
        }

        setReportModal((p) => ({ ...p, saving: true }));
        try {
            const res = await api.post(`/inspector/assignments/${reportModal.offer.id}/report`, {
                otp: f.otp.trim(),
                findings: f.findings.trim(),
                recommendedServices: parseCommaList(f.recommendedServices),
                ...payload,
                preferredTechnicianId: f.preferredTechnicianId || null
            });
            toast.success(res.message);
            setReportModal({ open: false, offer: null, form: EMPTY_REPORT, saving: false });
            window.dispatchEvent(new Event("carsarthi:counts-dirty"));
            await load(true);
        } catch (err) {
            toast.error(err.message);
            setReportModal((p) => ({ ...p, saving: false }));
        }
    };

    const submitTechItemsUpdate = async (e) => {
        e.preventDefault();
        if (!techEditModal.offer) return;
        const f = techEditModal.form;
        const { parts, payload } = buildPlanPartsPayload(f, techEditModal.offer?.booking?.packageSnapshot);

        if (f.requiresParts && parts.length === 0) {
            toast.error("Add at least one part or uncheck 'Parts replacement required'.");
            return;
        }

        setTechEditModal((p) => ({ ...p, saving: true }));
        try {
            const res = await api.patch(`/technician/assignments/${techEditModal.offer.id}/items`, payload);
            toast.success(res.message);
            setTechEditModal({ open: false, offer: null, form: EMPTY_REPORT, saving: false });
            await load(true);
        } catch (err) {
            toast.error(err.message);
            setTechEditModal((p) => ({ ...p, saving: false }));
        }
    };

    const submitComplete = async (e) => {
        e.preventDefault();
        if (!completeModal.offer) return;
        setCompleteModal((p) => ({ ...p, saving: true }));
        try {
            const res = await api.post(`/technician/assignments/${completeModal.offer.id}/complete`, {
                otp: completeModal.otp.trim(),
                serviceNotes: completeModal.serviceNotes.trim()
            });
            toast.success(res.message);
            setRecentInvoice(res.invoice || null);
            setCompleteModal({ open: false, offer: null, otp: "", serviceNotes: "", saving: false });
            await load(true);
        } catch (err) {
            toast.error(err.message);
            setCompleteModal((p) => ({ ...p, saving: false }));
        }
    };

    if (loading) return <Loading label="Loading assignments…" />;

    const items = mode === "incoming" ? data.incoming : mode === "assigned" ? data.assigned : data.history;
    const emptyTitle =
        mode === "incoming" ? `No incoming ${isInspector ? "inspection" : "service"} requests` :
            mode === "assigned" ? `No assigned ${isInspector ? "inspections" : "services"} yet` :
                `No ${isInspector ? "inspection" : "service"} history yet`;

    const resolveChecklistItemCarPrice = (svcItem, snap, veh) => {
        const entry = (snap?.includedItems || []).find((i) => i.name === svcItem);
        const liveCat = catalogItems.find((c) =>
            (entry?.catalogItemId && c.id === String(entry.catalogItemId)) ||
            c.name.trim().toLowerCase() === svcItem.trim().toLowerCase()
        );
        if (liveCat) {
            const qty = Number(entry?.quantity ?? 1);
            return {
                unitPrice: resolveCatalogItemPrice(liveCat, veh).unitPrice,
                quantity: qty
            };
        }
        if (entry) {
            return {
                unitPrice: Number(entry.unitPrice ?? 0),
                quantity: Number(entry.quantity ?? 1)
            };
        }
        return null;
    };

    const computePackagePriceForSelection = (selectedNames, snap, veh) => {
        const checklist = snap?.includedChecklist || [];
        const hasCatalogEntries = checklist.some((name) => resolveChecklistItemCarPrice(name, snap, veh) !== null);
        if (!hasCatalogEntries) return Number(snap?.basePrice ?? 0);
        const retainedSubtotal = selectedNames.reduce((sum, name) => {
            const resolved = resolveChecklistItemCarPrice(name, snap, veh);
            return resolved ? sum + resolved.unitPrice * resolved.quantity : sum;
        }, 0);
        const discountAmt = computePackageDiscount(retainedSubtotal, snap?.discountType, snap?.discountValue);
        return Math.max(0, Number((retainedSubtotal - discountAmt).toFixed(2)));
    };

    const catalogParts = catalogItems.filter((item) => item.itemType === "part");
    const catalogServices = catalogItems.filter((item) => item.itemType === "service");

    const openTechEditModal = (item) => {
        const b = item.booking;
        const rep = b.inspectionReport || {};
        const snap = b.packageSnapshot || {};
        const retained = rep.planModified && rep.retainedChecklistItems?.length
            ? [...rep.retainedChecklistItems]
            : [...(snap.includedChecklist || [])];
        const modPrice = rep.planModified && rep.modifiedPackagePrice !== null && rep.modifiedPackagePrice !== undefined
            ? String(rep.modifiedPackagePrice)
            : String(computePackagePriceForSelection(retained, snap, b.vehicleSnapshot));
        const customSvcs = (rep.addedCustomServices || []).map((s) => ({
            catalogItemId: s.catalogItemId || null,
            name: s.name || "",
            estimatedCost: Number(s.estimatedCost ?? 0),
            isManualNewItem: !s.catalogItemId,
            notes: s.notes || ""
        }));
        const reqParts = (rep.requiredParts || []).length
            ? rep.requiredParts.map((part) => ({
                catalogItemId: part.catalogItemId || null,
                name: part.name || "",
                quantity: Number(part.quantity ?? 1),
                estimatedUnitCost: Number(part.estimatedUnitCost ?? 0),
                isManualNewItem: !part.catalogItemId,
                notes: part.notes || ""
            }))
            : [{ ...EMPTY_PART }];
        setTechEditModal({
            open: true,
            offer: item,
            form: {
                ...EMPTY_REPORT,
                planModified: Boolean(rep.planModified),
                selectedChecklist: retained,
                modifiedPackagePrice: modPrice,
                addedCustomServices: customSvcs,
                requiresParts: Boolean(rep.requiresParts && (rep.requiredParts || []).length > 0),
                requiredParts: reqParts,
                estimatedLaborCost: Number(rep.estimatedLaborCost ?? 0)
            },
            saving: false
        });
    };

    const addCatalogServiceTo = (setter, catalogId, veh) => {
        const picked = catalogServices.find((item) => item.id === catalogId);
        if (!picked) return;
        const resolved = resolveCatalogItemPrice(picked, veh);
        setter((p) => ({
            ...p,
            form: {
                ...p.form,
                planModified: true,
                addedCustomServices: [
                    ...p.form.addedCustomServices,
                    { catalogItemId: picked.id, name: picked.name, estimatedCost: resolved.unitPrice, isManualNewItem: false, notes: "" }
                ]
            }
        }));
    };

    const addCatalogPartTo = (setter, catalogId, veh) => {
        const picked = catalogParts.find((item) => item.id === catalogId);
        if (!picked) return;
        const resolved = resolveCatalogItemPrice(picked, veh);
        setter((p) => {
            const existing = p.form.requiredParts.filter((row) => row.name.trim() || row.catalogItemId);
            return {
                ...p,
                form: {
                    ...p.form,
                    requiresParts: true,
                    requiredParts: [
                        ...existing,
                        { catalogItemId: picked.id, name: picked.name, quantity: 1, estimatedUnitCost: resolved.unitPrice, isManualNewItem: false, notes: "" }
                    ]
                }
            };
        });
    };

    const renderPlanAndPartsFields = (modalState, setter, idPrefix) => {
        const mf = modalState.form;
        const bookingObj = modalState.offer?.booking;
        const veh = bookingObj?.vehicleSnapshot || null;
        const pkgSnap = bookingObj?.packageSnapshot;
        const hasManualSvc = mf.planModified && mf.addedCustomServices.some((s) => !s.catalogItemId);
        const hasManualPrt = mf.requiresParts && mf.requiredParts.some((p) => !p.catalogItemId);
        const customSvcsSum = mf.planModified
            ? mf.addedCustomServices.filter((s) => s.name.trim()).reduce((sum, s) => sum + (Number(s.estimatedCost) || 0), 0)
            : 0;
        const partsSum = mf.requiresParts
            ? mf.requiredParts.reduce((sum, p) => sum + ((Number(p.quantity) || 0) * (Number(p.estimatedUnitCost) || 0)), 0)
            : 0;
        const totalEst = (Number(mf.estimatedLaborCost) || 0) + partsSum + customSvcsSum;

        return (
            <>
                <div className="grid gap-3 rounded-lg border border-gold-border bg-cream p-3.5">
                    <label className="inline-flex items-center gap-2 text-sm font-semibold">
                        <input type="checkbox" className="accent-primary" checked={mf.planModified}
                            onChange={(e) => setter((p) => ({ ...p, form: { ...p.form, planModified: e.target.checked } }))} />
                        Modify selected package plan for this customer
                    </label>

                    {mf.planModified && (
                        <div className="grid gap-3">
                            {veh && (
                                <p className="text-xs font-semibold text-primary">
                                    Showing car-specific prices for {veh.makeName} {veh.modelName}
                                </p>
                            )}
                            {(pkgSnap?.includedChecklist?.length || 0) > 0 && (
                                <div className="grid gap-1.5">
                                    <span className="text-xs font-semibold text-foreground">
                                        Package services ({pkgSnap.name}) — uncheck items not wanted
                                    </span>
                                    <div className="grid gap-1.5 sm:grid-cols-2">
                                        {pkgSnap.includedChecklist.map((svcItem) => {
                                            const checked = mf.selectedChecklist.includes(svcItem);
                                            const resolvedItem = resolveChecklistItemCarPrice(svcItem, pkgSnap, veh);
                                            return (
                                                <label key={svcItem} className="flex items-center justify-between gap-2 rounded border border-border bg-white px-2.5 py-1.5 text-xs">
                                                    <span className="flex items-center gap-2">
                                                        <input
                                                            type="checkbox"
                                                            className="accent-primary"
                                                            checked={checked}
                                                            onChange={(e) => setter((p) => {
                                                                const nextSelected = e.target.checked
                                                                    ? [...p.form.selectedChecklist, svcItem]
                                                                    : p.form.selectedChecklist.filter((x) => x !== svcItem);
                                                                const nextModifiedPrice = computePackagePriceForSelection(
                                                                    nextSelected,
                                                                    p.offer?.booking?.packageSnapshot,
                                                                    p.offer?.booking?.vehicleSnapshot
                                                                );
                                                                return {
                                                                    ...p,
                                                                    form: {
                                                                        ...p.form,
                                                                        selectedChecklist: nextSelected,
                                                                        modifiedPackagePrice: String(nextModifiedPrice)
                                                                    }
                                                                };
                                                            })}
                                                        />
                                                        <span className={checked ? "" : "line-through text-muted-foreground"}>{svcItem}</span>
                                                    </span>
                                                    {resolvedItem && (
                                                        <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
                                                            {formatCurrency(resolvedItem.unitPrice * resolvedItem.quantity, pkgSnap?.currency || "INR")}
                                                        </span>
                                                    )}
                                                </label>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            <div className="field max-w-xs">
                                <label htmlFor={`${idPrefix}-modified-pkg-price`} className="text-xs">Modified package price (for this booking)</label>
                                <Input
                                    id={`${idPrefix}-modified-pkg-price`}
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={mf.modifiedPackagePrice}
                                    onChange={(e) => setter((p) => ({ ...p, form: { ...p.form, modifiedPackagePrice: e.target.value } }))}
                                />
                            </div>

                            <div className="grid gap-2">
                                <span className="text-xs font-semibold text-foreground">Add extra services (from Admin catalog or manual request)</span>
                                {catalogServices.length > 0 && (
                                    <Select
                                        aria-label="Select extra service from admin catalog"
                                        value=""
                                        onChange={(e) => { if (e.target.value) addCatalogServiceTo(setter, e.target.value, veh); }}
                                    >
                                        <option value="">+ Select service from Admin catalog (auto-sets price)…</option>
                                        {catalogServices.map((svc) => (
                                            <option key={svc.id} value={svc.id}>
                                                {svc.name} — {formatCurrency(resolveCatalogItemPrice(svc, veh).unitPrice, svc.currency)}
                                            </option>
                                        ))}
                                    </Select>
                                )}
                                {mf.addedCustomServices.map((svc, idx) => (
                                    <div key={idx} className="grid gap-2 sm:grid-cols-[1.6fr_0.9fr_1.2fr_auto] items-end rounded border border-border bg-white p-2.5">
                                        <div className="field">
                                            <label className="text-xs">{svc.catalogItemId ? "Catalog service" : "Manual service name"}</label>
                                            <Input value={svc.name} readOnly={Boolean(svc.catalogItemId)} placeholder="e.g. Underbody anti-rust wash"
                                                onChange={(e) => setter((p) => {
                                                    const next = [...p.form.addedCustomServices];
                                                    next[idx] = { ...next[idx], name: e.target.value };
                                                    return { ...p, form: { ...p.form, addedCustomServices: next } };
                                                })} />
                                        </div>
                                        <div className="field">
                                            <label className="text-xs">Cost {svc.catalogItemId ? "(Auto)" : ""}</label>
                                            <Input type="number" min={0} step="0.01" readOnly={Boolean(svc.catalogItemId)} value={svc.estimatedCost}
                                                onChange={(e) => setter((p) => {
                                                    const next = [...p.form.addedCustomServices];
                                                    next[idx] = { ...next[idx], estimatedCost: e.target.value };
                                                    return { ...p, form: { ...p.form, addedCustomServices: next } };
                                                })} />
                                        </div>
                                        <div className="field">
                                            <label className="text-xs">Notes</label>
                                            <Input value={svc.notes} placeholder="Optional note"
                                                onChange={(e) => setter((p) => {
                                                    const next = [...p.form.addedCustomServices];
                                                    next[idx] = { ...next[idx], notes: e.target.value };
                                                    return { ...p, form: { ...p.form, addedCustomServices: next } };
                                                })} />
                                        </div>
                                        <Button type="button" variant="outline" className="min-h-11 px-2.5 text-destructive"
                                            onClick={() => setter((p) => ({
                                                ...p,
                                                form: { ...p.form, addedCustomServices: p.form.addedCustomServices.filter((_, i) => i !== idx) }
                                            }))}>
                                            <Trash2 size={14} />
                                        </Button>
                                    </div>
                                ))}
                                {hasManualSvc && (
                                    <p role="note" className="rounded border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning">
                                        If you don't know the actual price, just ask about the part or price to admin then add. Manual items are sent to Admin as a new item request.
                                    </p>
                                )}
                                <Button type="button" variant="outline" className="justify-self-start min-h-9 px-3 text-xs bg-white"
                                    onClick={() => setter((p) => ({
                                        ...p,
                                        form: { ...p.form, addedCustomServices: [...p.form.addedCustomServices, { ...EMPTY_CUSTOM_SERVICE }] }
                                    }))}>
                                    <Plus size={14} /> Add Manual Service (Not in list)
                                </Button>
                            </div>
                        </div>
                    )}
                </div>

                <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3.5">
                    <label className="inline-flex items-center gap-2 text-sm font-semibold">
                        <input type="checkbox" className="accent-primary" checked={mf.requiresParts}
                            onChange={(e) => setter((p) => ({ ...p, form: { ...p.form, requiresParts: e.target.checked } }))} />
                        Parts replacement required
                    </label>

                    {mf.requiresParts && (
                        <div className="grid gap-2.5">
                            {catalogParts.length > 0 && (
                                <Select
                                    aria-label="Select required part from admin catalog"
                                    value=""
                                    onChange={(e) => { if (e.target.value) addCatalogPartTo(setter, e.target.value, veh); }}
                                >
                                    <option value="">+ Select part from Admin catalog (auto-sets price)…</option>
                                    {catalogParts.map((partItem) => (
                                        <option key={partItem.id} value={partItem.id}>
                                            {partItem.name} — {formatCurrency(resolveCatalogItemPrice(partItem, veh).unitPrice, partItem.currency)} / {partItem.unit || "unit"}
                                        </option>
                                    ))}
                                </Select>
                            )}
                            {mf.requiredParts.map((part, idx) => (
                                <div key={idx} className="grid gap-2 sm:grid-cols-[1.6fr_0.6fr_0.9fr_1.2fr_auto] items-end rounded border border-border bg-card p-2.5">
                                    <div className="field">
                                        <label className="text-xs">{part.catalogItemId ? "Catalog part" : "Manual part name"}<RequiredMark /></label>
                                        <Input required readOnly={Boolean(part.catalogItemId)} value={part.name} placeholder="Brake pad set"
                                            onChange={(e) => setter((p) => {
                                                const next = [...p.form.requiredParts];
                                                next[idx] = { ...next[idx], name: e.target.value };
                                                return { ...p, form: { ...p.form, requiredParts: next } };
                                            })} />
                                    </div>
                                    <div className="field">
                                        <label className="text-xs">Qty<RequiredMark /></label>
                                        <Input type="number" min={1} max={100} required value={part.quantity}
                                            onChange={(e) => setter((p) => {
                                                const next = [...p.form.requiredParts];
                                                next[idx] = { ...next[idx], quantity: e.target.value };
                                                return { ...p, form: { ...p.form, requiredParts: next } };
                                            })} />
                                    </div>
                                    <div className="field">
                                        <label className="text-xs">Unit cost {part.catalogItemId ? "(Auto)" : ""}<RequiredMark /></label>
                                        <Input type="number" min={0} step="0.01" required readOnly={Boolean(part.catalogItemId)} value={part.estimatedUnitCost}
                                            onChange={(e) => setter((p) => {
                                                const next = [...p.form.requiredParts];
                                                next[idx] = { ...next[idx], estimatedUnitCost: e.target.value };
                                                return { ...p, form: { ...p.form, requiredParts: next } };
                                            })} />
                                    </div>
                                    <div className="field">
                                        <label className="text-xs">Notes</label>
                                        <Input value={part.notes} placeholder="OEM"
                                            onChange={(e) => setter((p) => {
                                                const next = [...p.form.requiredParts];
                                                next[idx] = { ...next[idx], notes: e.target.value };
                                                return { ...p, form: { ...p.form, requiredParts: next } };
                                            })} />
                                    </div>
                                    <Button type="button" variant="outline" className="min-h-11 px-2.5 text-destructive"
                                        disabled={mf.requiredParts.length <= 1}
                                        onClick={() => setter((p) => ({
                                            ...p,
                                            form: { ...p.form, requiredParts: p.form.requiredParts.filter((_, i) => i !== idx) }
                                        }))}>
                                        <Trash2 size={14} />
                                    </Button>
                                </div>
                            ))}
                            {hasManualPrt && (
                                <p role="note" className="rounded border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning">
                                    If you don't know the actual price, just ask about the part or price to admin then add. Manual parts are sent to Admin as a new item request.
                                </p>
                            )}
                            <Button type="button" variant="outline" className="justify-self-start min-h-9 px-3 text-xs"
                                onClick={() => setter((p) => ({
                                    ...p,
                                    form: { ...p.form, requiredParts: [...p.form.requiredParts, { ...EMPTY_PART }] }
                                }))}>
                                <Plus size={14} /> Add Manual Part (Not in list)
                            </Button>
                        </div>
                    )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2 items-end">
                    <div className="field">
                        <label htmlFor={`${idPrefix}-labor`}>Estimated labor cost</label>
                        <Input id={`${idPrefix}-labor`} type="number" min={0} step="0.01" value={mf.estimatedLaborCost}
                            onChange={(e) => setter((p) => ({ ...p, form: { ...p.form, estimatedLaborCost: e.target.value } }))} />
                    </div>
                    <div className="rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-sm">
                        Additional Parts &amp; Labor: <strong>{formatCurrency(totalEst, pkgSnap?.currency || "INR")}</strong>
                    </div>
                </div>
            </>
        );
    };

    const rf = reportModal.form;

    return (
        <div className="grid gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                    {mode === "incoming"
                        ? `Nearby ${isInspector ? "inspection" : "service"} requests offered exclusively to you.`
                        : mode === "assigned"
                            ? `Active jobs. Verify the customer's 6-digit OTP on-site to ${isInspector ? "submit your report and request customer approval" : "complete the service and issue the PDF bill"}.`
                            : "Completed, declined, or expired assignments."}
                </p>
                <Button type="button" variant="outline" onClick={() => void load(false)}><RefreshCw size={15} /> Refresh</Button>
            </div>

            <ErrorBanner message={error} onRetry={() => void load(false)} />

            <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="warning">Pending: {data.incoming?.length || 0}</Badge>
                <Badge variant="info">In-Process Queue: {data.assigned?.length || 0}</Badge>
                <Badge variant="success">Completed: {data.history?.filter((h) => h.status === "completed").length || 0}</Badge>
            </div>

            {!isInspector && recentInvoice && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success-border bg-success-soft p-4 text-sm">
                    <div>
                        <div className="flex flex-wrap items-center gap-2 font-semibold text-success">
                            <span>PDF Invoice Generated:</span>
                            <span className="font-mono">{recentInvoice.invoiceNumber}</span>
                            <span>({formatCurrency(recentInvoice.totalAmount, recentInvoice.currency)})</span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Booking {recentInvoice.bookingReference} completed. Email delivery: {recentInvoice.emailDeliveryStatus}.
                        </p>
                    </div>
                    <Button type="button" variant="outline" className="bg-white" onClick={() => setBillModal({ open: true, invoice: recentInvoice })}>
                        <FileText size={15} /> View Bill
                    </Button>
                </div>
            )}

            {items.length === 0 ? (
                <EmptyState icon={mode === "incoming" ? Inbox : isInspector ? ClipboardCheck : Wrench} title={emptyTitle}
                    description={mode === "incoming" ? "Make sure your Availability is set to Available with a location pin." : undefined} />
            ) : (
                <div className="grid gap-5">
                    {items.map((item, idx) => {
                        const b = item.booking;
                        if (!b) return null;
                        const unlocked = item.status === "accepted" || item.status === "completed";
                        return (
                            <Card key={item.id} className="grid gap-4">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            {mode === "assigned" && (
                                                <Badge variant={idx === 0 ? "info" : "neutral"}>
                                                    {idx === 0 ? `Queue #${idx + 1} · Active Now` : `Queue #${idx + 1} · Up Next`}
                                                </Badge>
                                            )}
                                            <span className="font-mono text-xs font-semibold text-primary">{b.bookingReference}</span>
                                        </div>
                                        <h3 className="mt-0.5 text-lg font-semibold">{b.packageSnapshot.name}</h3>
                                        <p className="text-sm text-muted-foreground">
                                            {b.vehicleSnapshot.makeName} {b.vehicleSnapshot.modelName} ({b.vehicleSnapshot.vehicleCategory}) ·{" "}
                                            {formatCurrency(b.packageSnapshot.basePrice, b.packageSnapshot.currency)}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {item.distanceKm !== null && item.distanceKm !== undefined && (
                                            <Badge variant="info">{item.distanceKm} km away</Badge>
                                        )}
                                        <Badge variant={item.status === "accepted" ? "info" : item.status === "completed" ? "success" : item.status === "pending" ? "warning" : "neutral"}>
                                            {item.status}
                                        </Badge>
                                    </div>
                                </div>

                                <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3.5 text-sm sm:grid-cols-2">
                                    <div className="flex items-start gap-2">
                                        <CalendarDays size={16} className="mt-0.5 shrink-0 text-primary" />
                                        <div>
                                            <div className="font-semibold">{b.scheduledDate} · {b.timeSlot}</div>
                                            {item.status === "pending" && (
                                                <div className="text-xs text-muted-foreground">Offer expires {formatDate(item.expiresAt, true)}</div>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex items-start gap-2">
                                        <MapPin size={16} className="mt-0.5 shrink-0 text-primary" />
                                        <div>
                                            <div className="font-semibold">{b.location.label}</div>
                                            <div className="text-xs text-muted-foreground">{b.location.formattedAddress}</div>
                                        </div>
                                    </div>
                                    {b.customerNotes && (
                                        <div className="sm:col-span-2 border-t border-border pt-2 text-xs">
                                            <span className="font-semibold">Customer notes:</span> {b.customerNotes}
                                        </div>
                                    )}
                                </div>

                                {b.inspectionReport && (
                                    <div className="grid gap-2 rounded-lg border border-border bg-card p-3.5 text-xs">
                                        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-sm">
                                            <span className="flex items-center gap-1.5"><FileText size={15} className="text-primary" /> Inspection Report</span>
                                            <div className="flex flex-wrap items-center gap-2">
                                                {b.quotationDecision?.decision && (
                                                    <Badge variant={
                                                        b.quotationDecision.decision === "approved" ? "success"
                                                            : b.quotationDecision.decision === "rejected" ? "neutral" : "warning"
                                                    }>
                                                        {b.quotationDecision.decision === "approved"
                                                            ? "Customer approved"
                                                            : b.quotationDecision.decision === "rejected"
                                                                ? "Customer declined"
                                                                : "Awaiting approval"}
                                                    </Badge>
                                                )}
                                                <span>Est. Total: {formatCurrency(b.inspectionReport.estimatedTotalCost, b.packageSnapshot.currency)}</span>
                                            </div>
                                        </div>
                                        <p className="text-muted-foreground"><strong className="text-foreground">Findings:</strong> {b.inspectionReport.findings}</p>
                                        {b.inspectionReport.recommendedServices?.length > 0 && (
                                            <p className="text-muted-foreground">
                                                <strong className="text-foreground">Recommended services:</strong> {b.inspectionReport.recommendedServices.join(", ")}
                                            </p>
                                        )}
                                        {b.inspectionReport.planModified && (
                                            <div className="grid gap-1.5 rounded border border-gold-border bg-cream p-2.5 text-xs">
                                                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-primary">
                                                    <span>Customized Plan (This Booking Only)</span>
                                                    <span>
                                                        Package Price: {formatCurrency(b.inspectionReport.modifiedPackagePrice ?? b.packageSnapshot.basePrice, b.packageSnapshot.currency)}
                                                    </span>
                                                </div>
                                                {b.inspectionReport.retainedChecklistItems?.length > 0 && (
                                                    <div><strong className="text-foreground">Included:</strong> {b.inspectionReport.retainedChecklistItems.join(", ")}</div>
                                                )}
                                                {b.inspectionReport.removedChecklistItems?.length > 0 && (
                                                    <div className="text-muted-foreground"><strong className="text-foreground">Skipped by customer:</strong> {b.inspectionReport.removedChecklistItems.join(", ")}</div>
                                                )}
                                                {b.inspectionReport.addedCustomServices?.length > 0 && (
                                                    <ul className="mt-1 divide-y divide-border rounded border border-border bg-white">
                                                        {b.inspectionReport.addedCustomServices.map((svc, idx) => (
                                                            <li key={idx} className="flex justify-between gap-2 px-2.5 py-1">
                                                                <span>Added service: {svc.name}{svc.notes ? ` (${svc.notes})` : ""}</span>
                                                                <span className="font-medium">{formatCurrency(svc.estimatedCost, b.packageSnapshot.currency)}</span>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </div>
                                        )}
                                        {b.inspectionReport.requiresParts && b.inspectionReport.requiredParts?.length > 0 && (
                                            <div className="mt-1">
                                                <strong className="text-foreground">Required parts:</strong>
                                                <ul className="mt-1 divide-y divide-border rounded border border-border">
                                                    {b.inspectionReport.requiredParts.map((part, idx) => (
                                                        <li key={idx} className="flex justify-between gap-2 px-2.5 py-1.5">
                                                            <span>{part.name} &times; {part.quantity}{part.notes ? ` (${part.notes})` : ""}</span>
                                                            <span className="font-medium">{formatCurrency(part.quantity * part.estimatedUnitCost, b.packageSnapshot.currency)}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {b.invoice && (
                                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success-border bg-success-soft p-3.5 text-xs">
                                        <div>
                                            <div className="flex flex-wrap items-center gap-2 font-semibold text-success">
                                                <span className="font-mono">{b.invoice.invoiceNumber}</span>
                                                <span>· Total Bill: {formatCurrency(b.invoice.totalAmount, b.invoice.currency)}</span>
                                                <Badge variant={b.invoice.emailDeliveryStatus === "sent" ? "success" : "neutral"}>
                                                    {b.invoice.emailDeliveryStatus === "sent" ? "Emailed to customer" : b.invoice.emailDeliveryStatus}
                                                </Badge>
                                            </div>
                                            <div className="mt-0.5 text-muted-foreground">
                                                Package {formatCurrency(b.invoice.packageAmount, b.invoice.currency)} + Labor {formatCurrency(b.invoice.laborAmount, b.invoice.currency)} + Parts {formatCurrency(b.invoice.partsAmount, b.invoice.currency)}
                                            </div>
                                        </div>
                                        {!isInspector && (
                                            <Button type="button" variant="outline" className="min-h-9 px-3 text-xs bg-white"
                                                onClick={() => setBillModal({ open: true, invoice: b.invoice })}>
                                                <FileText size={14} /> View Bill
                                            </Button>
                                        )}
                                    </div>
                                )}

                                {unlocked && (
                                    <div className="grid gap-3 rounded-lg border border-success-border bg-success-soft p-4">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <span className="text-xs uppercase font-semibold text-success">Customer</span>
                                                <div className="font-semibold">{b.customer?.name}</div>
                                            </div>
                                            {b.customer?.phone && (
                                                <Button asChild variant="outline" className="min-h-9 px-3 text-xs bg-white">
                                                    <a href={`tel:${b.customer.phone}`}><Phone size={14} /> {b.customer.phone}</a>
                                                </Button>
                                            )}
                                        </div>
                                        {item.status === "accepted" && (
                                            <LocationPickerMap
                                                readOnly
                                                showGoogleDirections
                                                heightClass="h-44"
                                                value={{ lat: b.location.lat, lng: b.location.lng }}
                                                primaryLabel="Customer vehicle"
                                                secondaryLocation={staffLocation}
                                                secondaryLabel="Your location"
                                            />
                                        )}
                                    </div>
                                )}

                                {item.status === "pending" && (
                                    <div className="flex flex-wrap justify-end gap-2">
                                        <Button type="button" variant="outline" className="text-destructive border-danger-border"
                                            disabled={busyId === item.id}
                                            onClick={() => setRejectModal({ open: true, offer: item, busy: false })}>
                                            <X size={15} /> Decline
                                        </Button>
                                        <Button type="button" disabled={busyId === item.id} onClick={() => void accept(item.id)}>
                                            <Check size={15} /> {busyId === item.id ? "Accepting…" : isInspector ? "Accept Inspection" : "Accept Service Job"}
                                        </Button>
                                    </div>
                                )}

                                {item.status === "accepted" && isInspector && b.status === "inspector_assigned" && (
                                    <div className="flex justify-end">
                                        <Button type="button" onClick={() => {
                                            const initChecklist = [...(b.packageSnapshot.includedChecklist || [])];
                                            const initPkgPrice = computePackagePriceForSelection(initChecklist, b.packageSnapshot, b.vehicleSnapshot);
                                            setReportModal({
                                                open: true,
                                                offer: item,
                                                form: {
                                                    ...EMPTY_REPORT,
                                                    selectedChecklist: initChecklist,
                                                    modifiedPackagePrice: String(initPkgPrice)
                                                },
                                                saving: false
                                            });
                                        }}>
                                            <FileText size={15} /> Submit Report &amp; Verify OTP
                                        </Button>
                                    </div>
                                )}

                                {item.status === "accepted" && !isInspector && b.status === "technician_assigned" && (
                                    <div className="flex flex-wrap justify-end gap-2">
                                        <Button type="button" variant="outline" onClick={() => openTechEditModal(item)}>
                                            <Wrench size={15} /> Edit Parts &amp; Package
                                        </Button>
                                        <Button type="button" onClick={() => setCompleteModal({ open: true, offer: item, otp: "", serviceNotes: "", saving: false })}>
                                            <Check size={15} /> Complete Service &amp; Verify OTP
                                        </Button>
                                    </div>
                                )}
                            </Card>
                        );
                    })}
                </div>
            )}

            {/* Inspector Report + Required Parts + Customer OTP Modal */}
            <Modal open={reportModal.open} onOpenChange={(open) => setReportModal((p) => ({ ...p, open }))}
                title="Submit Inspection Report"
                description="Ask the customer for their 6-digit verification OTP to submit findings and required parts. Once submitted, the customer must approve the quotation before a technician is dispatched."
                size="max-w-2xl">
                <form className="grid gap-4" onSubmit={submitReport}>
                    <div className="field">
                        <label htmlFor="insp-otp">Customer 6-digit verification OTP<RequiredMark /></label>
                        <Input id="insp-otp" required inputMode="numeric" pattern="\d{6}" maxLength={6} placeholder="Enter 6-digit OTP from customer"
                            value={rf.otp} onChange={(e) => setReportModal((p) => ({ ...p, form: { ...p.form, otp: e.target.value } }))} />
                    </div>
                    <div className="field">
                        <label htmlFor="insp-findings">Inspection findings<RequiredMark /></label>
                        <Textarea id="insp-findings" required minLength={5} maxLength={2000}
                            placeholder="Summarize vehicle condition, brake pad wear, fluid levels, battery health, etc."
                            value={rf.findings} onChange={(e) => setReportModal((p) => ({ ...p, form: { ...p.form, findings: e.target.value } }))} />
                    </div>
                    <div className="field">
                        <label htmlFor="insp-services">Recommended services (comma or line separated)</label>
                        <Input id="insp-services" placeholder="Front brake pad replacement, Coolant flush"
                            value={rf.recommendedServices}
                            onChange={(e) => setReportModal((p) => ({ ...p, form: { ...p.form, recommendedServices: e.target.value } }))} />
                    </div>

                    {renderPlanAndPartsFields(reportModal, setReportModal, "insp")}

                    <div className="rounded-lg border border-border bg-muted/25 p-3.5">
                        <TechnicianPicker
                            id="insp-preferred-tech"
                            label="Assign technician for repair (sent after customer approval)"
                            technicians={technicians}
                            value={rf.preferredTechnicianId}
                            onChange={(techId) => setReportModal((p) => ({ ...p, form: { ...p.form, preferredTechnicianId: techId } }))}
                        />
                        <p className="mt-1.5 text-xs text-muted-foreground">
                            Choose a technician based on their photo, skills, and active cases. Once the customer approves the quotation, the request goes to your chosen technician (Admin can also change if needed).
                        </p>
                    </div>

                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setReportModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={reportModal.saving}>{reportModal.saving ? "Verifying & Submitting…" : "Verify OTP & Submit Report"}</Button>
                    </div>
                </form>
            </Modal>

            {/* Technician Edit Parts & Package Modal (no customer approval required) */}
            <Modal open={techEditModal.open} onOpenChange={(open) => setTechEditModal((p) => ({ ...p, open }))}
                title="Edit Parts & Package"
                description="Customer is on-site with you — add or update parts, extra services, or package checklist items directly without sending back for customer approval."
                size="max-w-2xl">
                <form className="grid gap-4" onSubmit={submitTechItemsUpdate}>
                    {renderPlanAndPartsFields(techEditModal, setTechEditModal, "tech-edit")}
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setTechEditModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={techEditModal.saving}>{techEditModal.saving ? "Saving…" : "Save Parts & Package"}</Button>
                    </div>
                </form>
            </Modal>

            {/* Technician Completion + Customer OTP Modal */}
            <Modal open={completeModal.open} onOpenChange={(open) => setCompleteModal((p) => ({ ...p, open }))}
                title="Complete Service Job"
                description="Ask the customer for their 6-digit service completion OTP to finish the job."
                size="max-w-md">
                <form className="grid gap-4" onSubmit={submitComplete}>
                    <div className="field">
                        <label htmlFor="tech-otp">Customer 6-digit completion OTP<RequiredMark /></label>
                        <Input id="tech-otp" required inputMode="numeric" pattern="\d{6}" maxLength={6} placeholder="Enter 6-digit OTP"
                            value={completeModal.otp} onChange={(e) => setCompleteModal((p) => ({ ...p, otp: e.target.value }))} />
                    </div>
                    <div className="field">
                        <label htmlFor="tech-notes">Service completion notes (optional)</label>
                        <Textarea id="tech-notes" maxLength={1000} placeholder="Work completed, parts installed, road-test verified…"
                            value={completeModal.serviceNotes} onChange={(e) => setCompleteModal((p) => ({ ...p, serviceNotes: e.target.value }))} />
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setCompleteModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={completeModal.saving}>{completeModal.saving ? "Completing…" : "Verify OTP & Complete"}</Button>
                    </div>
                </form>
            </Modal>

            <ConfirmActionModal
                open={rejectModal.open}
                onOpenChange={(open) => setRejectModal((p) => ({ ...p, open }))}
                title={`Decline ${isInspector ? "Inspection" : "Service"} Request`}
                description={`This request will automatically be routed to the next nearest eligible ${role}.`}
                confirmLabel="Decline & Reassign"
                destructive
                requireReason
                busy={rejectModal.busy}
                onConfirm={reject}
            />

            <InvoiceBillModal
                open={billModal.open}
                onOpenChange={(open) => setBillModal((p) => ({ ...p, open }))}
                invoice={billModal.invoice}
                pdfPath={billModal.invoice ? `/technician/invoices/${billModal.invoice.id}/pdf` : ""}
            />
        </div>
    );
}
