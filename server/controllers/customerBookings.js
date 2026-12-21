import { randomInt } from "node:crypto";
import mongoose from "mongoose";
import User from "../models/User.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { CustomerVehicle } from "../models/CustomerVehicle.js";
import { CustomerAddress } from "../models/CustomerAddress.js";
import { ServiceCategory } from "../models/ServiceCategory.js";
import { VehicleMake } from "../models/VehicleMake.js";
import { VehicleModel } from "../models/VehicleModel.js";
import { ServicePackage } from "../models/ServicePackage.js";
import { CatalogItem } from "../models/CatalogItem.js";
import { readServiceCoverage } from "../models/ServiceSettings.js";
import { Invoice } from "../models/Invoice.js";
import { nextSequenceCode } from "../models/Counter.js";
import { BOOKING_STATUS, ServiceRequest } from "../models/ServiceRequest.js";
import { ASSIGNMENT_STATUS, AssignmentRequest } from "../models/AssignmentRequest.js";
import { ROLES } from "../middleware/role.js";
import {
    advanceExpiredOffers,
    offerToNextInspector,
    offerToNextTechnician,
    offerToSpecificTechnician
} from "../services/assignmentEngine.js";
import { enrichInvoices, sendInvoicePdfResponse, serializeInvoiceSummary } from "../services/invoicePdf.js";
import { getBookingQuote } from "../services/bookingQuote.js";
import { audit, condition, fail, sign } from "../utills/auth.js";
import { computeLiveSchedule, isBookingDate } from "../utills/bookingSchedule.js";
import { isInServiceArea } from "../utills/geo.js";
import { decryptSecret, encryptSecret } from "../utills/mfa.js";
import { resolvePackagePricing } from "../utills/packagePricing.js";
import { listCustomerVehicles } from "./customerVehicles.js";

const generateOtp = () => String(randomInt(1_000_000)).padStart(6, "0");

const ensureActiveOtps = async (bookings, secret) => {
    for (const b of bookings) {
        if (b.status === BOOKING_STATUS.INSPECTOR_ASSIGNED && (!b.inspectionOtpEnc || !b.inspectionOtpHash)) {
            const otp = generateOtp();
            const otpHash = sign(secret, "inspection-otp", String(b._id), otp);
            const otpEnc = encryptSecret(secret, otp);
            const updated = await ServiceRequest.findOneAndUpdate(
                {
                    _id: b._id,
                    status: BOOKING_STATUS.INSPECTOR_ASSIGNED,
                    $or: [
                        { inspectionOtpEnc: condition("$exists", false) },
                        { inspectionOtpEnc: null },
                        { inspectionOtpHash: condition("$exists", false) }
                    ]
                },
                { $set: { inspectionOtpHash: otpHash, inspectionOtpEnc: otpEnc, inspectionOtpAttempts: 5 } },
                { returnDocument: "after" }
            ).select("+inspectionOtpEnc +inspectionOtpHash").lean();
            if (updated) {
                b.inspectionOtpEnc = updated.inspectionOtpEnc;
                b.inspectionOtpHash = updated.inspectionOtpHash;
            }
        } else if (b.status === BOOKING_STATUS.TECHNICIAN_ASSIGNED && (!b.serviceOtpEnc || !b.serviceOtpHash)) {
            const otp = generateOtp();
            const otpHash = sign(secret, "service-otp", String(b._id), otp);
            const otpEnc = encryptSecret(secret, otp);
            const updated = await ServiceRequest.findOneAndUpdate(
                {
                    _id: b._id,
                    status: BOOKING_STATUS.TECHNICIAN_ASSIGNED,
                    $or: [
                        { serviceOtpEnc: condition("$exists", false) },
                        { serviceOtpEnc: null },
                        { serviceOtpHash: condition("$exists", false) }
                    ]
                },
                { $set: { serviceOtpHash: otpHash, serviceOtpEnc: otpEnc, serviceOtpAttempts: 5 } },
                { returnDocument: "after" }
            ).select("+serviceOtpEnc +serviceOtpHash").lean();
            if (updated) {
                b.serviceOtpEnc = updated.serviceOtpEnc;
                b.serviceOtpHash = updated.serviceOtpHash;
            }
        }
    }
};

const safeDecrypt = (secret, payload) => {
    if (!payload) return null;
    try {
        return decryptSecret(secret, payload);
    } catch {
        return null;
    }
};

const serializeStaffSummary = (user, profile, distanceKm) => user ? ({
    id: String(user._id),
    name: user.name,
    phone: user.phone ?? "",
    employeeId: profile?.employeeId ?? "",
    profilePhotoUrl: profile?.profilePhotoUrl ?? "",
    yearsOfExperience: profile?.yearsOfExperience ?? 0,
    skills: profile?.skills ?? [],
    qualifications: profile?.qualifications ?? [],
    distanceKm: distanceKm ?? null,
    location: profile?.lastKnownLocation ?? null
}) : null;

const bookingSummary = (b, secret) => ({
    id: String(b._id),
    vehicleId: b.vehicleId ? String(b.vehicleId) : null,
    bookingReference: b.bookingReference,
    status: b.status,
    vehicleSnapshot: b.vehicleSnapshot,
    packageSnapshot: b.packageSnapshot,
    scheduledDate: b.scheduledDate,
    timeSlot: b.timeSlot,
    inspectionCompletedAt: b.inspectionCompletedAt ?? null,
    quote: getBookingQuote(b.packageSnapshot, b.inspectionReport),
    quotationDecision: b.quotationDecision ?? null,
    completedAt: b.completedAt ?? null,
    createdAt: b.createdAt,
    inspectionOtp: b.status === BOOKING_STATUS.INSPECTOR_ASSIGNED ? safeDecrypt(secret, b.inspectionOtpEnc) : null,
    serviceOtp: b.status === BOOKING_STATUS.TECHNICIAN_ASSIGNED ? safeDecrypt(secret, b.serviceOtpEnc) : null
});

const listBookings = async (customerId, secret, { summary = false } = {}) => {
    await advanceExpiredOffers({ customerId });
    const query = ServiceRequest.find({ customerId }).sort({ createdAt: -1 });
    if (summary) {
        query.select("vehicleId bookingReference status scheduledDate timeSlot inspectionCompletedAt completedAt createdAt " +
            "vehicleSnapshot.makeName vehicleSnapshot.modelName vehicleSnapshot.registrationNumber " +
            "packageSnapshot.name packageSnapshot.currency packageSnapshot.basePrice quotationDecision.decision " +
            "inspectionReport.planModified inspectionReport.modifiedPackagePrice inspectionReport.estimatedLaborCost " +
            "inspectionReport.addedCustomServices.estimatedCost inspectionReport.requiredParts.quantity " +
            "inspectionReport.requiredParts.estimatedUnitCost");
    }
    const bookings = await query.select("+inspectionOtpEnc +inspectionOtpHash +serviceOtpEnc +serviceOtpHash").lean();
    await ensureActiveOtps(bookings, secret);
    return bookings;
};

const hydrateBookings = async (bookings, secret) => {
    const bookingIds = bookings.map((b) => b._id);
    const staffIds = [...new Set([
        ...bookings.map((b) => b.assignedInspectorId),
        ...bookings.map((b) => b.assignedTechnicianId)
    ].filter(Boolean).map(String))];

    const offeredIds = bookings
        .filter((b) => [BOOKING_STATUS.INSPECTOR_OFFERED, BOOKING_STATUS.TECHNICIAN_OFFERED].includes(b.status))
        .map((b) => b._id);

    const [users, profiles, pendingOffers, invoices] = await Promise.all([
        staffIds.length ? User.find({ _id: condition("$in", staffIds) }).select("name phone").lean() : [],
        staffIds.length ? StaffProfile.find({ userId: condition("$in", staffIds) })
            .select("userId employeeId profilePhotoUrl yearsOfExperience skills qualifications lastKnownLocation").lean() : [],
        offeredIds.length ? AssignmentRequest.find({
            serviceRequestId: condition("$in", offeredIds),
            status: ASSIGNMENT_STATUS.PENDING
        }).select("serviceRequestId role expiresAt distanceKm").lean() : [],
        bookingIds.length ? Invoice.find({ serviceRequestId: condition("$in", bookingIds) }).lean() : []
    ]);

    const enrichedInvoices = await enrichInvoices(invoices);
    const userMap = new Map(users.map((u) => [String(u._id), u]));
    const profileMap = new Map(profiles.map((p) => [String(p.userId), p]));
    const offerMap = new Map(pendingOffers.map((o) => [`${String(o.serviceRequestId)}:${o.role || "inspector"}`, o]));
    const invoiceMap = new Map(enrichedInvoices.map((inv) => [String(inv.serviceRequestId), inv]));

    return bookings.map((b) => {
        const inspectorUser = b.assignedInspectorId ? userMap.get(String(b.assignedInspectorId)) : null;
        const inspectorProfile = b.assignedInspectorId ? profileMap.get(String(b.assignedInspectorId)) : null;
        const techUser = b.assignedTechnicianId ? userMap.get(String(b.assignedTechnicianId)) : null;
        const techProfile = b.assignedTechnicianId ? profileMap.get(String(b.assignedTechnicianId)) : null;
        const inv = invoiceMap.get(String(b._id));

        const activeOffer = b.status === BOOKING_STATUS.TECHNICIAN_OFFERED
            ? offerMap.get(`${String(b._id)}:technician`)
            : offerMap.get(`${String(b._id)}:inspector`);

        return {
            ...bookingSummary(b, secret),
            location: b.location,
            customerNotes: b.customerNotes ?? "",
            inspectorAssignedAt: b.inspectorAssignedAt ?? null,
            inspectionReport: b.inspectionReport ?? null,
            technicianAssignedAt: b.technicianAssignedAt ?? null,
            serviceNotes: b.serviceNotes ?? "",
            pendingOffer: activeOffer ? {
                expiresAt: activeOffer.expiresAt,
                distanceKm: activeOffer.distanceKm ?? null
            } : null,
            assignedInspector: b.assignedInspectorId
                ? serializeStaffSummary(inspectorUser, inspectorProfile, b.assignedInspectorDistanceKm)
                : null,
            assignedTechnician: b.assignedTechnicianId
                ? serializeStaffSummary(techUser, techProfile, b.assignedTechnicianDistanceKm)
                : null,
            invoice: serializeInvoiceSummary(inv)
        };
    });
};

export const customerBookingHandlers = ({ config, send }) => ({
    dashboard: async (req, res) => {
        const customerId = req.user._id;
        const [bookings, vehicles, invoices] = await Promise.all([
            listBookings(customerId, config.secret, { summary: true }),
            listCustomerVehicles(customerId),
            Invoice.find({ customerId }).sort({ issuedAt: -1 }).select(
                "invoiceNumber bookingReference serviceRequestId totalAmount currency issuedAt createdAt packageLineItem.name " +
                "vehicleSnapshot.makeName vehicleSnapshot.modelName vehicleSnapshot.registrationNumber"
            ).lean()
        ]);
        return res.json({
            bookings: bookings.map((b) => bookingSummary(b, config.secret)),
            vehicles: vehicles.map(({ id, makeName, modelName, registrationNumber }) => ({ id, makeName, modelName, registrationNumber })),
            invoices: invoices.map(({ _id, packageLineItem, ...invoice }) => ({
                id: String(_id), ...invoice, packageSnapshot: packageLineItem
            }))
        });
    },

    updates: async (req, res) => {
        const customerId = req.user._id;
        await advanceExpiredOffers({ customerId });
        const bookings = await ServiceRequest.find({ customerId })
            .select("bookingReference status assignedInspectorId assignedTechnicianId inspectionReport.submittedAt")
            .lean();
        const staffIds = bookings.map((booking) => booking.status === BOOKING_STATUS.INSPECTOR_ASSIGNED
            ? booking.assignedInspectorId
            : booking.status === BOOKING_STATUS.TECHNICIAN_ASSIGNED ? booking.assignedTechnicianId : null
        ).filter(Boolean);
        const completedIds = bookings.filter((booking) => booking.status === BOOKING_STATUS.COMPLETED).map(({ _id }) => _id);
        const [staff, invoices] = await Promise.all([
            staffIds.length ? User.find({ _id: condition("$in", staffIds) }).select("name").lean() : [],
            completedIds.length ? Invoice.find({ customerId, serviceRequestId: condition("$in", completedIds) })
                .select("serviceRequestId invoiceNumber").lean() : []
        ]);
        const staffMap = new Map(staff.map(({ _id, name }) => [String(_id), { name }]));
        const invoiceMap = new Map(invoices.map(({ serviceRequestId, invoiceNumber }) => [String(serviceRequestId), { invoiceNumber }]));
        return res.json({
            items: bookings.map((booking) => ({
                id: String(booking._id),
                bookingReference: booking.bookingReference,
                status: booking.status,
                hasReport: Boolean(booking.inspectionReport?.submittedAt),
                assignedInspector: staffMap.get(String(booking.assignedInspectorId)),
                assignedTechnician: staffMap.get(String(booking.assignedTechnicianId)),
                invoice: invoiceMap.get(String(booking._id))
            }))
        });
    },

    list: async (req, res) => {
        const bookings = await listBookings(req.user._id, config.secret);
        return res.json({ items: await hydrateBookings(bookings, config.secret) });
    },

    schedule: async (req, res) => {
        const { date } = req.query;
        if (date !== undefined && !isBookingDate(date)) {
            return fail(res, 400, "INVALID_SCHEDULE", "Choose a valid inspection date.");
        }
        return res.json(await computeLiveSchedule(date));
    },

    checkCoverage: async (req, res) => {
        const coverage = await readServiceCoverage();
        return res.json({ covered: isInServiceArea(req.input, coverage) });
    },

    create: async (req, res) => {
        const input = req.input;
        if (!isBookingDate(input.scheduledDate)) {
            return fail(res, 400, "INVALID_SCHEDULE", "Choose a valid inspection date.");
        }
        const preflightSchedule = await computeLiveSchedule(input.scheduledDate);
        const preflightSlot = preflightSchedule.slots.find((slot) => slot.value === input.timeSlot);
        if (!preflightSlot) {
            return fail(res, 400, "INVALID_SCHEDULE", "Selected inspection window is unavailable. Choose another time.");
        }
        if (preflightSlot.isFull) {
            return res.status(409).json({
                success: false,
                code: "SLOT_FULL",
                message: "The booking limit for this time slot has been reached. Please select one of the suggested alternative slots.",
                suggestedAlternatives: preflightSchedule.suggestedAlternatives
            });
        }
        if (!preflightSlot.selectable) {
            return fail(res, 400, "INVALID_SCHEDULE", "This inspection window has passed. Choose a later time.");
        }

        const [vehicle, servicePkg] = await Promise.all([
            CustomerVehicle.findOne({ _id: input.vehicleId, userId: req.user._id }).lean(),
            ServicePackage.findOne({ _id: input.packageId, isActive: true }).lean()
        ]);

        if (!vehicle) return fail(res, 404, "VEHICLE_NOT_FOUND", "Select a valid vehicle from your garage.");
        if (!servicePkg) return fail(res, 404, "PACKAGE_NOT_FOUND", "Selected service package is unavailable.");

        if (!servicePkg.vehicleCategories.includes(vehicle.vehicleCategory)) {
            return fail(res, 400, "VEHICLE_CATEGORY_MISMATCH", `This service package does not support ${vehicle.vehicleCategory} vehicles.`);
        }

        const [vehicleModel, vehicleMake, serviceCategory, catalogItems] = await Promise.all([
            vehicle.modelId ? VehicleModel.findById(vehicle.modelId).select("imageUrl").lean() : null,
            vehicle.makeId ? VehicleMake.findById(vehicle.makeId).select("logoUrl").lean() : null,
            ServiceCategory.findById(servicePkg.categoryId).select("name").lean(),
            servicePkg.includedItems?.length
                ? CatalogItem.find({ _id: condition("$in", servicePkg.includedItems.map((i) => i.catalogItemId).filter(Boolean)) }).lean()
                : []
        ]);
        const catalogMap = new Map(catalogItems.map((c) => [String(c._id), c]));
        const resolvedPricing = resolvePackagePricing(servicePkg, catalogMap, vehicle);

        let offerResult;

        const created = await mongoose.connection.transaction(async (session) => {
            const coverage = await readServiceCoverage(session);
            if (!isInServiceArea(input.location, coverage)) {
                return { error: { status: 400, code: "OUTSIDE_SERVICE_AREA", message: "Sorry, we don’t serve this area yet. We hope to be here soon." } };
            }

            const liveSchedule = await computeLiveSchedule(input.scheduledDate, { session });
            const chosenSlot = liveSchedule.slots.find((slot) => slot.value === input.timeSlot);
            if (!chosenSlot || !chosenSlot.selectable) {
                if (chosenSlot?.isFull) {
                    return {
                        error: {
                            status: 409,
                            code: "SLOT_FULL",
                            message: "The booking limit for this time slot has been reached. Please select one of the suggested alternative slots.",
                            suggestedAlternatives: liveSchedule.suggestedAlternatives
                        }
                    };
                }
                return { error: { status: 400, code: "INVALID_SCHEDULE", message: "Selected inspection window is unavailable. Choose another time." } };
            }

            if (input.saveAddress) {
                const addressCount = await CustomerAddress.countDocuments({ userId: req.user._id }).session(session);
                if (addressCount < 10) {
                    const makeDefault = addressCount === 0 || Boolean(input.setAsDefaultAddress);
                    if (makeDefault) {
                        await CustomerAddress.updateMany(
                            { userId: req.user._id, isDefault: true },
                            { $set: { isDefault: false } },
                            { session }
                        );
                    }
                    await CustomerAddress.create([{
                        userId: req.user._id,
                        label: input.location.label || "Home",
                        formattedAddress: input.location.formattedAddress,
                        landmark: input.location.landmark,
                        city: input.location.city,
                        postalCode: input.location.postalCode,
                        lat: input.location.lat,
                        lng: input.location.lng,
                        isDefault: makeDefault
                    }], { session });
                }
            }

            const bookingReference = await nextSequenceCode("service_request", "CC-BK", 4, session);
            const [booking] = await ServiceRequest.create([{
                bookingReference,
                customerId: req.user._id,
                vehicleId: vehicle._id,
                packageId: servicePkg._id,
                vehicleSnapshot: {
                    makeId: vehicle.makeId ?? null,
                    modelId: vehicle.modelId ?? null,
                    makeName: vehicle.makeName,
                    modelName: vehicle.modelName,
                    vehicleCategory: vehicle.vehicleCategory,
                    fuelType: vehicle.fuelType,
                    registrationNumber: vehicle.registrationNumber ?? "",
                    year: vehicle.year ?? null,
                    color: vehicle.color ?? "",
                    nickname: vehicle.nickname ?? "",
                    ownershipType: vehicle.ownershipType ?? "own",
                    imageUrl: vehicleModel?.imageUrl ?? "",
                    makeLogoUrl: vehicleMake?.logoUrl ?? ""
                },
                packageSnapshot: {
                    code: servicePkg.code,
                    name: servicePkg.name,
                    basePrice: resolvedPricing.finalPrice,
                    originalItemsSubtotal: resolvedPricing.subtotal,
                    discountType: resolvedPricing.discountType,
                    discountValue: resolvedPricing.discountValue,
                    discountAmount: resolvedPricing.discountAmount,
                    currency: servicePkg.currency ?? "INR",
                    estimatedDurationMinutes: servicePkg.estimatedDurationMinutes,
                    categoryName: serviceCategory?.name,
                    summary: servicePkg.summary,
                    description: servicePkg.description,
                    vehicleCategories: servicePkg.vehicleCategories,
                    requiresInspection: servicePkg.requiresInspection,
                    includedChecklist: servicePkg.includedChecklist,
                    includedItems: resolvedPricing.items.length
                        ? resolvedPricing.items.map(({ catalogItemId, name, itemType, unitPrice, quantity }) => ({
                            catalogItemId,
                            name,
                            itemType,
                            unitPrice,
                            quantity
                        }))
                        : (servicePkg.includedItems ?? []),
                    calculatedItemsTotal: resolvedPricing.subtotal,
                    recommendedIntervalKm: servicePkg.recommendedIntervalKm,
                    recommendedIntervalMonths: servicePkg.recommendedIntervalMonths,
                    warrantyDays: servicePkg.warrantyDays
                },
                location: input.location,
                scheduledDate: input.scheduledDate,
                timeSlot: input.timeSlot,
                customerNotes: input.customerNotes,
                status: BOOKING_STATUS.INSPECTOR_OFFERED
            }], { session });

            await ServicePackage.updateOne(
                { _id: servicePkg._id },
                { $set: { hasBookings: true } },
                { session }
            );

            offerResult = await offerToNextInspector({ serviceRequest: booking, session, coverage });
            await booking.save({ session });
            return booking.toObject();
        });

        if (!created || created.error) {
            const errInfo = created?.error ?? { status: 400, code: "OUTSIDE_SERVICE_AREA", message: "Sorry, we don’t serve this area yet. We hope to be here soon." };
            if (errInfo.code === "SLOT_FULL") {
                return res.status(409).json({
                    success: false,
                    code: errInfo.code,
                    message: errInfo.message,
                    suggestedAlternatives: errInfo.suggestedAlternatives || []
                });
            }
            return fail(res, errInfo.status, errInfo.code, errInfo.message);
        }

        await audit("service_booking_created", req.user._id, {
            targetId: created._id,
            targetType: "service_request",
            summary: `Customer booked ${created.bookingReference} (${created.packageSnapshot.name})`
        });

        void send("bookingConfirmation", req.user.email, {
            name: req.user.name,
            bookingReference: created.bookingReference,
            packageName: created.packageSnapshot.name,
            actionUrl: "/customer/my-bookings"
        });

        if (offerResult?.offered && offerResult.candidate?.user) {
            void send("assignmentNotification", offerResult.candidate.user.email, {
                name: offerResult.candidate.user.name,
                role: ROLES.INSPECTOR,
                bookingReference: created.bookingReference,
                actionUrl: "/inspector/incoming-requests"
            });
        }

        const [hydrated] = await hydrateBookings([created], config.secret);
        return res.status(201).json({
            booking: hydrated,
            message: offerResult?.offered
                ? "Booking submitted! We've sent your request to the nearest available inspector."
                : "Booking created, but no available inspectors are currently nearby. You can retry assignment shortly."
        });
    },

    approveQuotation: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Booking not found.");

        const booking = await ServiceRequest.findOne({ _id: id, customerId: req.user._id });
        if (!booking) return fail(res, 404, "NOT_FOUND", "Booking not found.");
        if (booking.status !== BOOKING_STATUS.AWAITING_CUSTOMER_APPROVAL) {
            return fail(res, 409, "APPROVAL_NOT_ALLOWED", "This booking is not awaiting your quotation approval.");
        }

        booking.quotationDecision = { decision: "approved", decidedAt: new Date(), reason: "" };
        let offerResult = null;
        if (booking.preferredTechnicianId) {
            offerResult = await offerToSpecificTechnician({
                serviceRequest: booking,
                technicianUserId: booking.preferredTechnicianId,
                selectionSource: booking.technicianSelectionSource || "inspector"
            });
        }
        if (!offerResult?.offered) {
            booking.technicianSelectionSource = "auto";
            offerResult = await offerToNextTechnician({ serviceRequest: booking });
        }
        await booking.save();

        await audit("quotation_approved", req.user._id, {
            actorId: req.user._id,
            targetId: booking._id,
            targetType: "service_request",
            summary: `Customer approved inspection quotation for ${booking.bookingReference}`
        });

        if (offerResult?.offered && offerResult.candidate?.user) {
            void send("assignmentNotification", offerResult.candidate.user.email, {
                name: offerResult.candidate.user.name,
                role: ROLES.TECHNICIAN,
                bookingReference: booking.bookingReference,
                actionUrl: "/technician/incoming-requests"
            });
        }

        const [hydrated] = await hydrateBookings([booking.toObject()], config.secret);
        return res.json({
            booking: hydrated,
            message: offerResult?.offered
                ? (booking.preferredTechnicianId && offerResult.candidate?.user?._id && String(offerResult.candidate.user._id) === String(booking.preferredTechnicianId)
                    ? `Quotation approved! Your job has been sent to the selected technician (${offerResult.candidate.user.name}).`
                    : "Quotation approved! We have dispatched your job to the nearest available technician.")
                : "Quotation approved! No technician is currently available nearby; you can retry technician search shortly."
        });
    },

    rejectQuotation: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Booking not found.");

        const booking = await ServiceRequest.findOne({ _id: id, customerId: req.user._id });
        if (!booking) return fail(res, 404, "NOT_FOUND", "Booking not found.");
        if (booking.status !== BOOKING_STATUS.AWAITING_CUSTOMER_APPROVAL) {
            return fail(res, 409, "REJECTION_NOT_ALLOWED", "This booking is not awaiting your quotation decision.");
        }

        booking.quotationDecision = { decision: "rejected", decidedAt: new Date(), reason: req.input.reason };
        booking.status = BOOKING_STATUS.QUOTATION_REJECTED;
        await booking.save();

        await audit("quotation_rejected", req.user._id, {
            actorId: req.user._id,
            targetId: booking._id,
            targetType: "service_request",
            summary: `Customer declined inspection quotation for ${booking.bookingReference}`
        });

        const [hydrated] = await hydrateBookings([booking.toObject()], config.secret);
        return res.json({ booking: hydrated, message: "Quotation declined. No technician was dispatched." });
    },

    retryAssignment: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Booking not found.");

        const booking = await ServiceRequest.findOne({ _id: id, customerId: req.user._id }).select("+inspectionOtpEnc +serviceOtpEnc");
        if (!booking) return fail(res, 404, "NOT_FOUND", "Booking not found.");

        let targetRole;
        let offerResult;
        if (booking.status === BOOKING_STATUS.NO_INSPECTOR_AVAILABLE) {
            targetRole = ROLES.INSPECTOR;
            booking.triedInspectorIds = [];
            offerResult = await offerToNextInspector({ serviceRequest: booking });
        } else if ([BOOKING_STATUS.NO_TECHNICIAN_AVAILABLE, BOOKING_STATUS.INSPECTION_COMPLETED].includes(booking.status)) {
            targetRole = ROLES.TECHNICIAN;
            booking.triedTechnicianIds = [];
            offerResult = await offerToNextTechnician({ serviceRequest: booking });
        } else {
            return fail(res, 409, "ASSIGNMENT_NOT_NEEDED", "This booking already has an active assignment or is closed.");
        }

        await booking.save();

        if (offerResult.offered && offerResult.candidate?.user) {
            void send("assignmentNotification", offerResult.candidate.user.email, {
                name: offerResult.candidate.user.name,
                role: targetRole,
                bookingReference: booking.bookingReference,
                actionUrl: `/${targetRole}/incoming-requests`
            });
        }

        const [hydrated] = await hydrateBookings([booking.toObject()], config.secret);
        return res.json({
            booking: hydrated,
            message: offerResult.offered
                ? `Sent request to the nearest available ${targetRole}.`
                : `Still no available ${targetRole}s found nearby.`
        });
    },

    cancel: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Booking not found.");

        const cancelled = await mongoose.connection.transaction(async (session) => {
            const booking = await ServiceRequest.findOne({ _id: id, customerId: req.user._id }).session(session);
            if (!booking || [BOOKING_STATUS.CANCELLED, BOOKING_STATUS.COMPLETED, BOOKING_STATUS.QUOTATION_REJECTED].includes(booking.status)) {
                return null;
            }

            const prevInspectorId = booking.assignedInspectorId;
            const prevTechId = booking.assignedTechnicianId;
            booking.status = BOOKING_STATUS.CANCELLED;
            booking.cancelledAt = new Date();
            booking.cancellationReason = req.input.reason;
            booking.inspectionOtpHash = undefined;
            booking.inspectionOtpEnc = undefined;
            booking.serviceOtpHash = undefined;
            booking.serviceOtpEnc = undefined;
            await booking.save({ session });

            await AssignmentRequest.updateMany(
                {
                    serviceRequestId: booking._id,
                    status: condition("$in", [ASSIGNMENT_STATUS.PENDING, ASSIGNMENT_STATUS.ACCEPTED])
                },
                { $set: { status: ASSIGNMENT_STATUS.CANCELLED, respondedAt: new Date() } },
                { session }
            );

            const staffToFree = [prevInspectorId, prevTechId].filter(Boolean);
            if (staffToFree.length) {
                await StaffProfile.updateMany(
                    { userId: condition("$in", staffToFree), availabilityStatus: "busy" },
                    { $set: { availabilityStatus: "available" } },
                    { session }
                );
            }
            return booking.toObject();
        });

        if (!cancelled) return fail(res, 404, "NOT_FOUND", "Booking not found or cannot be cancelled.");
        const [hydrated] = await hydrateBookings([cancelled], config.secret);
        return res.json({ booking: hydrated, message: "Booking cancelled." });
    },

    listInvoices: async (req, res) => {
        const invoices = await Invoice.find({ customerId: req.user._id }).sort({ issuedAt: -1 }).lean();
        const enriched = await enrichInvoices(invoices);
        return res.json({ items: enriched.map(serializeInvoiceSummary) });
    },

    invoice: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Invoice not found.");
        const invoice = await Invoice.findOne({ _id: id, customerId: req.user._id }).lean();
        if (!invoice) return fail(res, 404, "NOT_FOUND", "Invoice not found.");
        const [enriched] = await enrichInvoices([invoice]);
        return res.json({ invoice: serializeInvoiceSummary(enriched) });
    },

    downloadInvoicePdf: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Invoice not found.");
        const invoice = await Invoice.findOne({ _id: id, customerId: req.user._id }).lean();
        if (!invoice) return fail(res, 404, "NOT_FOUND", "Invoice not found.");
        return sendInvoicePdfResponse(res, invoice, config.uploadsDir);
    },

    summary: async (req, res) => {
        const customerId = req.user._id;
        const [vehicles, bookings, reports, quotations, invoices, addresses] = await Promise.all([
            CustomerVehicle.countDocuments({ userId: customerId }),
            ServiceRequest.countDocuments({ customerId }),
            ServiceRequest.countDocuments({ customerId, inspectionCompletedAt: condition("$ne", null) }),
            ServiceRequest.countDocuments({
                customerId,
                $or: [
                    { status: BOOKING_STATUS.AWAITING_CUSTOMER_APPROVAL },
                    { "quotationDecision.decision": condition("$in", ["approved", "rejected"]) }
                ]
            }),
            Invoice.countDocuments({ customerId }),
            CustomerAddress.countDocuments({ userId: customerId })
        ]);
        return res.json({
            counts: {
                vehicles,
                bookings,
                reports,
                quotations,
                payments: invoices,
                invoices,
                addresses
            }
        });
    }
});
