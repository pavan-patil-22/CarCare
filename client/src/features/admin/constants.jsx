import { useState } from "react";
import { Button, Input, Modal } from "@/components/ui/primitives";

export const VEHICLE_CATEGORY_OPTIONS = [
    ["hatchback", "Hatchback"],
    ["sedan", "Sedan"],
    ["suv", "SUV"],
    ["mpv", "MPV"],
    ["luxury", "Luxury"],
    ["ev", "Electric (EV)"],
    ["hybrid", "Hybrid"],
    ["commercial_light", "Light Commercial"],
    ["motorcycle", "Motorcycle"]
];

export const WORKING_DAY_OPTIONS = [
    ["mon", "Mon"],
    ["tue", "Tue"],
    ["wed", "Wed"],
    ["thu", "Thu"],
    ["fri", "Fri"],
    ["sat", "Sat"],
    ["sun", "Sun"]
];

export const ACCOUNT_STATUS_BADGE = {
    active: ["success", "Active"],
    pending: ["warning", "Pending"],
    suspended: ["danger", "Suspended"],
    inactive: ["neutral", "Inactive"]
};

export const INVITATION_STATUS_BADGE = {
    pending: ["info", "Invite pending"],
    expired: ["warning", "Invite expired"],
    accepted: ["success", "Onboarded"],
    revoked: ["danger", "Invite revoked"],
    none: ["neutral", "Direct account"]
};

export const AVAILABILITY_BADGE = {
    available: ["success", "Available"],
    busy: ["warning", "Busy"],
    offline: ["neutral", "Offline"],
    on_leave: ["info", "On leave"]
};

export const formatDate = (value, includeTime = false) => {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return includeTime
        ? date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
        : date.toLocaleDateString(undefined, { dateStyle: "medium" });
};

export const formatCurrency = (amount, currency = "INR") => {
    try {
        return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
            style: "currency",
            currency,
            maximumFractionDigits: 2
        }).format(amount ?? 0);
    } catch {
        return `${currency} ${amount ?? 0}`;
    }
};

export const parseCommaList = (text) =>
    String(text || "")
        .split(/[\n,]/)
        .map((item) => item.trim())
        .filter(Boolean);

export const toCommaList = (items) => (Array.isArray(items) ? items.join(", ") : "");

export function ConfirmActionModal({
    open,
    onOpenChange,
    title,
    description,
    confirmLabel = "Confirm",
    destructive = false,
    requireReason = false,
    reasonLabel = "Reason (optional)",
    busy = false,
    onConfirm
}) {
    const [reason, setReason] = useState("");
    const submit = async (event) => {
        event.preventDefault();
        await onConfirm(reason.trim());
        setReason("");
    };

    return (
        <Modal open={open} onOpenChange={onOpenChange} title={title} description={description} size="max-w-md">
            <form className="grid gap-4" onSubmit={submit}>
                {requireReason && (
                    <div className="field">
                        <label htmlFor="action-reason">{reasonLabel}</label>
                        <Input id="action-reason" value={reason} maxLength={300}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="Add an administrative note" />
                    </div>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
                    <Button type="submit" disabled={busy}
                        className={destructive ? "bg-destructive text-white hover:bg-destructive/90" : undefined}>
                        {busy ? "Processing…" : confirmLabel}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
