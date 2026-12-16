import { useEffect, useLayoutEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "@/components/AppAlerts";
import { Button, Loading } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { useAuth } from "./AuthProvider";
import { AuthHeading, FormError, PasswordField, SubmitButton, useAuthForm } from "./forms";
import { resetSchema } from "./schemas";

const TOKEN_RE = /^[a-zA-Z\d_-]{43}$/;

export function AcceptInvitationPage() {
    const location = useLocation();
    const navigate = useNavigate();
    const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get("token") || "");
    const validFormat = TOKEN_RE.test(token);
    const [state, setState] = useState({ status: validFormat ? "loading" : "invalid", invitation: null, message: "" });
    const { form, error, submit } = useAuthForm(resetSchema);

    useLayoutEffect(() => {
        if (location.hash) navigate(location.pathname + location.search, { replace: true });
    }, [location, navigate]);

    useEffect(() => {
        if (!validFormat) return;
        let cancelled = false;
        api.post("/auth/invitation/inspect", { token })
            .then(({ invitation }) => {
                if (!cancelled) setState({ status: "ready", invitation, message: "" });
            })
            .catch((err) => {
                if (!cancelled) setState({ status: "invalid", invitation: null, message: err.message });
            });
        return () => { cancelled = true; };
    }, [token, validFormat]);

    const accept = async (values) => {
        await api.post("/auth/invitation/accept", { ...values, token });
        toast.success("Account activated. Sign in to continue.");
        navigate("/login", { replace: true });
    };

    if (state.status === "loading") {
        return <Loading label="Verifying your invitation…" />;
    }

    if (state.status !== "ready") {
        return (
            <>
                <AuthHeading title="Staff invitation">Unable to open this invitation.</AuthHeading>
                <p className="notice notice-error">{state.message || "Open a valid invitation link from your email to continue."}</p>
                <Link className="text-link mt-5 inline-block text-sm" to="/login">Go to login</Link>
            </>
        );
    }

    const { invitation } = state;
    return (
        <>
            <AuthHeading title="Complete your staff account">
                Set a password to activate your {invitation.role} workspace ({invitation.employeeId}).
            </AuthHeading>
            <dl className="mb-5 grid gap-1 rounded-lg border border-border bg-muted px-4 py-3 text-sm">
                <div><span className="font-semibold">Name:</span> {invitation.name}</div>
                <div><span className="font-semibold">Email:</span> {invitation.email}</div>
                <div><span className="font-semibold">Role:</span> <span className="capitalize">{invitation.role}</span></div>
            </dl>
            <form className="grid gap-4" noValidate onSubmit={submit(accept)}>
                <PasswordField form={form} label="Create password" autoComplete="new-password" />
                <PasswordField form={form} name="confirmPassword" label="Confirm password" autoComplete="new-password" toggle={false} />
                <FormError error={error} />
                <SubmitButton form={form} label="Activate account" loading="Activating account…" />
            </form>
        </>
    );
}

export function VerifyEmailChangePage() {
    const location = useLocation();
    const navigate = useNavigate();
    const { restore } = useAuth();
    const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get("token") || "");
    const validFormat = TOKEN_RE.test(token);
    const [status, setStatus] = useState(validFormat ? "ready" : "invalid");
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");

    useLayoutEffect(() => {
        if (location.hash) navigate(location.pathname + location.search, { replace: true });
    }, [location, navigate]);

    const confirm = async () => {
        setBusy(true);
        setMessage("");
        try {
            const res = await api.post("/auth/email-change/confirm", { token });
            await restore();
            setStatus("done");
            setMessage(res.message);
            toast.success("Email address updated.");
        } catch (err) {
            setStatus("error");
            setMessage(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <AuthHeading title="Confirm email change">Verify your new CarSarthi email address.</AuthHeading>
            {status === "ready" && (
                <div className="grid gap-4">
                    <p className="copy text-sm">Confirming this change will update your login email and sign out existing sessions for security.</p>
                    <Button type="button" onClick={confirm} disabled={busy}>{busy ? "Confirming…" : "Confirm new email"}</Button>
                </div>
            )}
            {status === "done" && (
                <div className="grid gap-4">
                    <p role="status" className="notice">{message}</p>
                    <Button asChild><Link to="/login">Sign in</Link></Button>
                </div>
            )}
            {(status === "invalid" || status === "error") && (
                <div className="grid gap-4">
                    <p role="alert" className="notice notice-error">{message || "Open the confirmation link from your email to continue."}</p>
                    <Link className="text-link text-sm" to="/login">Back to login</Link>
                </div>
            )}
        </>
    );
}
