import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CustomerAddress } from "../models/CustomerAddress.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { initializeAdmin, seedRole } from "../scripts/seedAccounts.js";
import { inspectionSchedule } from "../utills/bookingSchedule.js";
import { authTestEnv, openAuthApi, openAuthDatabase } from "./authHarness.js";

const password = "BookingTestPassword!2026";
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
    const csrf = async () => {
        const res = await fetch(`${api.origin}/api/auth/csrf`, { headers: { origin, cookie: cookieHeader() } });
        applyCookies(res);
        return (await res.json()).csrfToken;
    };
    const json = async (method, ep, body) => {
        const token = method !== "GET" ? await csrf() : null;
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
            buffer: Buffer.from(await res.arrayBuffer())
        };
    };
    const postForm = async (ep, form) => {
        const token = await csrf();
        const res = await fetch(`${api.origin}/api${ep}`, {
            method: "POST",
            headers: { origin, cookie: cookieHeader(), "x-csrf-token": token },
            body: form
        });
        applyCookies(res);
        return { status: res.status, body: await res.json() };
    };
    return {
        get: (ep) => json("GET", ep),
        raw,
        post: (ep, body) => json("POST", ep, body),
        postForm,
        patch: (ep, body) => json("PATCH", ep, body),
        put: (ep, body) => json("PUT", ep, body),
        del: (ep) => json("DELETE", ep)
    };
};

test("customer booking, saved default address, nearby inspector routing, and Rapido-style inspector reveal", { timeout: 240_000 }, async (suite) => {
    const tempUploads = await fs.mkdtemp(path.join(os.tmpdir(), "carsarthi-booking-uploads-"));
    suite.after(() => fs.rm(tempUploads, { recursive: true, force: true }));

    const closeDatabase = await openAuthDatabase();
    suite.after(closeDatabase);
    const api = await openAuthApi({ ...authTestEnv, UPLOADS_DIR: tempUploads });
    suite.after(api.close);

    assert.equal(await initializeAdmin({ name: "Dispatch Admin", email: "dispatch-admin@carsarthi.test", password }), true);
    assert.equal(await seedRole({ name: "Booking Customer", email: "booking-customer@carsarthi.test", password }, "customer"), true);

    const admin = createBrowser(api, authTestEnv.CLIENT_URL);
    const customer = createBrowser(api, authTestEnv.CLIENT_URL);
    assert.equal((await admin.post("/auth/login", { email: "dispatch-admin@carsarthi.test", password })).status, 200);
    assert.equal((await customer.post("/auth/login", { email: "booking-customer@carsarthi.test", password })).status, 200);

    // Admin creates category, package, company, model, and invites two inspectors
    const cat = await admin.post("/admin/categories", { name: "Inspection & Service", displayOrder: 1, isActive: true });
    const pkg = await admin.post("/admin/packages", {
        name: "Full Doorstep Inspection",
        categoryId: cat.body.category.id,
        description: "Comprehensive doorstep vehicle inspection and preventive service.",
        vehicleCategories: ["suv", "sedan"],
        basePrice: 1799,
        currency: "INR",
        estimatedDurationMinutes: 90,
        isActive: true
    });
    assert.equal(pkg.status, 201);

    const make = await admin.post("/admin/vehicles/makes", { name: "Kia", displayOrder: 1, isActive: true });
    const pngBytes = Buffer.from(
        "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
        "hex"
    );
    const modelForm = new FormData();
    modelForm.append("makeId", make.body.make.id);
    modelForm.append("name", "Seltos");
    modelForm.append("vehicleCategory", "suv");
    modelForm.append("fuelTypes", "petrol,diesel");
    modelForm.append("isActive", "true");
    modelForm.append("image", new Blob([pngBytes], { type: "image/png" }), "seltos.png");
    const model = await admin.postForm("/admin/vehicles/models", modelForm);
    assert.equal(model.status, 201);
    assert.match(model.body.model.imageUrl, /^\/api\/uploads\/models\//);

    // Invite near & far inspectors and accept their invitations
    const inviteAndActivate = async (name, email) => {
        const inv = await admin.post("/admin/staff/inspector", {
            name,
            email,
            phone: "+919800001111",
            yearsOfExperience: 5,
            skills: ["OBD Diagnostics", "Brake Check"],
            supportedVehicleCategories: ["suv", "sedan"],
            serviceAreas: ["Bengaluru"]
        });
        assert.equal(inv.status, 201);
        const msg = api.messages.find((m) => m.recipient === email);
        const token = msg.textContent.match(/#token=([a-zA-Z\d_-]{43})/)[1];
        const browser = createBrowser(api, authTestEnv.CLIENT_URL);
        assert.equal((await browser.post("/auth/invitation/accept", { token, password, confirmPassword: password })).status, 200);
        assert.equal((await browser.post("/auth/login", { email, password })).status, 200);
        return { browser, staff: inv.body.staff };
    };

    const near = await inviteAndActivate("Near Inspector", "near@carsarthi.test");
    const far = await inviteAndActivate("Far Inspector", "far@carsarthi.test");

    // Near inspector sets location ~1.5km from Indiranagar [12.9716, 77.5946]
    assert.equal((await near.browser.patch("/inspector/availability", {
        availabilityStatus: "available",
        lastKnownLocation: { label: "MG Road", lat: 12.9756, lng: 77.6066 }
    })).status, 200);

    // Far inspector sets location ~35km away
    assert.equal((await far.browser.patch("/inspector/availability", {
        availabilityStatus: "available",
        lastKnownLocation: { label: "Airport Road", lat: 13.1986, lng: 77.7066 }
    })).status, 200);

    // Customer adds vehicle and creates booking with map coordinates + saved default address + additional notes
    const veh = await customer.post("/customer/vehicles", {
        makeId: make.body.make.id,
        modelId: model.body.model.id,
        fuelType: "petrol",
        registrationNumber: "KA05XY9999",
        year: 2024,
        color: "Pearl White",
        nickname: "Family SUV",
        ownershipType: "own",
        isPrimary: true
    });
    assert.equal(veh.status, 201);

    const bookingInput = {
        vehicleId: veh.body.vehicle.id,
        packageId: pkg.body.servicePackage.id,
        location: {
            label: "Home",
            formattedAddress: "42 100ft Road, Indiranagar, Bengaluru",
            landmark: "Near Metro",
            city: "Bengaluru",
            postalCode: "560038",
            lat: 12.9716,
            lng: 77.5946
        },
        saveAddress: true,
        setAsDefaultAddress: true,
        scheduledDate: futureDate(1),
        timeSlot: "09:00-12:00",
        customerNotes: "AC cooling is weak and front left brake squeaks."
    };
    const schedule = await customer.get(`/customer/bookings/schedule?date=${bookingInput.scheduledDate}`);
    assert.equal(schedule.body.timeZone, "Asia/Kolkata");
    assert.ok(schedule.body.slots.every((slot) => slot.selectable));
    const past = await customer.post("/customer/bookings", { ...bookingInput, scheduledDate: "2020-01-01" });
    assert.equal(past.status, 400);
    assert.equal(past.body.code, "INVALID_SCHEDULE");
    const invalid = await customer.post("/customer/bookings", { ...bookingInput, scheduledDate: "2099-02-30" });
    assert.equal(invalid.body.code, "INVALID_SCHEDULE");
    const coverage = { maxServiceRadiusKm: 5, serviceCenter: { lat: 12.9716, lng: 77.5946 } };
    const checkPath = "/customer/bookings/check-coverage";
    const farPoint = { lat: 13.1986, lng: 77.7066 };
    assert.deepEqual((await customer.post(checkPath, farPoint)).body, { covered: true });
    assert.equal((await admin.patch("/admin/settings/service", coverage)).status, 200);
    assert.equal((await customer.post(checkPath, { lat: null, lng: 0 })).status, 400);
    assert.deepEqual((await customer.post(checkPath, coverage.serviceCenter)).body, { covered: true });
    assert.deepEqual((await customer.post(checkPath, farPoint)).body, { covered: false });
    const outside = await customer.post("/customer/bookings", {
        ...bookingInput, location: { ...bookingInput.location, ...farPoint }
    });
    assert.equal(outside.status, 400);
    assert.equal(outside.body.code, "OUTSIDE_SERVICE_AREA");
    assert.equal((await customer.get("/customer/bookings")).body.items.length, 0);
    assert.equal(await CustomerAddress.countDocuments(), 0);
    const bookingRes = await customer.post("/customer/bookings", bookingInput);
    assert.equal(bookingRes.status, 201);
    assert.equal(bookingRes.body.booking.status, "inspector_offered");
    assert.equal(bookingRes.body.booking.assignedInspector, null);
    assert.equal(bookingRes.body.booking.customerNotes, "AC cooling is weak and front left brake squeaks.");
    assert.equal(bookingRes.body.booking.packageSnapshot.description, pkg.body.servicePackage.description);

    // Default address saved (only 1 default)
    const addrs = await customer.get("/customer/addresses");
    assert.equal(addrs.body.items.length, 1);
    assert.equal(addrs.body.items[0].isDefault, true);
    assert.equal(await CustomerAddress.countDocuments({ isDefault: true }), 1);

    // Only Near Inspector got the offer; Far Inspector has 0 offers
    const nearOffers = await near.browser.get("/inspector/assignments");
    const farOffers = await far.browser.get("/inspector/assignments");
    assert.equal(nearOffers.body.incoming.length, 1);
    assert.equal(farOffers.body.incoming.length, 0);
    assert.ok(nearOffers.body.incoming[0].distanceKm < 5);

    // Near Inspector declines -> automatically routes to Far Inspector
    assert.equal((await near.browser.post(`/inspector/assignments/${nearOffers.body.incoming[0].id}/reject`, {
        reason: "Stuck in traffic"
    })).status, 200);

    const farOffersAfter = await far.browser.get("/inspector/assignments");
    assert.equal(farOffersAfter.body.incoming.length, 1);

    // Far Inspector accepts -> Customer sees assignedInspector details (Rapido-style) AND 6-digit inspectionOtp
    assert.equal((await far.browser.post(`/inspector/assignments/${farOffersAfter.body.incoming[0].id}/accept`, {})).status, 200);

    const custBookings = await customer.get("/customer/bookings");
    const assigned = custBookings.body.items[0];
    assert.equal(assigned.status, "inspector_assigned");
    assert.ok(assigned.assignedInspector);
    assert.equal(assigned.assignedInspector.name, "Far Inspector");
    assert.equal(assigned.assignedInspector.employeeId, far.staff.employeeId);
    assert.ok(assigned.assignedInspector.distanceKm > 10);
    assert.match(assigned.inspectionOtp, /^\d{6}$/);
    const home = await customer.get("/customer/dashboard");
    assert.equal(home.status, 200);
    assert.equal(home.body.vehicles[0].id, veh.body.vehicle.id);
    assert.equal(home.body.bookings[0].vehicleId, veh.body.vehicle.id);
    assert.equal(home.body.bookings[0].inspectionOtp, assigned.inspectionOtp);
    assert.doesNotMatch(JSON.stringify(home.body), /OtpHash|OtpEnc|customerNotes|assignedInspector/);
    assert.equal((await near.browser.get("/customer/dashboard")).status, 403);

    // Verify pre-existing inspector_assigned booking without OTP gets backfilled automatically
    const { ServiceRequest } = await import("../models/ServiceRequest.js");
    await ServiceRequest.updateOne(
        { _id: assigned.id },
        { $unset: { inspectionOtpHash: "", inspectionOtpEnc: "" } }
    );
    const backfilledBooking = (await customer.get("/customer/bookings")).body.items[0];
    assert.match(backfilledBooking.inspectionOtp, /^\d{6}$/);
    assigned.inspectionOtp = backfilledBooking.inspectionOtp;

    // Invite & make a Technician available before inspector submits report
    const techInv = await admin.post("/admin/staff/technician", {
        name: "Near Technician",
        email: "near-tech@carsarthi.test",
        phone: "+919800002222",
        yearsOfExperience: 7,
        skills: ["Brake Service", "General Maintenance"],
        supportedVehicleCategories: ["suv", "sedan"],
        serviceAreas: ["Bengaluru"]
    });
    assert.equal(techInv.status, 201);
    const techMsg = api.messages.find((m) => m.recipient === "near-tech@carsarthi.test");
    const techToken = techMsg.textContent.match(/#token=([a-zA-Z\d_-]{43})/)[1];
    const techBrowser = createBrowser(api, authTestEnv.CLIENT_URL);
    assert.equal((await techBrowser.post("/auth/invitation/accept", { token: techToken, password, confirmPassword: password })).status, 200);
    assert.equal((await techBrowser.post("/auth/login", { email: "near-tech@carsarthi.test", password })).status, 200);
    assert.equal((await techBrowser.patch("/inspector/availability", { availabilityStatus: "available" })).status, 403);
    assert.equal((await techBrowser.patch("/technician/availability", {
        availabilityStatus: "available",
        lastKnownLocation: { label: "Domlur", lat: 12.9616, lng: 77.6387 }
    })).status, 200);

    // Far inspector sees assigned job; wrong OTP is rejected; valid OTP + required parts dispatches technician
    const farAssigned = await far.browser.get("/inspector/assignments");
    assert.equal(farAssigned.body.assigned.length, 1);
    const inspAssignId = farAssigned.body.assigned[0].id;
    const wrongOtp = assigned.inspectionOtp === "000000" ? "999999" : "000000";
    assert.equal((await far.browser.post(`/inspector/assignments/${inspAssignId}/report`, {
        otp: wrongOtp,
        findings: "Front brake pads worn below 2mm.",
        recommendedServices: ["Front brake pad replacement"],
        requiresParts: true,
        requiredParts: [{ name: "Front Brake Pad Set", quantity: 1, estimatedUnitCost: 2200, notes: "OEM" }],
        estimatedLaborCost: 500
    })).status, 400);

    const reportRes = await far.browser.post(`/inspector/assignments/${inspAssignId}/report`, {
        otp: assigned.inspectionOtp,
        findings: "Front brake pads worn below 2mm.",
        recommendedServices: ["Front brake pad replacement"],
        requiresParts: true,
        requiredParts: [{ name: "Front Brake Pad Set", quantity: 1, estimatedUnitCost: 2200, notes: "OEM" }],
        estimatedLaborCost: 500
    });
    assert.equal(reportRes.status, 200);
    assert.equal(reportRes.body.awaitingCustomerApproval, true);

    // Far inspector is freed back to available; customer sees report + awaiting approval; technician NOT dispatched yet!
    const freedInspector = await StaffProfile.findOne({ employeeId: far.staff.employeeId }).lean();
    assert.equal(freedInspector.availabilityStatus, "available");

    const custAfterReport = (await customer.get("/customer/bookings")).body.items[0];
    assert.equal(custAfterReport.status, "awaiting_customer_approval");
    assert.equal(custAfterReport.quotationDecision.decision, "pending");
    assert.equal(custAfterReport.inspectionOtp, null);
    assert.equal(custAfterReport.inspectionReport.estimatedTotalCost, 2700);
    const summary = (await customer.get("/customer/dashboard")).body.bookings[0];
    assert.deepEqual(summary.quote, custAfterReport.quote);
    assert.equal(summary.inspectionOtp, null);
    assert.equal(summary.inspectionReport, undefined);
    assert.equal(custAfterReport.inspectionReport.requiredParts[0].name, "Front Brake Pad Set");
    const updates = await customer.get("/customer/bookings/updates");
    assert.equal(updates.status, 200);
    assert.deepEqual(updates.body.items, [{
        id: custAfterReport.id,
        bookingReference: custAfterReport.bookingReference,
        status: "awaiting_customer_approval",
        hasReport: true
    }]);

    const techBeforeApproval = await techBrowser.get("/technician/assignments");
    assert.equal(techBeforeApproval.body.incoming.length, 0);

    // Customer approves the quotation -> dispatches to nearest available technician
    const approveRes = await customer.post(`/customer/bookings/${custAfterReport.id}/approve-quotation`, {});
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.booking.status, "technician_offered");
    assert.equal(approveRes.body.booking.quotationDecision.decision, "approved");

    // Technician sees incoming job with inspection report, accepts, and completes with customer serviceOtp
    const techIncoming = await techBrowser.get("/technician/assignments");
    assert.equal(techIncoming.body.incoming.length, 1);
    assert.equal(techIncoming.body.incoming[0].booking.inspectionReport.requiredParts[0].name, "Front Brake Pad Set");
    const techAssignId = techIncoming.body.incoming[0].id;
    assert.equal((await techBrowser.post(`/technician/assignments/${techAssignId}/accept`, {})).status, 200);

    const custWithTech = (await customer.get("/customer/bookings")).body.items[0];
    assert.equal(custWithTech.status, "technician_assigned");
    assert.equal(custWithTech.assignedTechnician.name, "Near Technician");
    assert.match(custWithTech.serviceOtp, /^\d{6}$/);
    assert.equal((await customer.get("/customer/dashboard")).body.bookings[0].serviceOtp, custWithTech.serviceOtp);

    const completeRes = await techBrowser.post(`/technician/assignments/${techAssignId}/complete`, {
        otp: custWithTech.serviceOtp,
        serviceNotes: "Replaced front brake pads and road-tested."
    });
    assert.equal(completeRes.status, 200);
    const invoice = completeRes.body.invoice;
    assert.ok(invoice);
    assert.match(invoice.invoiceNumber, /^CC-INV-\d{5}$/);
    assert.equal(invoice.packageAmount, 1799);
    assert.equal(invoice.laborAmount, 500);
    assert.equal(invoice.partsAmount, 2200);
    assert.equal(invoice.totalAmount, 4499);
    assert.equal(invoice.vehicleSnapshot.year, 2024);
    assert.equal(invoice.vehicleSnapshot.color, "Pearl White");
    assert.equal(invoice.vehicleSnapshot.nickname, "Family SUV");
    assert.equal(invoice.vehicleSnapshot.imageUrl, model.body.model.imageUrl);
    assert.equal(invoice.inspectorSnapshot.name, "Far Inspector");
    assert.equal(invoice.inspectorSnapshot.employeeId, far.staff.employeeId);
    assert.equal(invoice.technicianSnapshot.name, "Near Technician");
    assert.equal(invoice.technicianSnapshot.employeeId, techInv.body.staff.employeeId);

    const finalBooking = (await customer.get("/customer/bookings")).body.items[0];
    assert.equal(finalBooking.status, "completed");
    assert.equal(finalBooking.serviceOtp, null);
    assert.ok(finalBooking.completedAt);
    assert.equal(finalBooking.invoice.invoiceNumber, invoice.invoiceNumber);

    const billed = (await customer.get("/customer/dashboard")).body;
    assert.equal(billed.invoices[0].id, invoice.id);
    assert.equal(billed.invoices[0].totalAmount, invoice.totalAmount);
    assert.equal(billed.invoices[0].customerSnapshot, undefined);
    const detailPath = `/customer/invoices/${invoice.id}`;
    assert.deepEqual((await customer.get(detailPath)).body.invoice, finalBooking.invoice);
    await seedRole({ name: "Other Customer", email: "separate@carsarthi.test", password }, "customer");
    const other = createBrowser(api, authTestEnv.CLIENT_URL);
    assert.equal((await other.post("/auth/login", { email: "separate@carsarthi.test", password })).status, 200);
    assert.equal((await other.get(detailPath)).status, 404);
    assert.deepEqual((await other.get("/customer/dashboard")).body, { vehicles: [], bookings: [], invoices: [] });

    const overview = (await admin.get("/admin/dashboard")).body;
    assert.deepEqual(overview.metrics.bookings, { total: 1, active: 0, completed: 1 });
    assert.deepEqual(overview.metrics.invoices, { total: 1, totalRevenue: invoice.totalAmount });
    assert.equal(overview.metrics.customers.active, 2);
    assert.equal((await customer.get("/admin/dashboard/inspectors")).status, 403);
    assert.deepEqual((await admin.get("/admin/dashboard/inspectors")).body.inspectorPerformance, overview.inspectorPerformance);
    const staff = (await admin.get("/admin/staff/inspector?q=OBD&serviceArea=Bengaluru&limit=1")).body;
    assert.equal(staff.pagination.total, 2);
    assert.equal(staff.items.length, 1);
    assert.deepEqual(staff.performanceSummary, { acceptedCount: 1, rejectedCount: 1, completedCount: 1, pendingCount: 0 });
    const inspectorDetails = (await admin.get(`/admin/staff/inspector/${far.staff.id}`)).body.staff;
    assert.equal(inspectorDetails.performance.completedCount, 1);
    assert.equal(inspectorDetails.performance.rejectedCount, 0);

    const freedTech = await StaffProfile.findOne({ employeeId: techInv.body.staff.employeeId }).lean();
    assert.equal(freedTech.availabilityStatus, "available");

    // Invoice email includes PDF attachment
    const invoiceEmail = api.messages.find((m) =>
        m.recipient === "booking-customer@carsarthi.test"
        && m.subject === "Your service invoice is attached"
        && m.textContent.includes(invoice.invoiceNumber)
    );
    assert.ok(invoiceEmail);
    assert.equal(invoiceEmail.attachments.length, 1);
    assert.equal(invoiceEmail.attachments[0].name, `${invoice.invoiceNumber}.pdf`);
    assert.ok(Buffer.from(invoiceEmail.attachments[0].content).subarray(0, 5).toString("utf8") === "%PDF-");

    // PDF download works for technician, customer, and admin (and fails for inspector)
    for (const [actor, path] of [
        [techBrowser, `/technician/invoices/${invoice.id}/pdf`],
        [customer, `/customer/invoices/${invoice.id}/pdf`],
        [admin, `/admin/invoices/${invoice.id}/pdf`]
    ]) {
        const pdfRes = await actor.raw(path);
        assert.equal(pdfRes.status, 200);
        assert.match(pdfRes.contentType, /application\/pdf/);
        assert.equal(pdfRes.buffer.subarray(0, 5).toString("utf8"), "%PDF-");
    }
    assert.equal((await near.browser.raw(`/technician/invoices/${invoice.id}/pdf`)).status, 403);

    // Admin searchable complete history (customer, inspector, parts, technician, invoice)
    for (const term of ["Booking Customer", far.staff.employeeId, "Brake Pad", "Near Technician", invoice.invoiceNumber]) {
        const searchRes = await admin.get(`/admin/service-requests?q=${encodeURIComponent(term)}`);
        assert.equal(searchRes.status, 200);
        assert.equal(searchRes.body.items.length, 1);
        const rec = searchRes.body.items[0];
        assert.equal(rec.customer.name, "Booking Customer");
        assert.equal(rec.assignedInspector.employeeId, far.staff.employeeId);
        assert.equal(rec.assignedTechnician.name, "Near Technician");
        assert.equal(rec.inspectionReport.requiredParts[0].name, "Front Brake Pad Set");
        assert.equal(rec.invoice.invoiceNumber, invoice.invoiceNumber);
    }

    const adminInvSearch = await admin.get(`/admin/invoices?q=${encodeURIComponent(invoice.invoiceNumber)}`);
    assert.equal(adminInvSearch.status, 200);
    assert.equal(adminInvSearch.body.items.length, 1);

    // Second booking verifies declining quotation prevents technician dispatch
    const booking2Res = await customer.post("/customer/bookings", {
        vehicleId: veh.body.vehicle.id,
        packageId: pkg.body.servicePackage.id,
        location: {
            label: "Home",
            formattedAddress: "42 100ft Road, Indiranagar, Bengaluru",
            lat: 12.9716,
            lng: 77.5946
        },
        scheduledDate: futureDate(2),
        timeSlot: "12:00-15:00"
    });
    assert.equal(booking2Res.status, 201);
    const nearOffers2 = await near.browser.get("/inspector/assignments");
    assert.equal(nearOffers2.body.incoming.length, 1);
    const offer2Id = nearOffers2.body.incoming[0].id;
    assert.equal((await near.browser.post(`/inspector/assignments/${offer2Id}/accept`, {})).status, 200);
    const custB2 = (await customer.get("/customer/bookings")).body.items.find((x) => x.id === booking2Res.body.booking.id);
    assert.equal((await near.browser.post(`/inspector/assignments/${offer2Id}/report`, {
        otp: custB2.inspectionOtp,
        findings: "Minor wiper wear.",
        requiresParts: false,
        estimatedLaborCost: 200
    })).status, 200);

    // Admin Assignments scope filtering: non-completed ("active") shows booking 2 first; closed shows booking 1; all shows both
    const activeAssignments = await admin.get("/admin/service-requests?scope=active");
    assert.equal(activeAssignments.status, 200);
    assert.equal(activeAssignments.body.items.length, 1);
    assert.equal(activeAssignments.body.items[0].bookingReference, custB2.bookingReference);
    assert.equal(activeAssignments.body.summary.active, 1);
    assert.equal(activeAssignments.body.summary.completed, 1);
    assert.equal(activeAssignments.body.summary.total, 2);
    assert.ok(activeAssignments.body.items[0].offerHistory[0].staffName);
    assert.ok(activeAssignments.body.items[0].assignedInspector.employeeId);

    const closedAssignments = await admin.get("/admin/service-requests?scope=closed");
    assert.equal(closedAssignments.status, 200);
    assert.equal(closedAssignments.body.items.length, 1);
    assert.equal(closedAssignments.body.items[0].bookingReference, finalBooking.bookingReference);

    const rejRes = await customer.post(`/customer/bookings/${custB2.id}/reject-quotation`, { reason: "Will defer service" });
    assert.equal(rejRes.status, 200);
    assert.equal(rejRes.body.booking.status, "quotation_rejected");
    assert.equal(rejRes.body.booking.quotationDecision.decision, "rejected");
    assert.equal((await techBrowser.get("/technician/assignments")).body.incoming.length, 0);

    // Multi-job FIFO queue: Near inspector receives two offers, accepts both, and stays busy until final queued job completes
    const loc = { label: "Home", formattedAddress: "42 100ft Road, Indiranagar, Bengaluru", lat: 12.9716, lng: 77.5946 };
    const b3Res = await customer.post("/customer/bookings", { vehicleId: veh.body.vehicle.id, packageId: pkg.body.servicePackage.id, location: loc, scheduledDate: futureDate(3), timeSlot: "09:00-12:00" });
    const b4Res = await customer.post("/customer/bookings", { vehicleId: veh.body.vehicle.id, packageId: pkg.body.servicePackage.id, location: loc, scheduledDate: futureDate(4), timeSlot: "09:00-12:00" });
    assert.equal(b3Res.status, 201);
    assert.equal(b4Res.status, 201);

    const queuePending = (await near.browser.get("/inspector/assignments")).body.incoming;
    assert.equal(queuePending.length, 2);
    const offer3 = queuePending.find((o) => o.booking.id === b3Res.body.booking.id);
    const offer4 = queuePending.find((o) => o.booking.id === b4Res.body.booking.id);
    assert.equal((await near.browser.post(`/inspector/assignments/${offer3.id}/accept`, {})).status, 200);
    assert.equal((await near.browser.post(`/inspector/assignments/${offer4.id}/accept`, {})).status, 200);

    const nearQueue = await near.browser.get("/inspector/assignments");
    assert.equal(nearQueue.body.assigned.length, 2);
    assert.equal(nearQueue.body.assigned[0].id, offer3.id);
    assert.equal(nearQueue.body.assigned[1].id, offer4.id);

    const allCustBookings = (await customer.get("/customer/bookings")).body.items;
    const otp3 = allCustBookings.find((x) => x.id === b3Res.body.booking.id).inspectionOtp;
    const otp4 = allCustBookings.find((x) => x.id === b4Res.body.booking.id).inspectionOtp;
    assert.equal((await near.browser.post(`/inspector/assignments/${offer3.id}/report`, { otp: otp3, findings: "Checked vehicle 3 cleanly.", requiresParts: false, estimatedLaborCost: 0 })).status, 200);
    const midStatus = await StaffProfile.findOne({ employeeId: near.staff.employeeId }).lean();
    assert.equal(midStatus.availabilityStatus, "busy");
    assert.equal((await near.browser.post(`/inspector/assignments/${offer4.id}/report`, { otp: otp4, findings: "Checked vehicle 4 cleanly.", requiresParts: false, estimatedLaborCost: 0 })).status, 200);
    const endStatus = await StaffProfile.findOne({ employeeId: near.staff.employeeId }).lean();
    assert.equal(endStatus.availabilityStatus, "available");

    // Admin manages booking time slots & daily booking limits -> full slot suggests alternative available slots
    const initSlots = await admin.get("/admin/settings/booking-slots");
    assert.equal(initSlots.status, 200);
    assert.equal(initSlots.body.slots.length, 3);

    const saveSlotsRes = await admin.put("/admin/settings/booking-slots", {
        slots: [
            { value: "09:00-12:00", label: "Morning", maxBookings: 1, isActive: true },
            { value: "12:00-15:00", label: "Early afternoon", maxBookings: 5, isActive: true },
            { value: "15:00-18:00", label: "Late afternoon", maxBookings: null, isActive: true },
            { value: "18:00-20:00", label: "Evening", maxBookings: 1, isActive: true }
        ]
    });
    assert.equal(saveSlotsRes.status, 200);
    assert.equal(saveSlotsRes.body.slots.length, 4);

    const targetSlotDate = futureDate(6);
    const firstSlotBooking = await customer.post("/customer/bookings", {
        vehicleId: veh.body.vehicle.id,
        packageId: pkg.body.servicePackage.id,
        location: loc,
        scheduledDate: targetSlotDate,
        timeSlot: "09:00-12:00"
    });
    assert.equal(firstSlotBooking.status, 201);

    const schedAfterFill = await customer.get(`/customer/bookings/schedule?date=${targetSlotDate}`);
    assert.equal(schedAfterFill.status, 200);
    const morningSlot = schedAfterFill.body.slots.find((s) => s.value === "09:00-12:00");
    assert.equal(morningSlot.isFull, true);
    assert.equal(morningSlot.selectable, false);
    assert.equal(morningSlot.remaining, 0);
    assert.ok(schedAfterFill.body.suggestedAlternatives.some((a) => a.value === "18:00-20:00" && a.isSameDay === true));

    const blockedRes = await customer.post("/customer/bookings", {
        vehicleId: veh.body.vehicle.id,
        packageId: pkg.body.servicePackage.id,
        location: loc,
        scheduledDate: targetSlotDate,
        timeSlot: "09:00-12:00"
    });
    assert.equal(blockedRes.status, 409);
    assert.equal(blockedRes.body.code, "SLOT_FULL");
    assert.ok(blockedRes.body.suggestedAlternatives.some((a) => a.value === "18:00-20:00"));

    // Picking suggested custom Evening slot succeeds
    const altSlotRes = await customer.post("/customer/bookings", {
        vehicleId: veh.body.vehicle.id,
        packageId: pkg.body.servicePackage.id,
        location: loc,
        scheduledDate: targetSlotDate,
        timeSlot: "18:00-20:00"
    });
    assert.equal(altSlotRes.status, 201);

    // Cancelling frees the 09:00-12:00 slot capacity again
    await customer.post(`/customer/bookings/${firstSlotBooking.body.booking.id}/cancel`, { reason: "Reschedule" });
    const schedAfterCancel = await customer.get(`/customer/bookings/schedule?date=${targetSlotDate}`);
    assert.equal(schedAfterCancel.body.slots.find((s) => s.value === "09:00-12:00").isFull, false);
    assert.equal(schedAfterCancel.body.slots.find((s) => s.value === "09:00-12:00").remaining, 1);
});
