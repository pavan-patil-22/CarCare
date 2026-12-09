import mongoose from "mongoose";
import { CustomerAddress } from "../models/CustomerAddress.js";
import { condition, fail } from "../utills/auth.js";

const MAX_ADDRESSES = 10;

const serializeAddress = (addr) => ({
    id: String(addr._id),
    label: addr.label,
    formattedAddress: addr.formattedAddress,
    landmark: addr.landmark ?? "",
    city: addr.city ?? "",
    state: addr.state ?? "",
    postalCode: addr.postalCode ?? "",
    lat: addr.lat,
    lng: addr.lng,
    isDefault: Boolean(addr.isDefault),
    createdAt: addr.createdAt
});

export const customerAddressHandlers = () => ({
    list: async (req, res) => {
        const items = await CustomerAddress.find({ userId: req.user._id })
            .sort({ isDefault: -1, createdAt: -1 })
            .lean();
        return res.json({ items: items.map(serializeAddress) });
    },

    create: async (req, res) => {
        const count = await CustomerAddress.countDocuments({ userId: req.user._id });
        if (count >= MAX_ADDRESSES) {
            return fail(res, 400, "ADDRESS_LIMIT_REACHED", `You can save up to ${MAX_ADDRESSES} addresses.`);
        }

        const input = req.input;
        const makeDefault = count === 0 || Boolean(input.isDefault);

        const created = await mongoose.connection.transaction(async (session) => {
            if (makeDefault) {
                await CustomerAddress.updateMany(
                    { userId: req.user._id, isDefault: true },
                    { $set: { isDefault: false } },
                    { session }
                );
            }
            const [doc] = await CustomerAddress.create([{
                ...input,
                userId: req.user._id,
                isDefault: makeDefault
            }], { session });
            return doc.toObject();
        });

        return res.status(201).json({ address: serializeAddress(created), message: "Address saved." });
    },

    setDefault: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Address not found.");
        const existing = await CustomerAddress.findOne({ _id: id, userId: req.user._id }).lean();
        if (!existing) return fail(res, 404, "NOT_FOUND", "Address not found.");

        const updated = await mongoose.connection.transaction(async (session) => {
            await CustomerAddress.updateMany(
                { userId: req.user._id, isDefault: true, _id: condition("$ne", id) },
                { $set: { isDefault: false } },
                { session }
            );
            return CustomerAddress.findOneAndUpdate(
                { _id: id, userId: req.user._id },
                { $set: { isDefault: true } },
                { returnDocument: "after", session }
            ).lean();
        });

        return res.json({ address: serializeAddress(updated), message: "Default address updated." });
    },

    remove: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Address not found.");

        const removed = await mongoose.connection.transaction(async (session) => {
            const doc = await CustomerAddress.findOneAndDelete({ _id: id, userId: req.user._id }, { session }).lean();
            if (!doc) return null;
            if (doc.isDefault) {
                const next = await CustomerAddress.findOne({ userId: req.user._id }).sort({ createdAt: -1 }).session(session);
                if (next) {
                    next.isDefault = true;
                    await next.save({ session });
                }
            }
            return doc;
        });

        if (!removed) return fail(res, 404, "NOT_FOUND", "Address not found.");
        return res.json({ message: "Address removed." });
    }
});
