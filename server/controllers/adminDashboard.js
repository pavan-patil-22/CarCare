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
    "enquiry_reply_accepted",
    "enquiry_reply_unconfirmed"
];

export const adminDashboardHandlers = () => ({
    overview: async (req, res) => {
        const now = new Date();
        const [
            totalCustomers,
            activeCustomers,
            suspendedCustomers,
            inactiveCustomers,
            totalInspectors,
            activeInspectors,
            availableInspectors,
            totalTechnicians,
            activeTechnicians,
            availableTechnicians,
            totalCategories,
            activeCategories,
            activePackages,
            inactivePackages,
            totalMakes,
            totalModels,
            pendingCarRequests,
            totalCatalogItems,
            pendingPartRequests,
            totalServiceRequests,
            activeServiceRequests,
            totalInvoices,
            totalEnquiries,
            pendingEnquiries,
            pendingInviteUsers,
            recentEvents
        ] = await Promise.all([
            User.countDocuments({ role: ROLES.CUSTOMER }),
            User.countDocuments({ role: ROLES.CUSTOMER, status: ACCOUNT_STATUS.ACTIVE }),
            User.countDocuments({ role: ROLES.CUSTOMER, status: ACCOUNT_STATUS.SUSPENDED }),
            User.countDocuments({ role: ROLES.CUSTOMER, status: ACCOUNT_STATUS.INACTIVE }),
            User.countDocuments({ role: ROLES.INSPECTOR }),
            User.countDocuments({ role: ROLES.INSPECTOR, status: ACCOUNT_STATUS.ACTIVE }),
            StaffProfile.countDocuments({ role: ROLES.INSPECTOR, availabilityStatus: AVAILABILITY_STATUS.AVAILABLE }),
            User.countDocuments({ role: ROLES.TECHNICIAN }),
            User.countDocuments({ role: ROLES.TECHNICIAN, status: ACCOUNT_STATUS.ACTIVE }),
            StaffProfile.countDocuments({ role: ROLES.TECHNICIAN, availabilityStatus: AVAILABILITY_STATUS.AVAILABLE }),
            ServiceCategory.countDocuments(),
            ServiceCategory.countDocuments({ isActive: true }),
            ServicePackage.countDocuments({ isActive: true }),
            ServicePackage.countDocuments({ isActive: false }),
            VehicleMake.countDocuments(),
            VehicleModel.countDocuments(),
            VehicleSuggestion.countDocuments({ status: "pending" }),
            CatalogItem.countDocuments(),
            CatalogItemRequest.countDocuments({ status: "pending" }),
            ServiceRequest.countDocuments(),
            ServiceRequest.countDocuments({ status: condition("$nin", [
                BOOKING_STATUS.COMPLETED, BOOKING_STATUS.CANCELLED, BOOKING_STATUS.QUOTATION_REJECTED
            ]) }),
            Invoice.countDocuments(),
            Enquiry.countDocuments(),
            Enquiry.countDocuments({ emailReply: null }),
            User.find({
                role: condition("$in", STAFF_ROLES),
                status: ACCOUNT_STATUS.PENDING,
                invitationStatus: INVITATION_STATUS.PENDING
            }).select("+invitationExpiresAt").sort({ invitedAt: -1 }).limit(10).lean(),
            AuthAudit.find({ event: condition("$in", ADMIN_AUDIT_EVENTS) }).sort({ createdAt: -1 }).limit(12).lean()
        ]);

        const inviteProfiles = pendingInviteUsers.length
            ? await StaffProfile.find({ userId: condition("$in", pendingInviteUsers.map((u) => u._id)) }).lean()
            : [];
        const profileMap = new Map(inviteProfiles.map((p) => [String(p.userId), p]));

        const actorIds = [...new Set(recentEvents.map((e) => e.actorId || e.userId).filter(Boolean).map(String))];
        const actors = actorIds.length ? await User.find({ _id: condition("$in", actorIds) }).select("name role").lean() : [];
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
                    total: totalCustomers,
                    active: activeCustomers,
                    suspended: suspendedCustomers,
                    inactive: inactiveCustomers
                },
                inspectors: {
                    total: totalInspectors,
                    active: activeInspectors,
                    available: availableInspectors
                },
                technicians: {
                    total: totalTechnicians,
                    active: activeTechnicians,
                    available: availableTechnicians
                },
                staffAvailability: {
                    availableTotal: availableInspectors + availableTechnicians
                },
                catalog: {
                    totalCategories,
                    activeCategories,
                    activePackages,
                    inactivePackages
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
                    total: totalServiceRequests,
                    active: activeServiceRequests
                },
                invoices: {
                    total: totalInvoices
                },
                enquiries: {
                    total: totalEnquiries,
                    pending: pendingEnquiries
                },
                pendingInvitationsCount: pendingInvitations.length
            },
            pendingInvitations,
            recentActivity,
            unavailableModules: [
                { key: "payments", label: "Payments", reason: "Online payment gateway settlement is not configured yet." }
            ]
        });
    }
});
