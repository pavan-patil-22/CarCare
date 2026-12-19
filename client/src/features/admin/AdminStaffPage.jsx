import { useCallback, useEffect, useState } from "react";
import { BarChart3, ClipboardCheck, Mail, Plus, RefreshCw, Search, ShieldOff, UserCheck, UserX, Wrench } from "lucide-react";
import { toast } from "@/components/AppAlerts";
import {
    Badge, Button, Card, EmptyState, ErrorBanner, Input, Loading, Modal, RequiredMark, Select, Textarea
} from "@/components/ui/primitives";
import { api } from "@/lib/api";
import {
    ACCOUNT_STATUS_BADGE,
    AVAILABILITY_BADGE,
    ConfirmActionModal,
    formatDate,
    INVITATION_STATUS_BADGE,
    parseCommaList,
    toCommaList,
    VEHICLE_CATEGORY_OPTIONS,
    WORKING_DAY_OPTIONS
} from "./constants";

const EMPTY_FORM = {
    name: "",
    email: "",
    phone: "",
    profilePhotoUrl: "",
    address: { line1: "", line2: "", city: "", state: "", postalCode: "", country: "India" },
    qualifications: "",
    certifications: "",
    yearsOfExperience: 0,
    skills: "",
    specializations: "",
    supportedVehicleCategories: ["hatchback", "sedan", "suv"],
    serviceAreas: "",
    workSchedule: { workingDays: ["mon", "tue", "wed", "thu", "fri", "sat"], startTime: "09:00", endTime: "18:00", timezone: "Asia/Kolkata" },
    joiningDate: "",
    employmentStatus: "active",
    availabilityStatus: "available",
    notes: ""
};

const toFormState = (staff) => ({
    name: staff.name || "",
    email: staff.email || "",
    phone: staff.phone || "",
    profilePhotoUrl: staff.profilePhotoUrl || "",
    address: {
        line1: staff.address?.line1 || "",
        line2: staff.address?.line2 || "",
        city: staff.address?.city || "",
        state: staff.address?.state || "",
        postalCode: staff.address?.postalCode || "",
        country: staff.address?.country || ""
    },
    qualifications: toCommaList(staff.qualifications),
    certifications: toCommaList(staff.certifications),
    yearsOfExperience: staff.yearsOfExperience ?? 0,
    skills: toCommaList(staff.skills),
    specializations: toCommaList(staff.specializations),
    supportedVehicleCategories: staff.supportedVehicleCategories || [],
    serviceAreas: toCommaList(staff.serviceAreas),
    workSchedule: {
        workingDays: staff.workSchedule?.workingDays || ["mon", "tue", "wed", "thu", "fri", "sat"],
        startTime: staff.workSchedule?.startTime || "09:00",
        endTime: staff.workSchedule?.endTime || "18:00",
        timezone: staff.workSchedule?.timezone || "Asia/Kolkata"
    },
    joiningDate: staff.joiningDate ? String(staff.joiningDate).slice(0, 10) : "",
    employmentStatus: staff.employmentStatus || "invited",
    availabilityStatus: staff.availabilityStatus || "offline",
    notes: staff.notes || ""
});

export function AdminStaffPage({ role }) {
    const isInspector = role === "inspector";
    const singular = isInspector ? "Inspector" : "Technician";
    const plural = isInspector ? "Inspectors" : "Technicians";
    const Icon = isInspector ? ClipboardCheck : Wrench;

    const [items, setItems] = useState([]);
    const [perfSummary, setPerfSummary] = useState({ acceptedCount: 0, rejectedCount: 0, completedCount: 0, pendingCount: 0 });
    const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [filters, setFilters] = useState({ q: "", status: "", invitationStatus: "", serviceArea: "", skill: "", vehicleCategory: "", page: 1 });

    // Modals & drawers
    const [formModal, setFormModal] = useState({ open: false, mode: "invite", staffId: null, data: EMPTY_FORM });
    const [saving, setSaving] = useState(false);
    const [detailModal, setDetailModal] = useState({ open: false, loading: false, data: null });
    const [perfModal, setPerfModal] = useState({ open: false, loading: false, rows: [] });
    const [perfFilters, setPerfFilters] = useState({ q: "", availability: "", activity: "", sortBy: "accepted" });
    const [confirmModal, setConfirmModal] = useState({ open: false, action: null, staff: null, busy: false });

    const sumPerfTotals = (rows) => rows.reduce((acc, r) => ({
        acceptedCount: acc.acceptedCount + (r.acceptedCount || 0),
        rejectedCount: acc.rejectedCount + (r.rejectedCount || 0),
        completedCount: acc.completedCount + (r.completedCount || 0),
        pendingCount: acc.pendingCount + (r.pendingCount || 0)
    }), { acceptedCount: 0, rejectedCount: 0, completedCount: 0, pendingCount: 0 });

    const load = useCallback(async (signal) => {
        setLoading(true);
        setError("");
        try {
            const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== "" && v !== null));
            const res = await api.get(`/admin/staff/${role}`, { params, signal });
            if (signal?.aborted) return;
            setItems(res.items);
            setPerfSummary(res.performanceSummary);
            setPagination(res.pagination);
        } catch (err) {
            if (!signal?.aborted) setError(err.message);
        } finally {
            if (!signal?.aborted) setLoading(false);
        }
    }, [filters, role]);

    useEffect(() => {
        const controller = new AbortController();
        const delay = filters.q || filters.skill || filters.serviceArea ? 250 : 0;
        const timer = setTimeout(() => void load(controller.signal), delay);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [filters, load]);

    const openInvite = () => setFormModal({ open: true, mode: "invite", staffId: null, data: EMPTY_FORM });
    const openEdit = (staff) => setFormModal({ open: true, mode: "edit", staffId: staff.id, data: toFormState(staff) });

    const openPerformance = async () => {
        setPerfFilters({ q: "", availability: "", activity: "", sortBy: "accepted" });
        setPerfModal({ open: true, loading: true, rows: [] });
        try {
            const res = await api.get("/admin/dashboard/inspectors");
            const rows = res.inspectorPerformance;
            setPerfSummary(sumPerfTotals(rows));
            setPerfModal({ open: true, loading: false, rows });
        } catch (err) {
            toast.error(err.message);
            setPerfModal({ open: false, loading: false, rows: [] });
        }
    };

    const openDetails = async (staff) => {
        setDetailModal({ open: true, loading: true, data: null });
        try {
            const res = await api.get(`/admin/staff/${role}/${staff.id}`);
            setDetailModal({ open: true, loading: false, data: res });
        } catch (err) {
            toast.error(err.message);
            setDetailModal({ open: false, loading: false, data: null });
        }
    };

    const toggleArrayValue = (key, value) => {
        setFormModal((prev) => {
            const list = prev.data[key];
            const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
            return { ...prev, data: { ...prev.data, [key]: next } };
        });
    };

    const toggleWorkingDay = (day) => {
        setFormModal((prev) => {
            const list = prev.data.workSchedule.workingDays;
            const next = list.includes(day) ? list.filter((d) => d !== day) : [...list, day];
            return {
                ...prev,
                data: { ...prev.data, workSchedule: { ...prev.data.workSchedule, workingDays: next } }
            };
        });
    };

    const submitForm = async (e) => {
        e.preventDefault();
        const f = formModal.data;
        const payload = {
            name: f.name,
            ...(formModal.mode === "invite" ? { email: f.email } : {}),
            phone: f.phone,
            profilePhotoUrl: f.profilePhotoUrl,
            address: f.address,
            qualifications: parseCommaList(f.qualifications),
            certifications: parseCommaList(f.certifications),
            yearsOfExperience: Number(f.yearsOfExperience) || 0,
            skills: parseCommaList(f.skills),
            specializations: parseCommaList(f.specializations),
            supportedVehicleCategories: f.supportedVehicleCategories,
            serviceAreas: parseCommaList(f.serviceAreas),
            workSchedule: f.workSchedule,
            ...(f.joiningDate ? { joiningDate: f.joiningDate } : {}),
            ...(formModal.mode === "edit" ? {
                employmentStatus: f.employmentStatus,
                availabilityStatus: f.availabilityStatus
            } : {}),
            notes: f.notes
        };

        setSaving(true);
        try {
            if (formModal.mode === "invite") {
                const res = await api.post(`/admin/staff/${role}`, payload);
                toast.success(res.message);
            } else {
                await api.patch(`/admin/staff/${role}/${formModal.staffId}`, payload);
                toast.success(`${singular} profile updated.`);
            }
            setFormModal({ open: false, mode: "invite", staffId: null, data: EMPTY_FORM });
            await load();
        } catch (err) {
            toast.error(err.message);
        } finally {
            setSaving(false);
        }
    };

    const runAction = async (reason) => {
        const { action, staff } = confirmModal;
        if (!staff || !action) return;
        setConfirmModal((prev) => ({ ...prev, busy: true }));
        try {
            if (action === "resend") {
                const res = await api.post(`/admin/staff/${role}/${staff.id}/resend-invitation`, {});
                toast.success(res.message);
            } else if (action === "revoke") {
                const res = await api.post(`/admin/staff/${role}/${staff.id}/revoke-invitation`, {});
                toast.success(res.message);
            } else if (action === "suspend") {
                const res = await api.post(`/admin/staff/${role}/${staff.id}/suspend`, { reason });
                toast.success(res.message);
            } else if (action === "activate") {
                const res = await api.post(`/admin/staff/${role}/${staff.id}/activate`, {});
                toast.success(res.message);
            } else if (action === "deactivate") {
                const res = await api.post(`/admin/staff/${role}/${staff.id}/deactivate`, { reason });
                toast.success(res.message);
            }
            setConfirmModal({ open: false, action: null, staff: null, busy: false });
            setDetailModal({ open: false, loading: false, data: null });
            await load();
        } catch (err) {
            toast.error(err.message);
            setConfirmModal((prev) => ({ ...prev, busy: false }));
        }
    };

    const actionMeta = {
        resend: { title: `Resend ${singular} Invitation`, desc: "Generate a new single-use invitation link (expires in 72 hours) and email it via Brevo.", label: "Resend invitation", destructive: false, reason: false },
        revoke: { title: "Revoke Pending Invitation", desc: "Cancel this invitation link immediately. The employee will no longer be able to onboard with it.", label: "Revoke invitation", destructive: true, reason: false },
        suspend: { title: `Suspend ${singular}`, desc: "Immediately revoke active sessions and prevent this employee from signing in.", label: "Suspend account", destructive: true, reason: true },
        activate: { title: `Activate ${singular}`, desc: "Restore active account and employment status for this employee.", label: "Activate account", destructive: false, reason: false },
        deactivate: { title: `Deactivate ${singular}`, desc: "Mark this employee inactive and revoke sessions while preserving business records.", label: "Deactivate account", destructive: true, reason: true }
    }[confirmModal.action] || {};

    const fd = formModal.data;

    return (
        <div className="grid gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                    Invite, onboard, and manage doorstep vehicle {plural.toLowerCase()}, skills, service areas, and account status.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                    {isInspector && (
                        <Button type="button" variant="outline" onClick={() => void openPerformance()}>
                            <BarChart3 size={16} aria-hidden="true" /> Performance
                            <Badge variant="success" className="tabular-nums">{perfSummary.acceptedCount} accepted</Badge>
                            <Badge variant={perfSummary.rejectedCount > 0 ? "danger" : "neutral"} className="tabular-nums">
                                {perfSummary.rejectedCount} rejected
                            </Badge>
                        </Button>
                    )}
                    <Button type="button" onClick={openInvite}><Plus size={16} /> Invite {singular}</Button>
                </div>
            </div>

            <Card className="grid gap-3">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="relative lg:col-span-2">
                        <Search size={16} className="pointer-events-none absolute left-3 top-3.5 text-muted-foreground" />
                        <Input className="pl-9" placeholder={`Search ${plural.toLowerCase()} by name, ID, email, skill, or area…`}
                            value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value, page: 1 })} />
                    </div>
                    <Select aria-label="Filter by account status" value={filters.status}
                        onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}>
                        <option value="">All account statuses</option>
                        <option value="active">Active</option>
                        <option value="pending">Pending</option>
                        <option value="suspended">Suspended</option>
                        <option value="inactive">Inactive</option>
                    </Select>
                    <Select aria-label="Filter by invitation status" value={filters.invitationStatus}
                        onChange={(e) => setFilters({ ...filters, invitationStatus: e.target.value, page: 1 })}>
                        <option value="">All invitations</option>
                        <option value="pending">Pending invite</option>
                        <option value="expired">Expired invite</option>
                        <option value="accepted">Onboarded</option>
                        <option value="revoked">Revoked</option>
                    </Select>
                    <Select aria-label="Filter by vehicle category" value={filters.vehicleCategory}
                        onChange={(e) => setFilters({ ...filters, vehicleCategory: e.target.value, page: 1 })}>
                        <option value="">All vehicle types</option>
                        {VEHICLE_CATEGORY_OPTIONS.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
                    </Select>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Input placeholder="Filter by skill…" value={filters.skill}
                        onChange={(e) => setFilters({ ...filters, skill: e.target.value, page: 1 })} />
                    <Input placeholder="Filter by service area…" value={filters.serviceArea}
                        onChange={(e) => setFilters({ ...filters, serviceArea: e.target.value, page: 1 })} />
                    <div className="flex items-center gap-2 sm:col-span-2 lg:justify-end">
                        <Button type="button" variant="outline" onClick={() => setFilters({ q: "", status: "", invitationStatus: "", serviceArea: "", skill: "", vehicleCategory: "", page: 1 })}>
                            Clear filters
                        </Button>
                    </div>
                </div>
            </Card>

            <ErrorBanner message={error} onRetry={() => void load()} />

            {loading ? <Loading label={`Loading ${plural.toLowerCase()}…`} /> : items.length === 0 ? (
                <EmptyState icon={Icon} title={`No ${plural.toLowerCase()} found`}
                    description={`Use the Invite ${singular} button above or adjust your filters.`} />
            ) : (
                <Card className="p-0 overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="border-b border-border bg-muted/60 text-xs uppercase text-muted-foreground">
                                <tr>
                                    <th className="px-4 py-3">Employee</th>
                                    <th className="px-4 py-3">Skills & Areas</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-4 py-3">Availability</th>
                                    <th className="px-4 py-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                                {items.map((staff) => {
                                    const [accVar, accLabel] = ACCOUNT_STATUS_BADGE[staff.status] || ["neutral", staff.status];
                                    const [invVar, invLabel] = INVITATION_STATUS_BADGE[staff.invitationStatus] || ["neutral", staff.invitationStatus];
                                    const [availVar, availLabel] = AVAILABILITY_BADGE[staff.availabilityStatus] || ["neutral", staff.availabilityStatus];
                                    return (
                                        <tr key={staff.id} className="hover:bg-muted/30">
                                            <td className="px-4 py-3.5 align-top">
                                                <div className="font-semibold">{staff.name}</div>
                                                <div className="text-xs font-mono text-primary">{staff.employeeId}</div>
                                                <div className="text-xs text-muted-foreground">{staff.email} · {staff.phone}</div>
                                            </td>
                                            <td className="px-4 py-3.5 align-top max-w-xs">
                                                <div className="text-xs"><span className="font-semibold">Skills:</span> {staff.skills.length ? staff.skills.join(", ") : "—"}</div>
                                                <div className="mt-1 text-xs text-muted-foreground"><span className="font-semibold text-foreground">Areas:</span> {staff.serviceAreas.join(", ") || "—"}</div>
                                            </td>
                                            <td className="px-4 py-3.5 align-top">
                                                <div className="flex flex-wrap gap-1.5">
                                                    <Badge variant={accVar}>{accLabel}</Badge>
                                                    <Badge variant={invVar}>{invLabel}</Badge>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3.5 align-top">
                                                <Badge variant={availVar}>{availLabel}</Badge>
                                            </td>
                                            <td className="px-4 py-3.5 align-top text-right">
                                                <div className="flex flex-wrap justify-end gap-1.5">
                                                    <Button type="button" variant="outline" className="min-h-9 px-3 text-xs" onClick={() => void openDetails(staff)}>View</Button>
                                                    <Button type="button" variant="outline" className="min-h-9 px-3 text-xs" onClick={() => openEdit(staff)}>Edit</Button>
                                                    {(staff.invitationStatus === "pending" || staff.invitationStatus === "expired") && (
                                                        <Button type="button" variant="outline" className="min-h-9 px-2.5 text-xs" title="Resend invitation"
                                                            onClick={() => setConfirmModal({ open: true, action: "resend", staff, busy: false })}>
                                                            <RefreshCw size={13} />
                                                        </Button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    {pagination.pages > 1 && (
                        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm">
                            <span className="text-muted-foreground">Page {pagination.page} of {pagination.pages} ({pagination.total} total)</span>
                            <div className="flex gap-2">
                                <Button type="button" variant="outline" disabled={pagination.page <= 1}
                                    onClick={() => setFilters({ ...filters, page: pagination.page - 1 })}>Previous</Button>
                                <Button type="button" variant="outline" disabled={pagination.page >= pagination.pages}
                                    onClick={() => setFilters({ ...filters, page: pagination.page + 1 })}>Next</Button>
                            </div>
                        </div>
                    )}
                </Card>
            )}

            {/* Invite / Edit Modal */}
            <Modal open={formModal.open} onOpenChange={(open) => setFormModal((p) => ({ ...p, open }))}
                title={formModal.mode === "invite" ? `Invite New ${singular}` : `Edit ${singular} Profile`}
                description={formModal.mode === "invite"
                    ? "Creates a pending account and emails a single-use onboarding invitation link via Brevo."
                    : "Update permitted employee details, skills, service areas, and schedule."}
                size="max-w-3xl">
                <form className="grid gap-4" onSubmit={submitForm}>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="staff-name">Full name<RequiredMark /></label>
                            <Input id="staff-name" required minLength={2} maxLength={100} value={fd.name}
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, name: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="staff-email">Email address<RequiredMark /></label>
                            <Input id="staff-email" type="email" required disabled={formModal.mode === "edit"} value={fd.email}
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, email: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="staff-phone">Phone number<RequiredMark /></label>
                            <Input id="staff-phone" required placeholder="+919876543210" value={fd.phone}
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, phone: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="staff-exp">Years of experience</label>
                            <Input id="staff-exp" type="number" min={0} max={60} value={fd.yearsOfExperience}
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, yearsOfExperience: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="staff-joining">Joining date</label>
                            <Input id="staff-joining" type="date" value={fd.joiningDate}
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, joiningDate: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="staff-photo">Profile photo URL (optional HTTPS)</label>
                            <Input id="staff-photo" type="url" value={fd.profilePhotoUrl} placeholder="https://..."
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, profilePhotoUrl: e.target.value } }))} />
                        </div>
                    </div>

                    <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3.5">
                        <span className="text-sm font-semibold">Address</span>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <Input placeholder="Address line 1" value={fd.address.line1}
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, address: { ...p.data.address, line1: e.target.value } } }))} />
                            <Input placeholder="City" value={fd.address.city}
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, address: { ...p.data.address, city: e.target.value } } }))} />
                            <Input placeholder="State" value={fd.address.state}
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, address: { ...p.data.address, state: e.target.value } } }))} />
                            <Input placeholder="Postal code" value={fd.address.postalCode}
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, address: { ...p.data.address, postalCode: e.target.value } } }))} />
                        </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="field">
                            <label htmlFor="staff-skills">{isInspector ? "Inspection skills" : "Service & repair skills"}</label>
                            <Input id="staff-skills" placeholder="OBD Diagnostics, Brake Audit, EV Battery…" value={fd.skills}
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, skills: e.target.value } }))} />
                            <span className="text-xs text-muted-foreground">Comma-separated list.</span>
                        </div>
                        <div className="field">
                            <label htmlFor="staff-areas">Assigned service areas<RequiredMark /></label>
                            <Input id="staff-areas" required placeholder="Bengaluru South, Koramangala, HSR" value={fd.serviceAreas}
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, serviceAreas: e.target.value } }))} />
                            <span className="text-xs text-muted-foreground">Required, comma-separated zones or cities.</span>
                        </div>
                        <div className="field">
                            <label htmlFor="staff-quals">Qualifications</label>
                            <Input id="staff-quals" placeholder="Diploma in Automobile Engg" value={fd.qualifications}
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, qualifications: e.target.value } }))} />
                        </div>
                        <div className="field">
                            <label htmlFor="staff-certs">Certifications / Specializations</label>
                            <Input id="staff-certs" placeholder="ASE Master, High-Voltage Safety" value={fd.certifications}
                                onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, certifications: e.target.value } }))} />
                        </div>
                    </div>

                    <div className="grid gap-2">
                        <span className="text-sm font-semibold">Supported vehicle categories</span>
                        <div className="flex flex-wrap gap-2">
                            {VEHICLE_CATEGORY_OPTIONS.map(([val, label]) => (
                                <label key={val} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-xs font-medium cursor-pointer">
                                    <input type="checkbox" className="accent-primary"
                                        checked={fd.supportedVehicleCategories.includes(val)}
                                        onChange={() => toggleArrayValue("supportedVehicleCategories", val)} />
                                    {label}
                                </label>
                            ))}
                        </div>
                    </div>

                    <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3.5">
                        <span className="text-sm font-semibold">Work Schedule</span>
                        <div className="flex flex-wrap gap-2">
                            {WORKING_DAY_OPTIONS.map(([day, label]) => (
                                <label key={day} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium cursor-pointer">
                                    <input type="checkbox" className="accent-primary"
                                        checked={fd.workSchedule.workingDays.includes(day)}
                                        onChange={() => toggleWorkingDay(day)} />
                                    {label}
                                </label>
                            ))}
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                            <div className="field">
                                <label htmlFor="sched-start">Start time</label>
                                <Input id="sched-start" type="time" value={fd.workSchedule.startTime}
                                    onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, workSchedule: { ...p.data.workSchedule, startTime: e.target.value } } }))} />
                            </div>
                            <div className="field">
                                <label htmlFor="sched-end">End time</label>
                                <Input id="sched-end" type="time" value={fd.workSchedule.endTime}
                                    onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, workSchedule: { ...p.data.workSchedule, endTime: e.target.value } } }))} />
                            </div>
                            <div className="field">
                                <label htmlFor="sched-tz">Timezone</label>
                                <Input id="sched-tz" value={fd.workSchedule.timezone}
                                    onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, workSchedule: { ...p.data.workSchedule, timezone: e.target.value } } }))} />
                            </div>
                        </div>
                    </div>

                    {formModal.mode === "edit" && (
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="field">
                                <label htmlFor="staff-emp-status">Employment status</label>
                                <Select id="staff-emp-status" value={fd.employmentStatus}
                                    onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, employmentStatus: e.target.value } }))}>
                                    <option value="invited">Invited</option>
                                    <option value="active">Active</option>
                                    <option value="on_leave">On leave</option>
                                    <option value="suspended">Suspended</option>
                                    <option value="terminated">Terminated</option>
                                </Select>
                            </div>
                            <div className="field">
                                <label htmlFor="staff-avail">Availability status</label>
                                <Select id="staff-avail" value={fd.availabilityStatus}
                                    onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, availabilityStatus: e.target.value } }))}>
                                    <option value="available">Available</option>
                                    <option value="busy">Busy</option>
                                    <option value="offline">Offline</option>
                                    <option value="on_leave">On leave</option>
                                </Select>
                            </div>
                        </div>
                    )}

                    <div className="field">
                        <label htmlFor="staff-notes">Internal notes</label>
                        <Textarea id="staff-notes" maxLength={1000} value={fd.notes}
                            onChange={(e) => setFormModal((p) => ({ ...p, data: { ...p.data, notes: e.target.value } }))} />
                    </div>

                    <div className="flex flex-wrap justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setFormModal((p) => ({ ...p, open: false }))}>Cancel</Button>
                        <Button type="submit" disabled={saving}>
                            {saving ? "Saving…" : formModal.mode === "invite" ? `Send ${singular} Invitation` : "Save changes"}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* Detail Modal */}
            <Modal open={detailModal.open} onOpenChange={(open) => setDetailModal((p) => ({ ...p, open }))}
                title={detailModal.data ? `${detailModal.data.staff.name} (${detailModal.data.staff.employeeId})` : `${singular} Details`}
                size="max-w-3xl">
                {detailModal.loading ? <Loading /> : detailModal.data && (() => {
                    const s = detailModal.data.staff;
                    const [accVar, accLabel] = ACCOUNT_STATUS_BADGE[s.status] || ["neutral", s.status];
                    const [invVar, invLabel] = INVITATION_STATUS_BADGE[s.invitationStatus] || ["neutral", s.invitationStatus];
                    const [availVar, availLabel] = AVAILABILITY_BADGE[s.availabilityStatus] || ["neutral", s.availabilityStatus];
                    return (
                        <div className="grid gap-5 text-sm">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap gap-2">
                                    <Badge variant={accVar}>{accLabel}</Badge>
                                    <Badge variant={invVar}>{invLabel}</Badge>
                                    <Badge variant={availVar}>{availLabel}</Badge>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {(s.invitationStatus === "pending" || s.invitationStatus === "expired") && (
                                        <>
                                            <Button type="button" variant="outline" className="min-h-9 px-3 text-xs"
                                                onClick={() => setConfirmModal({ open: true, action: "resend", staff: s, busy: false })}>
                                                <Mail size={14} /> Resend invite
                                            </Button>
                                            {s.invitationStatus === "pending" && (
                                                <Button type="button" variant="outline" className="min-h-9 px-3 text-xs text-destructive border-danger-border"
                                                    onClick={() => setConfirmModal({ open: true, action: "revoke", staff: s, busy: false })}>
                                                    Revoke invite
                                                </Button>
                                            )}
                                        </>
                                    )}
                                    {s.status === "active" && (
                                        <Button type="button" variant="outline" className="min-h-9 px-3 text-xs text-destructive border-danger-border"
                                            onClick={() => setConfirmModal({ open: true, action: "suspend", staff: s, busy: false })}>
                                            <ShieldOff size={14} /> Suspend
                                        </Button>
                                    )}
                                    {(s.status === "suspended" || s.status === "inactive") && s.isEmailVerified && (
                                        <Button type="button" variant="outline" className="min-h-9 px-3 text-xs"
                                            onClick={() => setConfirmModal({ open: true, action: "activate", staff: s, busy: false })}>
                                            <UserCheck size={14} /> Activate
                                        </Button>
                                    )}
                                    {s.status !== "inactive" && s.status !== "pending" && (
                                        <Button type="button" variant="outline" className="min-h-9 px-3 text-xs"
                                            onClick={() => setConfirmModal({ open: true, action: "deactivate", staff: s, busy: false })}>
                                            <UserX size={14} /> Deactivate
                                        </Button>
                                    )}
                                </div>
                            </div>

                            <div className="grid gap-4 sm:grid-cols-2 rounded-lg border border-border bg-muted/30 p-4">
                                <div><span className="font-semibold">Email:</span> {s.email}</div>
                                <div><span className="font-semibold">Phone:</span> {s.phone}</div>
                                <div><span className="font-semibold">Experience:</span> {s.yearsOfExperience} yrs</div>
                                <div><span className="font-semibold">Joining Date:</span> {formatDate(s.joiningDate)}</div>
                                <div><span className="font-semibold">Schedule:</span> {s.workSchedule?.workingDays?.join(", ")} ({s.workSchedule?.startTime}–{s.workSchedule?.endTime})</div>
                                <div><span className="font-semibold">Last Location:</span> {s.lastKnownLocation?.label || "Location tracking unavailable"}</div>
                                <div className="sm:col-span-2"><span className="font-semibold">Service Areas:</span> {s.serviceAreas.join(", ") || "—"}</div>
                                <div className="sm:col-span-2"><span className="font-semibold">Skills:</span> {s.skills.join(", ") || "—"}</div>
                                <div className="sm:col-span-2"><span className="font-semibold">Vehicles:</span> {s.supportedVehicleCategories.join(", ") || "—"}</div>
                                <div className="sm:col-span-2"><span className="font-semibold">Qualifications:</span> {s.qualifications.join(", ") || "—"}</div>
                            </div>

                            <div className="grid gap-3 rounded-lg border border-border p-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h4 className="font-semibold">Booking Performance &amp; Job History</h4>
                                    {(() => {
                                        const acc = s.performance?.acceptedCount ?? 0;
                                        const rej = s.performance?.rejectedCount ?? 0;
                                        const tot = acc + rej;
                                        return tot > 0 ? (
                                            <Badge variant="info" className="tabular-nums">
                                                {Math.round((acc / tot) * 100)}% acceptance rate
                                            </Badge>
                                        ) : null;
                                    })()}
                                </div>
                                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                                    <div className="rounded-lg border border-success-border bg-success-soft px-3 py-2.5 text-center">
                                        <div className="text-xl font-bold text-success tabular-nums">{s.performance?.acceptedCount ?? 0}</div>
                                        <div className="text-[11px] font-semibold text-success">Accepted</div>
                                    </div>
                                    <div className={`rounded-lg border px-3 py-2.5 text-center ${(s.performance?.rejectedCount ?? 0) > 0 ? "border-danger-border bg-danger-soft" : "border-border bg-muted/40"}`}>
                                        <div className={`text-xl font-bold tabular-nums ${(s.performance?.rejectedCount ?? 0) > 0 ? "text-destructive" : "text-foreground"}`}>{s.performance?.rejectedCount ?? 0}</div>
                                        <div className="text-[11px] font-semibold text-muted-foreground">Rejected</div>
                                    </div>
                                    <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-center">
                                        <div className="text-xl font-bold text-primary tabular-nums">{s.performance?.completedCount ?? 0}</div>
                                        <div className="text-[11px] font-semibold text-muted-foreground">Completed</div>
                                    </div>
                                    <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-center">
                                        <div className="text-xl font-bold tabular-nums">{s.performance?.pendingCount ?? 0}</div>
                                        <div className="text-[11px] font-semibold text-muted-foreground">Pending Offer</div>
                                    </div>
                                </div>
                            </div>

                            <div>
                                <h4 className="mb-2 font-semibold">Recent Account & Audit Activity</h4>
                                {detailModal.data.activity.length === 0 ? (
                                    <p className="text-xs text-muted-foreground">No audit events recorded.</p>
                                ) : (
                                    <ul className="divide-y divide-border text-xs">
                                        {detailModal.data.activity.map((item) => (
                                            <li key={item.id} className="flex justify-between gap-2 py-2">
                                                <span>{item.summary}</span>
                                                <span className="text-muted-foreground">{formatDate(item.createdAt, true)}</span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </div>
                    );
                })()}
            </Modal>

            {/* Inspector Performance Modal */}
            <Modal open={perfModal.open} onOpenChange={(open) => setPerfModal((p) => ({ ...p, open }))}
                title="Inspector Performance"
                description="Bookings accepted, rejected, and completed reports across all inspectors."
                size="max-w-3xl">
                {perfModal.loading ? <Loading label="Loading inspector performance…" /> : perfModal.rows.length === 0 ? (
                    <EmptyState icon={BarChart3} title="No inspectors registered yet" description="Invite inspectors to view performance counts." />
                ) : (() => {
                    const q = perfFilters.q.trim().toLowerCase();
                    const filteredRows = perfModal.rows
                        .filter((row) => {
                            if (q && ![row.name, row.employeeId, row.email].some((v) => String(v || "").toLowerCase().includes(q))) {
                                return false;
                            }
                            if (perfFilters.availability && row.availabilityStatus !== perfFilters.availability) return false;
                            if (perfFilters.activity === "accepted" && row.acceptedCount === 0) return false;
                            if (perfFilters.activity === "rejected" && row.rejectedCount === 0) return false;
                            return true;
                        })
                        .sort((a, b) => {
                            if (perfFilters.sortBy === "rejected") return (b.rejectedCount - a.rejectedCount) || (b.acceptedCount - a.acceptedCount);
                            if (perfFilters.sortBy === "name") return a.name.localeCompare(b.name);
                            return (b.acceptedCount - a.acceptedCount) || (b.rejectedCount - a.rejectedCount) || a.name.localeCompare(b.name);
                        });
                    const hasActiveFilter = Boolean(perfFilters.q || perfFilters.availability || perfFilters.activity);
                    return (
                        <div className="grid gap-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap gap-2">
                                    <Badge variant="success" className="tabular-nums">
                                        Total Accepted: {filteredRows.reduce((sum, r) => sum + r.acceptedCount, 0)}
                                    </Badge>
                                    <Badge variant="danger" className="tabular-nums">
                                        Total Rejected: {filteredRows.reduce((sum, r) => sum + r.rejectedCount, 0)}
                                    </Badge>
                                    <Badge variant="info" className="tabular-nums">
                                        Completed Reports: {filteredRows.reduce((sum, r) => sum + r.completedCount, 0)}
                                    </Badge>
                                </div>
                                <span className="text-xs text-muted-foreground tabular-nums">
                                    Showing {filteredRows.length} of {perfModal.rows.length} inspector(s)
                                </span>
                            </div>

                            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                                <div className="relative sm:col-span-2 lg:col-span-1">
                                    <Search size={15} className="pointer-events-none absolute left-3 top-3 text-muted-foreground" />
                                    <Input
                                        aria-label="Search inspector performance"
                                        className="pl-8 text-xs"
                                        placeholder="Name, ID, or email…"
                                        value={perfFilters.q}
                                        onChange={(e) => setPerfFilters((p) => ({ ...p, q: e.target.value }))}
                                    />
                                </div>
                                <Select
                                    aria-label="Filter performance by availability"
                                    className="text-xs"
                                    value={perfFilters.availability}
                                    onChange={(e) => setPerfFilters((p) => ({ ...p, availability: e.target.value }))}
                                >
                                    <option value="">All availability</option>
                                    <option value="available">Available</option>
                                    <option value="busy">Busy</option>
                                    <option value="offline">Offline</option>
                                    <option value="on_leave">On leave</option>
                                </Select>
                                <Select
                                    aria-label="Filter performance by activity"
                                    className="text-xs"
                                    value={perfFilters.activity}
                                    onChange={(e) => setPerfFilters((p) => ({ ...p, activity: e.target.value }))}
                                >
                                    <option value="">All activity</option>
                                    <option value="accepted">With accepted bookings</option>
                                    <option value="rejected">With rejected bookings</option>
                                </Select>
                                <Select
                                    aria-label="Sort performance rows"
                                    className="text-xs"
                                    value={perfFilters.sortBy}
                                    onChange={(e) => setPerfFilters((p) => ({ ...p, sortBy: e.target.value }))}
                                >
                                    <option value="accepted">Sort: Most accepted</option>
                                    <option value="rejected">Sort: Most rejected</option>
                                    <option value="name">Sort: Name (A–Z)</option>
                                </Select>
                            </div>

                            {filteredRows.length === 0 ? (
                                <EmptyState
                                    icon={Search}
                                    title="No inspectors match these filters"
                                    description="Try clearing or adjusting your search query or filter options."
                                    action={hasActiveFilter ? (
                                        <Button type="button" variant="outline" onClick={() => setPerfFilters({ q: "", availability: "", activity: "", sortBy: "accepted" })}>
                                            Clear performance filters
                                        </Button>
                                    ) : null}
                                />
                            ) : (
                                <div className="overflow-x-auto rounded-lg border border-border">
                                    <table className="w-full text-left text-sm">
                                        <thead className="border-b border-border bg-muted/60 text-xs uppercase text-muted-foreground">
                                            <tr>
                                                <th className="px-4 py-2.5">Inspector</th>
                                                <th className="px-4 py-2.5 text-center">Accepted</th>
                                                <th className="px-4 py-2.5 text-center">Rejected</th>
                                                <th className="px-4 py-2.5 text-center">Completed</th>
                                                <th className="px-4 py-2.5 text-right">Availability</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border">
                                            {filteredRows.map((row) => {
                                                const [availVar, availLabel] = AVAILABILITY_BADGE[row.availabilityStatus] || ["neutral", row.availabilityStatus];
                                                const decided = row.acceptedCount + row.rejectedCount;
                                                const rate = decided > 0 ? Math.round((row.acceptedCount / decided) * 100) : null;
                                                return (
                                                    <tr key={row.id} className="hover:bg-muted/30">
                                                        <td className="px-4 py-3">
                                                            <div className="flex flex-wrap items-center gap-2 font-semibold">
                                                                <span>{row.name}</span>
                                                                {row.employeeId && <Badge variant="info">{row.employeeId}</Badge>}
                                                            </div>
                                                            <div className="text-xs text-muted-foreground">{row.email}</div>
                                                        </td>
                                                        <td className="px-4 py-3 text-center">
                                                            <Badge variant="success" className="tabular-nums text-xs">{row.acceptedCount} accepted</Badge>
                                                            {rate !== null && <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">{rate}%</div>}
                                                        </td>
                                                        <td className="px-4 py-3 text-center">
                                                            <Badge variant={row.rejectedCount > 0 ? "danger" : "neutral"} className="tabular-nums text-xs">{row.rejectedCount} rejected</Badge>
                                                        </td>
                                                        <td className="px-4 py-3 text-center font-semibold tabular-nums">{row.completedCount}</td>
                                                        <td className="px-4 py-3 text-right"><Badge variant={availVar}>{availLabel}</Badge></td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    );
                })()}
            </Modal>

            <ConfirmActionModal
                open={confirmModal.open}
                onOpenChange={(open) => setConfirmModal((p) => ({ ...p, open }))}
                title={actionMeta.title || "Confirm Action"}
                description={actionMeta.desc}
                confirmLabel={actionMeta.label}
                destructive={actionMeta.destructive}
                requireReason={actionMeta.reason}
                busy={confirmModal.busy}
                onConfirm={runAction}
            />
        </div>
    );
}
