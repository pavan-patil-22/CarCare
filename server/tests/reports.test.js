import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import ExcelJS from "exceljs";
import User from "../models/User.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { CustomerVehicle } from "../models/CustomerVehicle.js";
import { ServiceCategory } from "../models/ServiceCategory.js";
import { ServicePackage } from "../models/ServicePackage.js";
import { ServiceRequest } from "../models/ServiceRequest.js";
import { Invoice } from "../models/Invoice.js";
import { parseReportRange } from "../controllers/adminReports.js";
import { initializeAdmin, seedRole } from "../scripts/seedAccounts.js";
import { authTestEnv, openAuthApi, openAuthDatabase } from "./authHarness.js";

const password = "ReportTestPassword!2026";
const INDIA_CLOCK = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
});
const todayIndia = () => INDIA_CLOCK.format(new Date());

const createBrowser = (api, origin) => {
    const cookies = new Map();
    const applyCookies = (res) => {
        for (const entry of res.headers.getSetCookie()) {
            const [pair] = entry.split(";");
            const idx = pair.indexOf("=");
            const k = pair.slice(0, idx);
            const v = pair.slice(idx + 1);
            if (v) cookies.set(k, v);
            else cookies.delete(k);
        }
    };
    const cookieHeader = () => [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const json = async (method, ep, body) => {
        let token = null;
        if (method !== "GET") {
            const csrfRes = await fetch(`${api.origin}/api/auth/csrf`, { headers: { origin, cookie: cookieHeader() } });
            applyCookies(csrfRes);
            token = (await csrfRes.json()).csrfToken;
        }
        const headers = { origin, cookie: cookieHeader() };
        if (token) headers["x-csrf-token"] = token;
        if (body !== undefined) headers["content-type"] = "application/json";
        const res = await fetch(`${api.origin}/api${ep}`, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body)
        });
        applyCookies(res);
        return { status: res.status, body: res.status === 204 ? null : await res.json() };
    };
    const raw = async (ep) => {
        const res = await fetch(`${api.origin}/api${ep}`, {
            headers: { origin, cookie: cookieHeader() }
        });
        applyCookies(res);
        return {
            status: res.status,
            contentType: res.headers.get("content-type") || "",
            disposition: res.headers.get("content-disposition") || "",
            buffer: Buffer.from(await res.arrayBuffer())
        };
    };
    return { json, raw };
};

test("parseReportRange computes valid India date windows for today, date, week, month, and all", () => {
    const fixedNow = new Date("2026-07-15T08:00:00.000Z");

    const today = parseReportRange({ period: "today" }, fixedNow);
    assert.equal(today.period, "today");
    assert.equal(today.startDate, "2026-07-15");
    assert.equal(today.endDate, "2026-07-15");

    const specific = parseReportRange({ period: "date", date: "2026-07-10" }, fixedNow);
    assert.equal(specific.period, "date");
    assert.equal(specific.startDate, "2026-07-10");
    assert.equal(specific.endDate, "2026-07-10");

    const week = parseReportRange({ period: "week", date: "2026-07-15" }, fixedNow);
    assert.equal(week.period, "week");
    assert.equal(week.startDate, "2026-07-13");
    assert.equal(week.endDate, "2026-07-19");

    const month = parseReportRange({ period: "month", month: "2026-02" }, fixedNow);
    assert.equal(month.period, "month");
    assert.equal(month.startDate, "2026-02-01");
    assert.equal(month.endDate, "2026-02-28");

    const all = parseReportRange({ period: "all" }, fixedNow);
    assert.equal(all.period, "all");
    assert.equal(all.startDate, null);
    assert.equal(all.endDate, null);
});

test("admin reports endpoint enforces RBAC, filters today/date/week/month/search, and downloads PDF", { timeout: 120_000 }, async (suite) => {
    const uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), "carsarthi-report-uploads-"));
    suite.after(() => fs.rm(uploadDir, { recursive: true, force: true }));

    const closeDatabase = await openAuthDatabase();
    suite.after(closeDatabase);
    const api = await openAuthApi({ ...authTestEnv, UPLOADS_DIR: uploadDir });
    suite.after(api.close);

    assert.equal(await initializeAdmin({ name: "Report Admin", email: "admin@carsarthi.test", password }), true);
    assert.equal(await seedRole({ name: "Report Inspector", email: "inspector@carsarthi.test", password }, "inspector"), true);
    assert.equal(await seedRole({ name: "Report Technician", email: "tech@carsarthi.test", password }, "technician"), true);
    assert.equal(await seedRole({ name: "Report Customer", email: "customer@carsarthi.test", password }, "customer"), true);

    const adminBrowser = createBrowser(api, authTestEnv.CLIENT_URL);
    const custBrowser = createBrowser(api, authTestEnv.CLIENT_URL);
    const inspectorBrowser = createBrowser(api, authTestEnv.CLIENT_URL);

    const inspectorUser = await User.findOne({ email: "inspector@carsarthi.test" }).lean();
    const techUser = await User.findOne({ email: "tech@carsarthi.test" }).lean();
    const customer = await User.findOne({ email: "customer@carsarthi.test" }).lean();
    await User.updateOne({ _id: customer._id }, { $set: { phone: "+919876543210" } });

    await StaffProfile.create([
        {
            userId: inspectorUser._id,
            role: "inspector",
            employeeId: "CC-INS-7701",
            yearsOfExperience: 6,
            skills: ["Brake Inspection"],
            supportedVehicleCategories: ["sedan"],
            serviceAreas: ["Bengaluru"],
            employmentStatus: "active",
            availabilityStatus: "available"
        },
        {
            userId: techUser._id,
            role: "technician",
            employeeId: "CC-TEC-7702",
            yearsOfExperience: 8,
            skills: ["Brake Replacement"],
            supportedVehicleCategories: ["sedan"],
            serviceAreas: ["Bengaluru"],
            employmentStatus: "active",
            availabilityStatus: "available"
        }
    ]);

    const category = await ServiceCategory.create({ name: "Periodic Care", slug: "periodic-care", displayOrder: 1, isActive: true });
    const pkg = await ServicePackage.create({
        code: "GOLD-FULL",
        categoryId: category._id,
        name: "Gold Full Inspection & Service",
        slug: "gold-full",
        description: "Comprehensive doorstep inspection and service.",
        vehicleCategories: ["sedan"],
        basePrice: 2499,
        currency: "INR",
        estimatedDurationMinutes: 90,
        isActive: true
    });
    const vehicle = await CustomerVehicle.create({
        userId: customer._id,
        makeName: "Honda",
        modelName: "City",
        vehicleCategory: "sedan",
        fuelType: "petrol",
        registrationNumber: "KA01RP2026",
        year: 2024,
        color: "Silver"
    });

    const today = todayIndia();
    const now = new Date();
    const sr = await ServiceRequest.create({
        bookingReference: "CC-BK-77001",
        customerId: customer._id,
        vehicleId: vehicle._id,
        packageId: pkg._id,
        scheduledDate: today,
        timeSlot: "09:00-12:00",
        status: "completed",
        vehicleSnapshot: {
            makeName: "Honda",
            modelName: "City",
            vehicleCategory: "sedan",
            fuelType: "petrol",
            registrationNumber: "KA01RP2026",
            year: 2024,
            color: "Silver",
            ownershipType: "own"
        },
        packageSnapshot: {
            code: "GOLD-FULL",
            name: "Gold Full Inspection & Service",
            categoryName: "Periodic Care",
            basePrice: 2499,
            currency: "INR",
            estimatedDurationMinutes: 90
        },
        location: {
            formattedAddress: "Indiranagar, Bengaluru",
            lat: 12.9784,
            lng: 77.6408
        },
        assignedInspectorId: inspectorUser._id,
        inspectorAssignedAt: now,
        inspectionCompletedAt: now,
        inspectionReport: {
            findings: "Front brake pads worn down to 2mm.",
            requiresParts: true,
            requiredParts: [{ name: "Ceramic Brake Pads", quantity: 1, estimatedUnitCost: 1400 }],
            estimatedLaborCost: 300,
            estimatedTotalCost: 4199,
            submittedBy: inspectorUser._id,
            submittedAt: now
        },
        quotationDecision: { decision: "approved", decidedAt: now },
        assignedTechnicianId: techUser._id,
        technicianAssignedAt: now,
        serviceNotes: "Replaced front brake pads and bled brake fluid.",
        completedAt: now
    });

    await Invoice.create({
        invoiceNumber: "CC-INV-77001",
        serviceRequestId: sr._id,
        bookingReference: "CC-BK-77001",
        customerId: customer._id,
        inspectorId: inspectorUser._id,
        technicianId: techUser._id,
        customerSnapshot: {
            name: customer.name,
            email: customer.email,
            phone: "+919876543210",
            address: "Indiranagar, Bengaluru"
        },
        vehicleSnapshot: sr.vehicleSnapshot,
        inspectorSnapshot: { name: "Report Inspector", employeeId: "CC-INS-7701", phone: "" },
        technicianSnapshot: { name: "Report Technician", employeeId: "CC-TEC-7702", phone: "" },
        packageLineItem: { code: "GOLD-FULL", name: "Gold Full Inspection & Service", amount: 2499 },
        laborAmount: 300,
        partsLineItems: [{ name: "Ceramic Brake Pads", quantity: 1, unitCost: 1400, total: 1400 }],
        packageAmount: 2499,
        partsAmount: 1400,
        totalAmount: 4199,
        currency: "INR",
        issuedAt: now
    });

    const unauth = await custBrowser.json("GET", "/admin/reports?period=today");
    assert.equal(unauth.status, 401);

    await inspectorBrowser.json("POST", "/auth/login", { email: "inspector@carsarthi.test", password });
    const forbidden = await inspectorBrowser.json("GET", "/admin/reports?period=today");
    assert.equal(forbidden.status, 403);

    const loginRes = await adminBrowser.json("POST", "/auth/login", { email: "admin@carsarthi.test", password });
    assert.equal(loginRes.status, 200);

    for (const periodQuery of [
        "period=today",
        `period=date&date=${today}`,
        `period=week&date=${today}`,
        `period=month&month=${today.slice(0, 7)}`,
        "period=all"
    ]) {
        const res = await adminBrowser.json("GET", `/admin/reports?${periodQuery}`);
        assert.equal(res.status, 200);
        assert.equal(res.body.summary.totalCases, 1);
        assert.equal(res.body.summary.inspectionsDone, 1);
        assert.equal(res.body.summary.technicianVisits, 1);
        assert.equal(res.body.summary.billsCount, 1);
        assert.equal(res.body.summary.totalRevenue, 4199);
        assert.equal(res.body.bills[0].invoiceNumber, "CC-INV-77001");
        assert.equal(res.body.cases[0].customer.email, "customer@carsarthi.test");
        assert.equal(res.body.cases[0].assignedInspector.employeeId, "CC-INS-7701");
        assert.equal(res.body.cases[0].assignedTechnician.employeeId, "CC-TEC-7702");
        assert.equal(res.body.cases[0].inspectionReport.findings, "Front brake pads worn down to 2mm.");
    }

    const searchHit = await adminBrowser.json("GET", "/admin/reports?period=all&q=CC-TEC-7702");
    assert.equal(searchHit.status, 200);
    assert.equal(searchHit.body.cases.length, 1);
    assert.equal(searchHit.body.bills.length, 1);

    const emptyDate = await adminBrowser.json("GET", "/admin/reports?period=date&date=2020-01-01");
    assert.equal(emptyDate.status, 200);
    assert.equal(emptyDate.body.cases.length, 0);
    assert.equal(emptyDate.body.bills.length, 0);
    assert.equal(emptyDate.body.summary.totalRevenue, 0);

    const pdfRes = await adminBrowser.raw(`/admin/reports/pdf?period=date&date=${today}`);
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.contentType, "application/pdf");
    assert.match(pdfRes.disposition, new RegExp(`CarSarthi-Report-${today}\\.pdf`));
    assert.equal(pdfRes.buffer.subarray(0, 5).toString(), "%PDF-");
    assert.ok(pdfRes.buffer.subarray(-32).toString().includes("%%EOF"));
    assert.match(pdfRes.buffer.toString("latin1"), /\/Type \/Pages\s+\/Count 1\b/);
    // Verify required-parts list is omitted from the exported report PDF
    assert.equal(pdfRes.buffer.toString("latin1").includes("Ceramic Brake Pads"), false);

    // Consolidated Excel export
    const excelRes = await adminBrowser.raw(`/admin/reports/excel?period=date&date=${today}`);
    assert.equal(excelRes.status, 200);
    assert.equal(excelRes.contentType, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    assert.match(excelRes.disposition, new RegExp(`CarSarthi-Report-${today}\\.xlsx`));
    assert.equal(excelRes.buffer.subarray(0, 2).toString("ascii"), "PK");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(excelRes.buffer);
    const sheet = workbook.getWorksheet("Cases & Visits");
    const column = (name) => sheet.getRow(1).values.indexOf(name);
    const row = sheet.getRow(2);
    assert.equal(row.getCell(column("Case ID")).value, sr.bookingReference);
    assert.equal(row.getCell(column("Customer ID")).value, String(customer._id));
    assert.equal(row.getCell(column("Inspector ID")).value, "CC-INS-7701");
    assert.equal(row.getCell(column("Technician ID")).value, "CC-TEC-7702");
    assert.equal(row.getCell(column("Parts Price")).value, 1400);
    assert.equal(row.getCell(column("Total")).value, 4199);
    assert.equal(row.getCell(column("Invoice Number")).value, "CC-INV-77001");

    const { _id, ...template } = sr.toObject();
    await ServiceRequest.insertMany(Array.from({ length: 201 }, (_, index) => ({
        ...template,
        bookingReference: `CC-BULK-${index}`
    })));
    const bulk = await adminBrowser.raw("/admin/reports/excel?period=all&q=CC-BULK");
    assert.equal(bulk.status, 200);
    const bulkWorkbook = new ExcelJS.Workbook();
    await bulkWorkbook.xlsx.load(bulk.buffer);
    assert.equal(bulkWorkbook.getWorksheet("Cases & Visits").rowCount, 202);
});
