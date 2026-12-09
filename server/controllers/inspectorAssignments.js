import mongoose from "mongoose";
import User from "../models/User.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { ASSIGNMENT_STATUS, AssignmentRequest } from "../models/AssignmentRequest.js";
import { BOOKING_STATUS, ServiceRequest } from "../models/ServiceRequest.js";
import { ROLES } from "../middleware/role.js";
import { advanceExpiredOffers, offerToNextInspector } from "../services/assignmentEngine.js";
import { audit, condition, fail } from "../utills/auth.js";

const hydrateOffers = async (offers) => {
    const bookingIds = offers.map((o) => o.serviceRequestId);
    const bookings = bookingIds.length
        ? await ServiceRequest.find({ _id: condition("$in", bookingIds) }).lean()
        : [];
    const bookingMap = new Map(bookings.map((b) => [String(b._id), b]));

    const customerIds = [...new Set(bookings.map((b) => String(b.customerId)))];
    const customers = customerIds.length
        ? await User.find({ _id: condition("$in", customerIds) }).select("name phone").lean()
        : [];
    const customerMap = new Map(customers.map((c) => [String(c._id), c]));

    return offers.map((o) => {
        const b = bookingMap.get(String(o.serviceRequestId));
        const c = b ? customerMap.get(String(b.customerId)) : null;
        return {
            id: String(o._id),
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
                customer: o.status === ASSIGNMENT_STATUS.ACCEPTED && c ? {
                    name: c.name,
                    phone: c.phone ?? ""
                } : { name: c?.name?.split(" ")[0] || "Customer" }
            } : null
        };
    });
};

export const inspectorAssignmentHandlers = ({ send }) => ({
    getAvailability: async (req, res) => {
        const profile = await StaffProfile.findOne({ userId: req.user._id, role: ROLES.INSPECTOR }).lean();
        if (!profile) return fail(res, 404, "PROFILE_NOT_FOUND", "Inspector profile not found.");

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
            { userId: req.user._id, role: ROLES.INSPECTOR },
            { $set: update },
            { returnDocument: "after", runValidators: true }
        ).lean();
        if (!profile) return fail(res, 404, "PROFILE_NOT_FOUND", "Inspector profile not found.");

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
        await advanceExpiredOffers({ inspectorId: req.user._id });
        const offers = await AssignmentRequest.find({ inspectorId: req.user._id })
            .sort({ createdAt: -1 })
            .limit(50)
            .lean();
        const hydrated = await hydrateOffers(offers);
        return res.json({
            incoming: hydrated.filter((item) => item.status === ASSIGNMENT_STATUS.PENDING),
            assigned: hydrated.filter((item) => item.status === ASSIGNMENT_STATUS.ACCEPTED),
            history: hydrated.filter((item) => ![ASSIGNMENT_STATUS.PENDING, ASSIGNMENT_STATUS.ACCEPTED].includes(item.status))
        });
    },

    accept: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Assignment request not found.");

        const now = new Date();
        let acceptedBooking;
        try {
            acceptedBooking = await mongoose.connection.transaction(async (session) => {
                const offer = await AssignmentRequest.findOneAndUpdate({
                    _id: id,
                    inspectorId: req.user._id,
                    status: ASSIGNMENT_STATUS.PENDING,
                    expiresAt: condition("$gt", now)
                }, {
                    $set: { status: ASSIGNMENT_STATUS.ACCEPTED, respondedAt: now }
                }, { returnDocument: "after", session }).lean();

                if (!offer) return null;

                const booking = await ServiceRequest.findOneAndUpdate({
                    _id: offer.serviceRequestId,
                    status: BOOKING_STATUS.INSPECTOR_OFFERED
                }, {
                    $set: {
                        status: BOOKING_STATUS.INSPECTOR_ASSIGNED,
                        assignedInspectorId: req.user._id,
                        assignedInspectorDistanceKm: offer.distanceKm ?? null,
                        inspectorAssignedAt: now
                    }
                }, { returnDocument: "after", session }).lean();

                if (!booking) return null;

                await StaffProfile.updateOne(
                    { userId: req.user._id, role: ROLES.INSPECTOR },
                    { $set: { availabilityStatus: "busy", hasBusinessRecords: true } },
                    { session }
                );

                return { offer, booking };
            });
        } catch (err) {
            throw err;
        }

        if (!acceptedBooking) {
            return fail(res, 409, "OFFER_UNAVAILABLE", "This assignment request has expired or is no longer available.");
        }

        await audit("assignment_accepted", req.user._id, {
            actorId: req.user._id,
            targetId: acceptedBooking.booking._id,
            targetType: "service_request",
            summary: `Inspector accepted booking ${acceptedBooking.booking.bookingReference}`
        });

        return res.json({
            bookingReference: acceptedBooking.booking.bookingReference,
            message: "Inspection accepted! Customer contact and location details are now unlocked."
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
                status: BOOKING_STATUS.INSPECTOR_OFFERED
            }).session(session);
            if (!booking) return true;

            bookingRef = booking.bookingReference;
            nextOffer = await offerToNextInspector({ serviceRequest: booking, session });
            await booking.save({ session });
            return true;
        });

        if (!handled) {
            return fail(res, 409, "OFFER_UNAVAILABLE", "This assignment request is no longer pending.");
        }

        await audit("assignment_rejected", req.user._id, {
            actorId: req.user._id,
            targetType: "service_request",
            summary: `Inspector declined booking ${bookingRef}`
        });

        if (nextOffer?.offered && nextOffer.candidate?.user) {
            void send("assignmentNotification", nextOffer.candidate.user.email, {
                name: nextOffer.candidate.user.name,
                role: "inspector",
                bookingReference: bookingRef,
                actionUrl: "/inspector/incoming-requests"
            });
        }

        return res.json({ message: "Assignment declined. The system is routing to the next nearby inspector." });
    }
});
