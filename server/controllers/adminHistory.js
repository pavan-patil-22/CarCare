import mongoose from "mongoose";
import User from "../models/User.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { ServiceRequest, BOOKING_STATUS } from "../models/ServiceRequest.js";
import { AssignmentRequest } from "../models/AssignmentRequest.js";
import { Invoice } from "../models/Invoice.js";
import { CustomerVehicle } from "../models/CustomerVehicle.js";
import { VehicleModel } from "../models/VehicleModel.js";
import { VehicleMake } from "../models/VehicleMake.js";
import { ROLES } from "../middleware/role.js";
import { condition, fail } from "../utills/auth.js";
import { enrichInvoices, sendInvoicePdfResponse, serializeInvoiceSummary } from "../services/invoicePdf.js";

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const NON_COMPLETED_STATUSES = [
    BOOKING_STATUS.INSPECTOR_OFFERED,
    BOOKING_STATUS.INSPECTOR_ASSIGNED,
    BOOKING_STATUS.NO_INSPECTOR_AVAILABLE,
    BOOKING_STATUS.AWAITING_CUSTOMER_APPROVAL,
    BOOKING_STATUS.TECHNICIAN_OFFERED,
    BOOKING_STATUS.TECHNICIAN_ASSIGNED,
    BOOKING_STATUS.NO_TECHNICIAN_AVAILABLE
];

const CLOSED_STATUSES = [
    BOOKING_STATUS.COMPLETED,
    BOOKING_STATUS.QUOTATION_REJECTED,
    BOOKING_STATUS.CANCELLED
];

const serializeStaffMember = (user, profile, distanceKm, assignedAt) => {
    if (!user) return null;
    return {
        id: String(user._id),
        name: user.name,
        email: user.email,
        phone: user.phone ?? "",
        employeeId: profile?.employeeId ?? "",
        profilePhotoUrl: profile?.profilePhotoUrl ?? "",
        yearsOfExperience: profile?.yearsOfExperience ?? 0,
        availabilityStatus: profile?.availabilityStatus ?? "",
        employmentStatus: profile?.employmentStatus ?? "",
        qualifications: profile?.qualifications ?? [],
        skills: profile?.skills ?? [],
        serviceAreas: profile?.serviceAreas ?? [],
        lastKnownLocation: profile?.lastKnownLocation ?? null,
        distanceKm: distanceKm ?? null,
        assignedAt: assignedAt ?? null
    };
};

export const adminHistoryHandlers = ({ config } = {}) => ({
    listServiceRequests: async (req, res) => {
        const q = String(req.query.q || "").trim();
        const status = String(req.query.status || "").trim();
        const scope = String(req.query.scope || "all").trim();
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));

        const filter = {};
        if (status && status !== "all") {
            filter.status = status;
        } else if (scope === "active") {
            filter.status = condition("$in", NON_COMPLETED_STATUSES);
        } else if (scope === "closed") {
            filter.status = condition("$in", CLOSED_STATUSES);
        }

        if (q) {
            const pattern = new RegExp(escapeRegex(q), "i");
            const [matchedUsers, matchedProfiles, matchedInvoices] = await Promise.all([
                User.find({
                    $or: [{ name: pattern }, { email: pattern }, { phone: pattern }]
                }).select("_id role").lean(),
                StaffProfile.find({
                    $or: [{ employeeId: pattern }, { serviceAreas: pattern }, { skills: pattern }]
                }).select("userId role").lean(),
                Invoice.find({
                    $or: [{ invoiceNumber: pattern }, { bookingReference: pattern }]
                }).select("serviceRequestId").lean()
            ]);

            const customerIds = matchedUsers
                .filter((u) => u.role === ROLES.CUSTOMER)
                .map((u) => u._id);
            const staffUserIds = [
                ...matchedUsers.filter((u) => u.role === ROLES.INSPECTOR || u.role === ROLES.TECHNICIAN).map((u) => u._id),
                ...matchedProfiles.map((p) => p.userId)
            ];
            const invoiceBookingIds = matchedInvoices.map((inv) => inv.serviceRequestId);

            const orConditions = [
                { bookingReference: pattern },
                { "vehicleSnapshot.makeName": pattern },
                { "vehicleSnapshot.modelName": pattern },
                { "vehicleSnapshot.registrationNumber": pattern },
                { "packageSnapshot.name": pattern },
                { "packageSnapshot.code": pattern },
                { "location.formattedAddress": pattern },
                { "location.city": pattern },
                { "location.postalCode": pattern },
                { "location.label": pattern },
                { customerNotes: pattern },
                { "inspectionReport.findings": pattern },
                { "inspectionReport.recommendedServices": pattern },
                { "inspectionReport.requiredParts.name": pattern },
                { serviceNotes: pattern },
                { cancellationReason: pattern }
            ];
            if (customerIds.length) {
                orConditions.push({ customerId: condition("$in", customerIds) });
            }
            if (staffUserIds.length) {
                orConditions.push({ assignedInspectorId: condition("$in", staffUserIds) });
                orConditions.push({ assignedTechnicianId: condition("$in", staffUserIds) });
                const offeredForMatchedStaff = await AssignmentRequest.find({
                    inspectorId: condition("$in", staffUserIds),
                    status: "pending"
                }).select("serviceRequestId").lean();
                const offeredBookingIds = offeredForMatchedStaff.map((o) => o.serviceRequestId);
                if (offeredBookingIds.length) {
                    orConditions.push({ _id: condition("$in", offeredBookingIds) });
                }
            }
            if (invoiceBookingIds.length) {
                orConditions.push({ _id: condition("$in", invoiceBookingIds) });
            }
            filter.$or = orConditions;
        }

        const [total, bookings, summaryCounts] = await Promise.all([
            ServiceRequest.countDocuments(filter),
            ServiceRequest.find(filter)
                .sort({ createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            Promise.all([
                ServiceRequest.countDocuments({ status: condition("$in", NON_COMPLETED_STATUSES) }),
                ServiceRequest.countDocuments({ status: condition("$in", [BOOKING_STATUS.INSPECTOR_OFFERED, BOOKING_STATUS.INSPECTOR_ASSIGNED, BOOKING_STATUS.NO_INSPECTOR_AVAILABLE]) }),
                ServiceRequest.countDocuments({ status: BOOKING_STATUS.AWAITING_CUSTOMER_APPROVAL }),
                ServiceRequest.countDocuments({ status: condition("$in", [BOOKING_STATUS.TECHNICIAN_OFFERED, BOOKING_STATUS.TECHNICIAN_ASSIGNED, BOOKING_STATUS.NO_TECHNICIAN_AVAILABLE]) }),
                ServiceRequest.countDocuments({ status: BOOKING_STATUS.COMPLETED }),
                ServiceRequest.countDocuments({ status: condition("$in", CLOSED_STATUSES) }),
                ServiceRequest.countDocuments({})
            ])
        ]);

        const summary = {
            active: summaryCounts[0],
            withInspector: summaryCounts[1],
            awaitingApproval: summaryCounts[2],
            withTechnician: summaryCounts[3],
            completed: summaryCounts[4],
            closed: summaryCounts[5],
            total: summaryCounts[6]
        };

        if (!bookings.length) {
            return res.json({
                items: [],
                summary,
                pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }
            });
        }

        const bookingIds = bookings.map((b) => b._id);
        const offers = await AssignmentRequest.find({ serviceRequestId: condition("$in", bookingIds) }).sort({ createdAt: -1 }).lean();

        const customerIds = [...new Set(bookings.map((b) => String(b.customerId)))];
        const staffIds = [...new Set([
            ...bookings.flatMap((b) => [b.assignedInspectorId, b.assignedTechnicianId]),
            ...offers.map((o) => o.inspectorId)
        ].filter(Boolean).map(String))];
        const allUserIds = [...new Set([...customerIds, ...staffIds])];
        const missingImgVehicleIds = [...new Set(
            bookings.filter((b) => !b.vehicleSnapshot?.imageUrl).map((b) => b.vehicleId).filter(Boolean).map(String)
        )];

        const [users, profiles, invoices, custVehicles] = await Promise.all([
            allUserIds.length
                ? User.find({ _id: condition("$in", allUserIds) }).select("name email phone role status isEmailVerified createdAt").lean()
                : [],
            staffIds.length
                ? StaffProfile.find({ userId: condition("$in", staffIds) }).lean()
                : [],
            Invoice.find({ serviceRequestId: condition("$in", bookingIds) }).lean(),
            missingImgVehicleIds.length
                ? CustomerVehicle.find({ _id: condition("$in", missingImgVehicleIds) }).select("modelId makeId year color nickname ownershipType").lean()
                : []
        ]);

        const modelIds = [...new Set(custVehicles.map((v) => v.modelId).filter(Boolean).map(String))];
        const makeIds = [...new Set(custVehicles.map((v) => v.makeId).filter(Boolean).map(String))];
        const [models, makes] = await Promise.all([
            modelIds.length ? VehicleModel.find({ _id: condition("$in", modelIds) }).select("imageUrl").lean() : [],
            makeIds.length ? VehicleMake.find({ _id: condition("$in", makeIds) }).select("logoUrl").lean() : []
        ]);

        const cvMap = new Map(custVehicles.map((v) => [String(v._id), v]));
        const modelMap = new Map(models.map((m) => [String(m._id), m]));
        const makeMap = new Map(makes.map((m) => [String(m._id), m]));

        const enrichedInvoices = await enrichInvoices(invoices);
        const userMap = new Map(users.map((u) => [String(u._id), u]));
        const profileMap = new Map(profiles.map((p) => [String(p.userId), p]));
        const invoiceMap = new Map(enrichedInvoices.map((inv) => [String(inv.serviceRequestId), serializeInvoiceSummary(inv)]));

        const offersByBooking = new Map();
        for (const offer of offers) {
            const key = String(offer.serviceRequestId);
            const list = offersByBooking.get(key) ?? [];
            const offerUser = userMap.get(String(offer.inspectorId));
            const offerProfile = profileMap.get(String(offer.inspectorId));
            list.push({
                id: String(offer._id),
                role: offer.role,
                staffId: String(offer.inspectorId),
                staffName: offerUser?.name ?? "",
                staffEmail: offerUser?.email ?? "",
                staffPhone: offerUser?.phone ?? "",
                staffEmployeeId: offerProfile?.employeeId ?? "",
                status: offer.status,
                distanceKm: offer.distanceKm ?? null,
                expiresAt: offer.expiresAt ?? null,
                rejectionReason: offer.rejectionReason ?? "",
                createdAt: offer.createdAt,
                respondedAt: offer.respondedAt ?? null
            });
            offersByBooking.set(key, list);
        }

        const items = bookings.map((b) => {
            const customer = userMap.get(String(b.customerId));
            const inspector = b.assignedInspectorId ? userMap.get(String(b.assignedInspectorId)) : null;
            const technician = b.assignedTechnicianId ? userMap.get(String(b.assignedTechnicianId)) : null;
            const inspectorProfile = b.assignedInspectorId ? profileMap.get(String(b.assignedInspectorId)) : null;
            const technicianProfile = b.assignedTechnicianId ? profileMap.get(String(b.assignedTechnicianId)) : null;
            const inv = invoiceMap.get(String(b._id)) ?? null;
            const cv = b.vehicleId ? cvMap.get(String(b.vehicleId)) : null;
            const md = cv?.modelId ? modelMap.get(String(cv.modelId)) : null;
            const mk = cv?.makeId ? makeMap.get(String(cv.makeId)) : null;
            const vSnap = b.vehicleSnapshot || {};
            const hydratedVehicle = {
                ...vSnap,
                year: vSnap.year ?? inv?.vehicleSnapshot?.year ?? cv?.year ?? null,
                color: vSnap.color || inv?.vehicleSnapshot?.color || cv?.color || "",
                nickname: vSnap.nickname || inv?.vehicleSnapshot?.nickname || cv?.nickname || "",
                ownershipType: vSnap.ownershipType || inv?.vehicleSnapshot?.ownershipType || cv?.ownershipType || "own",
                imageUrl: vSnap.imageUrl || inv?.vehicleSnapshot?.imageUrl || md?.imageUrl || "",
                makeLogoUrl: vSnap.makeLogoUrl || inv?.vehicleSnapshot?.makeLogoUrl || mk?.logoUrl || ""
            };

            const bookingOffers = offersByBooking.get(String(b._id)) ?? [];
            const rawPendingInsp = !inspector
                ? bookingOffers.find((o) => (!o.role || o.role === ROLES.INSPECTOR) && o.status === "pending")
                : null;
            const rawPendingTech = !technician
                ? bookingOffers.find((o) => o.role === ROLES.TECHNICIAN && o.status === "pending")
                : null;
            const pendingInspector = rawPendingInsp
                ? {
                    ...serializeStaffMember(
                        userMap.get(rawPendingInsp.staffId),
                        profileMap.get(rawPendingInsp.staffId),
                        rawPendingInsp.distanceKm,
                        rawPendingInsp.createdAt
                    ),
                    offerStatus: "pending",
                    expiresAt: rawPendingInsp.expiresAt
                }
                : null;
            const pendingTechnician = rawPendingTech
                ? {
                    ...serializeStaffMember(
                        userMap.get(rawPendingTech.staffId),
                        profileMap.get(rawPendingTech.staffId),
                        rawPendingTech.distanceKm,
                        rawPendingTech.createdAt
                    ),
                    offerStatus: "pending",
                    expiresAt: rawPendingTech.expiresAt
                }
                : null;

            return {
                id: String(b._id),
                bookingReference: b.bookingReference,
                status: b.status,
                customer: customer ? {
                    id: String(customer._id),
                    name: customer.name,
                    email: customer.email,
                    phone: customer.phone ?? "",
                    status: customer.status,
                    isEmailVerified: Boolean(customer.isEmailVerified),
                    createdAt: customer.createdAt
                } : null,
                vehicle: hydratedVehicle,
                package: b.packageSnapshot,
                location: b.location,
                scheduledDate: b.scheduledDate,
                timeSlot: b.timeSlot,
                customerNotes: b.customerNotes ?? "",
                assignedInspector: serializeStaffMember(inspector, inspectorProfile, b.assignedInspectorDistanceKm, b.inspectorAssignedAt),
                pendingInspector,
                inspectionCompletedAt: b.inspectionCompletedAt ?? null,
                inspectionReport: b.inspectionReport ?? null,
                quotationDecision: b.quotationDecision ?? { decision: "pending", decidedAt: null, reason: "" },
                assignedTechnician: serializeStaffMember(technician, technicianProfile, b.assignedTechnicianDistanceKm, b.technicianAssignedAt),
                pendingTechnician,
                serviceNotes: b.serviceNotes ?? "",
                completedAt: b.completedAt ?? null,
                cancelledAt: b.cancelledAt ?? null,
                cancellationReason: b.cancellationReason ?? "",
                offerHistory: bookingOffers,
                invoice: inv,
                createdAt: b.createdAt,
                updatedAt: b.updatedAt
            };
        });

        return res.json({
            items,
            summary,
            pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }
        });
    },

    listInvoices: async (req, res) => {
        const q = String(req.query.q || "").trim();
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));

        const filter = {};
        if (q) {
            const pattern = new RegExp(escapeRegex(q), "i");
            filter.$or = [
                { invoiceNumber: pattern },
                { bookingReference: pattern },
                { "customerSnapshot.name": pattern },
                { "customerSnapshot.email": pattern },
                { "customerSnapshot.phone": pattern },
                { "vehicleSnapshot.makeName": pattern },
                { "vehicleSnapshot.modelName": pattern },
                { "vehicleSnapshot.registrationNumber": pattern },
                { "packageLineItem.name": pattern },
                { "packageLineItem.code": pattern }
            ];
        }

        const [total, invoices] = await Promise.all([
            Invoice.countDocuments(filter),
            Invoice.find(filter)
                .sort({ issuedAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean()
        ]);

        const enriched = await enrichInvoices(invoices);
        return res.json({
            items: enriched.map(serializeInvoiceSummary),
            pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }
        });
    },

    downloadInvoicePdf: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Invoice not found.");

        const invoice = await Invoice.findById(id).lean();
        if (!invoice) return fail(res, 404, "NOT_FOUND", "Invoice not found.");

        return sendInvoicePdfResponse(res, invoice, config?.uploadsDir);
    }
});
