import mongoose from "mongoose";
import { ROLES } from "../middleware/role.js";
import { ASSIGNMENT_STATUS, AssignmentRequest } from "../models/AssignmentRequest.js";
import { BOOKING_STATUS, ServiceRequest } from "../models/ServiceRequest.js";

const INSPECTION_DONE = [
    BOOKING_STATUS.AWAITING_CUSTOMER_APPROVAL,
    BOOKING_STATUS.QUOTATION_REJECTED,
    BOOKING_STATUS.INSPECTION_COMPLETED,
    BOOKING_STATUS.TECHNICIAN_OFFERED,
    BOOKING_STATUS.TECHNICIAN_ASSIGNED,
    BOOKING_STATUS.NO_TECHNICIAN_AVAILABLE,
    BOOKING_STATUS.COMPLETED
];

const flag = (condition) => ({ $cond: [condition, 1, 0] });

export async function getStaffPerformanceMap({ role, staffUserIds, startUtc, endUtc, startDate, endDate } = {}) {
    // Unlike find(), aggregate() does not cast string IDs to ObjectIds.
    const staff = staffUserIds?.length
        ? { $in: staffUserIds.map((id) => new mongoose.Types.ObjectId(id)) }
        : null;
    const utc = startUtc && endUtc ? { $gte: startUtc, $lte: endUtc } : null;
    const dates = startDate && endDate ? { $gte: startDate, $lte: endDate } : null;
    const pipeline = [
        { $match: {
            ...(role ? { role: role === ROLES.INSPECTOR ? { $in: [role, null] } : role } : {}),
            ...(staff && { inspectorId: staff }),
            ...(utc && { $or: [{ respondedAt: utc }, { createdAt: utc }] })
        } },
        { $project: {
            staff: "$inspectorId",
            booking: "$serviceRequestId",
            accepted: flag({ $in: ["$status", [ASSIGNMENT_STATUS.ACCEPTED, ASSIGNMENT_STATUS.COMPLETED]] }),
            completed: flag({ $eq: ["$status", ASSIGNMENT_STATUS.COMPLETED] }),
            rejected: flag({ $eq: ["$status", ASSIGNMENT_STATUS.REJECTED] }),
            pending: flag({ $eq: ["$status", ASSIGNMENT_STATUS.PENDING] })
        } }
    ];

    // Some older inspections have an assigned booking without an offer.
    if (role === ROLES.INSPECTOR) {
        pipeline.push({ $unionWith: {
            coll: ServiceRequest.collection.name,
            pipeline: [
                { $match: {
                    assignedInspectorId: staff ?? { $ne: null },
                    status: { $ne: BOOKING_STATUS.CANCELLED },
                    ...(utc && { $or: [
                        { inspectorAssignedAt: utc },
                        { createdAt: utc },
                        ...(dates ? [{ scheduledDate: dates }] : [])
                    ] })
                } },
                { $project: {
                    staff: "$assignedInspectorId",
                    booking: "$_id",
                    accepted: { $literal: 1 },
                    completed: flag({ $or: [
                        { $ne: [{ $ifNull: ["$inspectionCompletedAt", null] }, null] },
                        { $in: ["$status", INSPECTION_DONE] }
                    ] })
                } }
            ]
        } });
    }

    // Count each booking once per outcome, even if it was offered multiple times.
    const rows = await AssignmentRequest.aggregate([
        ...pipeline,
        { $group: {
            _id: { staff: "$staff", booking: "$booking" },
            accepted: { $max: "$accepted" },
            completed: { $max: "$completed" },
            rejected: { $max: "$rejected" },
            pending: { $max: "$pending" }
        } },
        { $group: {
            _id: "$_id.staff",
            acceptedCount: { $sum: "$accepted" },
            completedCount: { $sum: "$completed" },
            rejectedCount: { $sum: "$rejected" },
            pendingCount: { $sum: "$pending" }
        } }
    ]).allowDiskUse(true);
    return new Map(rows.map(({ _id, ...counts }) => [String(_id), counts]));
}
