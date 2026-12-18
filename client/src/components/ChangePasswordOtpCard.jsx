import { useEffect, useState } from "react";
import { KeyRound, Mail, ShieldCheck } from "lucide-react";
import { Button, Card, ErrorBanner, Input, RequiredMark } from "@/components/ui/primitives";
import { api } from "@/lib/api";

export function ChangePasswordOtpCard({ email }) {
    const [sendingOtp, setSendingOtp] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [cooldown, setCooldown] = useState(0);
    const [otpSent, setOtpSent] = useState(false);
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const [form, setForm] = useState({ otp: "", password: "", confirmPassword: "" });

    useEffect(() => {
        if (cooldown <= 0) return undefined;
        const timer = window.setInterval(() => {
            setCooldown((sec) => (sec <= 1 ? 0 : sec - 1));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [cooldown]);

    const requestOtp = async () => {
        if (sendingOtp || cooldown > 0) return;
        setSendingOtp(true);
        setError("");
        setNotice("");
        try {
            const res = await api.post("/auth/change-password/request-otp", {});
            setOtpSent(true);
            setCooldown(Number(res.resendAfterSeconds || 60));
            setNotice(res.message);
        } catch (err) {
            setError(err.message);
        } finally {
            setSendingOtp(false);
        }
    };

    const submit = async (e) => {
        e.preventDefault();
        if (submitting) return;
        setError("");
        setNotice("");

        if (!/^\d{6}$/.test(form.otp.trim())) {
            setError("Enter the 6-digit verification code sent to your email.");
            return;
        }
        if (form.password.length < 5 || form.password.length > 128) {
            setError("New password must be 5 to 128 characters.");
            return;
        }
        if (form.password !== form.confirmPassword) {
            setError("New password and confirmation must match.");
            return;
        }

        setSubmitting(true);
        try {
            const res = await api.post("/auth/change-password/confirm", {
                otp: form.otp.trim(),
                password: form.password,
                confirmPassword: form.confirmPassword
            });
            setForm({ otp: "", password: "", confirmPassword: "" });
            setOtpSent(false);
            setNotice(res.message);
        } catch (err) {
            setError(err.message);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Card className="grid gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="text-lg font-semibold flex items-center gap-2">
                        <KeyRound size={18} className="text-primary" aria-hidden="true" /> Change Password (Email OTP)
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Request a 6-digit verification OTP to <strong>{email}</strong> before setting a new password.
                    </p>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    disabled={sendingOtp || cooldown > 0}
                    onClick={() => void requestOtp()}
                >
                    <Mail size={15} aria-hidden="true" />{" "}
                    {sendingOtp ? "Sending OTP…" : cooldown > 0 ? `Resend OTP in ${cooldown}s` : otpSent ? "Resend Email OTP" : "Send Email OTP"}
                </Button>
            </div>

            {notice && <p role="status" className="notice text-sm">{notice}</p>}
            <ErrorBanner message={error} />

            <form className="grid gap-4" onSubmit={submit}>
                <div className="field sm:max-w-xs">
                    <label htmlFor="pwd-change-otp">Email verification OTP<RequiredMark /></label>
                    <Input
                        id="pwd-change-otp"
                        inputMode="numeric"
                        pattern="\d{6}"
                        maxLength={6}
                        required
                        placeholder="Enter 6-digit OTP"
                        value={form.otp}
                        onChange={(e) => setForm((p) => ({ ...p, otp: e.target.value }))}
                    />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div className="field">
                        <label htmlFor="pwd-change-new">New password<RequiredMark /></label>
                        <Input
                            id="pwd-change-new"
                            type="password"
                            required
                            minLength={5}
                            maxLength={128}
                            autoComplete="new-password"
                            value={form.password}
                            onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                        />
                        <span className="text-xs text-muted-foreground">Use 5 to 128 characters.</span>
                    </div>
                    <div className="field">
                        <label htmlFor="pwd-change-confirm">Confirm new password<RequiredMark /></label>
                        <Input
                            id="pwd-change-confirm"
                            type="password"
                            required
                            minLength={5}
                            maxLength={128}
                            autoComplete="new-password"
                            value={form.confirmPassword}
                            onChange={(e) => setForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                        />
                    </div>
                </div>
                <div className="flex justify-end">
                    <Button type="submit" disabled={submitting}>
                        <ShieldCheck size={15} aria-hidden="true" />{" "}
                        {submitting ? "Updating Password…" : "Verify OTP & Change Password"}
                    </Button>
                </div>
            </form>
        </Card>
    );
}
