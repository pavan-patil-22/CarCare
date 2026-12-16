import { Check } from "lucide-react";
import { Modal } from "@/components/ui/primitives";
import { formatCurrency, VEHICLE_CATEGORY_OPTIONS } from "@/features/admin/constants";

const categoryLabels = Object.fromEntries(VEHICLE_CATEGORY_OPTIONS);
const numberFormat = new Intl.NumberFormat("en-IN");

export function BookingPackageDetails({ service, onClose, onCloseAutoFocus, action }) {
    const interval = [
        service?.recommendedIntervalKm > 0 && `${numberFormat.format(service.recommendedIntervalKm)} km`,
        service?.recommendedIntervalMonths > 0 && `${service.recommendedIntervalMonths} months`
    ].filter(Boolean);
    const facts = [
        ["Base price", formatCurrency(service?.basePrice, service?.currency)],
        ["Estimated duration", `${service?.estimatedDurationMinutes} min`],
        ["Service category", service?.categoryName],
        ["Package code", service?.code],
        ["Supported vehicles", service?.vehicleCategories?.map((category) => categoryLabels[category] ?? category).join(", ")],
        ["Recommended interval", interval.join(" or ")],
        ["Warranty", service?.warrantyDays > 0 ? `${service.warrantyDays} days` : null]
    ];

    return (
        <Modal open={!!service} onOpenChange={(open) => { if (!open) onClose(); }} onCloseAutoFocus={onCloseAutoFocus}
            title={service?.name ?? "Service package"} description="Package details and what’s included.">
            {service && (
                <div className="grid gap-5">
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg bg-muted p-4">
                        {facts.filter(([, value]) => value).map(([label, value]) => (
                            <div key={label} className="min-w-0">
                                <dt className="text-xs text-muted-foreground">{label}</dt>
                                <dd className="mt-0.5 text-sm font-semibold break-words">{value}</dd>
                            </div>
                        ))}
                    </dl>
                    {service.requiresInspection && <p className="text-sm font-medium">Inspection required for this package.</p>}
                    {service.summary && service.summary !== service.description && <p className="text-sm font-medium">{service.summary}</p>}
                    {service.description && <p className="copy text-sm whitespace-pre-line">{service.description}</p>}
                    {Array.isArray(service.includedItems) && service.includedItems.length > 0 && (
                        <div>
                            <h3 className="mb-2 font-semibold">Included Parts &amp; Services Breakdown</h3>
                            <ul className="divide-y divide-border rounded-lg border border-border text-sm">
                                {service.includedItems.map((item, idx) => (
                                    <li key={`${idx}-${item.name}`} className="flex items-center justify-between gap-2 px-3 py-2">
                                        <span>
                                            {item.name}
                                            <span className="ml-1.5 text-xs text-muted-foreground">({item.itemType === "part" ? "Part" : "Service"} &times; {item.quantity})</span>
                                        </span>
                                        <span className="font-medium">{formatCurrency(item.unitPrice * item.quantity, service.currency)}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {Array.isArray(service.includedChecklist) && (
                        <div>
                            <h3 className="mb-2 font-semibold">What’s included</h3>
                            {service.includedChecklist.length ? (
                                <ul className="grid gap-2 text-sm">
                                    {service.includedChecklist.map((item, index) => (
                                        <li key={`${index}-${item}`} className="flex gap-2">
                                            <Check size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />{item}
                                        </li>
                                    ))}
                                </ul>
                            ) : <p className="text-sm text-muted-foreground">No itemized checklist was supplied for this package.</p>}
                        </div>
                    )}
                    {action && <div className="flex justify-end border-t border-border pt-4">{action}</div>}
                </div>
            )}
        </Modal>
    );
}
