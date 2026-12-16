import User from "../models/User.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { ASSIGNMENT_STATUS, AssignmentRequest } from "../models/AssignmentRequest.js";
import { BOOKING_STATUS, ServiceRequest } from "../models/ServiceRequest.js";
import { readServiceRadius } from "../models/ServiceSettings.js";
import { ACCOUNT_STATUS } from "../accountStatus.js";
import { ROLES } from "../middleware/role.js";
import { AVAILABILITY_STATUS, EMPLOYMENT_STATUS } from "../models/constants.js";
import { condition } from "../utills/auth.js";
import { haversineDistanceKm } from "../utills/geo.js";

export const OFFER_LIFETIME_MS = 15 * 60_000;

const stageForRole = (role) => role === ROLES.TECHNICIAN
    ? {
        triedField: "triedTechnicianIds",
        offeredStatus: BOOKING_STATUS.TECHNICIAN_OFFERED,
        unavailableStatus: BOOKING_STATUS.NO_TECHNICIAN_AVAILABLE
    }
    : {
        triedField: "triedInspectorIds",
        offeredStatus: BOOKING_STATUS.INSPECTOR_OFFERED,
        unavailableStatus: BOOKING_STATUS.NO_INSPECTOR_AVAILABLE
    };

export const findNearestEligibleStaff = async ({ serviceRequest, role = ROLES.INSPECTOR, excludeUserIds = [], session = null }) => {
    const userFilter = {
        role,
        status: ACCOUNT_STATUS.ACTIVE,
        isEmailVerified: true,
        ...(excludeUserIds.length ? { _id: condition("$nin", excludeUserIds) } : {})
    };

    const activeUsers = await User.find(userFilter).select("name email phone").session(session).lean();
    if (activeUsers.length === 0) return null;

    const userMap = new Map(activeUsers.map((u) => [String(u._id), u]));
    const profiles = await StaffProfile.find({
        userId: condition("$in", activeUsers.map((u) => u._id)),
        role,
        employmentStatus: EMPLOYMENT_STATUS.ACTIVE,
        availabilityStatus: AVAILABILITY_STATUS.AVAILABLE,
        supportedVehicleCategories: serviceRequest.vehicleSnapshot.vehicleCategory
    }).session(session).lean();

    if (profiles.length === 0) return null;

    const radius = await readServiceRadius(session);
    const scored = profiles.map((profile) => {
        const user = userMap.get(String(profile.userId));
        const distanceKm = haversineDistanceKm(
            serviceRequest.location.lat,
            serviceRequest.location.lng,
            profile.lastKnownLocation?.lat,
            profile.lastKnownLocation?.lng,
            { exact: radius !== null }
        );
        return { user, profile, distanceKm };
    }).filter(({ distanceKm }) => radius === null || (distanceKm !== null && distanceKm <= radius));

    scored.sort((a, b) => {
        const aHasLoc = a.distanceKm !== null;
        const bHasLoc = b.distanceKm !== null;
        if (aHasLoc && !bHasLoc) return -1;
        if (!aHasLoc && bHasLoc) return 1;
        if (aHasLoc && bHasLoc && a.distanceKm !== b.distanceKm) {
            return a.distanceKm - b.distanceKm;
        }
        return (b.profile.yearsOfExperience ?? 0) - (a.profile.yearsOfExperience ?? 0);
    });

    const nearest = scored[0];
    if (!nearest) return null;
    return {
        ...nearest,
        distanceKm: nearest.distanceKm === null ? null : Math.round(nearest.distanceKm * 10) / 10
    };
};

export const offerToNextStaff = async ({ serviceRequest, role = ROLES.INSPECTOR, session = null }) => {
    const { triedField, offeredStatus, unavailableStatus } = stageForRole(role);
    const candidate = await findNearestEligibleStaff({
        serviceRequest,
        role,
        excludeUserIds: serviceRequest[triedField] || [],
        session
    });

    if (!candidate) {
        serviceRequest.status = unavailableStatus;
        return { offered: false, candidate: null, assignment: null };
    }

    const [assignment] = await AssignmentRequest.create([{
        serviceRequestId: serviceRequest._id,
        inspectorId: candidate.user._id,
        role,
        status: ASSIGNMENT_STATUS.PENDING,
        distanceKm: candidate.distanceKm,
        expiresAt: new Date(Date.now() + OFFER_LIFETIME_MS)
    }], { session });

    serviceRequest[triedField] = [...(serviceRequest[triedField] || []), candidate.user._id];
    serviceRequest.status = offeredStatus;
    return { offered: true, candidate, assignment };
};

export const offerToNextInspector = ({ serviceRequest, session = null }) =>
    offerToNextStaff({ serviceRequest, role: ROLES.INSPECTOR, session });

export const offerToNextTechnician = ({ serviceRequest, session = null }) =>
    offerToNextStaff({ serviceRequest, role: ROLES.TECHNICIAN, session });

export const advanceExpiredOffers = async ({ customerId = null, inspectorId = null, role = null } = {}) => {
    const now = new Date();
    const customerOfferIds = customerId ? await ServiceRequest.distinct("_id", {
        customerId,
        status: condition("$in", [BOOKING_STATUS.INSPECTOR_OFFERED, BOOKING_STATUS.TECHNICIAN_OFFERED])
    }) : null;
    if (customerOfferIds?.length === 0) return;

    const filter = {
        status: ASSIGNMENT_STATUS.PENDING,
        expiresAt: condition("$lte", now),
        ...(customerOfferIds ? { serviceRequestId: condition("$in", customerOfferIds) } : {}),
        ...(inspectorId ? { inspectorId } : {}),
        ...(role ? { role } : {})
    };
    const expiredOffers = await AssignmentRequest.find(filter).limit(20).lean();
    if (expiredOffers.length === 0) return;

    for (const offer of expiredOffers) {
        const updatedOffer = await AssignmentRequest.findOneAndUpdate(
            { _id: offer._id, status: ASSIGNMENT_STATUS.PENDING, expiresAt: condition("$lte", now) },
            { $set: { status: ASSIGNMENT_STATUS.EXPIRED, respondedAt: now } },
            { returnDocument: "after" }
        ).lean();
        if (!updatedOffer) continue;

        const offerRole = updatedOffer.role || ROLES.INSPECTOR;
        const { offeredStatus } = stageForRole(offerRole);
        const booking = await ServiceRequest.findOne({
            _id: updatedOffer.serviceRequestId,
            status: offeredStatus,
            ...(customerId ? { customerId } : {})
        });
        if (!booking) continue;

        await offerToNextStaff({ serviceRequest: booking, role: offerRole });
        await booking.save();
    }
};
