import { useRef, useSyncExternalStore } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, CircleAlert, CircleCheck, Info } from "lucide-react";
import { Button } from "./ui/primitives";

const appearances = {
    success: {
        title: "Success",
        Icon: CircleCheck,
        tone: "bg-success-soft text-success ring-4 ring-success-soft",
        cardClass: "border-success-border bg-success-soft",
        titleClass: "text-success",
        buttonClass: "bg-success text-white hover:bg-success/90"
    },
    error: {
        title: "Something went wrong",
        Icon: CircleAlert,
        tone: "bg-danger-soft text-destructive ring-4 ring-danger-soft",
        cardClass: "border-danger-border bg-danger-soft",
        titleClass: "text-destructive",
        buttonClass: "bg-destructive text-white hover:bg-destructive/90"
    },
    warning: {
        title: "Warning",
        Icon: AlertTriangle,
        tone: "bg-warning-soft text-warning ring-4 ring-warning-soft",
        cardClass: "border-warning-border bg-warning-soft",
        titleClass: "text-warning",
        buttonClass: "bg-warning text-white hover:bg-warning/90"
    },
    info: {
        title: "Update",
        Icon: Info,
        tone: "bg-info-soft text-primary ring-4 ring-ivory",
        cardClass: "border-gold-border bg-info-soft",
        titleClass: "text-primary",
        buttonClass: "bg-primary text-white hover:bg-navy-light"
    }
};

const listeners = new Set();
let queue = [];

function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function updateQueue(next) {
    queue = next;
    listeners.forEach((listener) => listener());
}

function show(type, message, { description } = {}) {
    if (!message || queue.some((item) => item.type === type && item.message === message && item.description === description)) return;
    updateQueue([...queue, { type, message, description }]);
}

export const toast = {
    success: (message, options) => show("success", message, options),
    error: (message, options) => show("error", message, options),
    warning: (message, options) => show("warning", message, options),
    info: (message, options) => show("info", message, options)
};

export function AppAlerts() {
    const [alert] = useSyncExternalStore(subscribe, () => queue);
    const previousFocus = useRef(null);
    const action = useRef(null);
    const dismiss = () => updateQueue(queue.slice(1));
    const { title, Icon, tone, cardClass, titleClass, buttonClass } = appearances[alert?.type ?? "info"] ?? appearances.info;

    return (
        <Dialog.Root open={Boolean(alert)} onOpenChange={(open) => { if (!open) dismiss(); }}>
            {alert && (
                <Dialog.Portal>
                    <Dialog.Overlay className="fixed inset-0 z-[1200] bg-navy-dark/70 backdrop-blur-sm" />
                    <Dialog.Content
                        className="fixed inset-0 z-[1201] grid overflow-y-auto p-4 sm:p-8"
                        onOpenAutoFocus={(event) => {
                            event.preventDefault();
                            previousFocus.current = document.activeElement;
                            action.current?.focus();
                        }}
                        onCloseAutoFocus={(event) => {
                            event.preventDefault();
                            if (previousFocus.current?.isConnected) previousFocus.current.focus();
                        }}>
                        <div className={`app-alert-card m-auto grid w-full max-w-lg justify-items-center gap-4 rounded-2xl border p-6 text-center shadow-2xl sm:p-10 ${cardClass}`}>
                            <span className={`grid size-14 place-items-center rounded-full ${tone}`}><Icon size={29} aria-hidden="true" /></span>
                            <div className="grid gap-2" aria-live="polite" aria-atomic="true">
                                <Dialog.Title className={`text-2xl font-bold ${titleClass}`}>{title}</Dialog.Title>
                                <Dialog.Description className="min-w-0 text-base break-words text-muted-foreground">
                                    {alert.message}
                                    {alert.description && <span className="mt-2 block">{alert.description}</span>}
                                </Dialog.Description>
                            </div>
                            <Button ref={action} type="button" onClick={dismiss} className={`mt-1 min-h-11 min-w-32 ${buttonClass}`}>
                                Close
                            </Button>
                        </div>
                    </Dialog.Content>
                </Dialog.Portal>
            )}
        </Dialog.Root>
    );
}
