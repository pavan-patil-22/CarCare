import mark from "@/assets/images/brand-mark.webp";
import { useEffect, useState } from "react";
import { CarFront, Download, Printer, UserCheck, Wrench } from "lucide-react";
import { toast } from "@/components/AppAlerts";
import { Badge, Button, Modal } from "@/components/ui/primitives";
import { formatCurrency, formatDate } from "@/features/admin/constants";
import { api } from "@/lib/api";

/**
 * Renders the itemized service invoice directly inside the current web page
 * with a top Download PDF option and clean print support.
 */
export function InvoiceBillModal({ open, onOpenChange, invoice, pdfPath }) {
    const [downloading, setDownloading] = useState(false);
    const printable = open && !!invoice;

    useEffect(() => {
        if (!printable) return undefined;
        document.body.classList.add("invoice-modal-open");
        return () => {
            document.body.classList.remove("invoice-modal-open");
        };
    }, [printable]);

    if (!invoice) {
        return (
            <Modal open={open} onOpenChange={onOpenChange} title="Service Invoice" size="max-w-3xl">
                <div />
            </Modal>
        );
    }

    const currency = invoice.currency || "INR";
    const customer = invoice.customerSnapshot || {};
    const vehicle = invoice.vehicleSnapshot || {};
    const inspector = invoice.inspectorSnapshot || {};
    const technician = invoice.technicianSnapshot || {};
    const pkg = invoice.packageLineItem || {};
    const customServices = invoice.customServicesLineItems || [];
    const parts = invoice.partsLineItems || [];
    const carImage = vehicle.imageUrl || vehicle.makeLogoUrl || "";

    const downloadPdf = async () => {
        if (downloading) return;
        setDownloading(true);
        try {
            const file = await api.get(pdfPath, {
                responseType: "blob",
                params: { download: 1 },
                headers: { accept: "application/pdf" }
            });
            if (!(file instanceof Blob) || !file.size || file.type !== "application/pdf") {
                throw new Error("CarSarthi did not receive a valid invoice PDF. Please try again.");
            }

            const url = URL.createObjectURL(file);
            const link = document.createElement("a");
            link.href = url;
            link.download = `${invoice.invoiceNumber}.pdf`;
            link.hidden = true;
            document.body.appendChild(link);
            try {
                link.click();
            } finally {
                link.remove();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            }
        } catch (error) {
            toast.error(error.message);
        } finally {
            setDownloading(false);
        }
    };

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title={`Invoice ${invoice.invoiceNumber}`}
            description={`Booking reference ${invoice.bookingReference}`}
            size="max-w-3xl"
            portalClassName="invoice-print-portal"
        >
            <div className="grid gap-5">
                {/* Top action bar */}
                <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-primary">{invoice.invoiceNumber}</span>
                        <Badge variant={invoice.emailDeliveryStatus === "sent" ? "success" : "neutral"}>
                            {invoice.emailDeliveryStatus === "sent" ? "PDF emailed to customer" : `Email: ${invoice.emailDeliveryStatus || "pending"}`}
                        </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button type="button" variant="outline" className="min-h-9 px-3 text-xs" onClick={() => window.print()}>
                            <Printer size={14} /> Print
                        </Button>
                        {pdfPath && (
                            <Button type="button" className="min-h-9 px-3 text-xs" disabled={downloading} onClick={downloadPdf}>
                                <Download size={14} /> {downloading ? "Downloading…" : "Download PDF"}
                            </Button>
                        )}
                    </div>
                </div>

                {/* Web & Printable Invoice Sheet */}
                <div className="invoice-sheet overflow-hidden rounded-xl border border-border bg-white text-foreground shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-4 bg-navy-dark px-6 py-5 text-white">
                        <div className="flex items-center gap-3">
                            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/95 p-1">
                                <img src={mark} alt="CarSarthi" width={180} height={125} className="w-8 object-contain" />
                            </span>
                            <div>
                                <div className="text-xl font-bold tracking-tight">CarSarthi</div>
                                <div className="text-xs text-inverse">Your car. Our care. · Doorstep Vehicle Inspection &amp; Service</div>
                            </div>
                        </div>
                        <div className="text-right">
                            <div className="text-sm font-bold tracking-wider uppercase">Service Invoice</div>
                            <div className="font-mono text-xs text-inverse">{invoice.invoiceNumber}</div>
                        </div>
                    </div>

                    <div className="grid gap-5 p-6 text-sm">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="grid gap-1">
                                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Billed To</div>
                                <div className="font-semibold">{customer.name || "Customer"}</div>
                                {customer.email && <div className="text-xs text-muted-foreground">{customer.email}</div>}
                                {customer.phone && <div className="text-xs text-muted-foreground">{customer.phone}</div>}
                                {customer.address && <div className="text-xs text-muted-foreground">{customer.address}</div>}
                            </div>
                            <div className="grid gap-1 sm:text-right">
                                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Invoice Details</div>
                                <div className="text-xs"><span className="text-muted-foreground">Booking Ref:</span> <strong className="font-mono">{invoice.bookingReference}</strong></div>
                                <div className="text-xs"><span className="text-muted-foreground">Issued:</span> {formatDate(invoice.issuedAt, true)}</div>
                                <div className="text-xs uppercase"><span className="text-muted-foreground">Status:</span> <strong>{invoice.status || "issued"}</strong></div>
                            </div>
                        </div>

                        {/* Full Vehicle Data + Image */}
                        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-muted/30 p-3.5">
                            {carImage ? (
                                <img
                                    src={carImage}
                                    alt={`${vehicle.makeName || ""} ${vehicle.modelName || "Vehicle"}`}
                                    className="h-20 w-32 shrink-0 rounded-lg border border-border bg-white object-cover"
                                />
                            ) : (
                                <div className="grid h-20 w-28 shrink-0 place-items-center rounded-lg border border-border bg-white text-muted-foreground">
                                    <CarFront size={28} aria-hidden="true" />
                                </div>
                            )}
                            <div className="grid min-w-0 flex-1 gap-1.5 text-xs">
                                <div className="text-sm font-semibold text-foreground">
                                    {vehicle.makeName} {vehicle.modelName}
                                    {vehicle.nickname ? ` ("${vehicle.nickname}")` : ""}
                                </div>
                                <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3 text-muted-foreground">
                                    <div><strong className="text-foreground">Category:</strong> {String(vehicle.vehicleCategory || "—").toUpperCase()}</div>
                                    <div><strong className="text-foreground">Fuel Type:</strong> {String(vehicle.fuelType || "—").toUpperCase()}</div>
                                    <div><strong className="text-foreground">Reg. No:</strong> {vehicle.registrationNumber || "—"}</div>
                                    <div><strong className="text-foreground">Year:</strong> {vehicle.year || "—"}</div>
                                    <div><strong className="text-foreground">Color:</strong> {vehicle.color || "—"}</div>
                                    <div><strong className="text-foreground">Ownership:</strong> {vehicle.ownershipType ? String(vehicle.ownershipType).toUpperCase() : "—"}</div>
                                </div>
                            </div>
                        </div>

                        {/* Inspector & Technician Handled By */}
                        {(inspector.name || technician.name) && (
                            <div className="grid gap-3 sm:grid-cols-2 text-xs">
                                <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/20 px-3.5 py-2.5">
                                    <UserCheck size={16} className="shrink-0 text-primary" aria-hidden="true" />
                                    <div>
                                        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Inspected By</div>
                                        <div className="font-semibold text-foreground">
                                            {inspector.name || "Not recorded"}
                                            {inspector.employeeId ? ` (${inspector.employeeId})` : ""}
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/20 px-3.5 py-2.5">
                                    <Wrench size={16} className="shrink-0 text-primary" aria-hidden="true" />
                                    <div>
                                        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Serviced By (Technician)</div>
                                        <div className="font-semibold text-foreground">
                                            {technician.name || "Not recorded"}
                                            {technician.employeeId ? ` (${technician.employeeId})` : ""}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="overflow-x-auto rounded-lg border border-border">
                            <table className="w-full text-left text-xs">
                                <thead className="bg-muted/60 text-muted-foreground">
                                    <tr>
                                        <th className="px-3.5 py-2.5">Item / Description</th>
                                        <th className="px-3.5 py-2.5 text-right">Qty</th>
                                        <th className="px-3.5 py-2.5 text-right">Unit Price</th>
                                        <th className="px-3.5 py-2.5 text-right">Amount</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border">
                                    <tr>
                                        <td className="px-3.5 py-2.5 font-medium">
                                            <div>
                                                Service Package{pkg.planModified ? " (Customized Plan)" : ""}: {pkg.name || "Vehicle Service"}{pkg.code ? ` (${pkg.code})` : ""}
                                            </div>
                                            {pkg.planModified && pkg.retainedServices?.length > 0 && (
                                                <div className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                                                    Included: {pkg.retainedServices.join(", ")}
                                                </div>
                                            )}
                                            {pkg.planModified && pkg.removedServices?.length > 0 && (
                                                <div className="text-[11px] font-normal text-muted-foreground">
                                                    Skipped: {pkg.removedServices.join(", ")}
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-3.5 py-2.5 text-right">1</td>
                                        <td className="px-3.5 py-2.5 text-right">{formatCurrency(invoice.packageAmount, currency)}</td>
                                        <td className="px-3.5 py-2.5 text-right font-semibold">{formatCurrency(invoice.packageAmount, currency)}</td>
                                    </tr>
                                    {customServices.map((svc, idx) => (
                                        <tr key={`custom-${idx}`}>
                                            <td className="px-3.5 py-2.5">Custom Service: {svc.name}{svc.notes ? ` (${svc.notes})` : ""}</td>
                                            <td className="px-3.5 py-2.5 text-right">1</td>
                                            <td className="px-3.5 py-2.5 text-right">{formatCurrency(svc.amount, currency)}</td>
                                            <td className="px-3.5 py-2.5 text-right font-semibold">{formatCurrency(svc.amount, currency)}</td>
                                        </tr>
                                    ))}
                                    {Number(invoice.laborAmount) > 0 && (
                                        <tr>
                                            <td className="px-3.5 py-2.5">Additional Approved Service Labor</td>
                                            <td className="px-3.5 py-2.5 text-right">1</td>
                                            <td className="px-3.5 py-2.5 text-right">{formatCurrency(invoice.laborAmount, currency)}</td>
                                            <td className="px-3.5 py-2.5 text-right font-semibold">{formatCurrency(invoice.laborAmount, currency)}</td>
                                        </tr>
                                    )}
                                    {parts.map((part, idx) => (
                                        <tr key={idx}>
                                            <td className="px-3.5 py-2.5">Part: {part.name}</td>
                                            <td className="px-3.5 py-2.5 text-right">{part.quantity}</td>
                                            <td className="px-3.5 py-2.5 text-right">{formatCurrency(part.unitCost, currency)}</td>
                                            <td className="px-3.5 py-2.5 text-right font-semibold">{formatCurrency(part.total, currency)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 text-xs">
                            <div className="flex w-full max-w-xs justify-between text-muted-foreground">
                                <span>Package Amount</span>
                                <span className="font-medium text-foreground">{formatCurrency(invoice.packageAmount, currency)}</span>
                            </div>
                            {Number(invoice.customServicesAmount) > 0 && (
                                <div className="flex w-full max-w-xs justify-between text-muted-foreground">
                                    <span>Custom Services</span>
                                    <span className="font-medium text-foreground">{formatCurrency(invoice.customServicesAmount, currency)}</span>
                                </div>
                            )}
                            <div className="flex w-full max-w-xs justify-between text-muted-foreground">
                                <span>Labor Amount</span>
                                <span className="font-medium text-foreground">{formatCurrency(invoice.laborAmount, currency)}</span>
                            </div>
                            <div className="flex w-full max-w-xs justify-between text-muted-foreground">
                                <span>Parts Amount</span>
                                <span className="font-medium text-foreground">{formatCurrency(invoice.partsAmount, currency)}</span>
                            </div>
                            <div className="mt-1 flex w-full max-w-xs justify-between rounded-lg bg-gold-soft px-3.5 py-2.5 text-sm font-bold text-primary">
                                <span>Total Amount</span>
                                <span>{formatCurrency(invoice.totalAmount, currency)}</span>
                            </div>
                        </div>

                        {invoice.serviceNotes && (
                            <div className="rounded-lg border border-border bg-muted/25 p-3 text-xs">
                                <span className="font-semibold">Service Notes:</span> {invoice.serviceNotes}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </Modal>
    );
}
