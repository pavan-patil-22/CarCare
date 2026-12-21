import mongoose from "mongoose";
import User from "../models/User.js";
import { AuthAudit } from "../models/auth.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { ServiceCategory } from "../models/ServiceCategory.js";
import { ServicePackage } from "../models/ServicePackage.js";
import { VehicleMake } from "../models/VehicleMake.js";
import { VehicleModel } from "../models/VehicleModel.js";
import { VehicleSuggestion } from "../models/VehicleSuggestion.js";
import { CatalogItem } from "../models/CatalogItem.js";
import { CatalogItemRequest } from "../models/CatalogItemRequest.js";
import { BOOKING_STATUS, ServiceRequest } from "../models/ServiceRequest.js";
import { Invoice } from "../models/Invoice.js";
import { Enquiry } from "../models/Enquiry.js";
import { parseReportRange } from "./adminReports.js";
import { getStaffPerformanceMap } from "../services/staffPerformance.js";
import { ACCOUNT_STATUS } from "../accountStatus.js";
import { ROLES, STAFF_ROLES } from "../middleware/role.js";
import { AVAILABILITY_STATUS, INVITATION_STATUS } from "../models/constants.js";
import { condition } from "../utills/auth.js";

const ADMIN_AUDIT_EVENTS = [
    "admin_profile_updated",
    "password_changed",
    "email_change_requested",
    "email_changed",
    "mfa_enabled",
    "mfa_disabled",
    "mfa_recovery_regenerated",
    "session_revoked_by_admin",
    "other_sessions_revoked",
    "staff_invited",
    "staff_updated",
    "staff_invitation_resent",
    "staff_invitation_revoked",
    "staff_invitation_accepted",
    "customer_updated",
    "account_suspended",
    "account_activated",
    "account_deactivated",
    "service_category_created",
    "service_category_updated",
    "service_category_status_changed",
    "service_package_created",
    "service_package_updated",
    "service_package_status_changed",
    "service_package_deleted",
    "catalog_item_created",
    "catalog_item_updated",
    "catalog_item_status_changed",
    "catalog_item_deleted",
    "catalog_item_request_approved",
    "catalog_item_request_dismissed",
    "vehicle_make_created",
    "vehicle_make_updated",
    "vehicle_model_created",
    "vehicle_model_updated",
    "vehicle_suggestion_submitted",
    "vehicle_suggestion_approved",
    "vehicle_suggestion_dismissed",
    "booking_created",
    "inspection_report_submitted",
    "quotation_approved",
    "quotation_rejected",
    "service_completed",
    "booking_cancelled",
    "booking_slots_updated",
    "enquiry_reply_accepted",
    "enquiry_reply_unconfirmed"
];

const countWhen = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });
const total = { $sum: 1 };
const summarize = async (model, filter, fields) => {
    const [row] = await model.aggregate([{ $match: filter }, { $group: { _id: null, ...fields } }]);
    return row ?? {};
};

const inspectorOverview = async (range = {}) => {
    const [inspectorUsers, inspectorProfiles, inspectorStatsMap] = await Promise.all([
        User.find({ role: ROLES.INSPECTOR }).select("name email status").lean(),
        StaffProfile.find({ role: ROLES.INSPECTOR }).select("userId employeeId availabilityStatus").lean(),
        getStaffPerformanceMap({ role: ROLES.INSPECTOR, ...range })
    ]);
    const inspectorProfileMap = new Map(inspectorProfiles.map((p) => [String(p.userId), p]));

    const performance = inspectorUsers.map((insp) => {
        const key = String(insp._id);
        const profile = inspectorProfileMap.get(key);
        const stats = inspectorStatsMap.get(key);
        return {
            id: key,
            employeeId: profile?.employeeId ?? "",
            name: insp.name,
            email: insp.email,
            accountStatus: insp.status,
            availabilityStatus: profile?.availabilityStatus ?? AVAILABILITY_STATUS.OFFLINE,
            acceptedCount: stats?.acceptedCount ?? 0,
            rejectedCount: stats?.rejectedCount ?? 0,
            completedCount: stats?.completedCount ?? 0,
            pendingCount: stats?.pendingCount ?? 0
        };
    }).sort((a, b) => (b.acceptedCount - a.acceptedCount) || (b.rejectedCount - a.rejectedCount) || a.name.localeCompare(b.name));
    return {
        performance,
        total: inspectorUsers.length,
        active: inspectorUsers.filter((user) => user.status === ACCOUNT_STATUS.ACTIVE).length,
        available: inspectorProfiles.filter((profile) => profile.availabilityStatus === AVAILABILITY_STATUS.AVAILABLE).length
    };
};

export const adminDashboardHandlers = () => ({
    inspectors: async (_req, res) => {
        const { performance } = await inspectorOverview();
        return res.json({ inspectorPerformance: performance });
    },

    overview: async (req, res) => {
        const now = new Date();
        const range = parseReportRange({ ...req.query, period: req.query.period || "all" }, now);
        const hasRange = Boolean(range.startUtc && range.endUtc);
        const utcWindow = hasRange ? mongoose.trusted({ $gte: range.startUtc, $lte: range.endUtc }) : null;
        const dateWindow = hasRange ? mongoose.trusted({ $gte: range.startDate, $lte: range.endDate }) : null;
        const bookingRangeFilter = hasRange ? {
            $or: [
                { createdAt: utcWindow },
                { inspectionCompletedAt: utcWindow },
                { completedAt: utcWindow },
                { scheduledDate: dateWindow }
            ]
        } : {};
        const createdRangeFilter = hasRange ? { createdAt: utcWindow } : {};
        const issuedRangeFilter = hasRange ? { issuedAt: utcWindow } : {};

        const closedStatuses = [BOOKING_STATUS.COMPLETED, BOOKING_STATUS.CANCELLED, BOOKING_STATUS.QUOTATION_REJECTED];
        const active = countWhen({ $eq: ["$status", ACCOUNT_STATUS.ACTIVE] });
        const [
            customers, inspectors, technicians, availableTechnicians, categories, packages,
            totalMakes, totalModels, pendingCarRequests, totalCatalogItems, pendingPartRequests,
            bookings, invoices, enquiries, pendingInviteUsers, recentEvents
        ] = await Promise.all([
            summarize(User, { role: ROLES.CUSTOMER, ...createdRangeFilter }, {
                total, active,
                suspended: countWhen({ $eq: ["$status", ACCOUNT_STATUS.SUSPENDED] }),
                inactive: countWhen({ $eq: ["$status", ACCOUNT_STATUS.INACTIVE] })
            }),
            inspectorOverview(range),
            summarize(User, { role: ROLES.TECHNICIAN }, { total, active }),
            StaffProfile.countDocuments({ role: ROLES.TECHNICIAN, availabilityStatus: AVAILABILITY_STATUS.AVAILABLE }),
            summarize(ServiceCategory, {}, { total, active: countWhen({ $eq: ["$isActive", true] }) }),
            summarize(ServicePackage, {}, {
                active: countWhen({ $eq: ["$isActive", true] }),
                inactive: countWhen({ $eq: ["$isActive", false] })
            }),
            VehicleMake.countDocuments().hint({ _id: 1 }),
            VehicleModel.countDocuments().hint({ _id: 1 }),
            VehicleSuggestion.countDocuments({ status: "pending", ...createdRangeFilter }),
            CatalogItem.countDocuments().hint({ _id: 1 }),
            CatalogItemRequest.countDocuments({ status: "pending", ...createdRangeFilter }),
            summarize(ServiceRequest, bookingRangeFilter, {
                total,
                active: countWhen({ $not: [{ $in: ["$status", closedStatuses] }] }),
                completed: countWhen({ $eq: ["$status", BOOKING_STATUS.COMPLETED] })
            }),
            summarize(Invoice, issuedRangeFilter, { total, revenue: { $sum: "$totalAmount" } }),
            summarize(Enquiry, createdRangeFilter, {
                total,
                pending: countWhen({ $eq: [{ $ifNull: ["$emailReply", null] }, null] })
            }),
            User.find({
                role: condition("$in", STAFF_ROLES),
                status: ACCOUNT_STATUS.PENDING,
                invitationStatus: INVITATION_STATUS.PENDING
            }).select("name email role invitedAt createdAt +invitationExpiresAt").sort({ invitedAt: -1 }).limit(10).lean(),
            AuthAudit.find({
                event: condition("$in", ADMIN_AUDIT_EVENTS),
                ...createdRangeFilter
            }).select("event summary actorId userId createdAt").sort({ createdAt: -1 }).limit(12).lean()
        ]);

        const actorIds = [...new Set(recentEvents.map((e) => e.actorId || e.userId).filter(Boolean).map(String))];
        const [inviteProfiles, actors] = await Promise.all([
            pendingInviteUsers.length
                ? StaffProfile.find({ userId: condition("$in", pendingInviteUsers.map((u) => u._id)) }).select("userId employeeId").lean()
                : [],
            actorIds.length ? User.find({ _id: condition("$in", actorIds) }).select("name").lean() : []
        ]);
        const profileMap = new Map(inviteProfiles.map((p) => [String(p.userId), p]));
        const actorMap = new Map(actors.map((a) => [String(a._id), a]));

        const pendingInvitations = pendingInviteUsers.map((u) => ({
            id: String(u._id),
            employeeId: profileMap.get(String(u._id))?.employeeId ?? "",
            name: u.name,
            email: u.email,
            role: u.role,
            invitedAt: u.invitedAt ?? u.createdAt,
            expiresAt: u.invitationExpiresAt ?? null,
            expired: Boolean(u.invitationExpiresAt && u.invitationExpiresAt <= now)
        }));

        const recentActivity = recentEvents.map((item) => {
            const actor = actorMap.get(String(item.actorId || item.userId));
            return {
                id: String(item._id),
                event: item.event,
                summary: item.summary || item.event.replaceAll("_", " "),
                actorName: actor?.name ?? "System",
                createdAt: item.createdAt
            };
        });

        return res.json({
            metrics: {
                customers: {
                    total: customers.total ?? 0,
                    active: customers.active ?? 0,
                    suspended: customers.suspended ?? 0,
                    inactive: customers.inactive ?? 0
                },
                inspectors: {
                    total: inspectors.total,
                    active: inspectors.active,
                    available: inspectors.available
                },
                technicians: {
                    total: technicians.total ?? 0,
                    active: technicians.active ?? 0,
                    available: availableTechnicians
                },
                staffAvailability: {
                    availableTotal: inspectors.available + availableTechnicians
                },
                catalog: {
                    totalCategories: categories.total ?? 0,
                    activeCategories: categories.active ?? 0,
                    activePackages: packages.active ?? 0,
                    inactivePackages: packages.inactive ?? 0
                },
                vehicleCatalog: {
                    totalMakes,
                    totalModels,
                    pendingCarRequests
                },
                partsCatalog: {
                    items: totalCatalogItems,
                    pendingRequests: pendingPartRequests
                },
                bookings: {
                    total: bookings.total ?? 0,
                    active: bookings.active ?? 0,
                    completed: bookings.completed ?? 0
                },
                invoices: {
                    total: invoices.total ?? 0,
                    totalRevenue: Number((invoices.revenue ?? 0).toFixed(2))
                },
                enquiries: {
                    total: enquiries.total ?? 0,
                    pending: enquiries.pending ?? 0
                },
                pendingInvitationsCount: pendingInvitations.length
            },
            filter: {
                period: range.period,
                label: range.label,
                startDate: range.startDate,
                endDate: range.endDate,
                date: range.date || null,
                month: range.month || null
            },
            pendingInvitations,
            inspectorPerformance: inspectors.performance,
            recentActivity,
            unavailableModules: [
                { key: "payments", label: "Payments", reason: "Online payment gateway settlement is not configured yet." }
            ]
        });
    }
});
