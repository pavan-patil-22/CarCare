import { useCallback, useEffect, useState } from "react";
import { MapPin, Plus, Star, Trash2 } from "lucide-react";
import { toast } from "@/components/AppAlerts";
import { ChangePasswordOtpCard } from "@/components/ChangePasswordOtpCard";
import { LocationPickerMap } from "@/components/LocationPickerMap";
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading, Modal, RequiredMark } from "@/components/ui/primitives";
import { useAuth } from "@/features/auth/AuthProvider";
import { api } from "@/lib/api";

const EMPTY_ADDR = {
    label: "Home",
    formattedAddress: "",
    landmark: "",
    city: "",
    state: "",
    postalCode: "",
    lat: 12.9716,
    lng: 77.5946,
    isDefault: true
};

export function CustomerProfilePage() {
    const { user } = useAuth();
    const [addresses, setAddresses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [modal, setModal] = useState({ open: false, data: EMPTY_ADDR, saving: false });

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const res = await api.get("/customer/addresses");
            setAddresses(res.items || []);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const saveAddress = async (e) => {
        e.preventDefault();
        setModal((p) => ({ ...p, saving: true }));
        try {
            const res = await api.post("/customer/addresses", modal.data);
            toast.success(res.message);
            setModal({ open: false, data: EMPTY_ADDR, saving: false });
            await load();
        } catch (err) {
            toast.error(err.message);
            setModal((p) => ({ ...p, saving: false }));
        }
    };

    const setDefault = async (id) => {
        try {
            const res = await api.post(`/customer/addresses/${id}/default`, {});
            toast.success(res.message);
            await load();
        } catch (err) {
            toast.error(err.message);
        }
    };

    const removeAddress = async (id) => {
        try {
            await api.delete(`/customer/addresses/${id}`);
            toast.success("Address removed.");
            await load();
        } catch (err) {
            toast.error(err.message);
        }
    };

    return (
        <div className="grid gap-6 max-w-3xl">
            <dl className="grid divide-y divide-border rounded-xl border border-border bg-card">
                {[["Full name", user.name], ["Email address", user.email], ["Role", user.role]].map(([label, value]) => (
                    <div key={label} className="grid gap-1 px-5 py-4 sm:grid-cols-[9rem_1fr]">
                        <dt className="text-sm font-semibold">{label}</dt>
                        <dd className="break-all text-sm text-muted-foreground">{value}</dd>
                    </div>
                ))}
            </dl>

            <ChangePasswordOtpCard email={user.email} />

            <Card className="grid gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 className="text-lg font-semibold">Saved Service Addresses</h2>
                        <p className="text-sm text-muted-foreground">Pin your service location on OpenStreetMap and set one default address.</p>
                    </div>
                    <Button type="button" onClick={() => setModal({ open: true, data: { ...EMPTY_ADDR, isDefault: addresses.length === 0 }, saving: false })}>
                        <Plus size={16} /> Add Address
                    </Button>
                </div>

                <ErrorBanner message={error} onRetry={() => void load()} />

                {loading ? <Loading /> : addresses.length === 0 ? (
                    <EmptyState icon={MapPin} title="No saved addresses yet"
                        description="Save your primary home or office location for quick service booking." />
                ) : (
                    <div className="grid gap-3">
                        {addresses.map((a) => (
                            <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3.5">
                                <div className="grid gap-1">
                                    <div className="flex items-center gap-2">
                                        <span className="font-semibold text-sm">{a.label}</span>
                                        {a.isDefault && <Badge variant="info"><Star size={11} className="mr-1" /> Default</Badge>}
                                    </div>
                                    <p className="text-xs text-muted-foreground">{a.formattedAddress}</p>
                                    <p className="text-[11px] font-mono text-muted-foreground">{a.lat}, {a.lng}</p>
                                </div>
                                <div className="flex gap-2">
                                    {!a.isDefault && (
                                        <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" onClick={() => void setDefault(a.id)}>
                                            Set default
                                        </Button>
                                    )}
                                    <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs text-destructive border-danger-border"
                                        onClick={() => void removeAddress(a.id)}>
                                        <Trash2 size={13} />
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </Card>

            <Modal open={modal.open} onOpenChange={(open) => setModal((p) => ({ ...p, open }))} title="Add Service Address" size="max-w-xl">
                <form className="grid gap-4" onSubmit={saveAddress}>
                    <LocationPickerMap
                        value={{ lat: modal.data.lat, lng: modal.data.lng, formattedAddress: modal.data.formattedAddress }}
                        onChange={(loc) => setModal((p) => ({
                            ...p,
                            data: { ...p.data, lat: loc.lat, lng: loc.lng, formattedAddress: loc.formattedAddress ?? p.data.formattedAddress }
                        }))}
                    />
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="addr-label">Label<RequiredMark /></label>
                            <Input id="addr-label" required maxLength={40} value={modal.data.label}
                                onChange={(e) => setModal((p) => ({ ...p, data: { ...p.data, label: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="addr-city">City</label>
                            <Input id="addr-city" maxLength={80} value={modal.data.city}
                                onChange={(e) => setModal((p) => ({ ...p, data: { ...p.data, city: e.target.value } }))} />
                        </div>
                    </div>
                    <div className="field">
                        <label htmlFor="addr-full">Full address<RequiredMark /></label>
                        <Input id="addr-full" required minLength={3} maxLength={300} value={modal.data.formattedAddress}
                            onChange={(e) => setModal((p) => ({ ...p, data: { ...p.data, formattedAddress: e.target.value } }))} />
                    </div>
                    <label className="inline-flex items-center gap-2 text-sm font-medium">
                        <input type="checkbox" className="accent-primary" checked={modal.data.isDefault}
                            onChange={(e) => setModal((p) => ({ ...p, data: { ...p.data, isDefault: e.target.checked } }))} />
                        Set as default service address
                    </label>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={modal.saving}>{modal.saving ? "Saving…" : "Save address"}</Button>
                    </div>
                </form>
            </Modal>
        </div>
    );
}
