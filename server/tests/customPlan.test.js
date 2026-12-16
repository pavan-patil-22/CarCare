import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import User from "../models/User.js";
import { ServicePackage } from "../models/ServicePackage.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { strongPassword } from "../validators/auth.js";
import { initializeAdmin, seedRole } from "../scripts/seedAccounts.js";
import { inspectionSchedule } from "../utills/bookingSchedule.js";
import { authTestEnv, openAuthApi, openAuthDatabase } from "./authHarness.js";

const futureDate = (days) => inspectionSchedule(undefined, new Date(Date.now() + days * 86_400_000)).date;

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
    return {
        get: (ep) => json("GET", ep),
        post: (ep, body) => json("POST", ep, body),
        patch: (ep, body) => json("PATCH", ep, body)
    };
};

test("strongPassword enforces minimum length 5 (rejects <5, accepts >=5)", () => {
    assert.equal(strongPassword.safeParse("1234").success, false);
    assert.equal(strongPassword.safeParse("12345").success, true);
    assert.equal(strongPassword.safeParse("pass5").success, true);
});

test("pending assignments show offered staff to admin and inspector can modify a single booking's package plan", { timeout: 120_000 }, async (suite) => {
    const tempUploads = await fs.mkdtemp(path.join(os.tmpdir(), "carcare-customplan-uploads-"));
    suite.after(() => fs.rm(tempUploads, { recursive: true, force: true }));

    const closeDatabase = await openAuthDatabase();
    suite.after(closeDatabase);
    const api = await openAuthApi({ ...authTestEnv, UPLOADS_DIR: tempUploads });
    suite.after(api.close);

    const shortPwd = "Pass5";
    assert.equal(await initializeAdmin({ name: "Plan Admin", email: "plan-admin@carcare.test", password: shortPwd }), true);
    assert.equal(await seedRole({ name: "Plan Customer", email: "plan-cust@carcare.test", password: shortPwd }, "customer"), true);
    assert.equal(await seedRole({ name: "Plan Inspector", email: "plan-insp@carcare.test", password: shortPwd }, "inspector"), true);
    assert.equal(await seedRole({ name: "Plan Technician", email: "plan-tech@carcare.test", password: shortPwd }, "technician"), true);

    const inspUser = await User.findOne({ email: "plan-insp@carcare.test" }).lean();
    const techUser = await User.findOne({ email: "plan-tech@carcare.test" }).lean();
    await StaffProfile.create([
        {
            userId: inspUser._id,
            role: "inspector",
            employeeId: "CC-INS-8801",
            yearsOfExperience: 4,
            skills: ["Diagnostics"],
            supportedVehicleCategories: ["sedan"],
            serviceAreas: ["Mumbai"],
            employmentStatus: "active",
            availabilityStatus: "available",
            lastKnownLocation: { label: "Andheri East", lat: 19.1174, lng: 72.8836, updatedAt: new Date() }
        },
        {
            userId: techUser._id,
            role: "technician",
            employeeId: "CC-TEC-8802",
            yearsOfExperience: 6,
            skills: ["Service"],
            supportedVehicleCategories: ["sedan"],
            serviceAreas: ["Mumbai"],
            employmentStatus: "active",
            availabilityStatus: "available",
            lastKnownLocation: { label: "Andheri East", lat: 19.1174, lng: 72.8836, updatedAt: new Date() }
        }
    ]);

    const admin = createBrowser(api, authTestEnv.CLIENT_URL);
    const customer = createBrowser(api, authTestEnv.CLIENT_URL);
    const inspector = createBrowser(api, authTestEnv.CLIENT_URL);
    const tech = createBrowser(api, authTestEnv.CLIENT_URL);

    // 5-char password login works end-to-end
    assert.equal((await admin.post("/auth/login", { email: "plan-admin@carcare.test", password: shortPwd })).status, 200);
    assert.equal((await customer.post("/auth/login", { email: "plan-cust@carcare.test", password: shortPwd })).status, 200);
    assert.equal((await inspector.post("/auth/login", { email: "plan-insp@carcare.test", password: shortPwd })).status, 200);
    assert.equal((await tech.post("/auth/login", { email: "plan-tech@carcare.test", password: shortPwd })).status, 200);

    const cat = await admin.post("/admin/categories", { name: "Standard Care", displayOrder: 1, isActive: true });
    const pkg = await admin.post("/admin/packages", {
        name: "Complete Care Plan",
        categoryId: cat.body.category.id,
        description: "Engine oil change, coolant top-up, and cabin AC sanitizing.",
        vehicleCategories: ["sedan"],
        basePrice: 2000,
        currency: "INR",
        estimatedDurationMinutes: 60,
        includedChecklist: ["Engine Oil Change", "Coolant Top-up", "Cabin AC Sanitize"],
        isActive: true
    });
    const veh = await customer.post("/customer/vehicles", {
        requestedMakeName: "Maruti",
        requestedModelName: "Ciaz",
        vehicleCategory: "sedan",
        fuelType: "petrol",
        registrationNumber: "MH02CS2026"
    });

    const bookRes = await customer.post("/customer/bookings", {
        vehicleId: veh.body.vehicle.id,
        packageId: pkg.body.servicePackage.id,
        location: { label: "Office", formattedAddress: "Military Rd, Mumbai", lat: 19.1175, lng: 72.8837 },
        scheduledDate: futureDate(1),
        timeSlot: "09:00-12:00"
    });
    assert.equal(bookRes.status, 201);

    // Admin sees pendingInspector BEFORE inspector accepts, and search by pending staff ID finds the case!
    const activeBeforeAccept = await admin.get("/admin/service-requests?scope=active&q=CC-INS-8801");
    assert.equal(activeBeforeAccept.status, 200);
    assert.equal(activeBeforeAccept.body.items.length, 1);
    assert.equal(activeBeforeAccept.body.items[0].assignedInspector, null);
    assert.equal(activeBeforeAccept.body.items[0].pendingInspector.employeeId, "CC-INS-8801");
    assert.equal(activeBeforeAccept.body.items[0].pendingInspector.name, "Plan Inspector");

    const inspAssign = await inspector.get("/inspector/assignments");
    const offerId = inspAssign.body.incoming[0].id;
    assert.equal((await inspector.post(`/inspector/assignments/${offerId}/accept`, {})).status, 200);

    const otp = (await customer.get("/customer/bookings")).body.items[0].inspectionOtp;
    const reportRes = await inspector.post(`/inspector/assignments/${offerId}/report`, {
        otp,
        findings: "Customer opted out of Cabin AC Sanitize and requested Throttle Body Cleaning.",
        planModified: true,
        modifiedPackagePrice: 1400,
        retainedChecklistItems: ["Engine Oil Change", "Coolant Top-up"],
        removedChecklistItems: ["Cabin AC Sanitize"],
        addedCustomServices: [{ name: "Throttle Body Cleaning", estimatedCost: 500, notes: "Requested on site" }],
        requiresParts: false,
        estimatedLaborCost: 200
    });
    assert.equal(reportRes.status, 200);

    // Original catalog package MUST remain unmodified
    const unchangedCatalogPkg = await ServicePackage.findById(pkg.body.servicePackage.id).lean();
    assert.equal(unchangedCatalogPkg.basePrice, 2000);
    assert.deepEqual(unchangedCatalogPkg.includedChecklist, ["Engine Oil Change", "Coolant Top-up", "Cabin AC Sanitize"]);

    const custBooking = (await customer.get("/customer/bookings")).body.items[0];
    assert.equal(custBooking.inspectionReport.planModified, true);
    assert.equal(custBooking.inspectionReport.modifiedPackagePrice, 1400);
    assert.equal(custBooking.inspectionReport.addedCustomServices[0].name, "Throttle Body Cleaning");
    assert.deepEqual(custBooking.quote, {
        originalPackageAmount: 2000,
        packageAmount: 1400,
        customServicesAmount: 500,
        laborAmount: 200,
        partsAmount: 0,
        totalAmount: 2100,
        currency: "INR"
    });
    assert.equal((await customer.post(`/customer/bookings/${custBooking.id}/approve-quotation`, {})).status, 200);

    // Admin sees pendingTechnician BEFORE technician accepts!
    const activePendingTech = await admin.get("/admin/service-requests?scope=active&q=CC-TEC-8802");
    assert.equal(activePendingTech.status, 200);
    assert.equal(activePendingTech.body.items.length, 1);
    assert.equal(activePendingTech.body.items[0].assignedTechnician, null);
    assert.equal(activePendingTech.body.items[0].pendingTechnician.employeeId, "CC-TEC-8802");

    const techOfferId = (await tech.get("/technician/assignments")).body.incoming[0].id;
    assert.equal((await tech.post(`/technician/assignments/${techOfferId}/accept`, {})).status, 200);
    const techOtp = (await customer.get("/customer/bookings")).body.items[0].serviceOtp;

    const completeRes = await tech.post(`/technician/assignments/${techOfferId}/complete`, {
        otp: techOtp,
        serviceNotes: "Completed customized plan + throttle body cleaning."
    });
    assert.equal(completeRes.status, 200);
    const inv = completeRes.body.invoice;
    assert.equal(inv.packageAmount, 1400);
    assert.equal(inv.customServicesAmount, 500);
    assert.equal(inv.laborAmount, 200);
    assert.equal(inv.totalAmount, custBooking.quote.totalAmount);
    assert.equal(inv.packageLineItem.planModified, true);
    assert.deepEqual(inv.packageLineItem.removedServices, ["Cabin AC Sanitize"]);

    // Verify customer summary counts & authenticated OTP password change flow
    const summaryRes = await customer.get("/customer/summary");
    assert.equal(summaryRes.status, 200);
    assert.equal(summaryRes.body.counts.vehicles, 1);
    assert.equal(summaryRes.body.counts.bookings, 1);
    assert.equal(summaryRes.body.counts.reports, 1);
    assert.equal(summaryRes.body.counts.invoices, 1);

    const otpReq = await customer.post("/auth/change-password/request-otp", {});
    assert.equal(otpReq.status, 200);
    const otpEmail = api.messages.filter((m) => m.recipient === "plan-cust@carcare.test" && m.subject === "Verify your email address").at(-1);
    const pwdOtp = otpEmail.textContent.match(/Verification code: (\d{6})/)[1];

    const wrongConfirm = await customer.post("/auth/change-password/confirm", {
        otp: pwdOtp === "000000" ? "999999" : "000000",
        password: "New5!",
        confirmPassword: "New5!"
    });
    assert.equal(wrongConfirm.status, 400);

    const okConfirm = await customer.post("/auth/change-password/confirm", {
        otp: pwdOtp,
        password: "New5!",
        confirmPassword: "New5!"
    });
    assert.equal(okConfirm.status, 200);
    // Current session stays authenticated while new password logs in cleanly
    assert.equal((await customer.get("/auth/me")).status, 200);
    const secondBrowser = createBrowser(api, authTestEnv.CLIENT_URL);
    assert.equal((await secondBrowser.post("/auth/login", { email: "plan-cust@carcare.test", password: "New5!" })).status, 200);

    // Parts & Services Catalog + Package Item Breakdown + Inspector Catalog Auto-Pricing + New Item Requests
    const oilPart = await admin.post("/admin/parts", {
        name: "Synthetic Oil 5W-30",
        itemType: "part",
        unitPrice: 2400,
        unit: "pack"
    });
    assert.equal(oilPart.status, 201);
    const laborSvc = await admin.post("/admin/parts", {
        name: "Engine Flush Service",
        itemType: "service",
        unitPrice: 600,
        unit: "service"
    });
    assert.equal(laborSvc.status, 201);

    // Admin creates a package from selected catalog items (sum 3000) and lowers package price to 2750 without mutating catalog item prices
    const bundledPkg = await admin.post("/admin/packages", {
        name: "Catalog Bundled Care",
        categoryId: cat.body.category.id,
        description: "Bundled oil pack and flush service priced below sum of individual catalog prices.",
        vehicleCategories: ["sedan"],
        basePrice: 2750,
        currency: "INR",
        estimatedDurationMinutes: 75,
        includedItems: [
            { catalogItemId: oilPart.body.item.id, quantity: 1 },
            { catalogItemId: laborSvc.body.item.id, quantity: 1 }
        ],
        isActive: true
    });
    assert.equal(bundledPkg.status, 201);
    assert.equal(bundledPkg.body.servicePackage.calculatedItemsTotal, 3000);
    assert.equal(bundledPkg.body.servicePackage.basePrice, 2750);
    assert.equal((await admin.get("/admin/parts")).body.items.find((i) => i.id === oilPart.body.item.id).unitPrice, 2400);

    // Inspector lists active catalog items
    const inspCatalog = await inspector.get("/inspector/catalog-items");
    assert.equal(inspCatalog.status, 200);
    assert.ok(inspCatalog.body.items.some((i) => i.id === oilPart.body.item.id && i.unitPrice === 2400));

    // Pending New Item Request was created from earlier manual service ("Throttle Body Cleaning")
    const reqListBefore = await admin.get("/admin/parts/requests?status=pending");
    assert.equal(reqListBefore.status, 200);
    const manualReq = reqListBefore.body.items.find((r) => r.name === "Throttle Body Cleaning");
    assert.ok(manualReq);

    // New booking uses bundled package; inspector picks catalog part (price auto-set from catalog regardless of tampered client price) + manual part request
    const secondBooking = await secondBrowser.post("/customer/bookings", {
        vehicleId: veh.body.vehicle.id,
        packageId: bundledPkg.body.servicePackage.id,
        location: { label: "Office", formattedAddress: "Military Rd, Mumbai", lat: 19.1175, lng: 72.8837 },
        scheduledDate: futureDate(2),
        timeSlot: "12:00-15:00"
    });
    assert.equal(secondBooking.status, 201);
    const offer2Id = (await inspector.get("/inspector/assignments")).body.incoming[0].id;
    assert.equal((await inspector.post(`/inspector/assignments/${offer2Id}/accept`, {})).status, 200);
    const otp2 = (await secondBrowser.get("/customer/bookings")).body.items[0].inspectionOtp;
    const report2 = await inspector.post(`/inspector/assignments/${offer2Id}/report`, {
        otp: otp2,
        findings: "Checked bundled items and added catalog oil + manual cabin sensor.",
        planModified: true,
        modifiedPackagePrice: 2150,
        retainedChecklistItems: ["Synthetic Oil 5W-30"],
        removedChecklistItems: ["Engine Flush Service"],
        addedCustomServices: [],
        requiresParts: true,
        requiredParts: [
            { catalogItemId: oilPart.body.item.id, name: "Synthetic Oil 5W-30", quantity: 1, estimatedUnitCost: 1 },
            { name: "O2 Exhaust Sensor", quantity: 1, estimatedUnitCost: 1850, isManualNewItem: true, notes: "Not in list" }
        ],
        estimatedLaborCost: 250
    });
    assert.equal(report2.status, 200);

    // Authoritative catalog price (2400) was enforced instead of client tampered 1
    const booking2Detail = (await secondBrowser.get("/customer/bookings")).body.items[0];
    assert.equal(booking2Detail.inspectionReport.requiredParts[0].estimatedUnitCost, 2400);
    assert.equal(booking2Detail.inspectionReport.requiredParts[1].name, "O2 Exhaust Sensor");

    // Admin reviews, edits price (1850 -> 1950), and accepts manual part request into catalog
    const reqListAfter = await admin.get("/admin/parts/requests?status=pending");
    const sensorReq = reqListAfter.body.items.find((r) => r.name === "O2 Exhaust Sensor");
    assert.ok(sensorReq);
    const acceptedSensor = await admin.post(`/admin/parts/requests/${sensorReq.id}/accept`, {
        name: "O2 Exhaust Sensor",
        itemType: "part",
        unitPrice: 1950,
        unit: "unit",
        adminNotes: "Verified OEM price"
    });
    assert.equal(acceptedSensor.status, 200);
    assert.equal(acceptedSensor.body.item.unitPrice, 1950);

    const inspCatalogAfter = await inspector.get("/inspector/catalog-items");
    assert.ok(inspCatalogAfter.body.items.some((i) => i.name === "O2 Exhaust Sensor" && i.unitPrice === 1950));

    // Customer cancelling AFTER inspector accepts clears the inspector's active Assigned queue immediately
    const thirdBooking = await secondBrowser.post("/customer/bookings", {
        vehicleId: veh.body.vehicle.id,
        packageId: bundledPkg.body.servicePackage.id,
        location: { label: "Office", formattedAddress: "Military Rd, Mumbai", lat: 19.1175, lng: 72.8837 },
        scheduledDate: futureDate(3),
        timeSlot: "09:00-12:00"
    });
    assert.equal(thirdBooking.status, 201);
    const offer3Id = (await inspector.get("/inspector/assignments")).body.incoming[0].id;
    assert.equal((await inspector.post(`/inspector/assignments/${offer3Id}/accept`, {})).status, 200);
    assert.equal((await inspector.get("/inspector/assignments")).body.assigned.length, 1);

    const cancelRes = await secondBrowser.post(`/customer/bookings/${thirdBooking.body.booking.id}/cancel`, {
        reason: "Changed plans"
    });
    assert.equal(cancelRes.status, 200);
    const inspAssignAfterCancel = await inspector.get("/inspector/assignments");
    assert.equal(inspAssignAfterCancel.body.assigned.length, 0);
});
