import { randomInt } from "node:crypto";
import mongoose from "mongoose";
import User from "../models/User.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { CustomerVehicle } from "../models/CustomerVehicle.js";
import { VehicleMake } from "../models/VehicleMake.js";
import { VehicleModel } from "../models/VehicleModel.js";
import { nextSequenceCode } from "../models/Counter.js";
import { Invoice } from "../models/Invoice.js";
import { ASSIGNMENT_STATUS, AssignmentRequest } from "../models/AssignmentRequest.js";
import { BOOKING_STATUS, ServiceRequest } from "../models/ServiceRequest.js";
import { ROLES, STAFF_ROLES } from "../middleware/role.js";
import { advanceExpiredOffers, offerToNextStaff } from "../services/assignmentEngine.js";
import { buildInvoicePdfBuffer, enrichInvoices, sendInvoicePdfResponse, serializeInvoiceSummary } from "../services/invoicePdf.js";
import { audit, condition, equal, fail, sign } from "../utills/auth.js";
import { encryptSecret } from "../utills/mfa.js";

const generateOtp = () => String(randomInt(1_000_000)).padStart(6, "0");

const hydrateOffers = async (offers) => {
    const bookingIds = offers.map((o) => o.serviceRequestId);
    const [bookings, rawInvoices] = await Promise.all([
        bookingIds.length ? ServiceRequest.find({ _id: condition("$in", bookingIds) }).lean() : [],
        bookingIds.length ? Invoice.find({ serviceRequestId: condition("$in", bookingIds) }).lean() : []
    ]);
    const invoices = await enrichInvoices(rawInvoices);
    const bookingMap = new Map(bookings.map((b) => [String(b._id), b]));
    const invoiceMap = new Map(invoices.map((inv) => [String(inv.serviceRequestId), inv]));

    const customerIds = [...new Set(bookings.map((b) => String(b.customerId)))];
    const customers = customerIds.length
        ? await User.find({ _id: condition("$in", customerIds) }).select("name phone").lean()
        : [];
    const customerMap = new Map(customers.map((c) => [String(c._id), c]));

    return offers.map((o) => {
        const b = bookingMap.get(String(o.serviceRequestId));
        const c = b ? customerMap.get(String(b.customerId)) : null;
        const inv = b ? invoiceMap.get(String(b._id)) : null;
        const unlocked = [ASSIGNMENT_STATUS.ACCEPTED, ASSIGNMENT_STATUS.COMPLETED].includes(o.status);
        return {
            id: String(o._id),
            role: o.role || ROLES.INSPECTOR,
            status: o.status,
            distanceKm: o.distanceKm ?? null,
            expiresAt: o.expiresAt,
            respondedAt: o.respondedAt ?? null,
            createdAt: o.createdAt,
            booking: b ? {
                id: String(b._id),
                bookingReference: b.bookingReference,
                status: b.status,
                vehicleSnapshot: b.vehicleSnapshot,
                packageSnapshot: b.packageSnapshot,
                location: b.location,
                scheduledDate: b.scheduledDate,
                timeSlot: b.timeSlot,
                customerNotes: b.customerNotes ?? "",
                inspectionReport: b.inspectionReport ?? null,
                quotationDecision: b.quotationDecision ?? null,
                serviceNotes: b.serviceNotes ?? "",
                completedAt: b.completedAt ?? null,
                invoice: unlocked ? serializeInvoiceSummary(inv) : null,
                customer: unlocked && c ? {
                    name: c.name,
                    phone: c.phone ?? ""
                } : { name: c?.name?.split(" ")[0] || "Customer" }
            } : null
        };
    });
};

export const staffAssignmentHandlers = ({ config, send, role }) => {
    if (!STAFF_ROLES.includes(role)) throw new Error("Invalid staff role");
    const isInspector = role === ROLES.INSPECTOR;
    const offeredStatus = isInspector ? BOOKING_STATUS.INSPECTOR_OFFERED : BOOKING_STATUS.TECHNICIAN_OFFERED;
    const assignedStatus = isInspector ? BOOKING_STATUS.INSPECTOR_ASSIGNED : BOOKING_STATUS.TECHNICIAN_ASSIGNED;
    const roleLabel = isInspector ? "Inspector" : "Technician";

    return {
        getAvailability: async (req, res) => {
            const profile = await StaffProfile.findOne({ userId: req.user._id, role }).lean();
            if (!profile) return fail(res, 404, "PROFILE_NOT_FOUND", `${roleLabel} profile not found.`);

            return res.json({
                availability: {
                    employeeId: profile.employeeId,
                    availabilityStatus: profile.availabilityStatus,
                    employmentStatus: profile.employmentStatus,
                    lastKnownLocation: profile.lastKnownLocation ?? null,
                    serviceAreas: profile.serviceAreas ?? [],
                    supportedVehicleCategories: profile.supportedVehicleCategories ?? [],
                    workSchedule: profile.workSchedule ?? {}
                }
            });
        },

        updateAvailability: async (req, res) => {
            const input = req.input;
            const update = { availabilityStatus: input.availabilityStatus };
            if (input.lastKnownLocation) {
                update.lastKnownLocation = {
                    label: input.lastKnownLocation.label || "Current location",
                    lat: input.lastKnownLocation.lat,
                    lng: input.lastKnownLocation.lng,
                    updatedAt: new Date()
                };
            }

            const profile = await StaffProfile.findOneAndUpdate(
                { userId: req.user._id, role },
                { $set: update },
                { returnDocument: "after", runValidators: true }
            ).lean();
            if (!profile) return fail(res, 404, "PROFILE_NOT_FOUND", `${roleLabel} profile not found.`);

            return res.json({
                availability: {
                    employeeId: profile.employeeId,
                    availabilityStatus: profile.availabilityStatus,
                    lastKnownLocation: profile.lastKnownLocation ?? null
                },
                message: "Availability and location updated."
            });
        },

        listAssignments: async (req, res) => {
            await advanceExpiredOffers({ inspectorId: req.user._id, role });
            const offers = await AssignmentRequest.find({
                inspectorId: req.user._id,
                role: isInspector ? condition("$in", [ROLES.INSPECTOR, null]) : ROLES.TECHNICIAN
            }).sort({ createdAt: -1 }).limit(50).lean();

            const hydrated = await hydrateOffers(offers);
            const assigned = hydrated
                .filter((item) => item.status === ASSIGNMENT_STATUS.ACCEPTED)
                .sort((a, b) => new Date(a.respondedAt || a.createdAt) - new Date(b.respondedAt || b.createdAt));
            return res.json({
                incoming: hydrated.filter((item) => item.status === ASSIGNMENT_STATUS.PENDING),
                assigned,
                history: hydrated.filter((item) => ![ASSIGNMENT_STATUS.PENDING, ASSIGNMENT_STATUS.ACCEPTED].includes(item.status))
            });
        },

        accept: async (req, res) => {
            const { id } = req.params;
            if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Assignment request not found.");

            const now = new Date();
            const otp = generateOtp();
            const otpEnc = encryptSecret(config.secret, otp);

            const accepted = await mongoose.connection.transaction(async (session) => {
                const offer = await AssignmentRequest.findOneAndUpdate({
                    _id: id,
                    inspectorId: req.user._id,
                    status: ASSIGNMENT_STATUS.PENDING,
                    expiresAt: condition("$gt", now)
                }, {
                    $set: { status: ASSIGNMENT_STATUS.ACCEPTED, respondedAt: now }
                }, { returnDocument: "after", session }).lean();

                if (!offer) return null;
                const otpScope = isInspector ? "inspection-otp" : "service-otp";
                const otpHash = sign(config.secret, otpScope, String(offer.serviceRequestId), otp);

                const setFields = isInspector
                    ? {
                        status: assignedStatus,
                        assignedInspectorId: req.user._id,
                        assignedInspectorDistanceKm: offer.distanceKm ?? null,
                        inspectorAssignedAt: now,
                        inspectionOtpHash: otpHash,
                        inspectionOtpEnc: otpEnc,
                        inspectionOtpAttempts: 5
                    }
                    : {
                        status: assignedStatus,
                        assignedTechnicianId: req.user._id,
                        assignedTechnicianDistanceKm: offer.distanceKm ?? null,
                        technicianAssignedAt: now,
                        serviceOtpHash: otpHash,
                        serviceOtpEnc: otpEnc,
                        serviceOtpAttempts: 5
                    };

                const booking = await ServiceRequest.findOneAndUpdate({
                    _id: offer.serviceRequestId,
                    status: offeredStatus
                }, { $set: setFields }, { returnDocument: "after", session }).lean();

                if (!booking) return null;

                await StaffProfile.updateOne(
                    { userId: req.user._id, role },
                    { $set: { availabilityStatus: "busy", hasBusinessRecords: true } },
                    { session }
                );

                return { offer, booking };
            });

            if (!accepted) {
                return fail(res, 409, "OFFER_UNAVAILABLE", "This assignment request has expired or is no longer available.");
            }

            await audit(`${role}_assignment_accepted`, req.user._id, {
                actorId: req.user._id,
                targetId: accepted.booking._id,
                targetType: "service_request",
                summary: `${roleLabel} accepted booking ${accepted.booking.bookingReference}`
            });

            return res.json({
                bookingReference: accepted.booking.bookingReference,
                message: isInspector
                    ? "Inspection accepted! Ask the customer for their 6-digit verification OTP when submitting your report."
                    : "Service job accepted! Ask the customer for their 6-digit completion OTP after finishing the service."
            });
        },

        reject: async (req, res) => {
            const { id } = req.params;
            if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Assignment request not found.");

            const now = new Date();
            let nextOffer;
            let bookingRef = "";

            const handled = await mongoose.connection.transaction(async (session) => {
                const offer = await AssignmentRequest.findOneAndUpdate({
                    _id: id,
                    inspectorId: req.user._id,
                    status: ASSIGNMENT_STATUS.PENDING
                }, {
                    $set: {
                        status: ASSIGNMENT_STATUS.REJECTED,
                        respondedAt: now,
                        rejectionReason: req.input.reason
                    }
                }, { returnDocument: "after", session }).lean();

                if (!offer) return false;

                const booking = await ServiceRequest.findOne({
                    _id: offer.serviceRequestId,
                    status: offeredStatus
                }).session(session);
                if (!booking) return true;

                bookingRef = booking.bookingReference;
                nextOffer = await offerToNextStaff({ serviceRequest: booking, role, session });
                await booking.save({ session });
                return true;
            });

            if (!handled) {
                return fail(res, 409, "OFFER_UNAVAILABLE", "This assignment request is no longer pending.");
            }

            await audit(`${role}_assignment_rejected`, req.user._id, {
                actorId: req.user._id,
                targetType: "service_request",
                summary: `${roleLabel} declined booking ${bookingRef}`
            });

            if (nextOffer?.offered && nextOffer.candidate?.user) {
                void send("assignmentNotification", nextOffer.candidate.user.email, {
                    name: nextOffer.candidate.user.name,
                    role,
                    bookingReference: bookingRef,
                    actionUrl: `/${role}/incoming-requests`
                });
            }

            return res.json({ message: `Assignment declined. The system is routing to the next nearby ${role}.` });
        },

        submitReport: async (req, res) => {
            if (!isInspector) return fail(res, 403, "FORBIDDEN", "Only inspectors can submit inspection reports.");
            const { id } = req.params;
            if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Assignment not found.");

            const input = req.input;
            const offer = await AssignmentRequest.findOne({
                _id: id,
                inspectorId: req.user._id,
                status: ASSIGNMENT_STATUS.ACCEPTED
            }).lean();
            if (!offer) return fail(res, 404, "ASSIGNMENT_NOT_FOUND", "Active inspection assignment not found.");

            const booking = await ServiceRequest.findOne({
                _id: offer.serviceRequestId,
                assignedInspectorId: req.user._id,
                status: BOOKING_STATUS.INSPECTOR_ASSIGNED
            }).select("+inspectionOtpHash +inspectionOtpAttempts");

            if (!booking || !booking.inspectionOtpHash) {
                return fail(res, 409, "REPORT_NOT_ALLOWED", "This booking is not awaiting an inspection report.");
            }
            if ((booking.inspectionOtpAttempts ?? 0) <= 0) {
                return fail(res, 429, "OTP_ATTEMPTS_EXHAUSTED", "Too many invalid OTP attempts. Ask customer to refresh or contact support.");
            }

            const expectedHash = sign(config.secret, "inspection-otp", String(booking._id), input.otp);
            if (!equal(expectedHash, booking.inspectionOtpHash)) {
                await ServiceRequest.updateOne(
                    { _id: booking._id, inspectionOtpAttempts: condition("$gt", 0) },
                    { $inc: { inspectionOtpAttempts: -1 } }
                );
                return fail(res, 400, "INVALID_OTP", "Customer verification OTP does not match. Ask the customer for their 6-digit code.");
            }

            const parts = input.requiresParts ? input.requiredParts : [];
            const partsTotal = parts.reduce((sum, p) => sum + (p.quantity * p.estimatedUnitCost), 0);
            const estimatedTotalCost = Number((input.estimatedLaborCost + partsTotal).toFixed(2));
            const now = new Date();

            await mongoose.connection.transaction(async (session) => {
                booking.inspectionReport = {
                    findings: input.findings,
                    recommendedServices: input.recommendedServices,
                    requiresParts: Boolean(input.requiresParts && parts.length > 0),
                    requiredParts: parts,
                    estimatedLaborCost: input.estimatedLaborCost,
                    estimatedTotalCost,
                    submittedBy: req.user._id,
                    submittedAt: now
                };
                booking.quotationDecision = { decision: "pending", decidedAt: null, reason: "" };
                booking.inspectionCompletedAt = now;
                booking.inspectionOtpHash = undefined;
                booking.inspectionOtpEnc = undefined;
                booking.status = BOOKING_STATUS.AWAITING_CUSTOMER_APPROVAL;
                await booking.save({ session });

                await AssignmentRequest.updateOne(
                    { _id: offer._id, status: ASSIGNMENT_STATUS.ACCEPTED },
                    { $set: { status: ASSIGNMENT_STATUS.COMPLETED, respondedAt: now } },
                    { session }
                );

                const remainingAccepted = await AssignmentRequest.countDocuments({
                    inspectorId: req.user._id,
                    role: ROLES.INSPECTOR,
                    status: ASSIGNMENT_STATUS.ACCEPTED
                }).session(session);

                await StaffProfile.updateOne(
                    { userId: req.user._id, role: ROLES.INSPECTOR },
                    { $set: { availabilityStatus: remainingAccepted > 0 ? "busy" : "available" } },
                    { session }
                );
            });

            await audit("inspection_report_submitted", req.user._id, {
                actorId: req.user._id,
                targetId: booking._id,
                targetType: "service_request",
                summary: `Inspector submitted verified report for ${booking.bookingReference} (awaiting customer approval)`
            });

            const customer = await User.findById(booking.customerId).select("name email").lean();
            if (customer) {
                void send("quotationApprovalRequest", customer.email, {
                    name: customer.name,
                    bookingReference: booking.bookingReference,
                    actionUrl: "/customer/my-bookings"
                });
            }

            return res.json({
                message: "Inspection report verified and sent to the customer for approval before technician dispatch.",
                awaitingCustomerApproval: true
            });
        },

        completeService: async (req, res) => {
            if (isInspector) return fail(res, 403, "FORBIDDEN", "Only technicians can complete service jobs.");
            const { id } = req.params;
            if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Assignment not found.");

            const input = req.input;
            const offer = await AssignmentRequest.findOne({
                _id: id,
                inspectorId: req.user._id,
                role: ROLES.TECHNICIAN,
                status: ASSIGNMENT_STATUS.ACCEPTED
            }).lean();
            if (!offer) return fail(res, 404, "ASSIGNMENT_NOT_FOUND", "Active service assignment not found.");

            const booking = await ServiceRequest.findOne({
                _id: offer.serviceRequestId,
                assignedTechnicianId: req.user._id,
                status: BOOKING_STATUS.TECHNICIAN_ASSIGNED
            }).select("+serviceOtpHash +serviceOtpAttempts");

            if (!booking || !booking.serviceOtpHash) {
                return fail(res, 409, "COMPLETION_NOT_ALLOWED", "This service job is not ready for OTP completion.");
            }
            if ((booking.serviceOtpAttempts ?? 0) <= 0) {
                return fail(res, 429, "OTP_ATTEMPTS_EXHAUSTED", "Too many invalid OTP attempts.");
            }

            const expectedHash = sign(config.secret, "service-otp", String(booking._id), input.otp);
            if (!equal(expectedHash, booking.serviceOtpHash)) {
                await ServiceRequest.updateOne(
                    { _id: booking._id, serviceOtpAttempts: condition("$gt", 0) },
                    { $inc: { serviceOtpAttempts: -1 } }
                );
                return fail(res, 400, "INVALID_OTP", "Customer completion OTP does not match. Ask the customer for their 6-digit code.");
            }

            const [customer, vehicleDoc, inspectorUser, inspectorProfile, techProfile] = await Promise.all([
                User.findById(booking.customerId).select("name email phone").lean(),
                booking.vehicleId ? CustomerVehicle.findById(booking.vehicleId).lean() : null,
                booking.assignedInspectorId ? User.findById(booking.assignedInspectorId).select("name phone").lean() : null,
                booking.assignedInspectorId ? StaffProfile.findOne({ userId: booking.assignedInspectorId, role: ROLES.INSPECTOR }).select("employeeId").lean() : null,
                StaffProfile.findOne({ userId: req.user._id, role: ROLES.TECHNICIAN }).select("employeeId").lean()
            ]);
            if (!customer) return fail(res, 404, "NOT_FOUND", "Customer account not found.");

            const [modelDoc, makeDoc] = await Promise.all([
                vehicleDoc?.modelId ? VehicleModel.findById(vehicleDoc.modelId).select("imageUrl").lean() : null,
                vehicleDoc?.makeId ? VehicleMake.findById(vehicleDoc.makeId).select("logoUrl").lean() : null
            ]);

            const vSnap = booking.vehicleSnapshot || {};
            const fullVehicleSnapshot = {
                makeName: vSnap.makeName || vehicleDoc?.makeName || "",
                modelName: vSnap.modelName || vehicleDoc?.modelName || "",
                vehicleCategory: vSnap.vehicleCategory || vehicleDoc?.vehicleCategory || "sedan",
                fuelType: vSnap.fuelType || vehicleDoc?.fuelType || "petrol",
                registrationNumber: vSnap.registrationNumber || vehicleDoc?.registrationNumber || "",
                year: vSnap.year ?? vehicleDoc?.year ?? null,
                color: vSnap.color || vehicleDoc?.color || "",
                nickname: vSnap.nickname || vehicleDoc?.nickname || "",
                ownershipType: vSnap.ownershipType || vehicleDoc?.ownershipType || "own",
                imageUrl: vSnap.imageUrl || modelDoc?.imageUrl || "",
                makeLogoUrl: vSnap.makeLogoUrl || makeDoc?.logoUrl || ""
            };

            const now = new Date();
            const packageAmount = Number(booking.packageSnapshot.basePrice || 0);
            const laborAmount = Number(booking.inspectionReport?.estimatedLaborCost || 0);
            const partsLineItems = (booking.inspectionReport?.requiredParts || []).map((part) => ({
                name: part.name,
                quantity: part.quantity,
                unitCost: part.estimatedUnitCost,
                total: Number((part.quantity * part.estimatedUnitCost).toFixed(2))
            }));
            const partsAmount = Number(partsLineItems.reduce((sum, p) => sum + p.total, 0).toFixed(2));
            const totalAmount = Number((packageAmount + laborAmount + partsAmount).toFixed(2));

            let invoice;
            await mongoose.connection.transaction(async (session) => {
                booking.status = BOOKING_STATUS.COMPLETED;
                booking.completedAt = now;
                booking.serviceNotes = input.serviceNotes;
                booking.serviceOtpHash = undefined;
                booking.serviceOtpEnc = undefined;
                await booking.save({ session });

                await AssignmentRequest.updateOne(
                    { _id: offer._id, status: ASSIGNMENT_STATUS.ACCEPTED },
                    { $set: { status: ASSIGNMENT_STATUS.COMPLETED, respondedAt: now } },
                    { session }
                );

                const remainingAccepted = await AssignmentRequest.countDocuments({
                    inspectorId: req.user._id,
                    role: ROLES.TECHNICIAN,
                    status: ASSIGNMENT_STATUS.ACCEPTED
                }).session(session);

                await StaffProfile.updateOne(
                    { userId: req.user._id, role: ROLES.TECHNICIAN },
                    { $set: { availabilityStatus: remainingAccepted > 0 ? "busy" : "available" } },
                    { session }
                );

                const invoiceNumber = await nextSequenceCode("invoice", "CC-INV", 5, session);
                const [createdInvoice] = await Invoice.create([{
                    invoiceNumber,
                    serviceRequestId: booking._id,
                    bookingReference: booking.bookingReference,
                    customerId: booking.customerId,
                    inspectorId: booking.assignedInspectorId,
                    technicianId: req.user._id,
                    customerSnapshot: {
                        name: customer.name,
                        email: customer.email,
                        phone: customer.phone ?? "",
                        address: booking.location.formattedAddress
                    },
                    vehicleSnapshot: fullVehicleSnapshot,
                    inspectorSnapshot: {
                        name: inspectorUser?.name ?? "",
                        employeeId: inspectorProfile?.employeeId ?? "",
                        phone: inspectorUser?.phone ?? ""
                    },
                    technicianSnapshot: {
                        name: req.user.name,
                        employeeId: techProfile?.employeeId ?? "",
                        phone: req.user.phone ?? ""
                    },
                    packageLineItem: {
                        code: booking.packageSnapshot.code,
                        name: booking.packageSnapshot.name,
                        amount: packageAmount
                    },
                    partsLineItems,
                    packageAmount,
                    laborAmount,
                    partsAmount,
                    totalAmount,
                    currency: booking.packageSnapshot.currency ?? "INR",
                    serviceNotes: input.serviceNotes,
                    issuedAt: now,
                    status: "issued",
                    emailDeliveryStatus: "pending"
                }], { session });
                invoice = createdInvoice.toObject();
            });

            await audit("service_completed", req.user._id, {
                actorId: req.user._id,
                targetId: booking._id,
                targetType: "service_request",
                summary: `Technician completed ${booking.bookingReference} and generated invoice ${invoice.invoiceNumber}`
            });

            const [enrichedInvoice] = await enrichInvoices([invoice]);
            const finalInvoice = enrichedInvoice || invoice;

            const pdfBuffer = await buildInvoicePdfBuffer(finalInvoice, config.uploadsDir);
            const delivered = await send(
                "invoiceDelivery",
                customer.email,
                {
                    name: customer.name,
                    bookingReference: booking.bookingReference,
                    invoiceNumber: finalInvoice.invoiceNumber
                },
                [{ name: `${finalInvoice.invoiceNumber}.pdf`, content: pdfBuffer }]
            );
            const emailStatus = delivered ? "sent" : "unconfirmed";
            await Invoice.updateOne({ _id: finalInvoice._id }, { $set: { emailDeliveryStatus: emailStatus } });
            finalInvoice.emailDeliveryStatus = emailStatus;

            return res.json({
                message: `Service completed and PDF invoice ${finalInvoice.invoiceNumber} emailed to the customer.`,
                invoice: serializeInvoiceSummary(finalInvoice)
            });
        },

        downloadInvoicePdf: async (req, res) => {
            if (isInspector) return fail(res, 403, "FORBIDDEN", "Access denied.");
            const { id } = req.params;
            if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Invoice not found.");

            const invoice = await Invoice.findOne({ _id: id, technicianId: req.user._id }).lean();
            if (!invoice) return fail(res, 404, "NOT_FOUND", "Invoice not found.");

            return sendInvoicePdfResponse(res, invoice, config.uploadsDir);
        }
    };
};
