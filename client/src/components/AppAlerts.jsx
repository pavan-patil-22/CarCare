import { useRef, useSyncExternalStore } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, CircleAlert, CircleCheck, Info } from "lucide-react";
import { Button } from "./ui/primitives";

const appearances = {
    success: {
        title: "Success",
        Icon: CircleCheck,
        tone: "bg-[#e3f6ea] text-[#176439] ring-4 ring-[#eefaf2]",
        cardClass: "border-[#9fd9b6] bg-[#f7fdf9]",
        titleClass: "text-[#176439]",
        buttonClass: "bg-[#176439] text-white hover:bg-[#114f2c]"
    },
    error: {
        title: "Something went wrong",
        Icon: CircleAlert,
        tone: "bg-[#fdebed] text-destructive ring-4 ring-[#fff6f7]",
        cardClass: "border-[#ebc9ce] bg-[#fffafa]",
        titleClass: "text-destructive",
        buttonClass: "bg-destructive text-white hover:bg-[#871b25]"
    },
    warning: {
        title: "Warning",
        Icon: AlertTriangle,
        tone: "bg-[#fff4dc] text-[#9a6200] ring-4 ring-[#fff9ea]",
        cardClass: "border-[#f0d59b] bg-[#fffdf7]",
        titleClass: "text-[#855800]",
        buttonClass: "bg-[#b4690e] text-white hover:bg-[#91540a]"
    },
    info: {
        title: "Update",
        Icon: Info,
        tone: "bg-[#e8f0fe] text-primary ring-4 ring-[#f2f6ff]",
        cardClass: "border-[#bed6fa] bg-[#f8fbff]",
        titleClass: "text-primary",
        buttonClass: "bg-primary text-white hover:bg-[#154592]"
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
                    <Dialog.Overlay className="fixed inset-0 z-[1200] bg-[#142640]/70 backdrop-blur-sm" />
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
