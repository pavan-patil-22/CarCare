import { useEffect, useState } from "react";
import { Controller } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "@/components/AppAlerts";
import { Button, InputOTP, InputOTPSlot, RequiredMark } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { AuthHeading, FormError, FormField, PasswordField, SubmitButton, useAuthForm } from "./forms";
import { recoverySchema, registrationSchema, verificationSchema } from "./schemas";

export function RegisterPage() {
    const { form, error, submit } = useAuthForm(registrationSchema, { acceptTerms: false });
    const navigate = useNavigate();
    const register = async (values) => {
        const { resendAfterSeconds } = await api.post("/auth/register", values);
        navigate("/verify-email", {
            state: { email: values.email, resendAt: Date.now() + resendAfterSeconds * 1000 },
            replace: true
        });
    };
    const consentError = form.formState.errors.acceptTerms?.message;
    return (
        <>
            <AuthHeading title="Create a customer account">Register to access your CarSarthi customer dashboard.</AuthHeading>
            <form className="grid gap-4" noValidate onSubmit={submit(register)}>
                <FormField form={form} name="name" label="Full name" autoComplete="name" />
                <FormField form={form} name="email" label="Email address" type="email" autoComplete="email" />
                <FormField form={form} name="phone" label="Phone number" type="tel" autoComplete="tel" hint="Use international format with the country code." />
                <PasswordField form={form} autoComplete="new-password" />
                <PasswordField form={form} name="confirmPassword" label="Confirm password" autoComplete="new-password" toggle={false} />
                <div>
                    <div className="flex items-start gap-2 text-sm leading-relaxed">
                        <input id="acceptTerms" type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" aria-invalid={!!consentError}
                            aria-describedby={consentError ? "consent-error" : undefined} {...form.register("acceptTerms")} />
                        <div>
                            <label htmlFor="acceptTerms">I agree to the terms and privacy policy.<RequiredMark /></label>
                            <p className="mt-1"><Link className="text-link" to="/terms" target="_blank" rel="noreferrer">Terms and Conditions</Link> · <Link className="text-link" to="/privacy" target="_blank" rel="noreferrer">Privacy Policy</Link></p>
                        </div>
                    </div>
                    {consentError && <p id="consent-error" className="field-error mt-1">{consentError}</p>}
                </div>
                <FormError error={error} />
                <SubmitButton form={form} label="Create account" loading="Creating account…" />
            </form>
            <p className="mt-5 text-sm text-muted-foreground">Already registered? <Link className="text-link" to="/login">Sign in</Link></p>
        </>
    );
}

const secondsUntil = (deadline) => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));

export function VerifyEmailPage() {
    const { state } = useLocation();
    const navigate = useNavigate();
    const { form, error, submit, execute } = useAuthForm(verificationSchema, { email: state?.email ?? "", otp: "" });
    const [deadline, setDeadline] = useState(state?.resendAt ?? 0);
    const [remaining, setRemaining] = useState(() => secondsUntil(deadline));
    const [resending, setResending] = useState(false);

    useEffect(() => {
        const tick = () => setRemaining(secondsUntil(deadline));
        tick();
        const interval = window.setInterval(tick, 250);
        return () => window.clearInterval(interval);
    }, [deadline]);

    const verify = async (values) => {
        await api.post("/auth/verify-email", values);
        toast.success("Email verified. You can now sign in.");
        navigate("/login", { replace: true });
    };

    const resend = () => execute(async () => {
        const parsed = recoverySchema.safeParse({ email: form.getValues("email") });
        if (!parsed.success) {
            form.setError("email", { message: "Enter your registration email address." }, { shouldFocus: true });
            return;
        }
        setResending(true);
        try {
            const result = await api.post("/auth/resend-otp", parsed.data);
            setDeadline(Date.now() + result.resendAfterSeconds * 1000);
            form.setValue("otp", "");
            toast.info(result.message);
        } finally {
            setResending(false);
        }
    });

    return (
        <>
            <AuthHeading title="Verify your email">Enter the six-digit code sent to your inbox. Use the same browser you registered with.</AuthHeading>
            <form className="grid gap-4" noValidate onSubmit={submit(verify)}>
                <FormField form={form} name="email" label="Email address" type="email" autoComplete="email" />
                <div className="field">
                    <label htmlFor="otp">Verification code<RequiredMark /></label>
                    <Controller name="otp" control={form.control} render={({ field, fieldState }) => (
                        <>
                            <InputOTP ref={field.ref} id="otp" value={field.value} onChange={field.onChange} onBlur={field.onBlur}
                                maxLength={6} pattern="[0-9]*" inputMode="numeric" autoComplete="one-time-code"
                                aria-invalid={fieldState.invalid} aria-describedby={fieldState.error ? "otp-error" : undefined}>
                                {Array.from({ length: 6 }, (_, index) => <InputOTPSlot key={index} index={index} />)}
                            </InputOTP>
                            {fieldState.error && <p id="otp-error" className="field-error">{fieldState.error.message}</p>}
                        </>
                    )} />
                </div>
                <FormError error={error} />
                <SubmitButton disabled={resending} form={form} label="Verify email" loading="Verifying…" />
                <Button variant="outline" type="button" disabled={remaining > 0 || resending || form.formState.isSubmitting} onClick={resend}>
                    {resending ? "Requesting code…" : remaining > 0 ? `Resend in ${remaining}s` : "Resend code"}
                </Button>
            </form>
            <Link className="text-link mt-5 inline-block text-sm" to="/register">Back to registration</Link>
        </>
    );
}
