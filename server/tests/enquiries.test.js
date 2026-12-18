import test from "node:test";
import assert from "node:assert/strict";
import User from "../models/User.js";
import { updateServiceCoverage } from "../models/ServiceSettings.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { findNearestEligibleStaff } from "../services/assignmentEngine.js";
import { initializeAdmin, seedRole } from "../scripts/seedAccounts.js";
import { openAuthApi, openAuthDatabase } from "./authHarness.js";

test("guest enquiries, admin-only replies and service distance settings", { timeout: 240_000 }, async (suite) => {
    const closeDatabase = await openAuthDatabase();
    suite.after(closeDatabase);
    const api = await openAuthApi();
    suite.after(api.close);
    const password = "CarSarthi test password!";
    const adminEmail = "support-admin@example.test";
    const customerEmail = "coverage-customer@example.test";
    await initializeAdmin({ name: "Support Admin", email: adminEmail, password });
    await seedRole({ name: "Coverage Customer", email: customerEmail, password }, "customer");
    const guest = api.browser();
    const admin = api.browser();
    const customer = api.browser();
    assert.equal((await admin.post("/auth/login", { email: adminEmail, password })).status, 200);
    assert.equal((await customer.post("/auth/login", { email: customerEmail, password })).status, 200);

    await suite.test("guests can contact support; admins can view and send an escaped Brevo reply", async () => {
        const input = {
            name: "Guest Customer", email: "guest-enquiry@example.test", phone: "+91 98765 43210",
            subject: "Booking question", message: "Can you confirm the expected inspection duration?"
        };
        assert.equal((await guest.request("/public/enquiries", { body: input })).status, 403);
        assert.equal((await guest.post("/public/enquiries", { ...input, phone: "invalid" })).status, 400);
        assert.equal((await guest.post("/public/enquiries", input)).status, 201);
        assert.equal(api.messages.length, 0);
        assert.equal((await guest.request("/admin/enquiries")).status, 401);
        assert.equal((await customer.request("/admin/enquiries")).status, 403);

        const inbox = await admin.request("/admin/enquiries");
        assert.equal(inbox.status, 200);
        const [item] = inbox.body.items;
        assert.equal(item.phone, "+919876543210");
        assert.equal(item.message, input.message);
        const replyPath = `/admin/enquiries/${item.id}/reply-email`;
        const reply = { message: "Thanks! <tag> will be treated as text." };
        assert.equal((await customer.post(replyPath, reply)).status, 403);
        assert.equal((await admin.post(replyPath, { ...reply, recipient: adminEmail })).status, 400);
        const result = await admin.post(replyPath, reply);
        assert.equal(result.status, 200);
        assert.equal(result.body.emailReply.status, "accepted");
        assert.equal(api.messages.length, 1);
        assert.equal(api.messages[0].recipient, input.email);
        assert.equal(api.messages[0].subject, "Re: Booking question");
        assert.match(api.messages[0].htmlContent, /&lt;tag&gt;/);
        assert.equal((await admin.request("/admin/enquiries")).body.items[0].emailReply.message, reply.message);
        const searchHit = await admin.request("/admin/enquiries?status=accepted&q=Booking");
        assert.equal(searchHit.status, 200);
        assert.equal(searchHit.body.items.length, 1);
        assert.equal(searchHit.body.counts.replied, 1);
        assert.equal(searchHit.body.counts.pending, 0);
    });

    await suite.test("the saved coverage centre determines which bookings can receive staff offers", async () => {
        const settingsPath = "/admin/settings/service";
        const center = { lat: 12.9716, lng: 77.5946 };
        const patchRadius = async (client, value, serviceCenter = center) => client.request(settingsPath, {
            method: "PATCH",
            csrf: await client.token(),
            body: { maxServiceRadiusKm: value, serviceCenter }
        });
        assert.deepEqual((await admin.request(settingsPath)).body, { maxServiceRadiusKm: null, serviceCenter: null });
        assert.equal((await customer.request(settingsPath)).status, 403);
        assert.equal((await patchRadius(customer, 5)).status, 403);
        assert.equal((await patchRadius(admin, -1)).status, 400);
        assert.equal((await patchRadius(admin, 0)).status, 400);
        for (const invalid of [null, { lat: 10 }, { lat: 91, lng: 0 }, { lat: 0, lng: -181 }, { lat: null, lng: 0 }]) {
            assert.equal((await patchRadius(admin, 5, invalid)).status, 400);
        }

        for (const role of ["inspector", "technician"]) {
            const email = `coverage-${role}@example.test`;
            await seedRole({ name: `Coverage ${role}`, email, password }, role);
            const user = await User.findOne({ email });
            await StaffProfile.create({
                userId: user._id, role, employeeId: `test-${role}`,
                employmentStatus: "active", availabilityStatus: "available", supportedVehicleCategories: ["sedan"],
                lastKnownLocation: { lat: 13.04, lng: 77.5946 }
            });
        }

        const serviceRequest = { location: center, vehicleSnapshot: { vehicleCategory: "sedan" } };
        const outside = { ...serviceRequest, location: { lat: 13.0167, lng: center.lng } }; // 5.015 km from the pin
        await updateServiceCoverage({ maxServiceRadiusKm: 5, serviceCenter: null });
        for (const role of ["inspector", "technician"]) {
            assert.equal(await findNearestEligibleStaff({ serviceRequest, role }), null);
        }
        assert.equal((await patchRadius(admin, 5)).status, 200);
        assert.deepEqual((await admin.request(settingsPath)).body, { maxServiceRadiusKm: 5, serviceCenter: center });
        for (const role of ["inspector", "technician"]) {
            // The staff member is 7.6 km from the centre and closer to the excluded address.
            assert.equal((await findNearestEligibleStaff({ serviceRequest, role })).distanceKm, 7.6);
            assert.equal(await findNearestEligibleStaff({ serviceRequest: outside, role }), null);
        }
        assert.equal((await patchRadius(admin, 5, outside.location)).status, 200);
        assert.equal(await findNearestEligibleStaff({ serviceRequest }), null);
        assert.ok(await findNearestEligibleStaff({ serviceRequest: outside }));
        assert.equal((await patchRadius(admin, null, null)).body.maxServiceRadiusKm, null);
        assert.ok(await findNearestEligibleStaff({ serviceRequest }));
    });
});
