import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/components/AppAlerts";
import { api } from "@/lib/api";

export function useDashboardCountRefresh(load) {
    useEffect(() => {
        const controller = new AbortController();
        let refreshing = false;
        const refresh = async () => {
            if (refreshing || document.hidden) return;
            refreshing = true;
            try {
                await load(true, controller.signal);
            } finally {
                refreshing = false;
            }
        };
        window.addEventListener("carsarthi:counts-dirty", refresh);
        const timer = window.setInterval(refresh, 20_000);
        return () => {
            controller.abort();
            window.removeEventListener("carsarthi:counts-dirty", refresh);
            window.clearInterval(timer);
        };
    }, [load]);
}

const describeTransition = (prev, next) => {
    const ref = next.bookingReference;
    if (prev && prev.status === next.status && prev.hasReport === Boolean(next.inspectionReport) && prev.invoiceNo === next.invoice?.invoiceNumber) {
        return null;
    }

    if (next.status === "inspector_assigned" && prev?.status !== "inspector_assigned") {
        const inspName = next.assignedInspector?.name || "Your inspector";
        return {
            title: `Inspector Accepted · ${ref}`,
            body: `${inspName} accepted your inspection request and will visit shortly.`
        };
    }
    if (next.status === "awaiting_customer_approval" && (!prev || !prev.hasReport || prev.status !== "awaiting_customer_approval")) {
        return {
            title: `Quotation Ready · ${ref}`,
            body: "Inspection report is ready. Review findings & approve the quotation to dispatch a technician."
        };
    }
    if (next.status === "technician_offered" && prev?.status === "awaiting_customer_approval") {
        return {
            title: `Dispatching Technician · ${ref}`,
            body: "Quotation approved. CarSarthi is matching the nearest available technician."
        };
    }
    if (next.status === "technician_assigned" && prev?.status !== "technician_assigned") {
        const techName = next.assignedTechnician?.name || "Your technician";
        return {
            title: `Technician Accepted · ${ref}`,
            body: `${techName} accepted your approved service job.`
        };
    }
    if (next.status === "completed" && prev?.status !== "completed") {
        const invText = next.invoice?.invoiceNumber ? `Invoice ${next.invoice.invoiceNumber} is ready.` : "Your invoice is ready.";
        return {
            title: `Service Completed · ${ref}`,
            body: invText
        };
    }
    if (["no_inspector_available", "no_technician_available"].includes(next.status) && prev?.status !== next.status) {
        return {
            title: `Dispatch Update · ${ref}`,
            body: "No nearby specialist accepted yet. Open My Bookings to retry assignment."
        };
    }
    return null;
};

export function useCustomerLiveNotifications(role, userId) {
    const [notifications, setNotifications] = useState([]);
    const [permission, setPermission] = useState(() => (
        typeof window !== "undefined" && "Notification" in window ? window.Notification.permission : "unsupported"
    ));
    const snapshotRef = useRef({ userId: null, map: new Map() });

    const enableBrowserAlerts = useCallback(async () => {
        if (typeof window === "undefined" || !("Notification" in window)) return;
        try {
            const result = await window.Notification.requestPermission();
            setPermission(result);
            if (result === "granted") {
                toast.success("Browser notifications enabled for live CarSarthi updates.");
            }
        } catch {
            // Browser denied or blocked notification prompt.
        }
    }, []);

    const markAllRead = useCallback(() => {
        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    }, []);

    useEffect(() => {
        if (role !== "customer" || !userId) return undefined;
        const controller = new AbortController();
        let pending = false;
        let timer;
        let nextAllowedAt = 0;

        const checkUpdates = async () => {
            if (pending || controller.signal.aborted || (document.hidden && permission !== "granted")) return;
            window.clearTimeout(timer);
            if (Date.now() < nextAllowedAt) {
                timer = window.setTimeout(checkUpdates, nextAllowedAt - Date.now());
                return;
            }
            pending = true;
            let delay = 30_000;
            try {
                const res = await api.get("/customer/bookings/updates", controller.signal);
                if (controller.signal.aborted) return;
                const items = res?.items || [];
                const hasActiveBooking = items.some(({ status }) => !["completed", "cancelled", "quotation_rejected"].includes(status));
                delay = !document.hidden && hasActiveBooking ? 7_000 : 30_000;
                const store = snapshotRef.current;

                if (store.userId !== userId) {
                    const nextMap = new Map();
                    for (const b of items) {
                        nextMap.set(b.id, {
                            status: b.status,
                            hasReport: b.hasReport,
                            invoiceNo: b.invoice?.invoiceNumber || ""
                        });
                    }
                    snapshotRef.current = { userId, map: nextMap };
                    return;
                }

                const newAlerts = [];
                const nextMap = new Map();
                for (const b of items) {
                    const prev = store.map.get(b.id) || null;
                    const transition = prev ? describeTransition(prev, b) : null;
                    if (transition) {
                        newAlerts.push({
                            id: `${b.id}-${b.status}-${Date.now()}`,
                            ...transition,
                            createdAt: new Date().toISOString(),
                            to: "/customer/my-bookings",
                            read: false
                        });
                    }
                    nextMap.set(b.id, {
                        status: b.status,
                        hasReport: b.hasReport,
                        invoiceNo: b.invoice?.invoiceNumber || ""
                    });
                }
                snapshotRef.current = { userId, map: nextMap };

                if (newAlerts.length > 0) {
                    window.dispatchEvent(new Event("carsarthi:counts-dirty"));
                    setNotifications((prev) => [...newAlerts, ...prev].slice(0, 20));
                    for (const alert of newAlerts) {
                        toast.info(alert.title, { description: alert.body });
                        if (typeof window !== "undefined" && "Notification" in window && window.Notification.permission === "granted") {
                            try {
                                new window.Notification(alert.title, {
                                    body: alert.body,
                                    icon: "/logo%20carsarathi.png",
                                    tag: alert.id
                                });
                            } catch {
                                // Ignore Notification constructor blocks in restricted contexts.
                            }
                        }
                    }
                }
            } catch (error) {
                if (error.status === 429) {
                    delay = Math.max(delay, (error.retryAfterSeconds ?? 60) * 1000);
                    nextAllowedAt = Date.now() + delay;
                }
            } finally {
                pending = false;
                if (!controller.signal.aborted && (!document.hidden || permission === "granted")) {
                    timer = window.setTimeout(checkUpdates, delay + Math.random() * 800);
                }
            }
        };

        void checkUpdates();
        const onFocus = () => { void checkUpdates(); };
        window.addEventListener("focus", onFocus);
        window.addEventListener("carsarthi:counts-dirty", onFocus);
        document.addEventListener("visibilitychange", onFocus);
        return () => {
            controller.abort();
            window.clearTimeout(timer);
            window.removeEventListener("focus", onFocus);
            window.removeEventListener("carsarthi:counts-dirty", onFocus);
            document.removeEventListener("visibilitychange", onFocus);
        };
    }, [role, userId, permission]);

    const unreadCount = notifications.filter((n) => !n.read).length;
    return { notifications, unreadCount, markAllRead, permission, enableBrowserAlerts };
}
