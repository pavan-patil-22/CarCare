import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Check, ClipboardCheck, Inbox, MapPin, Phone, RefreshCw, X } from "lucide-react";
import { toast } from "@/components/AppAlerts";
import { LocationPickerMap } from "@/components/LocationPickerMap";
import { Badge, Button, Card, EmptyState, ErrorBanner, Loading } from "@/components/ui/primitives";
import { ConfirmActionModal, formatCurrency, formatDate } from "@/features/admin/constants";
import { api } from "@/lib/api";

export function InspectorAssignmentsPage({ mode = "incoming" }) {
    const [data, setData] = useState({ incoming: [], assigned: [], history: [] });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [busyId, setBusyId] = useState(null);
    const [rejectModal, setRejectModal] = useState({ open: false, offer: null, busy: false });

    const load = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        setError("");
        try {
            const res = await api.get("/inspector/assignments");
            setData(res);
        } catch (err) {
            if (!silent) setError(err.message);
        } finally {
            if (!silent) setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load(false);
    }, [load]);

    const accept = async (offerId) => {
        setBusyId(offerId);
        try {
            const res = await api.post(`/inspector/assignments/${offerId}/accept`, {});
            toast.success(res.message);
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
            const res = await api.post(`/inspector/assignments/${rejectModal.offer.id}/reject`, { reason });
            toast.info(res.message);
            setRejectModal({ open: false, offer: null, busy: false });
            await load(true);
        } catch (err) {
            toast.error(err.message);
            setRejectModal((p) => ({ ...p, busy: false }));
        }
    };

    if (loading) return <Loading label="Loading inspection assignments…" />;

    const items = mode === "incoming" ? data.incoming : mode === "assigned" ? data.assigned : data.history;
    const emptyTitle =
        mode === "incoming" ? "No incoming inspection requests" :
            mode === "assigned" ? "No assigned inspections yet" :
                "No inspection history yet";

    return (
        <div className="grid gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                    {mode === "incoming"
                        ? "Nearby inspection requests offered exclusively to you. Accept to unlock full customer details."
                        : mode === "assigned"
                            ? "Accepted doorstep inspections with customer contact details and map location."
                            : "Declined or expired inspection offers."}
                </p>
                <Button type="button" variant="outline" onClick={() => void load(false)}><RefreshCw size={15} /> Refresh</Button>
            </div>

            <ErrorBanner message={error} onRetry={() => void load(false)} />

            {items.length === 0 ? (
                <EmptyState icon={mode === "incoming" ? Inbox : ClipboardCheck} title={emptyTitle}
                    description={mode === "incoming" ? "Make sure your Availability is set to Available with a location pin." : undefined} />
            ) : (
                <div className="grid gap-5">
                    {items.map((item) => {
                        const b = item.booking;
                        if (!b) return null;
                        return (
                            <Card key={item.id} className="grid gap-4">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div>
                                        <span className="font-mono text-xs font-semibold text-primary">{b.bookingReference}</span>
                                        <h3 className="text-lg font-semibold">{b.packageSnapshot.name}</h3>
                                        <p className="text-sm text-muted-foreground">
                                            {b.vehicleSnapshot.makeName} {b.vehicleSnapshot.modelName} ({b.vehicleSnapshot.vehicleCategory}) ·{" "}
                                            {formatCurrency(b.packageSnapshot.basePrice, b.packageSnapshot.currency)}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {item.distanceKm !== null && item.distanceKm !== undefined && (
                                            <Badge variant="info">{item.distanceKm} km away</Badge>
                                        )}
                                        <Badge variant={item.status === "accepted" ? "success" : item.status === "pending" ? "warning" : "neutral"}>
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

                                {item.status === "accepted" && (
                                    <div className="grid gap-3 rounded-lg border border-[#b7e2c7] bg-[#f4fbf7] p-4">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <span className="text-xs uppercase font-semibold text-[#176439]">Customer</span>
                                                <div className="font-semibold">{b.customer?.name}</div>
                                            </div>
                                            {b.customer?.phone && (
                                                <Button asChild variant="outline" className="min-h-9 px-3 text-xs bg-white">
                                                    <a href={`tel:${b.customer.phone}`}><Phone size={14} /> {b.customer.phone}</a>
                                                </Button>
                                            )}
                                        </div>
                                        <LocationPickerMap
                                            readOnly
                                            heightClass="h-44"
                                            value={{ lat: b.location.lat, lng: b.location.lng }}
                                            primaryLabel="Customer vehicle"
                                        />
                                    </div>
                                )}

                                {item.status === "pending" && (
                                    <div className="flex flex-wrap justify-end gap-2">
                                        <Button type="button" variant="outline" className="text-destructive border-[#ebc9ce]"
                                            disabled={busyId === item.id}
                                            onClick={() => setRejectModal({ open: true, offer: item, busy: false })}>
                                            <X size={15} /> Decline
                                        </Button>
                                        <Button type="button" disabled={busyId === item.id} onClick={() => void accept(item.id)}>
                                            <Check size={15} /> {busyId === item.id ? "Accepting…" : "Accept Inspection"}
                                        </Button>
                                    </div>
                                )}
                            </Card>
                        );
                    })}
                </div>
            )}

            <ConfirmActionModal
                open={rejectModal.open}
                onOpenChange={(open) => setRejectModal((p) => ({ ...p, open }))}
                title="Decline Inspection Request"
                description="This request will automatically be routed to the next nearest eligible inspector."
                confirmLabel="Decline & Reassign"
                destructive
                requireReason
                busy={rejectModal.busy}
                onConfirm={reject}
            />
        </div>
    );
}
