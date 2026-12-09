import { useCallback, useEffect, useState } from "react";
import { FolderTree, Package, Plus, Power, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
    Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading, Modal, Select, Textarea
} from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { ConfirmActionModal, formatCurrency, parseCommaList, VEHICLE_CATEGORY_OPTIONS } from "./constants";

const EMPTY_CATEGORY = { name: "", description: "", displayOrder: 0, isActive: true };
const EMPTY_PACKAGE = {
    name: "",
    categoryId: "",
    summary: "",
    description: "",
    vehicleCategories: ["hatchback", "sedan", "suv"],
    basePrice: 1499,
    currency: "INR",
    estimatedDurationMinutes: 90,
    requiresInspection: true,
    includedChecklist: "",
    recommendedIntervalKm: "",
    recommendedIntervalMonths: "",
    warrantyDays: 30,
    isActive: true,
    isFeatured: false
};

export function AdminPackagesPage() {
    const [tab, setTab] = useState("packages");
    const [categories, setCategories] = useState([]);
    const [packages, setPackages] = useState([]);
    const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
    const [filters, setFilters] = useState({ q: "", categoryId: "", vehicleCategory: "", isActive: "", page: 1 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [catModal, setCatModal] = useState({ open: false, id: null, data: EMPTY_CATEGORY, saving: false });
    const [pkgModal, setPkgModal] = useState({ open: false, id: null, data: EMPTY_PACKAGE, saving: false });
    const [deleteModal, setDeleteModal] = useState({ open: false, pkg: null, busy: false });

    const loadAll = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== ""));
            const [catRes, pkgRes] = await Promise.all([
                api.get("/admin/categories"),
                api.get("/admin/packages", { params })
            ]);
            setCategories(catRes.items);
            setPackages(pkgRes.items);
            setPagination(pkgRes.pagination);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [filters]);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    const openCreateCategory = () => setCatModal({ open: true, id: null, data: EMPTY_CATEGORY, saving: false });
    const openEditCategory = (cat) => setCatModal({
        open: true,
        id: cat.id,
        data: { name: cat.name, description: cat.description, displayOrder: cat.displayOrder, isActive: cat.isActive },
        saving: false
    });

    const saveCategory = async (e) => {
        e.preventDefault();
        setCatModal((p) => ({ ...p, saving: true }));
        try {
            const payload = { ...catModal.data, displayOrder: Number(catModal.data.displayOrder) || 0 };
            if (catModal.id) {
                await api.put(`/admin/categories/${catModal.id}`, payload);
                toast.success("Service category updated.");
            } else {
                await api.post("/admin/categories", payload);
                toast.success("Service category created.");
            }
            setCatModal({ open: false, id: null, data: EMPTY_CATEGORY, saving: false });
            await loadAll();
        } catch (err) {
            toast.error(err.message);
            setCatModal((p) => ({ ...p, saving: false }));
        }
    };

    const toggleCategoryStatus = async (cat) => {
        try {
            await api.patch(`/admin/categories/${cat.id}/status`, { isActive: !cat.isActive });
            toast.success(`Category ${cat.isActive ? "deactivated" : "activated"}.`);
            await loadAll();
        } catch (err) {
            toast.error(err.message);
        }
    };

    const openCreatePackage = () => {
        const defaultCat = categories.find((c) => c.isActive)?.id || categories[0]?.id || "";
        if (!defaultCat) {
            toast.info("Create at least one service category before adding a package.");
            setTab("categories");
            openCreateCategory();
            return;
        }
        setPkgModal({ open: true, id: null, data: { ...EMPTY_PACKAGE, categoryId: defaultCat }, saving: false });
    };

    const openEditPackage = (pkg) => setPkgModal({
        open: true,
        id: pkg.id,
        saving: false,
        data: {
            name: pkg.name,
            categoryId: pkg.categoryId,
            summary: pkg.summary || "",
            description: pkg.description,
            vehicleCategories: pkg.vehicleCategories || [],
            basePrice: pkg.basePrice,
            currency: pkg.currency || "INR",
            estimatedDurationMinutes: pkg.estimatedDurationMinutes,
            requiresInspection: pkg.requiresInspection,
            includedChecklist: (pkg.includedChecklist || []).join("\n"),
            recommendedIntervalKm: pkg.recommendedIntervalKm ?? "",
            recommendedIntervalMonths: pkg.recommendedIntervalMonths ?? "",
            warrantyDays: pkg.warrantyDays ?? 0,
            isActive: pkg.isActive,
            isFeatured: pkg.isFeatured
        }
    });

    const togglePkgVehicle = (value) => {
        setPkgModal((p) => {
            const list = p.data.vehicleCategories;
            const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
            return { ...p, data: { ...p.data, vehicleCategories: next } };
        });
    };

    const savePackage = async (e) => {
        e.preventDefault();
        setPkgModal((p) => ({ ...p, saving: true }));
        const d = pkgModal.data;
        const payload = {
            name: d.name,
            categoryId: d.categoryId,
            summary: d.summary,
            description: d.description,
            vehicleCategories: d.vehicleCategories,
            basePrice: Number(d.basePrice),
            currency: d.currency,
            estimatedDurationMinutes: Number(d.estimatedDurationMinutes),
            requiresInspection: Boolean(d.requiresInspection),
            includedChecklist: parseCommaList(d.includedChecklist),
            recommendedIntervalKm: d.recommendedIntervalKm === "" ? null : Number(d.recommendedIntervalKm),
            recommendedIntervalMonths: d.recommendedIntervalMonths === "" ? null : Number(d.recommendedIntervalMonths),
            warrantyDays: Number(d.warrantyDays) || 0,
            isActive: Boolean(d.isActive),
            isFeatured: Boolean(d.isFeatured)
        };
        try {
            if (pkgModal.id) {
                await api.put(`/admin/packages/${pkgModal.id}`, payload);
                toast.success("Service package updated.");
            } else {
                await api.post("/admin/packages", payload);
                toast.success("Service package created.");
            }
            setPkgModal({ open: false, id: null, data: EMPTY_PACKAGE, saving: false });
            await loadAll();
        } catch (err) {
            toast.error(err.message);
            setPkgModal((p) => ({ ...p, saving: false }));
        }
    };

    const togglePackageStatus = async (pkg) => {
        try {
            await api.patch(`/admin/packages/${pkg.id}/status`, { isActive: !pkg.isActive });
            toast.success(`Package ${pkg.isActive ? "deactivated" : "activated"}.`);
            await loadAll();
        } catch (err) {
            toast.error(err.message);
        }
    };

    const deletePackage = async () => {
        if (!deleteModal.pkg) return;
        setDeleteModal((p) => ({ ...p, busy: true }));
        try {
            await api.delete(`/admin/packages/${deleteModal.pkg.id}`);
            toast.success("Service package deleted.");
            setDeleteModal({ open: false, pkg: null, busy: false });
            await loadAll();
        } catch (err) {
            toast.error(err.message);
            setDeleteModal((p) => ({ ...p, busy: false }));
        }
    };

    const pd = pkgModal.data;
    const cd = catModal.data;

    return (
        <div className="grid gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                <div className="flex flex-wrap gap-2">
                    <Button type="button" variant={tab === "packages" ? "primary" : "outline"} onClick={() => setTab("packages")}>
                        <Package size={16} /> Service Packages ({pagination.total})
                    </Button>
                    <Button type="button" variant={tab === "categories" ? "primary" : "outline"} onClick={() => setTab("categories")}>
                        <FolderTree size={16} /> Categories ({categories.length})
                    </Button>
                </div>
                <div className="flex gap-2">
                    <Button type="button" variant="outline" onClick={openCreateCategory}><Plus size={16} /> Add Category</Button>
                    <Button type="button" onClick={openCreatePackage}><Plus size={16} /> Add Package</Button>
                </div>
            </div>

            <ErrorBanner message={error} onRetry={() => void loadAll()} />

            {loading ? <Loading label="Loading service catalog…" /> : tab === "categories" ? (
                categories.length === 0 ? (
                    <EmptyState icon={FolderTree} title="No service categories yet"
                        description="Create categories such as Periodic Maintenance, Inspection & Diagnostics, or AC & Electrical."
                        action={<Button type="button" onClick={openCreateCategory}><Plus size={16} /> Create first category</Button>} />
                ) : (
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {categories.map((cat) => (
                            <Card key={cat.id} className="flex flex-col justify-between gap-4">
                                <div>
                                    <div className="flex items-start justify-between gap-2">
                                        <h3 className="text-base font-semibold">{cat.name}</h3>
                                        <Badge variant={cat.isActive ? "success" : "neutral"}>{cat.isActive ? "Active" : "Inactive"}</Badge>
                                    </div>
                                    <p className="mt-1 text-xs text-muted-foreground">{cat.description || "No description provided."}</p>
                                </div>
                                <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
                                    <span className="text-muted-foreground">{cat.packageCount} package(s) · Order {cat.displayOrder}</span>
                                    <div className="flex gap-2">
                                        <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" onClick={() => openEditCategory(cat)}>Edit</Button>
                                        <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" onClick={() => void toggleCategoryStatus(cat)}>
                                            {cat.isActive ? "Deactivate" : "Activate"}
                                        </Button>
                                    </div>
                                </div>
                            </Card>
                        ))}
                    </div>
                )
            ) : (
                <>
                    <Card className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="relative">
                            <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-muted-foreground" />
                            <Input className="pl-9" placeholder="Search packages or codes…" value={filters.q}
                                onChange={(e) => setFilters({ ...filters, q: e.target.value, page: 1 })} />
                        </div>
                        <Select aria-label="Filter by category" value={filters.categoryId}
                            onChange={(e) => setFilters({ ...filters, categoryId: e.target.value, page: 1 })}>
                            <option value="">All categories</option>
                            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </Select>
                        <Select aria-label="Filter by vehicle category" value={filters.vehicleCategory}
                            onChange={(e) => setFilters({ ...filters, vehicleCategory: e.target.value, page: 1 })}>
                            <option value="">All vehicle types</option>
                            {VEHICLE_CATEGORY_OPTIONS.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
                        </Select>
                        <Select aria-label="Filter by active status" value={filters.isActive}
                            onChange={(e) => setFilters({ ...filters, isActive: e.target.value, page: 1 })}>
                            <option value="">All statuses</option>
                            <option value="true">Active packages</option>
                            <option value="false">Inactive packages</option>
                        </Select>
                    </Card>

                    {packages.length === 0 ? (
                        <EmptyState icon={Package} title="No service packages found"
                            description="Add doorstep vehicle service packages to define pricing, duration, checklist items, and supported vehicle categories."
                            action={<Button type="button" onClick={openCreatePackage}><Plus size={16} /> Add Service Package</Button>} />
                    ) : (
                        <div className="grid gap-4 lg:grid-cols-2">
                            {packages.map((pkg) => (
                                <Card key={pkg.id} className="flex flex-col justify-between gap-4">
                                    <div className="grid gap-2">
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div>
                                                <span className="font-mono text-xs text-primary">{pkg.code} · {pkg.categoryName}</span>
                                                <h3 className="text-base font-semibold">{pkg.name}</h3>
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                                {pkg.isFeatured && <Badge variant="info">Featured</Badge>}
                                                <Badge variant={pkg.isActive ? "success" : "neutral"}>{pkg.isActive ? "Active" : "Inactive"}</Badge>
                                            </div>
                                        </div>
                                        <p className="text-sm text-muted-foreground">{pkg.summary || pkg.description}</p>
                                        <div className="flex flex-wrap gap-3 pt-1 text-xs font-medium">
                                            <span>{formatCurrency(pkg.basePrice, pkg.currency)}</span>
                                            <span>{pkg.estimatedDurationMinutes} mins</span>
                                            <span>{pkg.requiresInspection ? "Inspection required" : "Direct service"}</span>
                                            {pkg.warrantyDays > 0 && <span>{pkg.warrantyDays}-day warranty</span>}
                                        </div>
                                        <div className="flex flex-wrap gap-1.5 pt-1">
                                            {pkg.vehicleCategories.map((vc) => (
                                                <Badge key={vc} variant="neutral">{vc}</Badge>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                                        <span className="text-xs text-muted-foreground">{pkg.includedChecklist.length} checklist item(s)</span>
                                        <div className="flex flex-wrap gap-1.5">
                                            <Button type="button" variant="outline" className="min-h-9 px-3 text-xs" onClick={() => openEditPackage(pkg)}>Edit</Button>
                                            <Button type="button" variant="outline" className="min-h-9 px-3 text-xs" onClick={() => void togglePackageStatus(pkg)}>
                                                <Power size={13} /> {pkg.isActive ? "Deactivate" : "Activate"}
                                            </Button>
                                            {!pkg.hasBookings && (
                                                <Button type="button" variant="outline" className="min-h-9 px-2.5 text-xs text-destructive border-[#ebc9ce]"
                                                    aria-label={`Delete ${pkg.name}`}
                                                    onClick={() => setDeleteModal({ open: true, pkg, busy: false })}>
                                                    <Trash2 size={13} />
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                </Card>
                            ))}
                        </div>
                    )}
                </>
            )}

            {/* Category Modal */}
            <Modal open={catModal.open} onOpenChange={(open) => setCatModal((p) => ({ ...p, open }))}
                title={catModal.id ? "Edit Service Category" : "Create Service Category"} size="max-w-md">
                <form className="grid gap-4" onSubmit={saveCategory}>
                    <div className="field">
                        <label htmlFor="cat-name">Category name</label>
                        <Input id="cat-name" required minLength={2} maxLength={80} value={cd.name}
                            onChange={(e) => setCatModal((p) => ({ ...p, data: { ...p.data, name: e.target.value } }))} />
                    </div>
                    <div className="field">
                        <label htmlFor="cat-desc">Description</label>
                        <Textarea id="cat-desc" maxLength={500} value={cd.description}
                            onChange={(e) => setCatModal((p) => ({ ...p, data: { ...p.data, description: e.target.value } }))} />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="cat-order">Display order</label>
                            <Input id="cat-order" type="number" min={0} max={9999} value={cd.displayOrder}
                                onChange={(e) => setCatModal((p) => ({ ...p, data: { ...p.data, displayOrder: e.target.value } }))} />
                        </div>
                        <label className="flex items-center gap-2 self-end pb-2.5 text-sm font-medium">
                            <input type="checkbox" className="accent-primary" checked={cd.isActive}
                                onChange={(e) => setCatModal((p) => ({ ...p, data: { ...p.data, isActive: e.target.checked } }))} />
                            Category is active
                        </label>
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setCatModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={catModal.saving}>{catModal.saving ? "Saving…" : "Save category"}</Button>
                    </div>
                </form>
            </Modal>

            {/* Package Modal */}
            <Modal open={pkgModal.open} onOpenChange={(open) => setPkgModal((p) => ({ ...p, open }))}
                title={pkgModal.id ? "Edit Service Package" : "Create Service Package"} size="max-w-3xl">
                <form className="grid gap-4" onSubmit={savePackage}>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="pkg-name">Package name</label>
                            <Input id="pkg-name" required minLength={3} maxLength={120} value={pd.name}
                                onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, name: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="pkg-cat">Category</label>
                            <Select id="pkg-cat" required value={pd.categoryId}
                                onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, categoryId: e.target.value } }))}>
                                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </Select>
                        </div>
                    </div>

                    <div className="field">
                        <label htmlFor="pkg-summary">Short summary</label>
                        <Input id="pkg-summary" maxLength={240} value={pd.summary}
                            onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, summary: e.target.value } }))} />
                    </div>
                    <div className="field">
                        <label htmlFor="pkg-desc">Detailed description</label>
                        <Textarea id="pkg-desc" required minLength={10} maxLength={2000} value={pd.description}
                            onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, description: e.target.value } }))} />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-4">
                        <div className="field">
                            <label htmlFor="pkg-price">Base price</label>
                            <Input id="pkg-price" type="number" min={0} step="0.01" required value={pd.basePrice}
                                onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, basePrice: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="pkg-currency">Currency</label>
                            <Select id="pkg-currency" value={pd.currency}
                                onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, currency: e.target.value } }))}>
                                <option value="INR">INR</option>
                                <option value="USD">USD</option>
                            </Select>
                        </div>
                        <div className="field">
                            <label htmlFor="pkg-duration">Duration (mins)</label>
                            <Input id="pkg-duration" type="number" min={15} max={1440} required value={pd.estimatedDurationMinutes}
                                onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, estimatedDurationMinutes: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="pkg-warranty">Warranty (days)</label>
                            <Input id="pkg-warranty" type="number" min={0} max={3650} value={pd.warrantyDays}
                                onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, warrantyDays: e.target.value } }))} />
                        </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="pkg-km">Recommended interval (km, optional)</label>
                            <Input id="pkg-km" type="number" min={0} value={pd.recommendedIntervalKm}
                                onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, recommendedIntervalKm: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="pkg-months">Recommended interval (months, optional)</label>
                            <Input id="pkg-months" type="number" min={0} value={pd.recommendedIntervalMonths}
                                onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, recommendedIntervalMonths: e.target.value } }))} />
                        </div>
                    </div>

                    <div className="grid gap-2">
                        <span className="text-sm font-semibold">Supported vehicle categories</span>
                        <div className="flex flex-wrap gap-2">
                            {VEHICLE_CATEGORY_OPTIONS.map(([val, label]) => (
                                <label key={val} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-xs font-medium cursor-pointer">
                                    <input type="checkbox" className="accent-primary"
                                        checked={pd.vehicleCategories.includes(val)}
                                        onChange={() => togglePkgVehicle(val)} />
                                    {label}
                                </label>
                            ))}
                        </div>
                    </div>

                    <div className="field">
                        <label htmlFor="pkg-checklist">Included inspection / service checklist items</label>
                        <Textarea id="pkg-checklist" placeholder="Engine oil & filter replacement&#10;Brake pad & rotor inspection&#10;Battery health check"
                            value={pd.includedChecklist}
                            onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, includedChecklist: e.target.value } }))} />
                        <span className="text-xs text-muted-foreground">Enter one item per line or comma-separated.</span>
                    </div>

                    <div className="flex flex-wrap gap-5 text-sm">
                        <label className="inline-flex items-center gap-2 font-medium">
                            <input type="checkbox" className="accent-primary" checked={pd.requiresInspection}
                                onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, requiresInspection: e.target.checked } }))} />
                            Requires pre-service inspection
                        </label>
                        <label className="inline-flex items-center gap-2 font-medium">
                            <input type="checkbox" className="accent-primary" checked={pd.isActive}
                                onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, isActive: e.target.checked } }))} />
                            Package is active
                        </label>
                        <label className="inline-flex items-center gap-2 font-medium">
                            <input type="checkbox" className="accent-primary" checked={pd.isFeatured}
                                onChange={(e) => setPkgModal((p) => ({ ...p, data: { ...p.data, isFeatured: e.target.checked } }))} />
                            Featured package
                        </label>
                    </div>

                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setPkgModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={pkgModal.saving}>{pkgModal.saving ? "Saving…" : "Save package"}</Button>
                    </div>
                </form>
            </Modal>

            <ConfirmActionModal
                open={deleteModal.open}
                onOpenChange={(open) => setDeleteModal((p) => ({ ...p, open }))}
                title="Delete Service Package"
                description={deleteModal.pkg ? `Permanently remove ${deleteModal.pkg.code} (${deleteModal.pkg.name})?` : ""}
                confirmLabel="Delete package"
                destructive
                busy={deleteModal.busy}
                onConfirm={deletePackage}
            />
        </div>
    );
}
