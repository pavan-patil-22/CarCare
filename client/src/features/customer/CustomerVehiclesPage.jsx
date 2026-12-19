import { useState } from "react";
import { CarFront, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { toast } from "@/components/AppAlerts";
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading, Modal, RequiredMark, Select } from "@/components/ui/primitives";
import { CarCatalogSelector } from "@/features/public/PublicCarSelector";
import { api } from "@/lib/api";
import { ConfirmActionModal, VEHICLE_CATEGORY_OPTIONS } from "@/features/admin/constants";

const EMPTY_FORM = {
    customMode: false,
    makeId: "",
    modelId: "",
    requestedMakeName: "",
    requestedModelName: "",
    vehicleCategory: "sedan",
    fuelType: "petrol",
    registrationNumber: "",
    year: "",
    color: "",
    nickname: "",
    ownershipType: "own",
    isPrimary: false
};

export function CustomerVehiclesPage({ vehicles, selectedVehicleId, onSelect, onChanged, canManage = true, disabled = false }) {
    const [makes, setMakes] = useState([]);
    const [models, setModels] = useState([]);
    const [loading, setLoading] = useState(false);
    const [loadingCatalog, setLoadingCatalog] = useState(false);
    const [error, setError] = useState("");

    const [addModal, setAddModal] = useState({ open: false, data: EMPTY_FORM, saving: false });
    const [editModal, setEditModal] = useState({ open: false, id: null, data: {}, saving: false });
    const [deleteModal, setDeleteModal] = useState({ open: false, vehicle: null, busy: false });

    const refreshAfterChange = async () => {
        window.dispatchEvent(new Event("carsarthi:counts-dirty"));
        setLoading(true);
        setError("");
        try {
            const res = await api.get("/customer/vehicles");
            onChanged(res.items);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const openAdd = async () => {
        setLoadingCatalog(true);
        let catalog;
        try {
            catalog = await api.get("/public/vehicles");
        } catch (err) {
            toast.error(err.message);
            return;
        } finally {
            setLoadingCatalog(false);
        }
        setMakes(catalog.makes);
        setModels(catalog.models);
        const firstMake = catalog.makes[0]?.id || "";
        setAddModal({
            open: true,
            saving: false,
            data: {
                ...EMPTY_FORM,
                customMode: catalog.makes.length === 0,
                makeId: firstMake,
                modelId: "",
                isPrimary: vehicles.length === 0
            }
        });
    };

    const submitAdd = async (e) => {
        e.preventDefault();
        const d = addModal.data;
        if (!d.customMode && (!d.makeId || !d.modelId)) {
            toast.error("Please select a car company and car model.");
            return;
        }
        setAddModal((p) => ({ ...p, saving: true }));
        const payload = d.customMode
            ? {
                makeId: d.makeId || null,
                requestedMakeName: d.requestedMakeName || makes.find((m) => m.id === d.makeId)?.name || "",
                requestedModelName: d.requestedModelName,
                vehicleCategory: d.vehicleCategory,
                fuelType: d.fuelType,
                registrationNumber: d.registrationNumber,
                year: d.year,
                color: d.color,
                nickname: d.nickname,
                ownershipType: d.ownershipType,
                isPrimary: d.isPrimary
            }
            : {
                makeId: d.makeId,
                modelId: d.modelId,
                fuelType: d.fuelType,
                registrationNumber: d.registrationNumber,
                year: d.year,
                color: d.color,
                nickname: d.nickname,
                ownershipType: d.ownershipType,
                isPrimary: d.isPrimary
            };

        try {
            const res = await api.post("/customer/vehicles", payload);
            await refreshAfterChange();
            setAddModal({ open: false, data: EMPTY_FORM, saving: false });
            toast.success(res.message);
        } catch (err) {
            toast.error(err.message);
            setAddModal((p) => ({ ...p, saving: false }));
        }
    };

    const openEdit = (v) => setEditModal({
        open: true,
        id: v.id,
        saving: false,
        data: {
            nickname: v.nickname || "",
            registrationNumber: v.registrationNumber || "",
            year: v.year || "",
            color: v.color || "",
            fuelType: v.fuelType || "petrol",
            ownershipType: v.ownershipType || "own",
            isPrimary: Boolean(v.isPrimary)
        }
    });

    const submitEdit = async (e) => {
        e.preventDefault();
        setEditModal((p) => ({ ...p, saving: true }));
        try {
            await api.patch(`/customer/vehicles/${editModal.id}`, editModal.data);
            await refreshAfterChange();
            setEditModal({ open: false, id: null, data: {}, saving: false });
            toast.success("Vehicle updated.");
        } catch (err) {
            toast.error(err.message);
            setEditModal((p) => ({ ...p, saving: false }));
        }
    };

    const setAsPrimary = async (v) => {
        try {
            const res = await api.post(`/customer/vehicles/${v.id}/primary`, {});
            toast.success(res.message);
            await refreshAfterChange();
        } catch (err) {
            toast.error(err.message);
        }
    };

    const removeVehicle = async () => {
        if (!deleteModal.vehicle) return;
        setDeleteModal((p) => ({ ...p, busy: true }));
        try {
            await api.delete(`/customer/vehicles/${deleteModal.vehicle.id}`);
            await refreshAfterChange();
            setDeleteModal({ open: false, vehicle: null, busy: false });
            toast.success("Vehicle removed.");
        } catch (err) {
            toast.error(err.message);
            setDeleteModal((p) => ({ ...p, busy: false }));
        }
    };

    const d = addModal.data;

    return (
        <div className="grid gap-4 rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="booking-cars-title" className="text-lg font-semibold">My Cars</h2>
                {canManage && <Button type="button" variant="outline" className="min-h-9 px-2.5 text-xs" disabled={loading || loadingCatalog || disabled} onClick={openAdd}>
                    <Plus size={15} aria-hidden="true" /> {loadingCatalog ? "Loading…" : "Add Vehicle"}
                </Button>}
            </div>

            <ErrorBanner message={error} onRetry={() => void refreshAfterChange()} />

            {loading ? <Loading label="Loading your vehicles…" /> : vehicles.length === 0 ? (
                <EmptyState icon={CarFront} title="No vehicles saved yet"
                    description="Add your primary own vehicle or multiple family cars to get started."
                    action={<Button type="button" disabled={loadingCatalog || disabled} onClick={openAdd}><Plus size={16} /> Add your first vehicle</Button>} />
            ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                    {vehicles.map((v) => (
                        <Card key={v.id} className={`flex min-w-0 flex-col justify-between gap-3 p-3 ${selectedVehicleId === v.id ? "border-primary bg-primary/5" : ""}`}>
                            <div className="flex items-start gap-2.5">
                                <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-muted/40 p-1">
                                    {v.modelImageUrl ? (
                                        <img src={v.modelImageUrl} alt={`${v.makeName} ${v.modelName}`} className="h-full w-full object-contain" />
                                    ) : (
                                        <CarFront size={30} className="text-muted-foreground" aria-hidden="true" />
                                    )}
                                </div>
                                <div className="min-w-0 flex-1 grid gap-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {v.isPrimary && <Badge variant="info"><Star size={11} className="mr-1" /> Own / Primary</Badge>}
                                        <Badge variant="neutral" className="capitalize">{v.ownershipType}</Badge>
                                        {v.isCustomRequest && <Badge variant="warning">Pending catalog review</Badge>}
                                    </div>
                                    <h3 className="text-sm font-semibold break-words">{v.makeName} {v.modelName}</h3>
                                    {v.nickname && <p className="text-xs font-medium text-primary">{v.nickname}</p>}
                                    <p className="text-xs break-words text-muted-foreground">
                                        {[v.registrationNumber, v.year, v.fuelType.toUpperCase(), v.vehicleCategory, v.color].filter(Boolean).join(" · ")}
                                    </p>
                                </div>
                            </div>
                            <Button type="button" variant="outline" aria-pressed={selectedVehicleId === v.id}
                                aria-label={`Use ${v.makeName} ${v.modelName}${v.registrationNumber ? ` (${v.registrationNumber})` : ""} for booking`}
                                className="min-h-8 text-xs" disabled={disabled} onClick={() => onSelect(v.id)}>
                                {selectedVehicleId === v.id ? "Selected for booking" : "Use this car"}
                            </Button>
                            {canManage && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                                {!v.isPrimary ? (
                                    <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" onClick={() => void setAsPrimary(v)}>
                                        <Star size={13} /> Set as Own / Primary
                                    </Button>
                                ) : <span className="text-xs text-muted-foreground">Default vehicle for bookings</span>}
                                <div className="flex gap-1.5">
                                    <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" onClick={() => openEdit(v)}>
                                        <Pencil size={13} /> Edit
                                    </Button>
                                    <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs text-destructive border-danger-border"
                                        aria-label={`Remove ${v.makeName} ${v.modelName}`}
                                        onClick={() => setDeleteModal({ open: true, vehicle: v, busy: false })}>
                                        <Trash2 size={13} />
                                    </Button>
                                </div>
                            </div>}
                        </Card>
                    ))}
                </div>
            )}

            {/* Add Vehicle Modal */}
            <Modal open={addModal.open} onOpenChange={(open) => setAddModal((p) => ({ ...p, open }))}
                title="Add Vehicle"
                description="Pick your car brand with logo and model image, or enter a custom car name if yours isn't listed."
                size="max-w-2xl">
                <form className="grid gap-4" onSubmit={submitAdd}>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 p-3">
                        <span className="text-xs font-medium">Can&apos;t find your car model in the list?</span>
                        <Button type="button" variant="outline" className="min-h-8 px-3 text-xs"
                            onClick={() => setAddModal((p) => ({
                                ...p,
                                data: { ...p.data, customMode: !p.data.customMode }
                            }))}>
                            {d.customMode ? "Pick from catalog" : "Other / Car not listed"}
                        </Button>
                    </div>

                    {!d.customMode ? (
                        <CarCatalogSelector
                            makes={makes}
                            models={models}
                            selectedMakeId={d.makeId}
                            selectedModelId={d.modelId}
                            required
                            columnsClass="grid-cols-2 sm:grid-cols-3 md:grid-cols-4"
                            modelColumnsClass="grid-cols-2 sm:grid-cols-3 md:grid-cols-4"
                            onSelectMake={(make) => setAddModal((p) => ({
                                ...p,
                                data: { ...p.data, makeId: make.id, modelId: "" }
                            }))}
                            onSelectModel={(model) => setAddModal((p) => ({
                                ...p,
                                data: { ...p.data, modelId: model.id }
                            }))}
                        />
                    ) : (
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="field">
                                <label htmlFor="veh-custom-make">Car company<RequiredMark /></label>
                                <Input id="veh-custom-make" required placeholder="e.g. Mahindra" value={d.requestedMakeName}
                                    onChange={(e) => setAddModal((p) => ({ ...p, data: { ...p.data, makeId: "", requestedMakeName: e.target.value } }))} />
                            </div>
                            <div className="field">
                                <label htmlFor="veh-custom-model">Car model name<RequiredMark /></label>
                                <Input id="veh-custom-model" required placeholder="e.g. XUV 3XO" value={d.requestedModelName}
                                    onChange={(e) => setAddModal((p) => ({ ...p, data: { ...p.data, requestedModelName: e.target.value } }))} />
                            </div>
                            <div className="field">
                                <label htmlFor="veh-custom-cat">Vehicle category</label>
                                <Select id="veh-custom-cat" value={d.vehicleCategory}
                                    onChange={(e) => setAddModal((p) => ({ ...p, data: { ...p.data, vehicleCategory: e.target.value } }))}>
                                    {VEHICLE_CATEGORY_OPTIONS.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
                                </Select>
                            </div>
                        </div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="veh-reg">Registration number</label>
                            <Input id="veh-reg" maxLength={24} placeholder="KA01AB1234" value={d.registrationNumber}
                                onChange={(e) => setAddModal((p) => ({ ...p, data: { ...p.data, registrationNumber: e.target.value.toUpperCase() } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="veh-fuel">Fuel type</label>
                            <Select id="veh-fuel" value={d.fuelType}
                                onChange={(e) => setAddModal((p) => ({ ...p, data: { ...p.data, fuelType: e.target.value } }))}>
                                <option value="petrol">Petrol</option>
                                <option value="diesel">Diesel</option>
                                <option value="cng">CNG</option>
                                <option value="ev">Electric (EV)</option>
                                <option value="hybrid">Hybrid</option>
                            </Select>
                        </div>
                        <div className="field">
                            <label htmlFor="veh-year">Model year</label>
                            <Input id="veh-year" type="number" min={1950} max={2035} placeholder="2023" value={d.year}
                                onChange={(e) => setAddModal((p) => ({ ...p, data: { ...p.data, year: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="veh-color">Color</label>
                            <Input id="veh-color" maxLength={40} placeholder="Silver" value={d.color}
                                onChange={(e) => setAddModal((p) => ({ ...p, data: { ...p.data, color: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="veh-owner">Ownership</label>
                            <Select id="veh-owner" value={d.ownershipType}
                                onChange={(e) => setAddModal((p) => ({ ...p, data: { ...p.data, ownershipType: e.target.value } }))}>
                                <option value="own">Own vehicle</option>
                                <option value="family">Family vehicle</option>
                                <option value="company">Company vehicle</option>
                            </Select>
                        </div>
                        <div className="field">
                            <label htmlFor="veh-nick">Nickname (optional)</label>
                            <Input id="veh-nick" maxLength={60} placeholder="Daily commute" value={d.nickname}
                                onChange={(e) => setAddModal((p) => ({ ...p, data: { ...p.data, nickname: e.target.value } }))} />
                        </div>
                    </div>

                    <label className="inline-flex items-center gap-2 text-sm font-medium">
                        <input type="checkbox" className="accent-primary" checked={d.isPrimary}
                            onChange={(e) => setAddModal((p) => ({ ...p, data: { ...p.data, isPrimary: e.target.checked } }))} />
                        Set as my primary / own vehicle (only one vehicle is primary)
                    </label>

                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setAddModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={addModal.saving}>{addModal.saving ? "Saving…" : "Save vehicle"}</Button>
                    </div>
                </form>
            </Modal>

            {/* Edit Vehicle Modal */}
            <Modal open={editModal.open} onOpenChange={(open) => setEditModal((p) => ({ ...p, open }))} title="Edit Vehicle" size="max-w-md">
                <form className="grid gap-4" onSubmit={submitEdit}>
                    <div className="field">
                        <label htmlFor="edit-reg">Registration number</label>
                        <Input id="edit-reg" maxLength={24} value={editModal.data.registrationNumber || ""}
                            onChange={(e) => setEditModal((p) => ({ ...p, data: { ...p.data, registrationNumber: e.target.value.toUpperCase() } }))} />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="edit-fuel">Fuel type</label>
                            <Select id="edit-fuel" value={editModal.data.fuelType || "petrol"}
                                onChange={(e) => setEditModal((p) => ({ ...p, data: { ...p.data, fuelType: e.target.value } }))}>
                                <option value="petrol">Petrol</option>
                                <option value="diesel">Diesel</option>
                                <option value="cng">CNG</option>
                                <option value="ev">Electric (EV)</option>
                                <option value="hybrid">Hybrid</option>
                            </Select>
                        </div>
                        <div className="field">
                            <label htmlFor="edit-owner">Ownership</label>
                            <Select id="edit-owner" value={editModal.data.ownershipType || "own"}
                                onChange={(e) => setEditModal((p) => ({ ...p, data: { ...p.data, ownershipType: e.target.value } }))}>
                                <option value="own">Own vehicle</option>
                                <option value="family">Family vehicle</option>
                                <option value="company">Company vehicle</option>
                            </Select>
                        </div>
                    </div>
                    <div className="field">
                        <label htmlFor="edit-nick">Nickname</label>
                        <Input id="edit-nick" maxLength={60} value={editModal.data.nickname || ""}
                            onChange={(e) => setEditModal((p) => ({ ...p, data: { ...p.data, nickname: e.target.value } }))} />
                    </div>
                    <label className="inline-flex items-center gap-2 text-sm font-medium">
                        <input type="checkbox" className="accent-primary" checked={Boolean(editModal.data.isPrimary)}
                            onChange={(e) => setEditModal((p) => ({ ...p, data: { ...p.data, isPrimary: e.target.checked } }))} />
                        Primary / Own vehicle
                    </label>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setEditModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={editModal.saving}>{editModal.saving ? "Saving…" : "Save changes"}</Button>
                    </div>
                </form>
            </Modal>

            <ConfirmActionModal
                open={deleteModal.open}
                onOpenChange={(open) => setDeleteModal((p) => ({ ...p, open }))}
                title="Remove Vehicle"
                description={deleteModal.vehicle ? `Remove ${deleteModal.vehicle.makeName} ${deleteModal.vehicle.modelName} from your saved vehicles?` : ""}
                confirmLabel="Remove"
                destructive
                busy={deleteModal.busy}
                onConfirm={removeVehicle}
            />
        </div>
    );
}
