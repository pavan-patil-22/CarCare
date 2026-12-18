import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import User from "../models/User.js";
import { ServicePackage } from "../models/ServicePackage.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { VehicleMake } from "../models/VehicleMake.js";
import { VehicleModel } from "../models/VehicleModel.js";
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
    const tempUploads = await fs.mkdtemp(path.join(os.tmpdir(), "carsarthi-customplan-uploads-"));
    suite.after(() => fs.rm(tempUploads, { recursive: true, force: true }));

    const closeDatabase = await openAuthDatabase();
    suite.after(closeDatabase);
    const api = await openAuthApi({ ...authTestEnv, UPLOADS_DIR: tempUploads });
    suite.after(api.close);

    const shortPwd = "Pass5";
    assert.equal(await initializeAdmin({ name: "Plan Admin", email: "plan-admin@carsarthi.test", password: shortPwd }), true);
    assert.equal(await seedRole({ name: "Plan Customer", email: "plan-cust@carsarthi.test", password: shortPwd }, "customer"), true);
    assert.equal(await seedRole({ name: "Plan Inspector", email: "plan-insp@carsarthi.test", password: shortPwd }, "inspector"), true);
    assert.equal(await seedRole({ name: "Plan Technician", email: "plan-tech@carsarthi.test", password: shortPwd }, "technician"), true);

    const inspUser = await User.findOne({ email: "plan-insp@carsarthi.test" }).lean();
    const techUser = await User.findOne({ email: "plan-tech@carsarthi.test" }).lean();
    await StaffProfile.create([
        {
            userId: inspUser._id,
            role: "inspector",
            employeeId: "CC-INS-8801",
            yearsOfExperience: 4,
            skills: ["Diagnostics"],
            supportedVehicleCategories: ["hatchback", "sedan", "suv"],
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
            supportedVehicleCategories: ["hatchback", "sedan", "suv"],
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
    assert.equal((await admin.post("/auth/login", { email: "plan-admin@carsarthi.test", password: shortPwd })).status, 200);
    assert.equal((await customer.post("/auth/login", { email: "plan-cust@carsarthi.test", password: shortPwd })).status, 200);
    assert.equal((await inspector.post("/auth/login", { email: "plan-insp@carsarthi.test", password: shortPwd })).status, 200);
    assert.equal((await tech.post("/auth/login", { email: "plan-tech@carsarthi.test", password: shortPwd })).status, 200);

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
    const otpEmail = api.messages.filter((m) => m.recipient === "plan-cust@carsarthi.test" && m.subject === "Verify your email address").at(-1);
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
    assert.equal((await secondBrowser.post("/auth/login", { email: "plan-cust@carsarthi.test", password: "New5!" })).status, 200);

    // Car-wise Parts & Services Catalog + Package Bundle + Package-only Discount + Inspector Car-Wise Auto-Pricing
    const makeDoc = await VehicleMake.create({ name: "Hyundai", slug: "hyundai-plan-test", isActive: true });
    const cretaDoc = await VehicleModel.create({
        makeId: makeDoc._id,
        name: "Creta",
        slug: "creta-plan-test",
        vehicleCategory: "suv",
        fuelTypes: ["petrol"],
        isActive: true
    });
    const swiftMake = await VehicleMake.create({ name: "Suzuki", slug: "suzuki-plan-test", isActive: true });
    const swiftDoc = await VehicleModel.create({
        makeId: swiftMake._id,
        name: "Swift",
        slug: "swift-plan-test",
        vehicleCategory: "hatchback",
        fuelTypes: ["petrol"],
        isActive: true
    });

    const oilPart = await admin.post("/admin/parts", {
        name: "Synthetic Oil 5W-30",
        itemType: "part",
        unitPrice: 2000,
        vehiclePrices: [
            { modelId: String(swiftDoc._id), unitPrice: 1800 },
            { modelId: String(cretaDoc._id), unitPrice: 3200 }
        ],
        unit: "pack"
    });
    assert.equal(oilPart.status, 201);
    const laborSvc = await admin.post("/admin/parts", {
        name: "Engine Flush Service",
        itemType: "service",
        unitPrice: 500,
        vehiclePrices: [
            { modelId: String(swiftDoc._id), unitPrice: 600 },
            { modelId: String(cretaDoc._id), unitPrice: 800 }
        ],
        unit: "service"
    });
    assert.equal(laborSvc.status, 201);

    // Admin selects included parts & services WITHOUT entering a fixed package price, and gives a 10% package discount
    const bundledPkg = await admin.post("/admin/packages", {
        name: "Catalog Bundled Care",
        categoryId: cat.body.category.id,
        description: "Bundled oil pack and flush service priced automatically per selected car.",
        vehicleCategories: ["hatchback", "sedan", "suv"],
        discountType: "percent",
        discountValue: 10,
        currency: "INR",
        estimatedDurationMinutes: 75,
        includedItems: [
            { catalogItemId: oilPart.body.item.id, quantity: 1 },
            { catalogItemId: laborSvc.body.item.id, quantity: 1 }
        ],
        isActive: true
    });
    assert.equal(bundledPkg.status, 201);
    assert.equal(bundledPkg.body.servicePackage.basePrice, 0);
    assert.equal(bundledPkg.body.servicePackage.discountValue, 10);

    // Customer adds Swift (hatchback) -> Swift price = (1800 + 600) - 10% = 2160
    const swiftVeh = await secondBrowser.post("/customer/vehicles", {
        makeId: String(swiftMake._id),
        modelId: String(swiftDoc._id),
        vehicleCategory: "hatchback",
        fuelType: "petrol",
        registrationNumber: "MH02SW1111"
    });
    assert.equal(swiftVeh.status, 201);

    // Inspector lists active catalog items with car-wise prices
    const inspCatalog = await inspector.get("/inspector/catalog-items");
    assert.equal(inspCatalog.status, 200);
    const catalogOil = inspCatalog.body.items.find((i) => i.id === oilPart.body.item.id);
    assert.ok(catalogOil);
    assert.equal(catalogOil.vehiclePrices.length, 2);

    // Pending New Item Request was created from earlier manual service ("Throttle Body Cleaning")
    const reqListBefore = await admin.get("/admin/parts/requests?status=pending");
    assert.equal(reqListBefore.status, 200);
    const manualReq = reqListBefore.body.items.find((r) => r.name === "Throttle Body Cleaning");
    assert.ok(manualReq);

    // Booking uses Swift -> resolved package price is 2160 (2400 - 10% discount)
    const secondBooking = await secondBrowser.post("/customer/bookings", {
        vehicleId: swiftVeh.body.vehicle.id,
        packageId: bundledPkg.body.servicePackage.id,
        location: { label: "Office", formattedAddress: "Military Rd, Mumbai", lat: 19.1175, lng: 72.8837 },
        scheduledDate: futureDate(2),
        timeSlot: "12:00-15:00"
    });
    assert.equal(secondBooking.status, 201);
    assert.equal(secondBooking.body.booking.packageSnapshot.basePrice, 2160);
    assert.equal(secondBooking.body.booking.packageSnapshot.discountAmount, 240);

    const offer2Id = (await inspector.get("/inspector/assignments")).body.incoming[0].id;
    assert.equal((await inspector.post(`/inspector/assignments/${offer2Id}/accept`, {})).status, 200);
    const otp2 = (await secondBrowser.get("/customer/bookings")).body.items[0].inspectionOtp;
    const report2 = await inspector.post(`/inspector/assignments/${offer2Id}/report`, {
        otp: otp2,
        findings: "Added extra catalog oil for Swift + manual O2 sensor.",
        planModified: false,
        requiresParts: true,
        requiredParts: [
            { catalogItemId: oilPart.body.item.id, name: "Synthetic Oil 5W-30", quantity: 1, estimatedUnitCost: 1 },
            { name: "O2 Exhaust Sensor", quantity: 1, estimatedUnitCost: 1850, isManualNewItem: true, notes: "Not in list" }
        ],
        estimatedLaborCost: 250
    });
    assert.equal(report2.status, 200);

    // Authoritative Swift catalog price (1800) was enforced, NOT 3200 (Creta) or 2000 (default) or tampered 1
    const booking2Detail = (await secondBrowser.get("/customer/bookings")).body.items[0];
    assert.equal(booking2Detail.inspectionReport.requiredParts[0].estimatedUnitCost, 1800);
    assert.equal(booking2Detail.inspectionReport.requiredParts[1].name, "O2 Exhaust Sensor");
    assert.equal((await secondBrowser.post(`/customer/bookings/${booking2Detail.id}/approve-quotation`, {})).status, 200);
    const tech2Offer = (await tech.get("/technician/assignments")).body.incoming[0].id;
    assert.equal((await tech.post(`/technician/assignments/${tech2Offer}/accept`, {})).status, 200);
    const techOtp2 = (await secondBrowser.get("/customer/bookings")).body.items[0].serviceOtp;
    const complete2 = await tech.post(`/technician/assignments/${tech2Offer}/complete`, { otp: techOtp2 });
    assert.equal(complete2.status, 200);
    // Package received 10% discount (2160), while additional parts (1800 + 1850 = 3650) received NO discount
    assert.equal(complete2.body.invoice.packageAmount, 2160);
    assert.equal(complete2.body.invoice.partsAmount, 3650);
    assert.equal(complete2.body.invoice.totalAmount, 2160 + 3650 + 250);

    // Admin reviews, edits price (1850 -> 1950), and accepts manual part request into catalog (auto-saves Swift price!)
    const reqListAfter = await admin.get("/admin/parts/requests?status=pending");
    const sensorReq = reqListAfter.body.items.find((r) => r.name === "O2 Exhaust Sensor");
    assert.ok(sensorReq);
    assert.equal(sensorReq.vehicleModelName, "Swift");
    const acceptedSensor = await admin.post(`/admin/parts/requests/${sensorReq.id}/accept`, {
        name: "O2 Exhaust Sensor",
        itemType: "part",
        unitPrice: 1950,
        unit: "unit",
        adminNotes: "Verified OEM price"
    });
    assert.equal(acceptedSensor.status, 200);
    assert.equal(acceptedSensor.body.item.unitPrice, 1950);
    assert.equal(acceptedSensor.body.item.vehiclePrices[0].unitPrice, 1950);

    const inspCatalogAfter = await inspector.get("/inspector/catalog-items");
    assert.ok(inspCatalogAfter.body.items.some((i) => i.name === "O2 Exhaust Sensor" && i.unitPrice === 1950));

    // Customer cancelling AFTER inspector accepts clears the inspector's active Assigned queue immediately
    const thirdBooking = await secondBrowser.post("/customer/bookings", {
        vehicleId: swiftVeh.body.vehicle.id,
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

    // Inspector assignments dynamically hydrate exact car-specific prices (Creta 3200 + 800 = 4000, -10% = 3600) instead of basic/default (2000+500)
    const cretaVeh = await secondBrowser.post("/customer/vehicles", {
        makeId: String(makeDoc._id),
        modelId: String(cretaDoc._id),
        vehicleCategory: "suv",
        fuelType: "petrol",
        registrationNumber: "MH02CR7777"
    });
    assert.equal(cretaVeh.status, 201);
    const cretaBooking = await secondBrowser.post("/customer/bookings", {
        vehicleId: cretaVeh.body.vehicle.id,
        packageId: bundledPkg.body.servicePackage.id,
        location: { label: "Office", formattedAddress: "Military Rd, Mumbai", lat: 19.1175, lng: 72.8837 },
        scheduledDate: futureDate(4),
        timeSlot: "09:00-12:00"
    });
    assert.equal(cretaBooking.status, 201);
    const cretaOffer = (await inspector.get("/inspector/assignments")).body.incoming[0];
    assert.equal(cretaOffer.booking.packageSnapshot.basePrice, 3600);
    assert.equal(cretaOffer.booking.packageSnapshot.includedItems[0].unitPrice, 3200);
    assert.equal(cretaOffer.booking.packageSnapshot.includedItems[1].unitPrice, 800);

    // Inspector picks a specific technician from GET /inspector/technicians -> Customer approves -> Offer routes directly to chosen technician -> Rejects -> Admin reassigns
    assert.equal(await seedRole({ name: "Second Technician", email: "plan-tech2@carsarthi.test", password: shortPwd }, "technician"), true);
    const tech2User = await User.findOne({ email: "plan-tech2@carsarthi.test" }).lean();
    await StaffProfile.create({
        userId: tech2User._id,
        role: "technician",
        employeeId: "CC-TEC-8803",
        yearsOfExperience: 7,
        skills: ["Suspension", "Clutch Service"],
        supportedVehicleCategories: ["hatchback", "sedan", "suv"],
        serviceAreas: ["Mumbai"],
        employmentStatus: "active",
        availabilityStatus: "available",
        lastKnownLocation: { label: "Powai", lat: 19.12, lng: 72.90, updatedAt: new Date() }
    });
    const tech2Browser = createBrowser(api, authTestEnv.CLIENT_URL);
    assert.equal((await tech2Browser.post("/auth/login", { email: "plan-tech2@carsarthi.test", password: shortPwd })).status, 200);

    const inspTechList = await inspector.get("/inspector/technicians");
    assert.equal(inspTechList.status, 200);
    assert.ok(inspTechList.body.items.some((t) => t.employeeId === "CC-TEC-8803" && t.skills.includes("Suspension")));

    assert.equal((await inspector.post(`/inspector/assignments/${cretaOffer.id}/accept`, {})).status, 200);
    const cretaOtp = (await secondBrowser.get("/customer/bookings")).body.items[0].inspectionOtp;
    const cretaReport = await inspector.post(`/inspector/assignments/${cretaOffer.id}/report`, {
        otp: cretaOtp,
        findings: "Suspension check done, assigning Second Technician.",
        planModified: false,
        requiresParts: false,
        estimatedLaborCost: 300,
        preferredTechnicianId: String(tech2User._id)
    });
    assert.equal(cretaReport.status, 200);

    // Admin sees inspector's selected technician even BEFORE customer approves
    const adminPreApproval = await admin.get(`/admin/service-requests?q=${cretaBooking.body.booking.bookingReference}`);
    assert.equal(adminPreApproval.body.items[0].preferredTechnician.employeeId, "CC-TEC-8803");
    assert.equal(adminPreApproval.body.items[0].technicianSelectionSource, "inspector");

    // Customer approves -> request goes directly to Second Technician
    const cretaApprove = await secondBrowser.post(`/customer/bookings/${cretaBooking.body.booking.id}/approve-quotation`, {});
    assert.equal(cretaApprove.status, 200);
    assert.match(cretaApprove.body.message, /selected technician \(Second Technician\)/i);

    const tech2Incoming = (await tech2Browser.get("/technician/assignments")).body.incoming;
    assert.equal(tech2Incoming.length, 1);

    // Second Technician rejects -> Admin changes technician to Plan Technician
    assert.equal((await tech2Browser.post(`/technician/assignments/${tech2Incoming[0].id}/reject`, { reason: "Overloaded today" })).status, 200);
    const adminTechOptions = await admin.get("/admin/technicians/options");
    assert.equal(adminTechOptions.status, 200);
    assert.ok(adminTechOptions.body.items.length >= 2);

    const reassignRes = await admin.post(`/admin/service-requests/${cretaBooking.body.booking.id}/assign-technician`, {
        technicianId: String(techUser._id)
    });
    assert.equal(reassignRes.status, 200);

    const adminAfterReassign = await admin.get(`/admin/service-requests?q=${cretaBooking.body.booking.bookingReference}`);
    assert.equal(adminAfterReassign.body.items[0].technicianSelectionSource, "admin");
    assert.equal(adminAfterReassign.body.items[0].pendingTechnician.employeeId, "CC-TEC-8802");
    assert.ok(adminAfterReassign.body.items[0].offerHistory.some((o) => o.staffEmployeeId === "CC-TEC-8803" && o.status === "rejected"));

    // Technician accepts and updates parts & package during active repair WITHOUT customer re-approval
    const techOffersRes = await tech.get("/technician/assignments");
    assert.equal(techOffersRes.status, 200);
    const finalTechOffer = techOffersRes.body.incoming.find((o) => o.booking.id === cretaBooking.body.booking.id);
    assert.ok(finalTechOffer);

    const techAcceptFinal = await tech.post(`/technician/assignments/${finalTechOffer.id}/accept`, {});
    assert.equal(techAcceptFinal.status, 200);
    assert.equal(techAcceptFinal.body.bookingReference, cretaBooking.body.booking.bookingReference);

    // Technician can read catalog items with car-specific pricing
    const techCatalogRes = await tech.get("/technician/catalog-items");
    assert.equal(techCatalogRes.status, 200);
    assert.ok(techCatalogRes.body.items.some((i) => i.id === oilPart.body.item.id && i.vehiclePrices.length >= 2));

    // Technician modifies package, adds a catalog service (spoofed price overridden by Creta price 800), adds manual part -> no customer approval hold
    const techPatchRes = await tech.patch(`/technician/assignments/${finalTechOffer.id}/items`, {
        planModified: true,
        retainedChecklistItems: ["Synthetic Oil 5W-30"],
        removedChecklistItems: ["Engine Flush Service"],
        modifiedPackagePrice: 2880,
        addedCustomServices: [
            { catalogItemId: laborSvc.body.item.id, name: "Engine Flush Service", estimatedCost: 1 }
        ],
        requiresParts: true,
        requiredParts: [
            { catalogItemId: oilPart.body.item.id, name: "Synthetic Oil 5W-30", quantity: 1, estimatedUnitCost: 1 },
            { name: "Glow Plug Relay", quantity: 1, estimatedUnitCost: 950, isManualNewItem: true }
        ],
        estimatedLaborCost: 400
    });
    assert.equal(techPatchRes.status, 200);
    assert.equal(techPatchRes.body.inspectionReport.addedCustomServices[0].estimatedCost, 800);
    assert.equal(techPatchRes.body.inspectionReport.requiredParts[0].estimatedUnitCost, 3200);

    // Status stays technician_assigned on customer side (never bounces back to awaiting_customer_approval)
    const custAfterTechEdit = await secondBrowser.get("/customer/bookings");
    const cretaLive = custAfterTechEdit.body.items.find((b) => b.id === cretaBooking.body.booking.id);
    assert.equal(cretaLive.status, "technician_assigned");
    assert.ok(cretaLive.serviceOtp);

    // Manual part from technician is queued as New Item Request for Admin
    const pendingReqsAfterTech = await admin.get("/admin/parts/requests?status=pending");
    assert.equal(pendingReqsAfterTech.status, 200);
    assert.ok(pendingReqsAfterTech.body.items.some((r) =>
        r.name === "Glow Plug Relay" &&
        r.suggestedPrice === 950 &&
        r.requestedByName === techUser.name
    ));

    // Technician completes with OTP and updated items flow straight into the invoice
    const finalCompleteRes = await tech.post(`/technician/assignments/${finalTechOffer.id}/complete`, {
        otp: cretaLive.serviceOtp,
        serviceNotes: "Replaced oil, engine flush, and glow plug relay on site."
    });
    assert.equal(finalCompleteRes.status, 200);
    assert.equal(finalCompleteRes.body.invoice.packageAmount, 2880);
    assert.equal(finalCompleteRes.body.invoice.customServicesAmount, 800);
    assert.equal(finalCompleteRes.body.invoice.partsAmount, 4150);
    assert.equal(finalCompleteRes.body.invoice.laborAmount, 400);
    assert.equal(finalCompleteRes.body.invoice.totalAmount, 8230);

    // Inspector declines one new offer so Admin dashboard tracks both accepted and rejected booking counts
    const rejectableBooking = await secondBrowser.post("/customer/bookings", {
        vehicleId: cretaVeh.body.vehicle.id,
        packageId: bundledPkg.body.servicePackage.id,
        location: { label: "Office", formattedAddress: "Military Rd, Mumbai", lat: 19.1175, lng: 72.8837 },
        scheduledDate: futureDate(5),
        timeSlot: "09:00-12:00"
    });
    assert.equal(rejectableBooking.status, 201);
    const inspPendingBeforeReject = await inspector.get("/inspector/assignments");
    const offerToReject = inspPendingBeforeReject.body.incoming.find((o) => o.booking.id === rejectableBooking.body.booking.id);
    assert.ok(offerToReject);
    const rejectOfferRes = await inspector.post(`/inspector/assignments/${offerToReject.id}/reject`, {
        reason: "Schedule conflict"
    });
    assert.equal(rejectOfferRes.status, 200);

    const adminDash = await admin.get("/admin/dashboard");
    assert.equal(adminDash.status, 200);
    assert.ok(Array.isArray(adminDash.body.inspectorPerformance));
    const perfRow = adminDash.body.inspectorPerformance.find((p) => p.employeeId === "CC-INS-8801");
    assert.ok(perfRow);
    assert.equal(perfRow.acceptedCount, 3);
    assert.equal(perfRow.rejectedCount, 1);
    assert.equal(perfRow.completedCount, 3);

    const staffListRes = await admin.get("/admin/staff/inspector");
    assert.equal(staffListRes.status, 200);
    const listedInsp = staffListRes.body.items.find((i) => i.employeeId === "CC-INS-8801");
    assert.ok(listedInsp);
    assert.equal(listedInsp.performance.acceptedCount, 3);
    assert.equal(listedInsp.performance.rejectedCount, 1);
    assert.ok(staffListRes.body.performanceSummary.acceptedCount >= 3);
    assert.ok(staffListRes.body.performanceSummary.rejectedCount >= 1);

    // Admin dashboard day/date/week/month filtering works cleanly
    const dashToday = await admin.get("/admin/dashboard?period=today");
    assert.equal(dashToday.status, 200);
    assert.equal(dashToday.body.filter.period, "today");
    assert.ok(dashToday.body.metrics.bookings.total >= 1);
    assert.ok(dashToday.body.metrics.invoices.totalRevenue > 0);

    const dashPastDate = await admin.get("/admin/dashboard?period=date&date=2020-01-01");
    assert.equal(dashPastDate.status, 200);
    assert.equal(dashPastDate.body.filter.period, "date");
    assert.equal(dashPastDate.body.metrics.bookings.total, 0);
    assert.equal(dashPastDate.body.metrics.invoices.total, 0);
    assert.equal(dashPastDate.body.metrics.invoices.totalRevenue, 0);
});
