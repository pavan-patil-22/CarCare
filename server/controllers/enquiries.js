import mongoose from "mongoose";
import { Enquiry } from "../models/Enquiry.js";
import { MINUTE } from "../config/auth.js";
import { audit, condition, fail, randomToken } from "../utills/auth.js";

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const PAGE_SIZE = 20;
const sendLease = MINUTE;
const emailStatus = (reply) => {
    if (!reply) return null;
    const { status, message, at } = reply;
    const expired = status === "sending" && Date.now() - at.getTime() >= sendLease;
    return { status: expired ? "unconfirmed" : status, message, at };
};

export const submitEnquiry = async (req, res) => {
    await Enquiry.create(req.input);
    return res.status(201).json({ message: "Your enquiry has been sent to CarSarthi." });
};

export const enquiryHandlers = ({ send }) => ({
    list: async (req, res) => {
        const { before, q, status } = req.query;
        if (before !== undefined && (typeof before !== "string" || !mongoose.isObjectIdOrHexString(before))) {
            return fail(res, 400, "INVALID_CURSOR", "Could not load the next page.");
        }
        const conditions = [];
        if (before) {
            conditions.push({ _id: condition("$lt", before) });
        }
        if (status === "new") {
            conditions.push({ emailReply: null });
        } else if (status === "accepted" || status === "unconfirmed") {
            conditions.push({ "emailReply.status": status });
        }
        const search = typeof q === "string" ? q.trim() : "";
        if (search) {
            const pattern = new RegExp(escapeRegex(search), "i");
            conditions.push({
                $or: [
                    { name: pattern },
                    { email: pattern },
                    { phone: pattern },
                    { subject: pattern },
                    { message: pattern }
                ]
            });
        }
        const filter = conditions.length > 1 ? { $and: conditions } : (conditions[0] || {});

        const [records, totalCount, pendingCount, repliedCount] = await Promise.all([
            Enquiry.find(filter).sort({ _id: -1 }).limit(PAGE_SIZE + 1).lean(),
            Enquiry.countDocuments({}),
            Enquiry.countDocuments({ emailReply: null }),
            Enquiry.countDocuments({ "emailReply.status": "accepted" })
        ]);

        const items = records.slice(0, PAGE_SIZE).map((item) => ({
            id: String(item._id),
            name: item.name,
            email: item.email,
            phone: item.phone,
            subject: item.subject,
            message: item.message,
            createdAt: item.createdAt,
            emailReply: emailStatus(item.emailReply)
        }));
        return res.json({
            items,
            nextCursor: records.length > PAGE_SIZE ? items.at(-1).id : null,
            counts: {
                total: totalCount,
                pending: pendingCount,
                replied: repliedCount
            }
        });
    },

    reply: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.isObjectIdOrHexString(id)) return fail(res, 404, "NOT_FOUND", "Enquiry not found.");

        const at = new Date();
        const message = req.input.message;
        const emailReply = { attemptId: randomToken(), status: "sending", message, at };
        const enquiry = await Enquiry.findOneAndUpdate({
            _id: id,
            $or: [
                { "emailReply.status": condition("$ne", "sending") },
                { "emailReply.at": condition("$lte", new Date(at.getTime() - sendLease)) }
            ]
        }, { $set: { emailReply } }, { returnDocument: "after", runValidators: true }).lean();
        if (!enquiry) {
            if (!await Enquiry.exists({ _id: id })) return fail(res, 404, "NOT_FOUND", "Enquiry not found.");
            return fail(res, 409, "REPLY_IN_PROGRESS", "An email reply is already in progress.");
        }

        const accepted = await send("enquiryReply", enquiry.email, { name: enquiry.name, subject: enquiry.subject, message });
        const status = accepted ? "accepted" : "unconfirmed";
        await Enquiry.updateOne(
            { _id: id, "emailReply.attemptId": emailReply.attemptId },
            { $set: { "emailReply.status": status } }
        );
        await audit(accepted ? "enquiry_reply_accepted" : "enquiry_reply_unconfirmed", req.user._id, {
            targetId: enquiry._id,
            targetType: "enquiry",
            summary: accepted ? "Enquiry reply accepted by email provider" : "Enquiry reply acceptance unconfirmed"
        });

        return res.status(accepted ? 200 : 502).json({
            code: accepted ? "EMAIL_ACCEPTED" : "EMAIL_UNCONFIRMED",
            message: accepted ? "Email reply accepted for delivery." : "Could not confirm email delivery. Check Brevo before sending again.",
            emailReply: { status, message, at }
        });
    }
});
