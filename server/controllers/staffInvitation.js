import mongoose from "mongoose";
import User from "../models/User.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { ACCOUNT_STATUS } from "../accountStatus.js";
import { MINUTE } from "../config/auth.js";
import { STAFF_ROLES } from "../middleware/role.js";
import { EMPLOYMENT_STATUS, INVITATION_STATUS } from "../models/constants.js";
import { hashPassword } from "../utills/password.js";
import { audit, condition, digest, fail, withinLimit } from "../utills/auth.js";

const inspectInvitationRecord = async (token) => {
    const tokenHash = digest(token);
    const user = await User.findOne({
        invitationTokenHash: tokenHash,
        role: condition("$in", STAFF_ROLES)
    }).select("+invitationExpiresAt").lean();

    if (!user) return { ok: false, status: 400, code: "INVALID_INVITATION", message: "This invitation link is invalid or has already been used." };
    if (user.invitationStatus === INVITATION_STATUS.REVOKED || user.status === ACCOUNT_STATUS.INACTIVE) {
        return { ok: false, status: 410, code: "INVITATION_REVOKED", message: "This invitation was revoked by an administrator." };
    }
    if (user.invitationStatus !== INVITATION_STATUS.PENDING || user.status !== ACCOUNT_STATUS.PENDING) {
        return { ok: false, status: 400, code: "INVALID_INVITATION", message: "This invitation link is no longer active." };
    }
    if (!user.invitationExpiresAt || user.invitationExpiresAt <= new Date()) {
        return { ok: false, status: 410, code: "INVITATION_EXPIRED", message: "This invitation has expired. Ask an administrator to resend it." };
    }

    const profile = await StaffProfile.findOne({ userId: user._id }).lean();
    return { ok: true, tokenHash, user, profile };
};

export const staffInvitationHandlers = ({ config, send }) => ({
    inspect: async (req, res) => {
        if (!await withinLimit(config.secret, "invite-inspect", req.ip || "local", 30, 15 * MINUTE)) {
            return fail(res, 429, "RATE_LIMITED", "Too many attempts. Please try again later.");
        }

        const result = await inspectInvitationRecord(req.input.token);
        if (!result.ok) return fail(res, result.status, result.code, result.message);

        return res.json({
            invitation: {
                name: result.user.name,
                email: result.user.email,
                role: result.user.role,
                employeeId: result.profile?.employeeId ?? "",
                expiresAt: result.user.invitationExpiresAt
            }
        });
    },

    accept: async (req, res) => {
        if (!await withinLimit(config.secret, "invite-accept", req.ip || "local", 15, 15 * MINUTE)) {
            return fail(res, 429, "RATE_LIMITED", "Too many attempts. Please try again later.");
        }

        const { token, password } = req.input;
        const result = await inspectInvitationRecord(token);
        if (!result.ok) return fail(res, result.status, result.code, result.message);

        const passwordHash = await hashPassword(password);
        const now = new Date();

        const activated = await mongoose.connection.transaction(async (session) => {
            const user = await User.findOneAndUpdate({
                _id: result.user._id,
                invitationTokenHash: result.tokenHash,
                invitationStatus: INVITATION_STATUS.PENDING,
                status: ACCOUNT_STATUS.PENDING,
                invitationExpiresAt: condition("$gt", now)
            }, {
                $set: {
                    passwordHash,
                    passwordChangedAt: now,
                    status: ACCOUNT_STATUS.ACTIVE,
                    isEmailVerified: true,
                    invitationStatus: INVITATION_STATUS.ACCEPTED,
                    invitationAcceptedAt: now
                },
                $unset: {
                    invitationTokenHash: "",
                    invitationExpiresAt: ""
                },
                $inc: { authVersion: 1 }
            }, { returnDocument: "after", session });

            if (!user) return null;

            await StaffProfile.updateOne(
                { userId: user._id },
                { $set: { employmentStatus: EMPLOYMENT_STATUS.ACTIVE } },
                { session }
            );

            return user;
        });

        if (!activated) {
            return fail(res, 400, "INVALID_INVITATION", "This invitation link is invalid, expired, or has already been used.");
        }

        await audit("staff_invitation_accepted", activated._id, {
            actorId: activated._id,
            targetId: activated._id,
            targetType: "staff",
            summary: `${activated.role} accepted onboarding invitation`,
            metadata: { role: activated.role, employeeId: result.profile?.employeeId }
        });
        void send("welcome", activated.email, { name: activated.name });

        return res.json({ message: "Account activated. Sign in with your email and new password." });
    }
});
