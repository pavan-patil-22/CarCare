import { Navigate, Outlet } from "react-router-dom";
import { Loading } from "@/components/ui/primitives";
import { ErrorPage } from "@/pages/SystemPages";
import { useAuth } from "./AuthProvider";

export function RequireRole({ role }) {
    const { user, phase, restore } = useAuth();
    if (phase === "loading") return <Loading label="Checking your session…" />;
    if (phase === "error") return <ErrorPage retry={() => restore()} />;
    if (phase === "expired") return <Navigate to="/session-expired" replace />;
    if (phase === "suspended") return <Navigate to="/account-suspended" replace />;
    if (!user) return <Navigate to="/login" replace />;
    if (user.role !== role) return <Navigate to="/unauthorized" replace />;
    return <Outlet />;
}

export function AnonymousOnly() {
    const { user, phase } = useAuth();
    if (phase === "loading") return <Loading label="Checking your session…" />;
    return user ? <Navigate to={`/${user.role}`} replace /> : <Outlet />;
}
