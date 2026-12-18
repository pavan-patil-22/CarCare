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
import { ACCOUNT_STATUS } from "../accountStatus.js";
import { ASSIGNMENT_STATUS } from "../models/AssignmentRequest.js";
import { EMPLOYMENT_STATUS } from "../models/constants.js";
import { listTechnicianDirectory, offerToSpecificTechnician } from "../services/assignmentEngine.js";
import { audit, condition, fail } from "../utills/auth.js";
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

const serializeStaffMember = (user, profile, distanceKm, assignedAt, activeCasesCount = null) => {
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
        assignedAt: assignedAt ?? null,
        ...(activeCasesCount !== null ? { activeCasesCount } : {})
    };
};

export const adminHistoryHandlers = ({ config, send } = {}) => ({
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
            ...bookings.flatMap((b) => [b.assignedInspectorId, b.assignedTechnicianId, b.preferredTechnicianId, b.preferredTechnicianSelectedBy]),
            ...offers.map((o) => o.inspectorId)
        ].filter(Boolean).map(String))];
        const allUserIds = [...new Set([...customerIds, ...staffIds])];
        const missingImgVehicleIds = [...new Set(
            bookings.filter((b) => !b.vehicleSnapshot?.imageUrl).map((b) => b.vehicleId).filter(Boolean).map(String)
        )];

        const [users, profiles, invoices, custVehicles, techActiveOffers] = await Promise.all([
            allUserIds.length
                ? User.find({ _id: condition("$in", allUserIds) }).select("name email phone role status isEmailVerified createdAt").lean()
                : [],
            staffIds.length
                ? StaffProfile.find({ userId: condition("$in", staffIds) }).lean()
                : [],
            Invoice.find({ serviceRequestId: condition("$in", bookingIds) }).lean(),
            missingImgVehicleIds.length
                ? CustomerVehicle.find({ _id: condition("$in", missingImgVehicleIds) }).select("modelId makeId year color nickname ownershipType").lean()
                : [],
            staffIds.length
                ? AssignmentRequest.find({
                    inspectorId: condition("$in", staffIds),
                    role: ROLES.TECHNICIAN,
                    status: condition("$in", [ASSIGNMENT_STATUS.PENDING, ASSIGNMENT_STATUS.ACCEPTED])
                }).select("inspectorId").lean()
                : []
        ]);
        const techCasesCountMap = new Map();
        for (const tOffer of techActiveOffers) {
            const key = String(tOffer.inspectorId);
            techCasesCountMap.set(key, (techCasesCountMap.get(key) || 0) + 1);
        }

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
                        rawPendingTech.createdAt,
                        techCasesCountMap.get(rawPendingTech.staffId) ?? 0
                    ),
                    offerStatus: "pending",
                    expiresAt: rawPendingTech.expiresAt
                }
                : null;
            const preferredTechUser = b.preferredTechnicianId ? userMap.get(String(b.preferredTechnicianId)) : null;
            const preferredTechProfile = b.preferredTechnicianId ? profileMap.get(String(b.preferredTechnicianId)) : null;
            const preferredTechSelector = b.preferredTechnicianSelectedBy ? userMap.get(String(b.preferredTechnicianSelectedBy)) : null;
            const preferredTechnician = serializeStaffMember(
                preferredTechUser,
                preferredTechProfile,
                null,
                b.preferredTechnicianSelectedAt,
                preferredTechUser ? (techCasesCountMap.get(String(preferredTechUser._id)) ?? 0) : null
            );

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
                preferredTechnician,
                preferredTechnicianSelectedByName: preferredTechSelector?.name ?? "",
                preferredTechnicianSelectedAt: b.preferredTechnicianSelectedAt ?? null,
                technicianSelectionSource: b.technicianSelectionSource ?? "auto",
                assignedTechnician: serializeStaffMember(
                    technician,
                    technicianProfile,
                    b.assignedTechnicianDistanceKm,
                    b.technicianAssignedAt,
                    technician ? (techCasesCountMap.get(String(technician._id)) ?? 0) : null
                ),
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
    },

    listTechnicianOptions: async (req, res) => {
        const items = await listTechnicianDirectory();
        return res.json({ items });
    },

    assignTechnician: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Booking not found.");

        const { technicianId } = req.input;
        const [techUser, techProfile] = await Promise.all([
            User.findOne({
                _id: technicianId,
                role: ROLES.TECHNICIAN,
                status: ACCOUNT_STATUS.ACTIVE,
                isEmailVerified: true
            }).select("name email phone").lean(),
            StaffProfile.findOne({
                userId: technicianId,
                role: ROLES.TECHNICIAN,
                employmentStatus: EMPLOYMENT_STATUS.ACTIVE
            }).lean()
        ]);
        if (!techUser || !techProfile) {
            return fail(res, 400, "INVALID_TECHNICIAN", "Selected technician is unavailable or inactive.");
        }

        const now = new Date();
        let outcome = null;
        let offeredNow = false;

        await mongoose.connection.transaction(async (session) => {
            const booking = await ServiceRequest.findById(id).session(session);
            if (!booking) {
                outcome = { error: [404, "NOT_FOUND", "Booking not found."] };
                return;
            }
            if ([BOOKING_STATUS.COMPLETED, BOOKING_STATUS.CANCELLED, BOOKING_STATUS.QUOTATION_REJECTED].includes(booking.status)) {
                outcome = { error: [409, "BOOKING_CLOSED", "Cannot change technician on a closed booking."] };
                return;
            }

            const prevTechId = booking.assignedTechnicianId;
            booking.preferredTechnicianId = techUser._id;
            booking.preferredTechnicianSelectedBy = req.user._id;
            booking.preferredTechnicianSelectedAt = now;
            booking.technicianSelectionSource = "admin";

            const techStageStatuses = [
                BOOKING_STATUS.INSPECTION_COMPLETED,
                BOOKING_STATUS.TECHNICIAN_OFFERED,
                BOOKING_STATUS.TECHNICIAN_ASSIGNED,
                BOOKING_STATUS.NO_TECHNICIAN_AVAILABLE
            ];
            if (techStageStatuses.includes(booking.status)) {
                await AssignmentRequest.updateMany(
                    {
                        serviceRequestId: booking._id,
                        role: ROLES.TECHNICIAN,
                        status: condition("$in", [ASSIGNMENT_STATUS.PENDING, ASSIGNMENT_STATUS.ACCEPTED])
                    },
                    { $set: { status: ASSIGNMENT_STATUS.CANCELLED, respondedAt: now } },
                    { session }
                );

                if (prevTechId && String(prevTechId) !== String(techUser._id)) {
                    const remainingAccepted = await AssignmentRequest.countDocuments({
                        inspectorId: prevTechId,
                        role: ROLES.TECHNICIAN,
                        status: ASSIGNMENT_STATUS.ACCEPTED
                    }).session(session);
                    if (remainingAccepted === 0) {
                        await StaffProfile.updateOne(
                            { userId: prevTechId, role: ROLES.TECHNICIAN, availabilityStatus: "busy" },
                            { $set: { availabilityStatus: "available" } },
                            { session }
                        );
                    }
                }

                booking.assignedTechnicianId = null;
                booking.assignedTechnicianDistanceKm = null;
                booking.technicianAssignedAt = null;
                booking.serviceOtpHash = undefined;
                booking.serviceOtpEnc = undefined;

                const offered = await offerToSpecificTechnician({
                    serviceRequest: booking,
                    technicianUserId: techUser._id,
                    selectionSource: "admin",
                    session
                });
                offeredNow = Boolean(offered?.offered);
            }

            await booking.save({ session });
            outcome = { booking: booking.toObject() };
        });

        if (outcome?.error) {
            const [status, code, msg] = outcome.error;
            return fail(res, status, code, msg);
        }

        await audit("admin_technician_assigned", req.user._id, {
            actorId: req.user._id,
            targetId: outcome.booking._id,
            targetType: "service_request",
            summary: `Admin assigned technician ${techUser.name} (${techProfile.employeeId || "Technician"}) to ${outcome.booking.bookingReference}`
        });

        if (offeredNow && send) {
            void send("assignmentNotification", techUser.email, {
                name: techUser.name,
                role: ROLES.TECHNICIAN,
                bookingReference: outcome.booking.bookingReference,
                actionUrl: "/technician/incoming-requests"
            });
        }

        return res.json({
            message: offeredNow
                ? `Technician request sent to ${techUser.name}.`
                : `${techUser.name} set as selected technician (will receive request after customer approval).`
        });
    }
});
