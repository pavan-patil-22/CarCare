import { useContext } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Slot } from "@radix-ui/react-slot";
import { OTPInput, OTPInputContext } from "input-otp";
import { AlertCircle, Settings, X } from "lucide-react";
import { cn } from "@/lib/utils";

export function Button({ asChild = false, variant = "primary", className, ...props }) {
    const Component = asChild ? Slot : "button";
    return <Component className={cn("button", `button-${variant}`, className)} {...props} />;
}

export function RequiredMark() {
    return <span aria-hidden="true" data-required-mark="true" className="required-mark" />;
}

export function Input({ className, ...props }) {
    return <input className={cn("input", className)} {...props} />;
}

export function Select({ className, children, ...props }) {
    return <select className={cn("input", className)} {...props}>{children}</select>;
}

export function Textarea({ className, ...props }) {
    return <textarea className={cn("input min-h-24 py-2.5", className)} {...props} />;
}

export function InputOTP({ className, ...props }) {
    return <OTPInput containerClassName={cn("otp-group", className)} {...props} />;
}

export function InputOTPSlot({ index }) {
    const { char, hasFakeCaret, isActive } = useContext(OTPInputContext).slots[index];
    return (
        <span aria-hidden="true" data-active={isActive} className="otp-slot">
            {char}
            {hasFakeCaret && <span className="otp-caret" />}
        </span>
    );
}

export function Loading({ label = "Loading…", summary = false }) {
    const status = <div className="loading" role="status"><Settings size={18} aria-hidden="true" />{label}</div>;
    if (!summary) return status;
    return (
        <div className="grid gap-4">
            {status}
            <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[0, 1, 2, 3].map((index) => (
                    <div key={index} className="grid gap-4 rounded-xl border border-border bg-card p-5">
                        <div className="skeleton h-4 w-2/3" />
                        <div className="skeleton h-8 w-1/3" />
                        <div className="skeleton h-3" />
                    </div>
                ))}
            </div>
        </div>
    );
}

const BADGE_STYLES = {
    neutral: "border-border bg-muted text-foreground",
    success: "border-success-border bg-success-soft text-success",
    warning: "border-warning-border bg-warning-soft text-warning",
    danger: "border-danger-border bg-danger-soft text-destructive",
    info: "border-info-border bg-info-soft text-info"
};

export function Badge({ variant = "neutral", className, children }) {
    return (
        <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold", BADGE_STYLES[variant], className)}>
            {children}
        </span>
    );
}

export function Card({ className, children, ...props }) {
    return <section className={cn("surface rounded-xl border border-border bg-card p-5 sm:p-6", className)} {...props}>{children}</section>;
}

export function ErrorBanner({ message, onRetry }) {
    if (!message) return null;
    return (
        <div role="alert" className="notice notice-error flex flex-wrap items-center justify-between gap-3">
            <span className="flex items-center gap-2"><AlertCircle size={16} className="shrink-0" />{message}</span>
            {onRetry && <Button type="button" variant="outline" onClick={onRetry}>Retry</Button>}
        </div>
    );
}

export function EmptyState({ icon: Icon, title, description, action }) {
    return (
        <div className="empty-state">
            {Icon && <Icon size={24} aria-hidden="true" />}
            <h3 className="text-base font-semibold">{title}</h3>
            {description && <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{description}</p>}
            {action && <div className="mt-4 flex justify-center">{action}</div>}
        </div>
    );
}

export function Modal({ open, onOpenChange, onCloseAutoFocus, title, description, size = "max-w-2xl", portalClassName, children }) {
    const overlay = <Dialog.Overlay key="overlay" className="fixed inset-0 z-[1100] bg-navy-dark/55 backdrop-blur-[1px]" />;
    const content = (
        <Dialog.Content key="content" onCloseAutoFocus={onCloseAutoFocus} className={cn(
            "modal-panel fixed left-1/2 top-1/2 z-[1100] max-h-[90dvh] w-[min(94vw,100%)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-card p-5 shadow-2xl sm:p-6",
            size
        )}>
            <div className="modal-chrome-header mb-4 flex items-start justify-between gap-4 border-b border-border pb-3">
                <div>
                    <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
                    {description && <Dialog.Description className="mt-1 text-sm text-muted-foreground">{description}</Dialog.Description>}
                </div>
                <Dialog.Close asChild>
                    <Button type="button" variant="ghost" className="min-h-9 px-2" aria-label="Close dialog"><X size={18} /></Button>
                </Dialog.Close>
            </div>
            {children}
        </Dialog.Content>
    );

    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Portal>
                {portalClassName ? <div className={portalClassName}>{overlay}{content}</div> : [overlay, content]}
            </Dialog.Portal>
        </Dialog.Root>
    );
}
