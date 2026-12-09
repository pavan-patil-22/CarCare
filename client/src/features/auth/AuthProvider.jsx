import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, clearCsrf, onSessionChange } from "@/lib/api";

const AuthContext = createContext(null);
const unavailable = { user: null, phase: "loading" };

const phaseOf = (code) => ({
    AUTH_REQUIRED: "guest",
    SESSION_EXPIRED: "expired",
    ACCOUNT_SUSPENDED: "suspended"
}[code] || "error");

export function AuthProvider({ children }) {
    const [state, setState] = useState(unavailable);
    const version = useRef(0);
    const current = useRef(unavailable);
    const update = useCallback((value) => {
        current.current = value;
        setState(value);
    }, []);

    const restore = useCallback(async (signal) => {
        const attempt = ++version.current;
        try {
            const { user } = await api.get("/auth/me", signal);
            if (attempt === version.current && !signal?.aborted) update({ user, phase: "authenticated" });
        } catch (error) {
            if (attempt === version.current && !signal?.aborted) {
                const phase = phaseOf(error.code);
                if (phase !== "error") clearCsrf();
                update({ user: null, phase: phase === "guest" && current.current.user ? "expired" : phase });
            }
        }
    }, [update]);

    useEffect(() => {
        const controller = new AbortController();
        void restore(controller.signal);
        const unsubscribe = onSessionChange((code) => {
            version.current++;
            update({ user: null, phase: code === "AUTH_REQUIRED" ? "expired" : phaseOf(code) });
        });
        const checkSession = () => {
            if (current.current.user) void restore(controller.signal);
        };
        window.addEventListener("focus", checkSession);

        return () => {
            controller.abort();
            unsubscribe();
            window.removeEventListener("focus", checkSession);
        };
    }, [restore, update]);

    const signIn = async (credentials) => {
        const result = await api.post("/auth/login", credentials);
        if (result?.mfaRequired) {
            clearCsrf();
            return result;
        }
        version.current++;
        clearCsrf();
        update({ user: result.user, phase: "authenticated" });
        return result.user;
    };
    const verifyMfaLogin = async (code) => {
        const { user } = await api.post("/auth/login/mfa", { code });
        version.current++;
        clearCsrf();
        update({ user, phase: "authenticated" });
        return user;
    };
    const signOut = async () => {
        await api.post("/auth/logout", {});
        version.current++;
        clearCsrf();
        update({ user: null, phase: "guest" });
    };

    return <AuthContext.Provider value={{ ...state, signIn, verifyMfaLogin, signOut, restore }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
