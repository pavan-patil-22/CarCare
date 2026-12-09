import mongoose from "mongoose";
import User from "../models/User.js";
import { AuthAudit } from "../models/auth.js";
import { ACCOUNT_STATUS } from "../accountStatus.js";
import { ROLES } from "../middleware/role.js";
import { activateAccount, deactivateAccount, suspendAccount } from "../services/accountSecurity.js";
import { audit, fail } from "../utills/auth.js";

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const serializeCustomer = (user) => ({
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone ?? "",
    role: user.role,
    status: user.status,
    isEmailVerified: Boolean(user.isEmailVerified),
    isPhoneVerified: Boolean(user.isPhoneVerified),
    lastLoginAt: user.lastLoginAt ?? null,
    deactivatedAt: user.deactivatedAt ?? null,
    statusReason: user.statusReason ?? "",
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
});

export const adminCustomerHandlers = () => ({
    list: async (req, res) => {
        const q = String(req.query.q || "").trim();
        const status = String(req.query.status || "").trim();
        const verified = String(req.query.verified || "").trim();
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));

        const filter = { role: ROLES.CUSTOMER };
        if (status) filter.status = status;
        if (verified === "true") filter.isEmailVerified = true;
        if (verified === "false") filter.isEmailVerified = false;
        if (q) {
            const pattern = new RegExp(escapeRegex(q), "i");
            filter.$or = [{ name: pattern }, { email: pattern }, { phone: pattern }];
        }

        const [total, users] = await Promise.all([
            User.countDocuments(filter),
            User.find(filter)
                .sort({ createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean()
        ]);

        return res.json({
            items: users.map(serializeCustomer),
            pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }
        });
    },

    getOne: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Customer not found.");

        const [user, activity] = await Promise.all([
            User.findOne({ _id: id, role: ROLES.CUSTOMER }).lean(),
            AuthAudit.find({ $or: [{ userId: id }, { targetId: id }] }).sort({ createdAt: -1 }).limit(15).lean()
        ]);
        if (!user) return fail(res, 404, "NOT_FOUND", "Customer not found.");

        return res.json({
            customer: serializeCustomer(user),
            vehicles: { available: false, reason: "Customer vehicles module is not yet implemented.", items: [] },
            bookings: { available: false, reason: "Service requests module is not yet implemented.", items: [] },
            activity: activity.map((item) => ({
                id: String(item._id),
                event: item.event,
                summary: item.summary || item.event.replaceAll("_", " "),
                createdAt: item.createdAt
            }))
        });
    },

    update: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Customer not found.");

        const { name, phone } = req.input;
        const update = phone ? { $set: { name, phone } } : { $set: { name }, $unset: { phone: "" } };
        const updated = await User.findOneAndUpdate(
            { _id: id, role: ROLES.CUSTOMER },
            update,
            { returnDocument: "after", runValidators: true }
        ).lean();
        if (!updated) return fail(res, 404, "NOT_FOUND", "Customer not found.");

        await audit("customer_updated", req.user._id, {
            actorId: req.user._id,
            targetId: updated._id,
            targetType: "customer",
            summary: `Updated customer details for ${updated.name}`
        });

        return res.json({ customer: serializeCustomer(updated) });
    },

    suspend: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Customer not found.");
        const exists = await User.exists({ _id: id, role: ROLES.CUSTOMER });
        if (!exists) return fail(res, 404, "NOT_FOUND", "Customer not found.");

        await suspendAccount(id, req.user._id, req.input.reason);
        const user = await User.findById(id).lean();
        return res.json({ customer: serializeCustomer(user), message: "Customer account suspended." });
    },

    activate: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Customer not found.");
        const exists = await User.exists({ _id: id, role: ROLES.CUSTOMER });
        if (!exists) return fail(res, 404, "NOT_FOUND", "Customer not found.");

        const result = await activateAccount(id, req.user._id);
        if (!result.ok) {
            return fail(res, 400, result.reason, "Customer email must be verified before activation.");
        }
        return res.json({ customer: serializeCustomer(result.user.toObject()), message: "Customer account activated." });
    },

    deactivate: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Customer not found.");
        const exists = await User.exists({ _id: id, role: ROLES.CUSTOMER });
        if (!exists) return fail(res, 404, "NOT_FOUND", "Customer not found.");

        const user = await deactivateAccount(id, req.user._id, req.input.reason);
        if (!user) return fail(res, 404, "NOT_FOUND", "Customer not found.");
        return res.json({ customer: serializeCustomer(user.toObject()), message: "Customer account deactivated." });
    }
});
