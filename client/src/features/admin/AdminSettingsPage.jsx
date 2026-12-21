import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { Clock, KeyRound, Laptop, Mail, MapPin, ShieldCheck, ShieldOff, UserRound } from "lucide-react";
import { toast } from "@/components/AppAlerts";
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading, RequiredMark } from "@/components/ui/primitives";
import { useAuth } from "@/features/auth/AuthProvider";
import { api } from "@/lib/api";
import { BookingSlotsSettings } from "./BookingSlotsSettings";
import { formatDate } from "./constants";
import { ServiceCoverageSettings } from "./ServiceCoverageSettings";

export function AdminSettingsPage() {
    const { restore } = useAuth();
    const [tab, setTab] = useState("profile");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [profile, setProfile] = useState(null);
    const [sessions, setSessions] = useState([]);
    const [activity, setActivity] = useState([]);

    // Profile form
    const [name, setName] = useState("");
    const [phone, setPhone] = useState("");
    const [savingProfile, setSavingProfile] = useState(false);

    // Password change form
    const [pwdForm, setPwdForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "", mfaCode: "" });
    const [savingPwd, setSavingPwd] = useState(false);

    // Email change form
    const [emailForm, setEmailForm] = useState({ newEmail: "", currentPassword: "", mfaCode: "" });
    const [savingEmail, setSavingEmail] = useState(false);

    // MFA setup/management
    const [mfaSetup, setMfaSetup] = useState(null); // { secret, otpauthUri, qrUrl }
    const [mfaConfirm, setMfaConfirm] = useState({ currentPassword: "", code: "" });
    const [recoveryCodes, setRecoveryCodes] = useState([]);
    const [mfaManage, setMfaManage] = useState({ currentPassword: "", mfaCode: "" });
    const [mfaBusy, setMfaBusy] = useState(false);

    // Revoke other sessions reauth
    const [revokeOthersForm, setRevokeOthersForm] = useState({ currentPassword: "", mfaCode: "" });
    const [revokingOthers, setRevokingOthers] = useState(false);

    const loadAll = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const [pRes, sRes, aRes] = await Promise.all([
                api.get("/admin/profile"),
                api.get("/admin/security/sessions"),
                api.get("/admin/security/activity")
            ]);
            setProfile(pRes.profile);
            setName(pRes.profile.name);
            setPhone(pRes.profile.phone || "");
            setSessions(sRes.sessions);
            setActivity(aRes.activity);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadAll();
    }, [loadAll]);

    const saveProfile = async (e) => {
        e.preventDefault();
        setSavingProfile(true);
        try {
            await api.patch("/admin/profile", { name, phone });
            await restore();
            await loadAll();
            toast.success("Profile updated.");
        } catch (err) {
            toast.error(err.message);
        } finally {
            setSavingProfile(false);
        }
    };

    const submitPasswordChange = async (e) => {
        e.preventDefault();
        if (pwdForm.newPassword !== pwdForm.confirmPassword) {
            toast.error("The new passwords must match.");
            return;
        }
        setSavingPwd(true);
        try {
            const res = await api.post("/admin/security/change-password", {
                currentPassword: pwdForm.currentPassword,
                newPassword: pwdForm.newPassword,
                confirmPassword: pwdForm.confirmPassword,
                ...(profile?.mfaEnabled ? { mfaCode: pwdForm.mfaCode } : {})
            });
            setPwdForm({ currentPassword: "", newPassword: "", confirmPassword: "", mfaCode: "" });
            toast.success(res.message);
            await loadAll();
        } catch (err) {
            toast.error(err.message);
        } finally {
            setSavingPwd(false);
        }
    };

    const submitEmailChange = async (e) => {
        e.preventDefault();
        setSavingEmail(true);
        try {
            const res = await api.post("/admin/security/email-change", {
                newEmail: emailForm.newEmail,
                currentPassword: emailForm.currentPassword,
                ...(profile?.mfaEnabled ? { mfaCode: emailForm.mfaCode } : {})
            });
            setEmailForm({ newEmail: "", currentPassword: "", mfaCode: "" });
            toast.success(res.message);
            await loadAll();
        } catch (err) {
            toast.error(err.message);
        } finally {
            setSavingEmail(false);
        }
    };

    const startMfaSetup = async () => {
        setMfaBusy(true);
        try {
            const data = await api.post("/admin/security/mfa/setup", {});
            const qrUrl = await QRCode.toDataURL(data.otpauthUri, { width: 200, margin: 1 });
            setMfaSetup({ ...data, qrUrl });
            setRecoveryCodes([]);
        } catch (err) {
            toast.error(err.message);
        } finally {
            setMfaBusy(false);
        }
    };

    const confirmMfaSetup = async (e) => {
        e.preventDefault();
        setMfaBusy(true);
        try {
            const res = await api.post("/admin/security/mfa/confirm", mfaConfirm);
            setRecoveryCodes(res.recoveryCodes || []);
            setMfaSetup(null);
            setMfaConfirm({ currentPassword: "", code: "" });
            toast.success("MFA enabled. Save your backup recovery codes now.");
            await loadAll();
        } catch (err) {
            toast.error(err.message);
        } finally {
            setMfaBusy(false);
        }
    };

    const regenerateCodes = async (e) => {
        e.preventDefault();
        setMfaBusy(true);
        try {
            const res = await api.post("/admin/security/mfa/recovery-codes", mfaManage);
            setRecoveryCodes(res.recoveryCodes || []);
            setMfaManage({ currentPassword: "", mfaCode: "" });
            toast.success("Recovery codes regenerated.");
            await loadAll();
        } catch (err) {
            toast.error(err.message);
        } finally {
            setMfaBusy(false);
        }
    };

    const disableMfa = async (e) => {
        e.preventDefault();
        setMfaBusy(true);
        try {
            const res = await api.post("/admin/security/mfa/disable", mfaManage);
            setMfaManage({ currentPassword: "", mfaCode: "" });
            setRecoveryCodes([]);
            toast.success(res.message);
            await loadAll();
        } catch (err) {
            toast.error(err.message);
        } finally {
            setMfaBusy(false);
        }
    };

    const revokeSession = async (sessionId) => {
        try {
            await api.delete(`/admin/security/sessions/${sessionId}`);
            toast.success("Session revoked.");
            await loadAll();
        } catch (err) {
            toast.error(err.message);
        }
    };

    const revokeOthers = async (e) => {
        e.preventDefault();
        setRevokingOthers(true);
        try {
            const res = await api.post("/admin/security/sessions/revoke-others", {
                currentPassword: revokeOthersForm.currentPassword,
                ...(profile?.mfaEnabled ? { mfaCode: revokeOthersForm.mfaCode } : {})
            });
            setRevokeOthersForm({ currentPassword: "", mfaCode: "" });
            toast.success(res.message);
            await loadAll();
        } catch (err) {
            toast.error(err.message);
        } finally {
            setRevokingOthers(false);
        }
    };

    if (loading) return <Loading label="Loading profile and security settings…" />;
    if (error) return <ErrorBanner message={error} onRetry={() => void loadAll()} />;

    const tabs = [
        ["coverage", "Service Coverage", MapPin],
        ["slots", "Booking Time Slots", Clock],
        ["profile", "Profile & Email", UserRound],
        ["password", "Password", KeyRound],
        ["mfa", "MFA & Recovery", ShieldCheck],
        ["sessions", `Sessions (${sessions.length})`, Laptop]
    ];

    return (
        <div className="grid gap-6">
            <div className="flex flex-wrap gap-2 border-b border-border pb-3">
                {tabs.map(([id, label, Icon]) => (
                    <Button key={id} type="button" variant={tab === id ? "primary" : "outline"} onClick={() => setTab(id)}>
                        <Icon size={16} /> {label}
                    </Button>
                ))}
            </div>

            {tab === "coverage" && <ServiceCoverageSettings />}
            {tab === "slots" && <BookingSlotsSettings />}

            {tab === "profile" && (
                <div className="grid gap-6 lg:grid-cols-2">
                    <Card className="grid gap-4">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-lg font-semibold">Administrator Profile</h2>
                            <div className="flex items-center gap-2">
                                {profile.isBootstrapAdmin && <Badge variant="info">Primary Admin</Badge>}
                                <Badge variant={profile.mfaEnabled ? "success" : "warning"}>
                                    {profile.mfaEnabled ? "MFA active" : "MFA off"}
                                </Badge>
                            </div>
                        </div>
                        <form className="grid gap-4" onSubmit={saveProfile}>
                            <div className="field">
                                <label htmlFor="admin-name">Full name<RequiredMark /></label>
                                <Input id="admin-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={100} />
                            </div>
                            <div className="field">
                                <label htmlFor="admin-phone">Phone number</label>
                                <Input id="admin-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" />
                                <span className="text-xs text-muted-foreground">Optional international format with leading +.</span>
                            </div>
                            <div className="grid gap-1 rounded-lg bg-muted p-3 text-xs text-muted-foreground">
                                <span><strong className="text-foreground">Role:</strong> {profile.role} (immutable)</span>
                                <span><strong className="text-foreground">Current email:</strong> {profile.email}</span>
                                <span><strong className="text-foreground">Last login:</strong> {formatDate(profile.lastLoginAt, true)}</span>
                            </div>
                            <Button type="submit" disabled={savingProfile}>{savingProfile ? "Saving…" : "Save profile"}</Button>
                        </form>
                    </Card>

                    <Card className="grid content-start gap-4">
                        <div className="flex items-center gap-2">
                            <Mail size={18} className="text-primary" aria-hidden="true" />
                            <h2 className="text-lg font-semibold">Change Login Email</h2>
                        </div>
                        <p className="text-sm text-muted-foreground">
                            A verification link is sent to the new address, and a security alert is sent to {profile.email}.
                        </p>
                        {profile.pendingEmail && (
                            <p className="notice">
                                Verification pending for <strong>{profile.pendingEmail}</strong>. Confirm the link sent to that inbox to switch emails.
                            </p>
                        )}
                        <form className="grid gap-4" onSubmit={submitEmailChange}>
                            <div className="field">
                                <label htmlFor="new-email">New email address<RequiredMark /></label>
                                <Input id="new-email" type="email" required value={emailForm.newEmail}
                                    onChange={(e) => setEmailForm({ ...emailForm, newEmail: e.target.value })} />
                            </div>
                            <div className="field">
                                <label htmlFor="email-cur-pwd">Current password<RequiredMark /></label>
                                <Input id="email-cur-pwd" type="password" required value={emailForm.currentPassword}
                                    onChange={(e) => setEmailForm({ ...emailForm, currentPassword: e.target.value })} />
                            </div>
                            {profile.mfaEnabled && (
                                <div className="field">
                                    <label htmlFor="email-mfa">Authenticator or recovery code<RequiredMark /></label>
                                    <Input id="email-mfa" required value={emailForm.mfaCode}
                                        onChange={(e) => setEmailForm({ ...emailForm, mfaCode: e.target.value })} />
                                </div>
                            )}
                            <Button type="submit" disabled={savingEmail}>{savingEmail ? "Sending link…" : "Request email change"}</Button>
                        </form>
                    </Card>
                </div>
            )}

            {tab === "password" && (
                <Card className="max-w-xl grid gap-4">
                    <h2 className="text-lg font-semibold">Change Password</h2>
                    <p className="text-sm text-muted-foreground">
                        Last changed: {formatDate(profile.passwordChangedAt, true)}. Changing your password revokes all other active sessions.
                    </p>
                    <form className="grid gap-4" onSubmit={submitPasswordChange}>
                        <div className="field">
                            <label htmlFor="pwd-current">Current password<RequiredMark /></label>
                            <Input id="pwd-current" type="password" required value={pwdForm.currentPassword}
                                onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })} />
                        </div>
                        <div className="field">
                            <label htmlFor="pwd-new">New password<RequiredMark /></label>
                            <Input id="pwd-new" type="password" required minLength={5} maxLength={128} value={pwdForm.newPassword}
                                onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })} />
                            <span className="text-xs text-muted-foreground">Use 5 to 128 characters.</span>
                        </div>
                        <div className="field">
                            <label htmlFor="pwd-confirm">Confirm new password<RequiredMark /></label>
                            <Input id="pwd-confirm" type="password" required minLength={5} maxLength={128} value={pwdForm.confirmPassword}
                                onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })} />
                        </div>
                        {profile.mfaEnabled && (
                            <div className="field">
                                <label htmlFor="pwd-mfa">Authenticator or recovery code<RequiredMark /></label>
                                <Input id="pwd-mfa" required value={pwdForm.mfaCode}
                                    onChange={(e) => setPwdForm({ ...pwdForm, mfaCode: e.target.value })} />
                            </div>
                        )}
                        <Button type="submit" disabled={savingPwd}>{savingPwd ? "Updating…" : "Update password"}</Button>
                    </form>
                </Card>
            )}

            {tab === "mfa" && (
                <div className="grid gap-6 lg:grid-cols-2">
                    <Card className="grid content-start gap-4">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-lg font-semibold">Authenticator App (TOTP)</h2>
                            <Badge variant={profile.mfaEnabled ? "success" : "warning"}>
                                {profile.mfaEnabled ? "Enabled" : "Not configured"}
                            </Badge>
                        </div>

                        {!profile.mfaEnabled && !mfaSetup && (
                            <>
                                <p className="text-sm text-muted-foreground">
                                    Enable time-based one-time passwords (TOTP) with Google Authenticator, Authy, or 1Password. Production administrator sign-in requires MFA.
                                </p>
                                <Button type="button" onClick={startMfaSetup} disabled={mfaBusy}>
                                    <ShieldCheck size={16} /> Set up authenticator app
                                </Button>
                            </>
                        )}

                        {!profile.mfaEnabled && mfaSetup && (
                            <div className="grid gap-4">
                                <p className="text-sm text-muted-foreground">Scan this QR code in your authenticator app or enter the manual key below.</p>
                                <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-muted/40 p-4">
                                    <img src={mfaSetup.qrUrl} alt="MFA setup QR code" className="size-40 rounded-lg border border-border bg-white p-1" />
                                    <div className="min-w-0 flex-1 grid gap-2">
                                        <span className="text-xs font-semibold uppercase text-muted-foreground">Manual setup key</span>
                                        <code className="break-all rounded bg-card px-2.5 py-2 text-xs font-mono border border-border">{mfaSetup.secret}</code>
                                        <Button type="button" variant="outline" onClick={() => {
                                            void navigator.clipboard.writeText(mfaSetup.secret);
                                            toast.info("Setup key copied.");
                                        }}>Copy key</Button>
                                    </div>
                                </div>
                                <form className="grid gap-3" onSubmit={confirmMfaSetup}>
                                    <div className="field">
                                        <label htmlFor="mfa-setup-pwd">Current password<RequiredMark /></label>
                                        <Input id="mfa-setup-pwd" type="password" required value={mfaConfirm.currentPassword}
                                            onChange={(e) => setMfaConfirm({ ...mfaConfirm, currentPassword: e.target.value })} />
                                    </div>
                                    <div className="field">
                                        <label htmlFor="mfa-setup-code">6-digit code from app<RequiredMark /></label>
                                        <Input id="mfa-setup-code" inputMode="numeric" pattern="\d{6}" maxLength={6} required value={mfaConfirm.code}
                                            onChange={(e) => setMfaConfirm({ ...mfaConfirm, code: e.target.value })} />
                                    </div>
                                    <div className="flex gap-2">
                                        <Button type="submit" disabled={mfaBusy}>{mfaBusy ? "Verifying…" : "Verify and enable MFA"}</Button>
                                        <Button type="button" variant="outline" onClick={() => setMfaSetup(null)}>Cancel</Button>
                                    </div>
                                </form>
                            </div>
                        )}

                        {profile.mfaEnabled && (
                            <div className="grid gap-4">
                                <p className="text-sm text-muted-foreground">
                                    Enrolled on {formatDate(profile.mfaEnrolledAt, true)}. Enter your current password and a valid code to regenerate backup recovery codes or disable MFA.
                                </p>
                                <form className="grid gap-3">
                                    <div className="field">
                                        <label htmlFor="mfa-manage-pwd">Current password<RequiredMark /></label>
                                        <Input id="mfa-manage-pwd" type="password" required value={mfaManage.currentPassword}
                                            onChange={(e) => setMfaManage({ ...mfaManage, currentPassword: e.target.value })} />
                                    </div>
                                    <div className="field">
                                        <label htmlFor="mfa-manage-code">Authenticator or recovery code<RequiredMark /></label>
                                        <Input id="mfa-manage-code" required value={mfaManage.mfaCode}
                                            onChange={(e) => setMfaManage({ ...mfaManage, mfaCode: e.target.value })} />
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        <Button type="button" variant="outline" disabled={mfaBusy} onClick={regenerateCodes}>
                                            Regenerate recovery codes
                                        </Button>
                                        <Button type="button" variant="outline" className="text-destructive border-danger-border" disabled={mfaBusy} onClick={disableMfa}>
                                            <ShieldOff size={15} /> Disable MFA
                                        </Button>
                                    </div>
                                </form>
                            </div>
                        )}
                    </Card>

                    <Card className="grid content-start gap-4">
                        <h2 className="text-lg font-semibold">Backup Recovery Codes</h2>
                        {recoveryCodes.length > 0 ? (
                            <div className="grid gap-3">
                                <p className="notice">
                                    Store these single-use recovery codes somewhere safe. They will not be displayed again.
                                </p>
                                <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted p-4 font-mono text-sm">
                                    {recoveryCodes.map((code) => <span key={code}>{code}</span>)}
                                </div>
                                <Button type="button" variant="outline" onClick={() => {
                                    void navigator.clipboard.writeText(recoveryCodes.join("\n"));
                                    toast.info("Recovery codes copied.");
                                }}>Copy all codes</Button>
                            </div>
                        ) : (
                            <EmptyState
                                title={profile.mfaEnabled ? "Recovery codes are hidden" : "No recovery codes yet"}
                                description={profile.mfaEnabled
                                    ? "For security, existing recovery codes cannot be viewed again. Regenerate a new set if you lost them."
                                    : "Recovery codes are generated automatically when you enable MFA."}
                            />
                        )}
                    </Card>
                </div>
            )}

            {tab === "sessions" && (
                <div className="grid gap-6">
                    <Card className="grid gap-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 className="text-lg font-semibold">Active Sessions & Devices</h2>
                                <p className="text-sm text-muted-foreground">Sessions expire after 30 minutes of inactivity or 8 hours total.</p>
                            </div>
                        </div>
                        <ul className="divide-y divide-border">
                            {sessions.map((session) => (
                                <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className="font-semibold text-sm">{session.deviceLabel}</span>
                                            {session.isCurrent && <Badge variant="success">Current session</Badge>}
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            IP: {session.ipAddress || "Unavailable"} · Last active {formatDate(session.lastActiveAt, true)} · Signed in {formatDate(session.createdAt, true)}
                                        </p>
                                    </div>
                                    {!session.isCurrent && (
                                        <Button type="button" variant="outline" onClick={() => void revokeSession(session.id)}>
                                            Revoke
                                        </Button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </Card>

                    {sessions.length > 1 && (
                        <Card className="max-w-xl grid gap-4">
                            <h3 className="text-base font-semibold">Sign out from all other devices</h3>
                            <form className="grid gap-3" onSubmit={revokeOthers}>
                                <div className="field">
                                    <label htmlFor="revoke-pwd">Current password<RequiredMark /></label>
                                    <Input id="revoke-pwd" type="password" required value={revokeOthersForm.currentPassword}
                                        onChange={(e) => setRevokeOthersForm({ ...revokeOthersForm, currentPassword: e.target.value })} />
                                </div>
                                {profile.mfaEnabled && (
                                    <div className="field">
                                        <label htmlFor="revoke-mfa">Authenticator or recovery code<RequiredMark /></label>
                                        <Input id="revoke-mfa" required value={revokeOthersForm.mfaCode}
                                            onChange={(e) => setRevokeOthersForm({ ...revokeOthersForm, mfaCode: e.target.value })} />
                                    </div>
                                )}
                                <Button type="submit" disabled={revokingOthers}>{revokingOthers ? "Revoking…" : "Sign out other devices"}</Button>
                            </form>
                        </Card>
                    )}

                    <Card className="grid gap-3">
                        <h3 className="text-base font-semibold">Recent Security Activity</h3>
                        {activity.length === 0 ? (
                            <EmptyState title="No security events recorded" />
                        ) : (
                            <ul className="divide-y divide-border text-sm">
                                {activity.map((item) => (
                                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                                        <span>{item.summary}</span>
                                        <span className="text-xs text-muted-foreground">{formatDate(item.createdAt, true)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Card>
                </div>
            )}
        </div>
    );
}
