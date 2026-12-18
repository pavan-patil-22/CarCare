import mongoose from "mongoose";
import User from "../models/User.js";
import { PendingRegistration } from "../models/auth.js";
import { AuthAudit } from "../models/auth.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { nextSequenceCode } from "../models/Counter.js";
import { ACCOUNT_STATUS } from "../accountStatus.js";
import { MINUTE, STAFF_INVITATION_LIFETIME } from "../config/auth.js";
import { ROLES, STAFF_ROLES } from "../middleware/role.js";
import { AVAILABILITY_STATUS, EMPLOYMENT_STATUS, INVITATION_STATUS } from "../models/constants.js";
import { activateAccount, deactivateAccount, suspendAccount } from "../services/accountSecurity.js";
import { getStaffPerformanceMap } from "../services/staffPerformance.js";
import { hashPassword } from "../utills/password.js";
import { audit, digest, fail, randomToken, withinLimit } from "../utills/auth.js";

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const computeInvitationStatus = (user) => {
    if (user.invitationStatus === INVITATION_STATUS.PENDING && user.invitationExpiresAt && user.invitationExpiresAt <= new Date()) {
        return INVITATION_STATUS.EXPIRED;
    }
    return user.invitationStatus ?? INVITATION_STATUS.NONE;
};

const DEFAULT_PERF = Object.freeze({ acceptedCount: 0, rejectedCount: 0, completedCount: 0, pendingCount: 0 });

const serializeStaff = (user, profile, performance = DEFAULT_PERF) => ({
    id: String(user._id),
    employeeId: profile?.employeeId ?? "",
    name: user.name,
    email: user.email,
    phone: user.phone ?? "",
    role: user.role,
    status: user.status,
    isEmailVerified: Boolean(user.isEmailVerified),
    invitationStatus: computeInvitationStatus(user),
    invitedAt: user.invitedAt ?? null,
    invitationExpiresAt: user.invitationExpiresAt ?? null,
    invitationAcceptedAt: user.invitationAcceptedAt ?? null,
    lastLoginAt: user.lastLoginAt ?? null,
    deactivatedAt: user.deactivatedAt ?? null,
    statusReason: user.statusReason ?? "",
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    profilePhotoUrl: profile?.profilePhotoUrl ?? "",
    address: profile?.address ?? {},
    qualifications: profile?.qualifications ?? [],
    certifications: profile?.certifications ?? [],
    yearsOfExperience: profile?.yearsOfExperience ?? 0,
    skills: profile?.skills ?? [],
    specializations: profile?.specializations ?? [],
    supportedVehicleCategories: profile?.supportedVehicleCategories ?? [],
    serviceAreas: profile?.serviceAreas ?? [],
    workSchedule: profile?.workSchedule ?? {},
    joiningDate: profile?.joiningDate ?? user.createdAt,
    employmentStatus: profile?.employmentStatus ?? EMPLOYMENT_STATUS.INVITED,
    availabilityStatus: profile?.availabilityStatus ?? AVAILABILITY_STATUS.OFFLINE,
    lastKnownLocation: profile?.lastKnownLocation ?? null,
    notes: profile?.notes ?? "",
    hasBusinessRecords: Boolean(profile?.hasBusinessRecords),
    performance: {
        acceptedCount: performance?.acceptedCount ?? 0,
        rejectedCount: performance?.rejectedCount ?? 0,
        completedCount: performance?.completedCount ?? 0,
        pendingCount: performance?.pendingCount ?? 0
    }
});

const employeePrefix = (role) => (role === ROLES.INSPECTOR ? "CC-INS" : "CC-TEC");
const counterKey = (role) => `staff_${role}`;

const isObjectId = (value) => mongoose.Types.ObjectId.isValid(value);

export const adminStaffHandlers = ({ config, send }) => ({
    list: async (req, res) => {
        const { role } = req.params;
        if (!STAFF_ROLES.includes(role)) return fail(res, 404, "NOT_FOUND", "Unknown staff role.");

        const q = String(req.query.q || "").trim();
        const status = String(req.query.status || "").trim();
        const employmentStatus = String(req.query.employmentStatus || "").trim();
        const availabilityStatus = String(req.query.availabilityStatus || "").trim();
        const invitationStatus = String(req.query.invitationStatus || "").trim();
        const skill = String(req.query.skill || "").trim();
        const serviceArea = String(req.query.serviceArea || "").trim();
        const vehicleCategory = String(req.query.vehicleCategory || "").trim();
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));

        const userFilter = { role };
        if (status) userFilter.status = status;
        if (invitationStatus === INVITATION_STATUS.EXPIRED || invitationStatus === INVITATION_STATUS.PENDING) {
            userFilter.invitationStatus = INVITATION_STATUS.PENDING;
            userFilter.invitationExpiresAt = invitationStatus === INVITATION_STATUS.EXPIRED
                ? { $lte: new Date() } : { $gt: new Date() };
        } else if (invitationStatus) {
            userFilter.invitationStatus = invitationStatus;
        }

        const profileFilter = { "profile.role": role };
        if (employmentStatus) profileFilter["profile.employmentStatus"] = employmentStatus;
        if (availabilityStatus) profileFilter["profile.availabilityStatus"] = availabilityStatus;
        if (skill) profileFilter["profile.skills"] = new RegExp(escapeRegex(skill), "i");
        if (serviceArea) profileFilter["profile.serviceAreas"] = new RegExp(escapeRegex(serviceArea), "i");
        if (vehicleCategory) profileFilter["profile.supportedVehicleCategories"] = vehicleCategory;
        if (q) {
            const pattern = new RegExp(escapeRegex(q), "i");
            profileFilter.$or = [
                { name: pattern }, { email: pattern }, { phone: pattern },
                { "profile.employeeId": pattern }, { "profile.skills": pattern }, { "profile.serviceAreas": pattern }
            ];
        }

        // Join on the unique profile userId and send only the requested page to Node.
        const [[pageData], allPerfMap] = await Promise.all([
            User.aggregate([
                { $match: userFilter },
                { $project: {
                    name: 1, email: 1, phone: 1, role: 1, status: 1, isEmailVerified: 1,
                    invitationStatus: 1, invitedAt: 1, invitationExpiresAt: 1, invitationAcceptedAt: 1,
                    lastLoginAt: 1, deactivatedAt: 1, statusReason: 1, createdAt: 1, updatedAt: 1
                } },
                { $lookup: { from: StaffProfile.collection.name, localField: "_id", foreignField: "userId", as: "profile" } },
                { $unwind: "$profile" },
                { $match: profileFilter },
                { $facet: {
                    count: [{ $count: "total" }],
                    users: [{ $sort: { createdAt: -1, _id: -1 } }, { $skip: (page - 1) * limit }, { $limit: limit }]
                } }
            ]),
            getStaffPerformanceMap({ role })
        ]);
        const total = pageData.count[0]?.total ?? 0;

        const performanceSummary = { acceptedCount: 0, rejectedCount: 0, completedCount: 0, pendingCount: 0 };
        for (const stats of allPerfMap.values()) {
            performanceSummary.acceptedCount += stats.acceptedCount;
            performanceSummary.rejectedCount += stats.rejectedCount;
            performanceSummary.completedCount += stats.completedCount;
            performanceSummary.pendingCount += stats.pendingCount;
        }

        return res.json({
            items: pageData.users.map((u) => serializeStaff(u, u.profile, allPerfMap.get(String(u._id)))),
            performanceSummary,
            pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }
        });
    },

    getOne: async (req, res) => {
        const { role, id } = req.params;
        if (!STAFF_ROLES.includes(role) || !isObjectId(id)) {
            return fail(res, 404, "NOT_FOUND", "Staff member not found.");
        }

        const [user, profile, recentAudit, perfMap] = await Promise.all([
            User.findOne({ _id: id, role }).select("+invitationExpiresAt").lean(),
            StaffProfile.findOne({ userId: id, role }).lean(),
            AuthAudit.find({ $or: [{ userId: id }, { targetId: id }] }).sort({ createdAt: -1 }).limit(15).lean(),
            getStaffPerformanceMap({ role, staffUserIds: [id] })
        ]);

        if (!user || !profile) return fail(res, 404, "NOT_FOUND", "Staff member not found.");

        const perf = perfMap.get(String(user._id)) ?? DEFAULT_PERF;

        return res.json({
            staff: serializeStaff(user, profile, perf),
            jobHistory: {
                available: true,
                reason: `${perf.acceptedCount} accepted · ${perf.rejectedCount} rejected · ${perf.completedCount} completed`,
                items: []
            },
            activity: recentAudit.map((item) => ({
                id: String(item._id),
                event: item.event,
                summary: item.summary || item.event.replaceAll("_", " "),
                createdAt: item.createdAt
            }))
        });
    },

    invite: async (req, res) => {
        const { role } = req.params;
        if (!STAFF_ROLES.includes(role)) return fail(res, 404, "NOT_FOUND", "Unknown staff role.");

        if (!await withinLimit(config.secret, "admin-invite", String(req.user._id), 30, 60 * MINUTE)) {
            return fail(res, 429, "RATE_LIMITED", "Too many invitation requests. Please try again later.");
        }

        const input = req.input;
        if (await User.exists({ email: input.email }) || await PendingRegistration.exists({ _id: input.email })) {
            return fail(res, 409, "EMAIL_IN_USE", "An account or pending registration already exists with that email.");
        }

        const placeholderHash = await hashPassword(randomToken());
        const invitationToken = randomToken();
        const now = new Date();
        const expiresAt = new Date(now.getTime() + STAFF_INVITATION_LIFETIME);

        let created;
        try {
            created = await mongoose.connection.transaction(async (session) => {
                const employeeId = await nextSequenceCode(counterKey(role), employeePrefix(role), 4, session);
                const [user] = await User.create([{
                    name: input.name,
                    email: input.email,
                    phone: input.phone,
                    passwordHash: placeholderHash,
                    role,
                    status: ACCOUNT_STATUS.PENDING,
                    isEmailVerified: false,
                    invitationStatus: INVITATION_STATUS.PENDING,
                    invitationTokenHash: digest(invitationToken),
                    invitationExpiresAt: expiresAt,
                    invitedAt: now,
                    invitedBy: req.user._id,
                    createdBy: req.user._id
                }], { session });

                const [profile] = await StaffProfile.create([{
                    userId: user._id,
                    role,
                    employeeId,
                    profilePhotoUrl: input.profilePhotoUrl,
                    address: input.address,
                    qualifications: input.qualifications,
                    certifications: input.certifications,
                    yearsOfExperience: input.yearsOfExperience,
                    skills: input.skills,
                    specializations: input.specializations,
                    supportedVehicleCategories: input.supportedVehicleCategories,
                    serviceAreas: input.serviceAreas,
                    workSchedule: input.workSchedule,
                    joiningDate: input.joiningDate ?? now,
                    employmentStatus: EMPLOYMENT_STATUS.INVITED,
                    availabilityStatus: AVAILABILITY_STATUS.OFFLINE,
                    notes: input.notes
                }], { session });

                return { user: user.toObject(), profile: profile.toObject() };
            });
        } catch (error) {
            if (error.code === 11000) {
                return fail(res, 409, "EMAIL_IN_USE", "An account already exists with that email.");
            }
            throw error;
        }

        await audit("staff_invited", req.user._id, {
            actorId: req.user._id,
            targetId: created.user._id,
            targetType: "staff",
            summary: `Invited ${role} ${created.profile.employeeId} (${created.user.name})`,
            metadata: { role, employeeId: created.profile.employeeId }
        });

        void send("staffInvitation", created.user.email, {
            name: created.user.name,
            role,
            actionUrl: `/accept-invitation#token=${invitationToken}`
        });

        return res.status(201).json({
            staff: serializeStaff({ ...created.user, invitationExpiresAt: expiresAt }, created.profile),
            message: "Invitation sent. The employee must open the link to set their password."
        });
    },

    update: async (req, res) => {
        const { role, id } = req.params;
        if (!STAFF_ROLES.includes(role) || !isObjectId(id)) {
            return fail(res, 404, "NOT_FOUND", "Staff member not found.");
        }

        const input = req.input;
        const existingUser = await User.findOne({ _id: id, role }).select("+invitationExpiresAt").lean();
        const existingProfile = await StaffProfile.findOne({ userId: id, role }).lean();
        if (!existingUser || !existingProfile) return fail(res, 404, "NOT_FOUND", "Staff member not found.");

        const nextEmployment = input.employmentStatus ?? existingProfile.employmentStatus;
        if (existingUser.status === ACCOUNT_STATUS.PENDING && nextEmployment === EMPLOYMENT_STATUS.ACTIVE) {
            return fail(res, 400, "INVITATION_PENDING", "An invited employee becomes active only after accepting their invitation.");
        }

        const result = await mongoose.connection.transaction(async (session) => {
            const user = await User.findOneAndUpdate(
                { _id: id, role },
                { $set: { name: input.name, phone: input.phone } },
                { returnDocument: "after", runValidators: true, session }
            ).select("+invitationExpiresAt").lean();

            const profile = await StaffProfile.findOneAndUpdate(
                { userId: id, role },
                {
                    $set: {
                        profilePhotoUrl: input.profilePhotoUrl,
                        address: input.address,
                        qualifications: input.qualifications,
                        certifications: input.certifications,
                        yearsOfExperience: input.yearsOfExperience,
                        skills: input.skills,
                        specializations: input.specializations,
                        supportedVehicleCategories: input.supportedVehicleCategories,
                        serviceAreas: input.serviceAreas,
                        workSchedule: input.workSchedule,
                        joiningDate: input.joiningDate ?? existingProfile.joiningDate,
                        employmentStatus: nextEmployment,
                        availabilityStatus: input.availabilityStatus ?? existingProfile.availabilityStatus,
                        notes: input.notes
                    }
                },
                { returnDocument: "after", runValidators: true, session }
            ).lean();

            return { user, profile };
        });

        await audit("staff_updated", req.user._id, {
            actorId: req.user._id,
            targetId: result.user._id,
            targetType: "staff",
            summary: `Updated ${role} ${result.profile.employeeId}`,
            metadata: { role, employeeId: result.profile.employeeId }
        });

        return res.json({ staff: serializeStaff(result.user, result.profile) });
    },

    resendInvitation: async (req, res) => {
        const { role, id } = req.params;
        if (!STAFF_ROLES.includes(role) || !isObjectId(id)) {
            return fail(res, 404, "NOT_FOUND", "Staff member not found.");
        }
        if (!await withinLimit(config.secret, "admin-resend-invite", `${req.user._id}:${id}`, 5, 60 * MINUTE)) {
            return fail(res, 429, "RATE_LIMITED", "Too many resend requests for this invitation.");
        }

        const [user, profile] = await Promise.all([
            User.findOne({ _id: id, role }).select("+invitationExpiresAt").lean(),
            StaffProfile.findOne({ userId: id, role }).lean()
        ]);
        if (!user || !profile) return fail(res, 404, "NOT_FOUND", "Staff member not found.");

        if (user.invitationStatus === INVITATION_STATUS.ACCEPTED || user.isEmailVerified) {
            return fail(res, 409, "ALREADY_ACCEPTED", "This employee has already accepted their invitation.");
        }
        if (user.invitationStatus === INVITATION_STATUS.REVOKED || user.status === ACCOUNT_STATUS.INACTIVE) {
            return fail(res, 409, "INVITATION_REVOKED", "This invitation was revoked.");
        }

        const invitationToken = randomToken();
        const now = new Date();
        const expiresAt = new Date(now.getTime() + STAFF_INVITATION_LIFETIME);

        const updated = await User.findOneAndUpdate(
            { _id: id, role, status: ACCOUNT_STATUS.PENDING, invitationStatus: INVITATION_STATUS.PENDING },
            {
                $set: {
                    invitationTokenHash: digest(invitationToken),
                    invitationExpiresAt: expiresAt,
                    invitedAt: now,
                    invitedBy: req.user._id
                }
            },
            { returnDocument: "after" }
        ).select("+invitationExpiresAt").lean();

        if (!updated) return fail(res, 409, "INVITATION_UNAVAILABLE", "Invitation cannot be resent.");

        await audit("staff_invitation_resent", req.user._id, {
            actorId: req.user._id,
            targetId: updated._id,
            targetType: "staff",
            summary: `Resent invitation for ${role} ${profile.employeeId}`,
            metadata: { role, employeeId: profile.employeeId }
        });

        void send("staffInvitation", updated.email, {
            name: updated.name,
            role,
            actionUrl: `/accept-invitation#token=${invitationToken}`
        });

        return res.json({ staff: serializeStaff(updated, profile), message: "Invitation resent." });
    },

    revokeInvitation: async (req, res) => {
        const { role, id } = req.params;
        if (!STAFF_ROLES.includes(role) || !isObjectId(id)) {
            return fail(res, 404, "NOT_FOUND", "Staff member not found.");
        }

        const profile = await StaffProfile.findOne({ userId: id, role }).lean();
        if (!profile) return fail(res, 404, "NOT_FOUND", "Staff member not found.");

        const updated = await User.findOneAndUpdate(
            { _id: id, role, status: ACCOUNT_STATUS.PENDING, invitationStatus: INVITATION_STATUS.PENDING },
            {
                $set: {
                    invitationStatus: INVITATION_STATUS.REVOKED,
                    status: ACCOUNT_STATUS.INACTIVE,
                    deactivatedAt: new Date(),
                    deactivatedBy: req.user._id
                },
                $unset: { invitationTokenHash: "", invitationExpiresAt: "" },
                $inc: { authVersion: 1 }
            },
            { returnDocument: "after" }
        ).lean();

        if (!updated) return fail(res, 409, "INVITATION_UNAVAILABLE", "Only pending invitations can be revoked.");

        const nextProfile = await StaffProfile.findOneAndUpdate(
            { userId: id, role },
            { $set: { employmentStatus: EMPLOYMENT_STATUS.TERMINATED, availabilityStatus: AVAILABILITY_STATUS.OFFLINE } },
            { returnDocument: "after" }
        ).lean();

        await audit("staff_invitation_revoked", req.user._id, {
            actorId: req.user._id,
            targetId: updated._id,
            targetType: "staff",
            summary: `Revoked invitation for ${role} ${profile.employeeId}`,
            metadata: { role, employeeId: profile.employeeId }
        });

        return res.json({ staff: serializeStaff(updated, nextProfile), message: "Invitation revoked." });
    },

    suspend: async (req, res) => {
        const { role, id } = req.params;
        if (!STAFF_ROLES.includes(role) || !isObjectId(id)) {
            return fail(res, 404, "NOT_FOUND", "Staff member not found.");
        }
        const existing = await User.findOne({ _id: id, role }).lean();
        if (!existing) return fail(res, 404, "NOT_FOUND", "Staff member not found.");
        if (existing.status === ACCOUNT_STATUS.PENDING) {
            return fail(res, 400, "INVITATION_PENDING", "Revoke the pending invitation instead of suspending an unactivated account.");
        }

        await suspendAccount(id, req.user._id, req.input.reason);
        const [user, profile] = await Promise.all([
            User.findById(id).select("+invitationExpiresAt").lean(),
            StaffProfile.findOneAndUpdate(
                { userId: id, role },
                { $set: { employmentStatus: EMPLOYMENT_STATUS.SUSPENDED, availabilityStatus: AVAILABILITY_STATUS.OFFLINE } },
                { returnDocument: "after" }
            ).lean()
        ]);
        return res.json({ staff: serializeStaff(user, profile), message: "Employee suspended and active sessions revoked." });
    },

    activate: async (req, res) => {
        const { role, id } = req.params;
        if (!STAFF_ROLES.includes(role) || !isObjectId(id)) {
            return fail(res, 404, "NOT_FOUND", "Staff member not found.");
        }
        const existing = await User.findOne({ _id: id, role }).lean();
        if (!existing) return fail(res, 404, "NOT_FOUND", "Staff member not found.");

        const result = await activateAccount(id, req.user._id);
        if (!result.ok) {
            return fail(res, 400, result.reason, "Employee must accept their invitation and verify email before activation.");
        }

        const profile = await StaffProfile.findOneAndUpdate(
            { userId: id, role },
            { $set: { employmentStatus: EMPLOYMENT_STATUS.ACTIVE } },
            { returnDocument: "after" }
        ).lean();
        return res.json({ staff: serializeStaff(result.user.toObject(), profile), message: "Employee activated." });
    },

    deactivate: async (req, res) => {
        const { role, id } = req.params;
        if (!STAFF_ROLES.includes(role) || !isObjectId(id)) {
            return fail(res, 404, "NOT_FOUND", "Staff member not found.");
        }
        const existing = await User.findOne({ _id: id, role }).lean();
        if (!existing) return fail(res, 404, "NOT_FOUND", "Staff member not found.");

        const user = await deactivateAccount(id, req.user._id, req.input.reason);
        const profile = await StaffProfile.findOneAndUpdate(
            { userId: id, role },
            { $set: { employmentStatus: EMPLOYMENT_STATUS.TERMINATED, availabilityStatus: AVAILABILITY_STATUS.OFFLINE } },
            { returnDocument: "after" }
        ).lean();
        return res.json({ staff: serializeStaff(user.toObject(), profile), message: "Employee deactivated." });
    }
});
