import mongoose from "mongoose";
import User from "../models/User.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { ServiceRequest } from "../models/ServiceRequest.js";
import { Invoice } from "../models/Invoice.js";
import { CustomerVehicle } from "../models/CustomerVehicle.js";
import { VehicleModel } from "../models/VehicleModel.js";
import { VehicleMake } from "../models/VehicleMake.js";
import { ROLES } from "../middleware/role.js";
import { condition, fail } from "../utills/auth.js";
import { isBookingDate } from "../utills/bookingSchedule.js";
import { enrichInvoices, serializeInvoiceSummary } from "../services/invoicePdf.js";
import { buildAdminReportExcelBuffer } from "../services/reportExcel.js";
import { buildAdminReportPdfBuffer } from "../services/reportPdf.js";

const INDIA_CLOCK = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
});

const todayIndia = (now = new Date()) => INDIA_CLOCK.format(now);
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const addDaysIso = (dateStr, days) => {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

export const parseReportRange = (query = {}, now = new Date()) => {
    const periodRaw = String(query.period || "today").trim().toLowerCase();
    const period = ["today", "date", "week", "month", "all"].includes(periodRaw) ? periodRaw : "today";
    const today = todayIndia(now);
    const q = String(query.q || "").trim();

    if (period === "all") {
        return { period, label: "All Time", startDate: null, endDate: null, startUtc: null, endUtc: null, q };
    }

    if (period === "today" || period === "date") {
        const target = period === "date" && isBookingDate(String(query.date || "")) ? String(query.date) : today;
        return {
            period,
            date: target,
            label: period === "today" ? `Today (${target})` : `Date (${target})`,
            startDate: target,
            endDate: target,
            startUtc: new Date(`${target}T00:00:00.000+05:30`),
            endUtc: new Date(`${target}T23:59:59.999+05:30`),
            q
        };
    }

    if (period === "week") {
        const anchor = isBookingDate(String(query.date || "")) ? String(query.date) : today;
        const [y, m, d] = anchor.split("-").map(Number);
        const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
        const diffFromMonday = weekday === 0 ? -6 : 1 - weekday;
        const startDate = addDaysIso(anchor, diffFromMonday);
        const endDate = addDaysIso(startDate, 6);
        return {
            period,
            date: anchor,
            label: `Week (${startDate} to ${endDate})`,
            startDate,
            endDate,
            startUtc: new Date(`${startDate}T00:00:00.000+05:30`),
            endUtc: new Date(`${endDate}T23:59:59.999+05:30`),
            q
        };
    }

    // month
    const monthParam = String(query.month || "");
    const monthStr = /^\d{4}-\d{2}$/.test(monthParam)
        ? monthParam
        : (isBookingDate(String(query.date || "")) ? String(query.date).slice(0, 7) : today.slice(0, 7));
    const [yearNum, monthNum] = monthStr.split("-").map(Number);
    const lastDay = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();
    const startDate = `${monthStr}-01`;
    const endDate = `${monthStr}-${String(lastDay).padStart(2, "0")}`;
    return {
        period: "month",
        month: monthStr,
        label: `Month (${monthStr})`,
        startDate,
        endDate,
        startUtc: new Date(`${startDate}T00:00:00.000+05:30`),
        endUtc: new Date(`${endDate}T23:59:59.999+05:30`),
        q
    };
};

const serializeStaff = (user, profile, distanceKm, assignedAt) => {
    if (!user) return null;
    return {
        id: String(user._id),
        name: user.name,
        email: user.email,
        phone: user.phone ?? "",
        employeeId: profile?.employeeId ?? "",
        yearsOfExperience: profile?.yearsOfExperience ?? 0,
        skills: profile?.skills ?? [],
        serviceAreas: profile?.serviceAreas ?? [],
        availabilityStatus: profile?.availabilityStatus ?? "",
        distanceKm: distanceKm ?? null,
        assignedAt: assignedAt ?? null
    };
};

const serializeReportInvoice = (invoice) => ({
    ...serializeInvoiceSummary(invoice),
    customerId: invoice.customerId ? String(invoice.customerId) : null,
    inspectorId: invoice.inspectorId ? String(invoice.inspectorId) : null,
    technicianId: invoice.technicianId ? String(invoice.technicianId) : null
});

const collectReportData = async (query, { limit = 200 } = {}) => {
    const range = parseReportRange(query);

    const caseConditions = [];
    const billConditions = [];

    if (range.startUtc && range.endUtc) {
        const utcWindow = mongoose.trusted({ $gte: range.startUtc, $lte: range.endUtc });
        const dateWindow = mongoose.trusted({ $gte: range.startDate, $lte: range.endDate });
        caseConditions.push({
            $or: [
                { createdAt: utcWindow },
                { inspectionCompletedAt: utcWindow },
                { technicianAssignedAt: utcWindow },
                { completedAt: utcWindow },
                { scheduledDate: dateWindow }
            ]
        });
        billConditions.push({
            issuedAt: utcWindow
        });
    }

    if (range.q) {
        const pattern = new RegExp(escapeRegex(range.q), "i");
        const [matchedUsers, matchedProfiles, matchedInvoiceCases] = await Promise.all([
            User.find({ $or: [{ name: pattern }, { email: pattern }, { phone: pattern }] }).select("_id role").lean(),
            StaffProfile.find({ $or: [{ employeeId: pattern }, { serviceAreas: pattern }, { skills: pattern }] }).select("userId").lean(),
            Invoice.distinct("serviceRequestId", { invoiceNumber: pattern })
        ]);
        const customerIds = matchedUsers.filter((u) => u.role === ROLES.CUSTOMER).map((u) => u._id);
        const staffIds = [
            ...matchedUsers.filter((u) => u.role === ROLES.INSPECTOR || u.role === ROLES.TECHNICIAN).map((u) => u._id),
            ...matchedProfiles.map((p) => p.userId)
        ];

        const caseSearchOr = [
            { bookingReference: pattern },
            { "vehicleSnapshot.makeName": pattern },
            { "vehicleSnapshot.modelName": pattern },
            { "vehicleSnapshot.registrationNumber": pattern },
            { "packageSnapshot.name": pattern },
            { "location.formattedAddress": pattern },
            { "inspectionReport.findings": pattern },
            { "inspectionReport.requiredParts.name": pattern },
            { "inspectionReport.addedCustomServices.name": pattern },
            { serviceNotes: pattern }
        ];
        if (matchedInvoiceCases.length) caseSearchOr.push({ _id: condition("$in", matchedInvoiceCases) });
        if (customerIds.length) caseSearchOr.push({ customerId: condition("$in", customerIds) });
        if (staffIds.length) {
            caseSearchOr.push({ assignedInspectorId: condition("$in", staffIds) });
            caseSearchOr.push({ assignedTechnicianId: condition("$in", staffIds) });
        }
        caseConditions.push({ $or: caseSearchOr });

        const billSearchOr = [
            { invoiceNumber: pattern },
            { bookingReference: pattern },
            { "customerSnapshot.name": pattern },
            { "customerSnapshot.email": pattern },
            { "customerSnapshot.phone": pattern },
            { "vehicleSnapshot.makeName": pattern },
            { "vehicleSnapshot.modelName": pattern },
            { "vehicleSnapshot.registrationNumber": pattern },
            { "inspectorSnapshot.name": pattern },
            { "inspectorSnapshot.employeeId": pattern },
            { "technicianSnapshot.name": pattern },
            { "technicianSnapshot.employeeId": pattern }
        ];
        if (customerIds.length) billSearchOr.push({ customerId: condition("$in", customerIds) });
        if (staffIds.length) {
            billSearchOr.push({ inspectorId: condition("$in", staffIds) });
            billSearchOr.push({ technicianId: condition("$in", staffIds) });
        }
        billConditions.push({ $or: billSearchOr });
    }

    const caseFilter = caseConditions.length > 1 ? { $and: caseConditions } : (caseConditions[0] || {});
    const billFilter = billConditions.length > 1 ? { $and: billConditions } : (billConditions[0] || {});

    const casesQuery = ServiceRequest.find(caseFilter).sort({ createdAt: -1, _id: -1 }).lean();
    const billsQuery = Invoice.find(billFilter).sort({ issuedAt: -1, _id: -1 }).lean();
    if (limit) {
        casesQuery.limit(limit);
        billsQuery.limit(limit);
    }
    const [rawCases, rawBills] = await Promise.all([casesQuery, billsQuery]);

    const enrichedBills = (await enrichInvoices(rawBills)).map(serializeReportInvoice);
    const billMap = new Map(enrichedBills.map((b) => [String(b.serviceRequestId), b]));

    const missingBillIds = rawCases
        .map((c) => c._id)
        .filter((id) => !billMap.has(String(id)));
    if (missingBillIds.length) {
        const linked = await enrichInvoices(
            await Invoice.find({ serviceRequestId: condition("$in", missingBillIds) }).lean()
        );
        for (const inv of linked.map(serializeReportInvoice)) {
            billMap.set(String(inv.serviceRequestId), inv);
        }
    }

    const customerIds = [...new Set(rawCases.map((b) => String(b.customerId)))];
    const staffIds = [...new Set(rawCases.flatMap((b) => [b.assignedInspectorId, b.assignedTechnicianId]).filter(Boolean).map(String))];
    const allUserIds = [...new Set([...customerIds, ...staffIds])];
    const missingImgVehicleIds = [...new Set(
        rawCases.filter((b) => !b.vehicleSnapshot?.imageUrl).map((b) => b.vehicleId).filter(Boolean).map(String)
    )];

    const [users, profiles, custVehicles] = await Promise.all([
        allUserIds.length ? User.find({ _id: condition("$in", allUserIds) }).select("name email phone role status isEmailVerified createdAt").lean() : [],
        staffIds.length ? StaffProfile.find({ userId: condition("$in", staffIds) }).lean() : [],
        missingImgVehicleIds.length ? CustomerVehicle.find({ _id: condition("$in", missingImgVehicleIds) }).select("modelId makeId year color nickname ownershipType").lean() : []
    ]);

    const modelIds = [...new Set(custVehicles.map((v) => v.modelId).filter(Boolean).map(String))];
    const makeIds = [...new Set(custVehicles.map((v) => v.makeId).filter(Boolean).map(String))];
    const [models, makes] = await Promise.all([
        modelIds.length ? VehicleModel.find({ _id: condition("$in", modelIds) }).select("imageUrl").lean() : [],
        makeIds.length ? VehicleMake.find({ _id: condition("$in", makeIds) }).select("logoUrl").lean() : []
    ]);

    const userMap = new Map(users.map((u) => [String(u._id), u]));
    const profileMap = new Map(profiles.map((p) => [String(p.userId), p]));
    const cvMap = new Map(custVehicles.map((v) => [String(v._id), v]));
    const modelMap = new Map(models.map((m) => [String(m._id), m]));
    const makeMap = new Map(makes.map((m) => [String(m._id), m]));

    const cases = rawCases.map((b) => {
        const customer = userMap.get(String(b.customerId));
        const inspector = b.assignedInspectorId ? userMap.get(String(b.assignedInspectorId)) : null;
        const technician = b.assignedTechnicianId ? userMap.get(String(b.assignedTechnicianId)) : null;
        const inspectorProfile = b.assignedInspectorId ? profileMap.get(String(b.assignedInspectorId)) : null;
        const technicianProfile = b.assignedTechnicianId ? profileMap.get(String(b.assignedTechnicianId)) : null;
        const inv = billMap.get(String(b._id)) ?? null;
        const cv = b.vehicleId ? cvMap.get(String(b.vehicleId)) : null;
        const md = cv?.modelId ? modelMap.get(String(cv.modelId)) : null;
        const mk = cv?.makeId ? makeMap.get(String(cv.makeId)) : null;
        const vSnap = b.vehicleSnapshot || {};

        return {
            id: String(b._id),
            bookingReference: b.bookingReference,
            customerId: String(b.customerId),
            status: b.status,
            scheduledDate: b.scheduledDate,
            timeSlot: b.timeSlot,
            location: b.location,
            customerNotes: b.customerNotes ?? "",
            customer: customer ? {
                id: String(customer._id),
                name: customer.name,
                email: customer.email,
                phone: customer.phone ?? "",
                status: customer.status,
                isEmailVerified: Boolean(customer.isEmailVerified),
                createdAt: customer.createdAt
            } : null,
            vehicle: {
                ...vSnap,
                year: vSnap.year ?? inv?.vehicleSnapshot?.year ?? cv?.year ?? null,
                color: vSnap.color || inv?.vehicleSnapshot?.color || cv?.color || "",
                nickname: vSnap.nickname || inv?.vehicleSnapshot?.nickname || cv?.nickname || "",
                ownershipType: vSnap.ownershipType || inv?.vehicleSnapshot?.ownershipType || cv?.ownershipType || "own",
                imageUrl: vSnap.imageUrl || inv?.vehicleSnapshot?.imageUrl || md?.imageUrl || "",
                makeLogoUrl: vSnap.makeLogoUrl || inv?.vehicleSnapshot?.makeLogoUrl || mk?.logoUrl || ""
            },
            package: b.packageSnapshot,
            packageId: b.packageId ? String(b.packageId) : null,
            inspectorId: b.assignedInspectorId ? String(b.assignedInspectorId) : null,
            assignedInspector: serializeStaff(inspector, inspectorProfile, b.assignedInspectorDistanceKm, b.inspectorAssignedAt),
            inspectionCompletedAt: b.inspectionCompletedAt ?? null,
            inspectionReport: b.inspectionReport ?? null,
            quotationDecision: b.quotationDecision ?? { decision: "pending", decidedAt: null, reason: "" },
            technicianId: b.assignedTechnicianId ? String(b.assignedTechnicianId) : null,
            assignedTechnician: serializeStaff(technician, technicianProfile, b.assignedTechnicianDistanceKm, b.technicianAssignedAt),
            serviceNotes: b.serviceNotes ?? "",
            completedAt: b.completedAt ?? null,
            invoice: inv,
            createdAt: b.createdAt
        };
    });

    const summary = {
        totalCases: cases.length,
        inspectionsDone: cases.filter((c) => Boolean(c.inspectionCompletedAt || c.inspectionReport)).length,
        technicianVisits: cases.filter((c) => Boolean(c.assignedTechnician || c.completedAt)).length,
        completedServices: cases.filter((c) => c.status === "completed").length,
        billsCount: enrichedBills.length,
        packageRevenue: Number(enrichedBills.reduce((s, b) => s + Number(b.packageAmount || 0), 0).toFixed(2)),
        laborRevenue: Number(enrichedBills.reduce((s, b) => s + Number(b.laborAmount || 0), 0).toFixed(2)),
        partsRevenue: Number(enrichedBills.reduce((s, b) => s + Number(b.partsAmount || 0), 0).toFixed(2)),
        totalRevenue: Number(enrichedBills.reduce((s, b) => s + Number(b.totalAmount || 0), 0).toFixed(2)),
        currency: enrichedBills[0]?.currency || cases[0]?.package?.currency || "INR"
    };

    return { range, summary, bills: enrichedBills, cases };
};

export const adminReportHandlers = () => ({
    getReport: async (req, res) => {
        try {
            const report = await collectReportData(req.query);
            return res.json(report);
        } catch {
            return fail(res, 500, "REPORT_FAILED", "Could not generate report.");
        }
    },

    downloadReportPdf: async (req, res) => {
        try {
            const report = await collectReportData(req.query, { limit: null });
            const matchedCaseIds = new Set(report.cases.map(({ id }) => id));
            const unmatchedBills = report.bills.filter(({ serviceRequestId }) => !matchedCaseIds.has(serviceRequestId));
            const billingCases = unmatchedBills.length ? await ServiceRequest.find({
                _id: condition("$in", unmatchedBills.map(({ serviceRequestId }) => serviceRequestId))
            }).select("packageId packageSnapshot scheduledDate status inspectionReport.addedCustomServices").lean() : [];
            const buffer = await buildAdminReportPdfBuffer({ ...report, billingCases });
            const tag = (report.range.date || report.range.month || report.range.period || "report").replace(/[^a-zA-Z0-9_-]/g, "-");
            const filename = `CarSarthi-Report-${tag}.pdf`;
            res.setHeader("Content-Type", "application/pdf");
            res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
            res.setHeader("X-Content-Type-Options", "nosniff");
            res.setHeader("Content-Length", String(buffer.length));
            return res.send(buffer);
        } catch {
            return fail(res, 500, "REPORT_PDF_FAILED", "Could not export report PDF.");
        }
    },

    downloadReportExcel: async (req, res) => {
        try {
            const report = await collectReportData(req.query, { limit: null });
            const buffer = await buildAdminReportExcelBuffer(report);
            const tag = (report.range.date || report.range.month || report.range.period || "report").replace(/[^a-zA-Z0-9_-]/g, "-");
            const filename = `CarSarthi-Report-${tag}.xlsx`;
            res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
            res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
            res.setHeader("X-Content-Type-Options", "nosniff");
            res.setHeader("Content-Length", String(buffer.length));
            return res.send(buffer);
        } catch {
            return fail(res, 500, "REPORT_EXCEL_FAILED", "Could not export report Excel.");
        }
    }
});
