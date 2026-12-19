import { useCallback, useEffect, useState } from "react";
import { Building2, CarFront, Check, Plus, Sparkles, Upload, X } from "lucide-react";
import { toast } from "@/components/AppAlerts";
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading, Modal, RequiredMark, Select, Textarea } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { formatDate, VEHICLE_CATEGORY_OPTIONS } from "./constants";

const FUEL_OPTIONS = [
    ["petrol", "Petrol"],
    ["diesel", "Diesel"],
    ["cng", "CNG"],
    ["ev", "Electric (EV)"],
    ["hybrid", "Hybrid"]
];

const EMPTY_MAKE = { name: "", displayOrder: 0, isActive: true, file: null, preview: "" };
const EMPTY_MODEL = { makeId: "", name: "", vehicleCategory: "sedan", fuelTypes: ["petrol"], isActive: true, file: null, preview: "" };

export function AdminVehiclesPage() {
    const [tab, setTab] = useState("companies");
    const [makes, setMakes] = useState([]);
    const [models, setModels] = useState([]);
    const [suggestions, setSuggestions] = useState([]);
    const [pendingCount, setPendingCount] = useState(0);
    const [filterMakeId, setFilterMakeId] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [makeModal, setMakeModal] = useState({ open: false, id: null, data: EMPTY_MAKE, saving: false });
    const [modelModal, setModelModal] = useState({ open: false, id: null, data: EMPTY_MODEL, saving: false });
    const [acceptModal, setAcceptModal] = useState({
        open: false,
        suggestion: null,
        makeId: "",
        makeName: "",
        modelName: "",
        vehicleCategory: "sedan",
        fuelTypes: ["petrol"],
        adminNotes: "",
        companyFile: null,
        companyPreview: "",
        carFile: null,
        carPreview: "",
        saving: false
    });

    const loadAll = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const [makesRes, modelsRes, sugRes] = await Promise.all([
                api.get("/admin/vehicles/makes"),
                api.get("/admin/vehicles/models", { params: filterMakeId ? { makeId: filterMakeId } : {} }),
                api.get("/admin/vehicles/suggestions")
            ]);
            setMakes(makesRes.items);
            setModels(modelsRes.items);
            setSuggestions(sugRes.items);
            setPendingCount(sugRes.pendingCount);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [filterMakeId]);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    const openCreateMake = () => setMakeModal({ open: true, id: null, data: EMPTY_MAKE, saving: false });
    const openEditMake = (make) => setMakeModal({
        open: true,
        id: make.id,
        saving: false,
        data: { name: make.name, displayOrder: make.displayOrder, isActive: make.isActive, file: null, preview: make.logoUrl }
    });

    const saveMake = async (e) => {
        e.preventDefault();
        setMakeModal((p) => ({ ...p, saving: true }));
        try {
            const fd = new FormData();
            fd.append("name", makeModal.data.name);
            fd.append("displayOrder", String(Number(makeModal.data.displayOrder) || 0));
            fd.append("isActive", String(Boolean(makeModal.data.isActive)));
            if (makeModal.data.file) fd.append("logo", makeModal.data.file);

            if (makeModal.id) {
                await api.put(`/admin/vehicles/makes/${makeModal.id}`, fd);
                toast.success("Car company updated.");
            } else {
                await api.post("/admin/vehicles/makes", fd);
                toast.success("Car company added.");
                setTab("companies");
            }
            setMakeModal({ open: false, id: null, data: EMPTY_MAKE, saving: false });
            await loadAll();
        } catch (err) {
            toast.error(err.message);
            setMakeModal((p) => ({ ...p, saving: false }));
        }
    };

    const openCreateModel = () => {
        const defaultMake = filterMakeId || makes[0]?.id || "";
        if (!defaultMake) {
            toast.info("Add a car company first before adding car models.");
            setTab("companies");
            openCreateMake();
            return;
        }
        setModelModal({ open: true, id: null, data: { ...EMPTY_MODEL, makeId: defaultMake }, saving: false });
    };

    const openEditModel = (model) => setModelModal({
        open: true,
        id: model.id,
        saving: false,
        data: {
            makeId: model.makeId,
            name: model.name,
            vehicleCategory: model.vehicleCategory,
            fuelTypes: model.fuelTypes || ["petrol"],
            isActive: model.isActive,
            file: null,
            preview: model.imageUrl
        }
    });

    const toggleFuel = (list, value, setter) => {
        const next = list.includes(value) ? list.filter((f) => f !== value) : [...list, value];
        setter(next.length ? next : list);
    };

    const saveModel = async (e) => {
        e.preventDefault();
        setModelModal((p) => ({ ...p, saving: true }));
        try {
            const fd = new FormData();
            fd.append("makeId", modelModal.data.makeId);
            fd.append("name", modelModal.data.name);
            fd.append("vehicleCategory", modelModal.data.vehicleCategory);
            fd.append("fuelTypes", modelModal.data.fuelTypes.join(","));
            fd.append("isActive", String(Boolean(modelModal.data.isActive)));
            if (modelModal.data.file) fd.append("image", modelModal.data.file);

            if (modelModal.id) {
                await api.put(`/admin/vehicles/models/${modelModal.id}`, fd);
                toast.success("Car model updated.");
            } else {
                await api.post("/admin/vehicles/models", fd);
                toast.success("Car model added.");
                setTab("models");
            }
            setModelModal({ open: false, id: null, data: EMPTY_MODEL, saving: false });
            await loadAll();
        } catch (err) {
            toast.error(err.message);
            setModelModal((p) => ({ ...p, saving: false }));
        }
    };

    const openAcceptSuggestion = (item) => {
        const matchedMake = item.makeId
            ? makes.find((m) => m.id === item.makeId)
            : makes.find((m) => m.name.toLowerCase() === item.requestedMakeName.toLowerCase());
        setAcceptModal({
            open: true,
            suggestion: item,
            makeId: matchedMake?.id || "",
            makeName: matchedMake ? "" : item.requestedMakeName,
            modelName: item.requestedModelName,
            vehicleCategory: item.vehicleCategory || "sedan",
            fuelTypes: [item.fuelType || "petrol"],
            adminNotes: "",
            companyFile: null,
            companyPreview: "",
            carFile: null,
            carPreview: "",
            saving: false
        });
    };

    const submitAcceptSuggestion = async (e) => {
        e.preventDefault();
        setAcceptModal((p) => ({ ...p, saving: true }));
        try {
            const fd = new FormData();
            if (acceptModal.makeId) fd.append("makeId", acceptModal.makeId);
            if (!acceptModal.makeId && acceptModal.makeName) fd.append("makeName", acceptModal.makeName);
            fd.append("modelName", acceptModal.modelName);
            fd.append("vehicleCategory", acceptModal.vehicleCategory);
            fd.append("fuelTypes", acceptModal.fuelTypes.join(","));
            fd.append("adminNotes", acceptModal.adminNotes);
            if (acceptModal.companyFile) fd.append("companyLogo", acceptModal.companyFile);
            if (acceptModal.carFile) fd.append("carImage", acceptModal.carFile);

            const res = await api.post(`/admin/vehicles/suggestions/${acceptModal.suggestion.id}/accept`, fd);
            toast.success(res.message);
            setAcceptModal((p) => ({ ...p, open: false, saving: false }));
            await loadAll();
        } catch (err) {
            toast.error(err.message);
            setAcceptModal((p) => ({ ...p, saving: false }));
        }
    };

    const dismissSuggestion = async (id) => {
        try {
            const res = await api.post(`/admin/vehicles/suggestions/${id}/dismiss`, { adminNotes: "" });
            toast.success(res.message);
            await loadAll();
        } catch (err) {
            toast.error(err.message);
        }
    };

    const handleFilePick = (e, onPick) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const preview = URL.createObjectURL(file);
        onPick(file, preview);
    };

    return (
        <div className="grid gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                <div className="flex flex-wrap gap-2">
                    <Button type="button" variant={tab === "companies" ? "primary" : "outline"} onClick={() => setTab("companies")}>
                        <Building2 size={16} /> Companies ({makes.length})
                    </Button>
                    <Button type="button" variant={tab === "models" ? "primary" : "outline"} onClick={() => setTab("models")}>
                        <CarFront size={16} /> Car Models ({models.length})
                    </Button>
                    <Button type="button" variant={tab === "requests" ? "primary" : "outline"} onClick={() => {
                        setTab("requests");
                        void loadAll();
                    }}>
                        <Sparkles size={16} /> New Car Requests
                        {pendingCount > 0 && <Badge variant="warning" className="ml-1">{pendingCount}</Badge>}
                    </Button>
                </div>
                <div className="flex gap-2">
                    <Button type="button" variant="outline" onClick={openCreateMake}><Plus size={16} /> Add Company</Button>
                    <Button type="button" onClick={openCreateModel}><Plus size={16} /> Add Car Model</Button>
                </div>
            </div>

            <ErrorBanner message={error} onRetry={() => void loadAll()} />

            {loading ? <Loading label="Loading car catalog…" /> : tab === "companies" ? (
                makes.length === 0 ? (
                    <EmptyState icon={Building2} title="No car companies yet"
                        description="Add vehicle manufacturers (like Maruti Suzuki, Hyundai, Tata, Honda) and upload their logos."
                        action={<Button type="button" onClick={openCreateMake}><Plus size={16} /> Add first company</Button>} />
                ) : (
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {makes.map((make) => (
                            <Card key={make.id} className="flex items-center justify-between gap-4">
                                <div className="flex items-center gap-3.5 min-w-0">
                                    <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-muted/40 p-1">
                                        {make.logoUrl ? (
                                            <img src={make.logoUrl} alt={`${make.name} logo`} className="h-full w-full object-contain" />
                                        ) : (
                                            <Building2 size={22} className="text-muted-foreground" />
                                        )}
                                    </div>
                                    <div className="min-w-0">
                                        <h3 className="truncate font-semibold">{make.name}</h3>
                                        <p className="text-xs text-muted-foreground">{make.modelCount} model(s) · Order {make.displayOrder}</p>
                                        <Badge variant={make.isActive ? "success" : "neutral"} className="mt-1">
                                            {make.isActive ? "Active" : "Inactive"}
                                        </Badge>
                                    </div>
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" onClick={() => openEditMake(make)}>Edit</Button>
                                    <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" onClick={() => {
                                        setFilterMakeId(make.id);
                                        setTab("models");
                                    }}>Models</Button>
                                </div>
                            </Card>
                        ))}
                    </div>
                )
            ) : tab === "models" ? (
                <div className="grid gap-4">
                    <div className="flex flex-wrap items-center gap-3">
                        <Select aria-label="Filter by company" className="max-w-xs" value={filterMakeId}
                            onChange={(e) => setFilterMakeId(e.target.value)}>
                            <option value="">All car companies</option>
                            {makes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </Select>
                    </div>
                    {models.length === 0 ? (
                        <EmptyState icon={CarFront} title="No car models found"
                            description="Add car models under a company with vehicle category and car image."
                            action={<Button type="button" onClick={openCreateModel}><Plus size={16} /> Add Car Model</Button>} />
                    ) : (
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {models.map((model) => (
                                <Card key={model.id} className="flex flex-col justify-between gap-3">
                                    <div className="flex items-start gap-3">
                                        <div className="grid h-16 w-24 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-muted/40 p-1">
                                            {model.imageUrl ? (
                                                <img src={model.imageUrl} alt={model.name} className="h-full w-full object-contain" />
                                            ) : (
                                                <CarFront size={24} className="text-muted-foreground" />
                                            )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <span className="text-xs font-medium text-primary">{model.makeName}</span>
                                            <h3 className="truncate text-base font-semibold">{model.name}</h3>
                                            <div className="mt-1 flex flex-wrap gap-1">
                                                <Badge variant="neutral">{model.vehicleCategory}</Badge>
                                                <Badge variant={model.isActive ? "success" : "neutral"}>{model.isActive ? "Active" : "Inactive"}</Badge>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs text-muted-foreground">
                                        <span>Fuel: {model.fuelTypes.join(", ")}</span>
                                        <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" onClick={() => openEditModel(model)}>Edit</Button>
                                    </div>
                                </Card>
                            ))}
                        </div>
                    )}
                </div>
            ) : (
                suggestions.length === 0 ? (
                    <EmptyState icon={Sparkles} title="No new car requests"
                        description="When guests or customers enter a car name not listed in the menu, their request appears here for approval." />
                ) : (
                    <div className="grid gap-3">
                        {suggestions.map((item) => (
                            <Card key={item.id} className="flex flex-wrap items-center justify-between gap-4">
                                <div className="grid gap-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Badge variant={item.status === "pending" ? "warning" : item.status === "approved" ? "success" : "neutral"}>
                                            {item.status}
                                        </Badge>
                                        <span className="text-sm font-semibold">
                                            New car name: {item.requestedMakeName} {item.requestedModelName}
                                        </span>
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        Category: {item.vehicleCategory} · Fuel: {item.fuelType} · Submitted by {item.sourceRole} on {formatDate(item.createdAt, true)}
                                    </p>
                                    {item.status === "pending" && (
                                        <p className="text-xs font-medium text-primary">
                                            This car name is new — do you want to add it to the car catalog with an image?
                                        </p>
                                    )}
                                </div>
                                {item.status === "pending" && (
                                    <div className="flex flex-wrap gap-2">
                                        <Button type="button" className="min-h-9 px-3 text-xs" onClick={() => openAcceptSuggestion(item)}>
                                            <Check size={14} /> Accept &amp; Add Car
                                        </Button>
                                        <Button type="button" variant="outline" className="min-h-9 px-3 text-xs text-destructive border-danger-border"
                                            onClick={() => void dismissSuggestion(item.id)}>
                                            <X size={14} /> Dismiss
                                        </Button>
                                    </div>
                                )}
                            </Card>
                        ))}
                    </div>
                )
            )}

            {/* Add / Edit Company Modal */}
            <Modal open={makeModal.open} onOpenChange={(open) => setMakeModal((p) => ({ ...p, open }))}
                title={makeModal.id ? "Edit Car Company" : "Add Car Company"} size="max-w-md">
                <form className="grid gap-4" onSubmit={saveMake}>
                    <div className="field">
                        <label htmlFor="make-name">Company name<RequiredMark /></label>
                        <Input id="make-name" required maxLength={80} placeholder="e.g. Maruti Suzuki" value={makeModal.data.name}
                            onChange={(e) => setMakeModal((p) => ({ ...p, data: { ...p.data, name: e.target.value } }))} />
                    </div>
                    <div className="field">
                        <label htmlFor="make-logo">Company logo (PNG, JPEG, or WebP, max 2 MB)</label>
                        <div className="flex items-center gap-3">
                            <Input id="make-logo" type="file" accept="image/png,image/jpeg,image/webp"
                                onChange={(e) => handleFilePick(e, (file, preview) => setMakeModal((p) => ({ ...p, data: { ...p.data, file, preview } })))} />
                        </div>
                        {makeModal.data.preview && (
                            <img src={makeModal.data.preview} alt="Company logo preview" className="mt-2 h-16 w-24 rounded-lg border border-border object-contain p-1" />
                        )}
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="make-order">Display order</label>
                            <Input id="make-order" type="number" min={0} value={makeModal.data.displayOrder}
                                onChange={(e) => setMakeModal((p) => ({ ...p, data: { ...p.data, displayOrder: e.target.value } }))} />
                        </div>
                        <label className="flex items-center gap-2 self-end pb-2.5 text-sm font-medium">
                            <input type="checkbox" className="accent-primary" checked={makeModal.data.isActive}
                                onChange={(e) => setMakeModal((p) => ({ ...p, data: { ...p.data, isActive: e.target.checked } }))} />
                            Company is active
                        </label>
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setMakeModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={makeModal.saving}>{makeModal.saving ? "Saving…" : "Save company"}</Button>
                    </div>
                </form>
            </Modal>

            {/* Add / Edit Car Model Modal */}
            <Modal open={modelModal.open} onOpenChange={(open) => setModelModal((p) => ({ ...p, open }))}
                title={modelModal.id ? "Edit Car Model" : "Add Car Model"} size="max-w-lg">
                <form className="grid gap-4" onSubmit={saveModel}>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="model-make">Car company<RequiredMark /></label>
                            <Select id="model-make" required value={modelModal.data.makeId}
                                onChange={(e) => setModelModal((p) => ({ ...p, data: { ...p.data, makeId: e.target.value } }))}>
                                {makes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                            </Select>
                        </div>
                        <div className="field">
                            <label htmlFor="model-name">Car model name<RequiredMark /></label>
                            <Input id="model-name" required maxLength={80} placeholder="e.g. Swift" value={modelModal.data.name}
                                onChange={(e) => setModelModal((p) => ({ ...p, data: { ...p.data, name: e.target.value } }))} />
                        </div>
                    </div>
                    <div className="field">
                        <label htmlFor="model-cat">Vehicle category<RequiredMark /></label>
                        <Select id="model-cat" value={modelModal.data.vehicleCategory}
                            onChange={(e) => setModelModal((p) => ({ ...p, data: { ...p.data, vehicleCategory: e.target.value } }))}>
                            {VEHICLE_CATEGORY_OPTIONS.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
                        </Select>
                    </div>
                    <div className="grid gap-2">
                        <span className="text-sm font-semibold">Fuel types</span>
                        <div className="flex flex-wrap gap-2">
                            {FUEL_OPTIONS.map(([val, label]) => (
                                <label key={val} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-xs font-medium cursor-pointer">
                                    <input type="checkbox" className="accent-primary"
                                        checked={modelModal.data.fuelTypes.includes(val)}
                                        onChange={() => toggleFuel(modelModal.data.fuelTypes, val, (next) => setModelModal((p) => ({ ...p, data: { ...p.data, fuelTypes: next } })))} />
                                    {label}
                                </label>
                            ))}
                        </div>
                    </div>
                    <div className="field">
                        <label htmlFor="model-image">Car image (PNG, JPEG, or WebP, max 2 MB)</label>
                        <Input id="model-image" type="file" accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => handleFilePick(e, (file, preview) => setModelModal((p) => ({ ...p, data: { ...p.data, file, preview } })))} />
                        {modelModal.data.preview && (
                            <img src={modelModal.data.preview} alt="Car preview" className="mt-2 h-20 w-32 rounded-lg border border-border object-contain p-1" />
                        )}
                    </div>
                    <label className="inline-flex items-center gap-2 text-sm font-medium">
                        <input type="checkbox" className="accent-primary" checked={modelModal.data.isActive}
                            onChange={(e) => setModelModal((p) => ({ ...p, data: { ...p.data, isActive: e.target.checked } }))} />
                        Car model is active
                    </label>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setModelModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={modelModal.saving}>{modelModal.saving ? "Saving…" : "Save car model"}</Button>
                    </div>
                </form>
            </Modal>

            {/* Accept New Car Request Modal */}
            <Modal open={acceptModal.open} onOpenChange={(open) => setAcceptModal((p) => ({ ...p, open }))}
                title="Add Requested Car to Catalog"
                description="Review the suggested company and car name, upload an image, and add it to the catalog."
                size="max-w-lg">
                <form className="grid gap-4" onSubmit={submitAcceptSuggestion}>
                    <div className="field">
                        <label htmlFor="acc-make-select">Existing car company (or leave on Create new below)</label>
                        <Select id="acc-make-select" value={acceptModal.makeId}
                            onChange={(e) => setAcceptModal((p) => ({ ...p, makeId: e.target.value }))}>
                            <option value="">Create new company: {acceptModal.makeName || acceptModal.suggestion?.requestedMakeName}</option>
                            {makes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </Select>
                    </div>
                    {!acceptModal.makeId && (
                        <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3">
                            <div className="field">
                                <label htmlFor="acc-make-name">New company name<RequiredMark /></label>
                                <Input id="acc-make-name" required value={acceptModal.makeName}
                                    onChange={(e) => setAcceptModal((p) => ({ ...p, makeName: e.target.value }))} />
                            </div>
                            <div className="field">
                                <label htmlFor="acc-make-logo">Company logo (optional)</label>
                                <Input id="acc-make-logo" type="file" accept="image/png,image/jpeg,image/webp"
                                    onChange={(e) => handleFilePick(e, (companyFile, companyPreview) => setAcceptModal((p) => ({ ...p, companyFile, companyPreview })))} />
                                {acceptModal.companyPreview && (
                                    <img src={acceptModal.companyPreview} alt="New company logo" className="mt-1 h-12 w-20 rounded border border-border object-contain" />
                                )}
                            </div>
                        </div>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="acc-model-name">Car model name<RequiredMark /></label>
                            <Input id="acc-model-name" required value={acceptModal.modelName}
                                onChange={(e) => setAcceptModal((p) => ({ ...p, modelName: e.target.value }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="acc-cat">Vehicle category</label>
                            <Select id="acc-cat" value={acceptModal.vehicleCategory}
                                onChange={(e) => setAcceptModal((p) => ({ ...p, vehicleCategory: e.target.value }))}>
                                {VEHICLE_CATEGORY_OPTIONS.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
                            </Select>
                        </div>
                    </div>
                    <div className="field">
                        <label htmlFor="acc-car-img"><Upload size={14} className="inline mr-1" /> Upload car image</label>
                        <Input id="acc-car-img" type="file" accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => handleFilePick(e, (carFile, carPreview) => setAcceptModal((p) => ({ ...p, carFile, carPreview })))} />
                        {acceptModal.carPreview && (
                            <img src={acceptModal.carPreview} alt="Car preview" className="mt-2 h-20 w-32 rounded border border-border object-contain p-1" />
                        )}
                    </div>
                    <div className="field">
                        <label htmlFor="acc-notes">Admin note (optional)</label>
                        <Textarea id="acc-notes" value={acceptModal.adminNotes}
                            onChange={(e) => setAcceptModal((p) => ({ ...p, adminNotes: e.target.value }))} />
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setAcceptModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={acceptModal.saving}>{acceptModal.saving ? "Adding…" : "Approve & Add Car"}</Button>
                    </div>
                </form>
            </Modal>
        </div>
    );
}
