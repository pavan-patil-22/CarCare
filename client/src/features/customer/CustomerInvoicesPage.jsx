import { useCallback, useEffect, useState } from "react";
import { FileText, Receipt, RefreshCw } from "lucide-react";
import { InvoiceBillModal } from "@/components/InvoiceBillModal";
import { Badge, Button, Card, EmptyState, ErrorBanner, Loading } from "@/components/ui/primitives";
import { formatCurrency, formatDate } from "@/features/admin/constants";
import { api } from "@/lib/api";

export function CustomerInvoicesPage() {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [billModal, setBillModal] = useState({ open: false, invoice: null });

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const res = await api.get("/customer/invoices");
            setItems(res.items || []);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    if (loading) return <Loading label="Loading your invoices…" />;

    return (
        <div className="grid gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                    View and download PDF invoice bills for completed CarSarthi services.
                </p>
                <Button type="button" variant="outline" onClick={() => void load()}>
                    <RefreshCw size={15} /> Refresh
                </Button>
            </div>

            <ErrorBanner message={error} onRetry={() => void load()} />

            {items.length === 0 ? (
                <EmptyState
                    icon={Receipt}
                    title="No invoices yet"
                    description="PDF invoices are automatically generated and emailed when a technician completes your service."
                />
            ) : (
                <div className="grid gap-4">
                    {items.map((inv) => (
                        <Card key={inv.id} className="flex flex-wrap items-center justify-between gap-4">
                            <div className="grid gap-1 text-sm">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono font-bold text-primary">{inv.invoiceNumber}</span>
                                    <span className="font-mono text-xs text-muted-foreground">({inv.bookingReference})</span>
                                    <Badge variant={inv.emailDeliveryStatus === "sent" ? "success" : "neutral"}>
                                        {inv.emailDeliveryStatus === "sent" ? "Emailed" : inv.emailDeliveryStatus}
                                    </Badge>
                                </div>
                                <div className="font-semibold">
                                    {inv.packageLineItem?.name} · {inv.vehicleSnapshot?.makeName} {inv.vehicleSnapshot?.modelName}
                                    {inv.vehicleSnapshot?.registrationNumber ? ` (${inv.vehicleSnapshot.registrationNumber})` : ""}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                    Issued {formatDate(inv.issuedAt, true)} · Package {formatCurrency(inv.packageAmount, inv.currency)} + Labor {formatCurrency(inv.laborAmount, inv.currency)} + Parts {formatCurrency(inv.partsAmount, inv.currency)}
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                                <div className="text-right text-lg font-bold">
                                    {formatCurrency(inv.totalAmount, inv.currency)}
                                </div>
                                <Button type="button" variant="outline" onClick={() => setBillModal({ open: true, invoice: inv })}>
                                    <FileText size={15} /> View Bill
                                </Button>
                            </div>
                        </Card>
                    ))}
                </div>
            )}

            <InvoiceBillModal
                open={billModal.open}
                onOpenChange={(open) => setBillModal((p) => ({ ...p, open }))}
                invoice={billModal.invoice}
                pdfPath={billModal.invoice ? `/customer/invoices/${billModal.invoice.id}/pdf` : ""}
            />
        </div>
    );
}
