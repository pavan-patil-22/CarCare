import { useLayoutEffect, useState } from "react";
import { ArrowLeft, MailCheck } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "@/components/AppAlerts";
import { api } from "@/lib/api";
import { useAuth } from "./AuthProvider";
import { AuthHeading, FormError, FormField, PasswordField, SubmitButton, useAuthForm } from "./forms";
import { loginSchema, mfaCodeSchema, recoverySchema, resetSchema } from "./schemas";

export function LoginPage() {
    const { form, error, submit } = useAuthForm(loginSchema);
    const mfaForm = useAuthForm(mfaCodeSchema, { code: "" });
    const { signIn, verifyMfaLogin } = useAuth();
    const navigate = useNavigate();
    const [mfaChallenge, setMfaChallenge] = useState(false);

    const login = async (values) => {
        try {
            const result = await signIn(values);
            if (result?.mfaRequired) {
                setMfaChallenge(true);
                return;
            }
            navigate(`/${result.role}`, { replace: true });
        } catch (failure) {
            if (failure.code === "ACCOUNT_SUSPENDED") {
                navigate("/account-suspended", { replace: true });
                return;
            }
            throw failure;
        }
    };

    const verifyMfa = async (values) => {
        const user = await verifyMfaLogin(values.code);
        navigate(`/${user.role}`, { replace: true });
    };

    if (mfaChallenge) {
        return (
            <>
                <AuthHeading title="Two-factor verification">Enter the six-digit code from your authenticator app or a backup recovery code.</AuthHeading>
                <form className="grid gap-4" noValidate onSubmit={mfaForm.submit(verifyMfa)}>
                    <FormField form={mfaForm.form} name="code" label="Verification or recovery code" autoComplete="one-time-code"
                        hint="Use your 6-digit authenticator code or an unused 10-character recovery code." />
                    <FormError error={mfaForm.error} />
                    <SubmitButton form={mfaForm.form} label="Verify and sign in" loading="Verifying…" />
                </form>
                <button type="button" className="text-link mt-5 inline-block text-sm" onClick={() => {
                    mfaForm.form.reset();
                    setMfaChallenge(false);
                }}>Use a different account</button>
            </>
        );
    }

    return (
        <>
            <AuthHeading title="Sign in" />
            <form className="grid gap-4" noValidate onSubmit={submit(login)}>
                <FormField form={form} name="email" label="Email address" type="email" autoComplete="username" />
                <PasswordField form={form} autoComplete="current-password" />
                <FormError error={error} />
                <SubmitButton form={form} label="Sign in" loading="Signing in…" />
            </form>
            <div className="account-links">
                <Link className="text-link" to="/forgot-password">Forgot password?</Link>
                <Link className="text-link" to="/register">Create account</Link>
            </div>
        </>
    );
}

export function ForgotPasswordPage() {
    const { form, error, submit } = useAuthForm(recoverySchema);
    const [notice, setNotice] = useState("");
    const request = async (values) => {
        const { message } = await api.post("/auth/forgot-password", values);
        setNotice(message);
    };
    return (
        <>
            {notice ? (
                <div className="account-confirmation" role="status">
                    <MailCheck size={34} aria-hidden="true" />
                    <AuthHeading title="Check your inbox">{notice}</AuthHeading>
                </div>
            ) : (
                <>
                    <AuthHeading title="Forgot password">Enter your account email to request a password reset link.</AuthHeading>
                    <form className="grid gap-4" noValidate onSubmit={submit(request)}>
                        <FormField form={form} name="email" label="Email address" type="email" autoComplete="email" />
                        <FormError error={error} />
                        <SubmitButton form={form} label="Send reset link" loading="Requesting link…" />
                    </form>
                </>
            )}
            <Link className="account-back text-link" to="/login"><ArrowLeft size={16} aria-hidden="true" />Back to login</Link>
        </>
    );
}

export function ResetPasswordPage() {
    const location = useLocation();
    const navigate = useNavigate();
    const { restore } = useAuth();
    const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get("token"));
    const valid = token && /^[a-zA-Z\d_-]{43}$/.test(token);
    const { form, error, submit } = useAuthForm(resetSchema);

    useLayoutEffect(() => {
        if (location.hash) navigate(location.pathname + location.search, { replace: true });
    }, [location, navigate]);

    const reset = async (values) => {
        await api.post("/auth/reset-password", { ...values, token });
        await restore();
        toast.success("Password updated.");
        navigate("/login", { replace: true });
    };

    return (
        <>
            <AuthHeading title="Reset password">Choose a new password of at least 5 characters.</AuthHeading>
            {valid ? (
                <form className="grid gap-4" noValidate onSubmit={submit(reset)}>
                    <PasswordField form={form} label="New password" autoComplete="new-password" />
                    <PasswordField form={form} name="confirmPassword" label="Confirm password" autoComplete="new-password" toggle={false} />
                    <FormError error={error} />
                    <SubmitButton form={form} label="Update password" loading="Updating password…" />
                </form>
            ) : <p className="notice">Open the reset link from your email to continue.</p>}
            <Link className="text-link mt-5 inline-block text-sm" to="/forgot-password">Request a new link</Link>
        </>
    );
}
