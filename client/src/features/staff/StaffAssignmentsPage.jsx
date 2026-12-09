import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Check, ClipboardCheck, FileText, Inbox, MapPin, Phone, Plus, RefreshCw, Trash2, Wrench, X } from "lucide-react";
import { toast } from "sonner";
import { InvoiceBillModal } from "@/components/InvoiceBillModal";
import { LocationPickerMap } from "@/components/LocationPickerMap";
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading, Modal, Textarea } from "@/components/ui/primitives";
import { ConfirmActionModal, formatCurrency, formatDate, parseCommaList } from "@/features/admin/constants";
import { api } from "@/lib/api";

const EMPTY_PART = { name: "", quantity: 1, estimatedUnitCost: 0, notes: "" };

const EMPTY_REPORT = {
    otp: "",
    findings: "",
    recommendedServices: "",
    requiresParts: false,
    requiredParts: [{ ...EMPTY_PART }],
    estimatedLaborCost: 0
};

export function StaffAssignmentsPage({ role = "inspector", mode = "incoming" }) {
    const isInspector = role === "inspector";
    const [data, setData] = useState({ incoming: [], assigned: [], history: [] });
    const [staffLocation, setStaffLocation] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [busyId, setBusyId] = useState(null);
    const [rejectModal, setRejectModal] = useState({ open: false, offer: null, busy: false });

    // Inspector report + OTP modal
    const [reportModal, setReportModal] = useState({ open: false, offer: null, form: EMPTY_REPORT, saving: false });

    // Technician complete + OTP modal
    const [completeModal, setCompleteModal] = useState({ open: false, offer: null, otp: "", serviceNotes: "", saving: false });
    const [recentInvoice, setRecentInvoice] = useState(null);
    const [billModal, setBillModal] = useState({ open: false, invoice: null });

    const load = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        setError("");
        try {
            const [res, availRes] = await Promise.all([
                api.get(`/${role}/assignments`),
                api.get(`/${role}/availability`).catch(() => null)
            ]);
            setData(res);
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

    const submitReport = async (e) => {
        e.preventDefault();
        if (!reportModal.offer) return;
        const f = reportModal.form;
        const parts = f.requiresParts
            ? f.requiredParts.filter((p) => p.name.trim()).map((p) => ({
                name: p.name.trim(),
                quantity: Number(p.quantity) || 1,
                estimatedUnitCost: Number(p.estimatedUnitCost) || 0,
                notes: p.notes.trim()
            }))
            : [];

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
                requiresParts: f.requiresParts,
                requiredParts: parts,
                estimatedLaborCost: Number(f.estimatedLaborCost) || 0
            });
            toast.success(res.message);
            setReportModal({ open: false, offer: null, form: EMPTY_REPORT, saving: false });
            await load(true);
        } catch (err) {
            toast.error(err.message);
            setReportModal((p) => ({ ...p, saving: false }));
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

    const rf = reportModal.form;
    const partsTotal = rf.requiresParts
        ? rf.requiredParts.reduce((sum, p) => sum + ((Number(p.quantity) || 0) * (Number(p.estimatedUnitCost) || 0)), 0)
        : 0;
    const estTotal = (Number(rf.estimatedLaborCost) || 0) + partsTotal;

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
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#b7e2c7] bg-[#eefaf2] p-4 text-sm">
                    <div>
                        <div className="flex flex-wrap items-center gap-2 font-semibold text-[#176439]">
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
                                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#b7e2c7] bg-[#eefaf2] p-3.5 text-xs">
                                        <div>
                                            <div className="flex flex-wrap items-center gap-2 font-semibold text-[#176439]">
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
                                        <Button type="button" variant="outline" className="text-destructive border-[#ebc9ce]"
                                            disabled={busyId === item.id}
                                            onClick={() => setRejectModal({ open: true, offer: item, busy: false })}>
                                            <X size={15} /> Decline
                                        </Button>
                                        <Button type="button" disabled={busyId === item.id} onClick={() => void accept(item.id)}>
                                            <Check size={15} /> {busyId === item.id ? "Accepting…" : isInspector ? "Accept Inspection" : "Accept Service Job"}
                                        </Button>
                                    </div>
                                )}

                                {item.status === "accepted" && isInspector && (
                                    <div className="flex justify-end">
                                        <Button type="button" onClick={() => setReportModal({ open: true, offer: item, form: EMPTY_REPORT, saving: false })}>
                                            <FileText size={15} /> Submit Report &amp; Verify OTP
                                        </Button>
                                    </div>
                                )}

                                {item.status === "accepted" && !isInspector && (
                                    <div className="flex justify-end">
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
                        <label htmlFor="insp-otp">Customer 6-digit verification OTP</label>
                        <Input id="insp-otp" required inputMode="numeric" pattern="\d{6}" maxLength={6} placeholder="Enter 6-digit OTP from customer"
                            value={rf.otp} onChange={(e) => setReportModal((p) => ({ ...p, form: { ...p.form, otp: e.target.value } }))} />
                    </div>
                    <div className="field">
                        <label htmlFor="insp-findings">Inspection findings</label>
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

                    <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3.5">
                        <label className="inline-flex items-center gap-2 text-sm font-semibold">
                            <input type="checkbox" className="accent-primary" checked={rf.requiresParts}
                                onChange={(e) => setReportModal((p) => ({ ...p, form: { ...p.form, requiresParts: e.target.checked } }))} />
                            Parts replacement required
                        </label>

                        {rf.requiresParts && (
                            <div className="grid gap-2.5">
                                {rf.requiredParts.map((part, idx) => (
                                    <div key={idx} className="grid gap-2 sm:grid-cols-[1.6fr_0.6fr_0.9fr_1.2fr_auto] items-end rounded border border-border bg-card p-2.5">
                                        <div className="field">
                                            <label className="text-xs">Part name</label>
                                            <Input required value={part.name} placeholder="Brake pad set"
                                                onChange={(e) => setReportModal((p) => {
                                                    const next = [...p.form.requiredParts];
                                                    next[idx] = { ...next[idx], name: e.target.value };
                                                    return { ...p, form: { ...p.form, requiredParts: next } };
                                                })} />
                                        </div>
                                        <div className="field">
                                            <label className="text-xs">Qty</label>
                                            <Input type="number" min={1} max={100} required value={part.quantity}
                                                onChange={(e) => setReportModal((p) => {
                                                    const next = [...p.form.requiredParts];
                                                    next[idx] = { ...next[idx], quantity: e.target.value };
                                                    return { ...p, form: { ...p.form, requiredParts: next } };
                                                })} />
                                        </div>
                                        <div className="field">
                                            <label className="text-xs">Unit cost</label>
                                            <Input type="number" min={0} step="0.01" required value={part.estimatedUnitCost}
                                                onChange={(e) => setReportModal((p) => {
                                                    const next = [...p.form.requiredParts];
                                                    next[idx] = { ...next[idx], estimatedUnitCost: e.target.value };
                                                    return { ...p, form: { ...p.form, requiredParts: next } };
                                                })} />
                                        </div>
                                        <div className="field">
                                            <label className="text-xs">Notes</label>
                                            <Input value={part.notes} placeholder="OEM"
                                                onChange={(e) => setReportModal((p) => {
                                                    const next = [...p.form.requiredParts];
                                                    next[idx] = { ...next[idx], notes: e.target.value };
                                                    return { ...p, form: { ...p.form, requiredParts: next } };
                                                })} />
                                        </div>
                                        <Button type="button" variant="outline" className="min-h-11 px-2.5 text-destructive"
                                            disabled={rf.requiredParts.length <= 1}
                                            onClick={() => setReportModal((p) => ({
                                                ...p,
                                                form: { ...p.form, requiredParts: p.form.requiredParts.filter((_, i) => i !== idx) }
                                            }))}>
                                            <Trash2 size={14} />
                                        </Button>
                                    </div>
                                ))}
                                <Button type="button" variant="outline" className="justify-self-start min-h-9 px-3 text-xs"
                                    onClick={() => setReportModal((p) => ({
                                        ...p,
                                        form: { ...p.form, requiredParts: [...p.form.requiredParts, { ...EMPTY_PART }] }
                                    }))}>
                                    <Plus size={14} /> Add Part Item
                                </Button>
                            </div>
                        )}
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2 items-end">
                        <div className="field">
                            <label htmlFor="insp-labor">Estimated labor cost</label>
                            <Input id="insp-labor" type="number" min={0} step="0.01" value={rf.estimatedLaborCost}
                                onChange={(e) => setReportModal((p) => ({ ...p, form: { ...p.form, estimatedLaborCost: e.target.value } }))} />
                        </div>
                        <div className="rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-sm">
                            Estimated Total: <strong>{formatCurrency(estTotal, reportModal.offer?.booking?.packageSnapshot?.currency || "INR")}</strong>
                        </div>
                    </div>

                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setReportModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={reportModal.saving}>{reportModal.saving ? "Verifying & Submitting…" : "Verify OTP & Submit Report"}</Button>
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
                        <label htmlFor="tech-otp">Customer 6-digit completion OTP</label>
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
