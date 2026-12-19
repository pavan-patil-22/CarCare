import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { AssignmentRequest } from "../models/AssignmentRequest.js";
import { ServiceRequest } from "../models/ServiceRequest.js";
import User from "../models/User.js";
import { StaffProfile } from "../models/StaffProfile.js";
import { ServicePackage } from "../models/ServicePackage.js";
import { generateCurrentTotpCode } from "../utills/mfa.js";
import { initializeAdmin, seedRole } from "../scripts/seedAccounts.js";
import { authTestEnv, openAuthApi, openAuthDatabase } from "./authHarness.js";

const password = "AdminStrongPassword!2026";
const staffPassword = "StaffStrongPassword!2026";
const nextAdminPassword = "UpdatedAdminPassword!2026";

const makeBrowserWithHelpers = (api) => {
    const client = api.browser();
    const requestWithMethod = async (method, endpoint, body, { csrf } = {}) => {
        const token = csrf ?? (method === "GET" ? undefined : await client.token());
        const headers = {
            origin: authTestEnv.CLIENT_URL,
            cookie: [...client.cookies].map(([k, v]) => `${k}=${v}`).join("; ")
        };
        if (body !== undefined) headers["content-type"] = "application/json";
        if (token) headers["x-csrf-token"] = token;

        const res = await fetch(`${api.origin}/api${endpoint}`, {
            method,
            body: body === undefined ? undefined : JSON.stringify(body),
            headers
        });
        for (const entry of res.headers.getSetCookie()) {
            const [pair] = entry.split(";");
            const idx = pair.indexOf("=");
            const k = pair.slice(0, idx);
            const v = pair.slice(idx + 1);
            if (v) client.cookies.set(k, v);
            else client.cookies.delete(k);
        }
        return {
            status: res.status,
            body: res.status === 204 ? null : await res.json()
        };
    };
    return {
        ...client,
        get: (ep) => requestWithMethod("GET", ep),
        post: (ep, body) => requestWithMethod("POST", ep, body),
        put: (ep, body) => requestWithMethod("PUT", ep, body),
        patch: (ep, body) => requestWithMethod("PATCH", ep, body),
        del: (ep) => requestWithMethod("DELETE", ep)
    };
};

test("CarSarthi complete admin management module APIs", { timeout: 240_000 }, async (suite) => {
    const closeDatabase = await openAuthDatabase();
    suite.after(closeDatabase);
    const api = await openAuthApi();
    suite.after(api.close);

    assert.equal(await initializeAdmin({ name: "Main Admin", email: "admin@carsarthi.test", password }), true);
    assert.equal(await seedRole({ name: "Customer One", email: "customer@carsarthi.test", password }, "customer"), true);

    await suite.test("enforces admin RBAC and blocks role escalation", async () => {
        const customerClient = makeBrowserWithHelpers(api);
        const login = await customerClient.post("/auth/login", { email: "customer@carsarthi.test", password });
        assert.equal(login.status, 200);
        assert.equal((await customerClient.get("/admin/dashboard")).status, 403);
        assert.equal((await customerClient.get("/admin/customers")).status, 403);
        assert.equal((await customerClient.post("/admin/categories", { name: "Test" })).status, 403);

        const adminClient = makeBrowserWithHelpers(api);
        assert.equal((await adminClient.post("/auth/login", { email: "admin@carsarthi.test", password })).status, 200);
        assert.equal((await adminClient.patch("/admin/profile", { name: "Main Admin", role: "customer" })).status, 400);
        assert.equal((await adminClient.post("/auth/logout", {})).status, 204);
    });

    await suite.test("admin profile, password rotation, email change, sessions, and TOTP MFA + recovery work", async () => {
        const adminA = makeBrowserWithHelpers(api);
        const adminB = makeBrowserWithHelpers(api);
        assert.equal((await adminA.post("/auth/login", { email: "admin@carsarthi.test", password })).status, 200);
        assert.equal((await adminB.post("/auth/login", { email: "admin@carsarthi.test", password })).status, 200);

        const profileUpdate = await adminA.patch("/admin/profile", { name: "Primary Admin", phone: "+919876543210" });
        assert.equal(profileUpdate.status, 200);
        assert.equal(profileUpdate.body.profile.name, "Primary Admin");

        const sessionsRes = await adminA.get("/admin/security/sessions");
        assert.equal(sessionsRes.status, 200);
        assert.equal(sessionsRes.body.sessions.length, 2);
        const otherSession = sessionsRes.body.sessions.find((s) => !s.isCurrent);
        assert.ok(otherSession);
        assert.equal((await adminA.del(`/admin/security/sessions/${otherSession.id}`)).status, 200);
        assert.equal((await adminB.get("/auth/me")).status, 401);

        // Log in a third browser & verify revoke-others requires reauth and revokes it
        const adminTemp = makeBrowserWithHelpers(api);
        assert.equal((await adminTemp.post("/auth/login", { email: "admin@carsarthi.test", password })).status, 200);
        assert.equal((await adminA.post("/admin/security/sessions/revoke-others", { currentPassword: password })).status, 200);
        assert.equal((await adminTemp.get("/auth/me")).status, 401);

        // Start MFA setup and confirm with real TOTP code
        const setup = await adminA.post("/admin/security/mfa/setup", {});
        assert.equal(setup.status, 200);
        assert.ok(setup.body.secret);
        assert.match(setup.body.otpauthUri, /^otpauth:\/\/totp\//);

        const code1 = generateCurrentTotpCode(setup.body.secret);
        const confirmMfa = await adminA.post("/admin/security/mfa/confirm", { currentPassword: password, code: code1 });
        assert.equal(confirmMfa.status, 200);
        assert.equal(confirmMfa.body.recoveryCodes.length, 10);

        // Password change requires reauth + MFA
        assert.equal((await adminA.post("/admin/security/change-password", {
            currentPassword: password,
            newPassword: nextAdminPassword,
            confirmPassword: nextAdminPassword
        })).body.code, "MFA_CODE_REQUIRED");

        // Use a fresh recovery code for password change (since same TOTP step cannot be replayed!)
        const recoveryForPwd = confirmMfa.body.recoveryCodes[0];
        const pwdChanged = await adminA.post("/admin/security/change-password", {
            currentPassword: password,
            newPassword: nextAdminPassword,
            confirmPassword: nextAdminPassword,
            mfaCode: recoveryForPwd
        });
        assert.equal(pwdChanged.status, 200);

        // Sign in with MFA challenge in a fresh browser using another recovery code
        const adminC = makeBrowserWithHelpers(api);
        const mfaChallenge = await adminC.post("/auth/login", { email: "admin@carsarthi.test", password: nextAdminPassword });
        assert.equal(mfaChallenge.status, 202);
        assert.equal(mfaChallenge.body.mfaRequired, true);
        // Reusing already consumed recovery code fails
        assert.equal((await adminC.post("/auth/login/mfa", { code: recoveryForPwd })).status, 401);
        // Unused recovery code succeeds
        const mfaComplete = await adminC.post("/auth/login/mfa", { code: confirmMfa.body.recoveryCodes[1] });
        assert.equal(mfaComplete.status, 200);
        assert.equal(mfaComplete.body.user.role, "admin");

        // Request email change & confirm via fragment token
        const emailReq = await adminC.post("/admin/security/email-change", {
            newEmail: "admin-new@carsarthi.test",
            currentPassword: nextAdminPassword,
            mfaCode: confirmMfa.body.recoveryCodes[2]
        });
        assert.equal(emailReq.status, 202);
        const verifyEmailMsg = api.messages.find((m) => m.recipient === "admin-new@carsarthi.test");
        assert.ok(verifyEmailMsg);
        const noticePrevMsg = api.messages.filter((m) => m.recipient === "admin@carsarthi.test" && m.subject === "Email change requested");
        assert.equal(noticePrevMsg.length, 1);

        const emailToken = verifyEmailMsg.textContent.match(/#token=([a-zA-Z\d_-]{43})/)[1];
        assert.equal((await adminC.post("/auth/email-change/confirm", { token: emailToken })).status, 200);
        assert.equal((await adminC.get("/auth/me")).status, 401);

        // Re-authenticate with new email + MFA recovery code & disable MFA for clean test state
        const loginNew = await adminC.post("/auth/login", { email: "admin-new@carsarthi.test", password: nextAdminPassword });
        assert.equal(loginNew.status, 202);
        assert.equal((await adminC.post("/auth/login/mfa", { code: confirmMfa.body.recoveryCodes[3] })).status, 200);
        assert.equal((await adminC.post("/admin/security/mfa/disable", {
            currentPassword: nextAdminPassword,
            mfaCode: confirmMfa.body.recoveryCodes[4]
        })).status, 200);
    });

    await suite.test("staff onboarding, inspector & technician management, customer controls, and service catalog work", async () => {
        const admin = makeBrowserWithHelpers(api);
        assert.equal((await admin.post("/auth/login", { email: "admin-new@carsarthi.test", password: nextAdminPassword })).status, 200);

        // Invite inspector & technician
        const inspectorInvite = await admin.post("/admin/staff/inspector", {
            name: "Ravi Inspector",
            email: "ravi.inspector@carsarthi.test",
            phone: "+919811112222",
            qualifications: ["Diploma Auto"],
            yearsOfExperience: 6,
            skills: ["OBD Diagnostics", "Brake Audit"],
            supportedVehicleCategories: ["hatchback", "sedan", "suv"],
            serviceAreas: ["Bengaluru South", "HSR Layout"]
        });
        assert.equal(inspectorInvite.status, 201);
        assert.equal(inspectorInvite.body.staff.employeeId, "CC-INS-0001");
        assert.equal(inspectorInvite.body.staff.invitationStatus, "pending");

        const techInvite = await admin.post("/admin/staff/technician", {
            name: "Kiran Technician",
            email: "kiran.tech@carsarthi.test",
            phone: "+919822223333",
            yearsOfExperience: 4,
            skills: ["Engine Oil Service", "AC Recharge"],
            supportedVehicleCategories: ["sedan", "ev"],
            serviceAreas: ["Bengaluru East"]
        });
        assert.equal(techInvite.status, 201);
        assert.equal(techInvite.body.staff.employeeId, "CC-TEC-0001");

        // Extract inspector invite token, inspect & accept atomically
        const inviteEmail = api.messages.find((m) => m.recipient === "ravi.inspector@carsarthi.test");
        const inviteToken = inviteEmail.textContent.match(/#token=([a-zA-Z\d_-]{43})/)[1];
        const staffBrowser = makeBrowserWithHelpers(api);

        const inspect = await staffBrowser.post("/auth/invitation/inspect", { token: inviteToken });
        assert.equal(inspect.status, 200);
        assert.equal(inspect.body.invitation.employeeId, "CC-INS-0001");

        const accept = await staffBrowser.post("/auth/invitation/accept", {
            token: inviteToken,
            password: staffPassword,
            confirmPassword: staffPassword
        });
        assert.equal(accept.status, 200);
        // Re-using token fails
        assert.equal((await staffBrowser.post("/auth/invitation/accept", {
            token: inviteToken,
            password: staffPassword,
            confirmPassword: staffPassword
        })).status, 400);

        const inspectorProfile = await StaffProfile.findOne({ employeeId: "CC-INS-0001" }).lean();
        assert.equal(inspectorProfile.employmentStatus, "active");

        // Staff logs in, then admin suspends and verifies immediate revocation
        assert.equal((await staffBrowser.post("/auth/login", { email: "ravi.inspector@carsarthi.test", password: staffPassword })).status, 200);
        assert.equal((await admin.post(`/admin/staff/inspector/${inspectorInvite.body.staff.id}/suspend`, { reason: "Audit review" })).status, 200);
        const suspendedMe = await staffBrowser.get("/auth/me");
        assert.equal(suspendedMe.status, 401);
        assert.equal(suspendedMe.body.code, "SESSION_EXPIRED");
        const suspendedLogin = await staffBrowser.post("/auth/login", { email: "ravi.inspector@carsarthi.test", password: staffPassword });
        assert.equal(suspendedLogin.status, 403);
        assert.equal(suspendedLogin.body.code, "ACCOUNT_SUSPENDED");
        assert.equal((await admin.post(`/admin/staff/inspector/${inspectorInvite.body.staff.id}/activate`, {})).status, 200);

        // Revoke pending technician invite and ensure token cannot be accepted
        const techMsg = api.messages.find((m) => m.recipient === "kiran.tech@carsarthi.test");
        const techToken = techMsg.textContent.match(/#token=([a-zA-Z\d_-]{43})/)[1];
        assert.equal((await admin.post(`/admin/staff/technician/${techInvite.body.staff.id}/revoke-invitation`, {})).status, 200);
        assert.equal((await staffBrowser.post("/auth/invitation/accept", {
            token: techToken,
            password: staffPassword,
            confirmPassword: staffPassword
        })).status, 400);

        // Search inspectors by skill and area
        const searched = await admin.get("/admin/staff/inspector?skill=OBD&serviceArea=HSR");
        assert.equal(searched.status, 200);
        assert.equal(searched.body.items.length, 1);

        // Customer management
        const customers = await admin.get("/admin/customers?q=customer");
        assert.equal(customers.status, 200);
        assert.equal(customers.body.items.length, 1);
        const custId = customers.body.items[0].id;
        assert.equal((await admin.patch(`/admin/customers/${custId}`, { name: "Customer Updated", phone: "+919833334444" })).status, 200);
        assert.equal((await admin.post(`/admin/customers/${custId}/deactivate`, { reason: "Requested" })).status, 200);
        assert.equal((await User.findById(custId).lean()).status, "inactive");

        // Service categories & packages
        const cat = await admin.post("/admin/categories", { name: "Periodic Maintenance", description: "Scheduled service", displayOrder: 1, isActive: true });
        assert.equal(cat.status, 201);
        const pkg = await admin.post("/admin/packages", {
            name: "Comprehensive Doorstep Service",
            categoryId: cat.body.category.id,
            summary: "Full oil, filter, and safety check at your doorstep.",
            description: "Complete multi-point vehicle inspection and preventive maintenance at your location.",
            vehicleCategories: ["hatchback", "sedan", "suv"],
            basePrice: 2499,
            currency: "INR",
            estimatedDurationMinutes: 120,
            requiresInspection: true,
            includedChecklist: ["Engine oil replacement", "Brake pad check"],
            warrantyDays: 30,
            isActive: true,
            isFeatured: true
        });
        assert.equal(pkg.status, 201);
        assert.equal(pkg.body.servicePackage.code, "CC-PKG-0001");

        // Toggle inactive & allow deleting any package (even when previously booked; snapshots preserve history)
        assert.equal((await admin.patch(`/admin/packages/${pkg.body.servicePackage.id}/status`, { isActive: false })).status, 200);
        await ServicePackage.updateOne({ _id: pkg.body.servicePackage.id }, { hasBookings: true });

        // Dashboard metrics reflect real DB records
        const dashboard = await admin.get("/admin/dashboard");
        assert.equal(dashboard.status, 200);
        assert.equal(dashboard.body.metrics.customers.total, 1);
        assert.equal(dashboard.body.metrics.inspectors.total, 1);
        assert.equal(dashboard.body.metrics.inspectors.active, 1);
        assert.equal(dashboard.body.metrics.technicians.total, 1);
        assert.equal(dashboard.body.metrics.catalog.totalCategories, 1);
        assert.equal(dashboard.body.metrics.catalog.inactivePackages, 1);
        assert.ok(dashboard.body.recentActivity.length > 0);

        // Delete works even with hasBookings: true
        assert.equal((await admin.del(`/admin/packages/${pkg.body.servicePackage.id}`)).status, 200);
        assert.equal(await ServicePackage.findById(pkg.body.servicePackage.id), null);
        assert.ok(dashboard.body.unavailableModules.length >= 1);
    });
});

test("protected dashboard totals respect dates, legacy offers and repeat assignments", { timeout: 120_000 }, async (t) => {
    const closeDatabase = await openAuthDatabase();
    t.after(closeDatabase);
    const api = await openAuthApi();
    t.after(api.close);
    const login = { email: "overview@example.test", password: "Fictional dashboard password!" };
    await initializeAdmin({ ...login, name: "Overview Admin" });
    await seedRole({ ...login, email: "inspector@example.test", name: "Test Inspector" }, "inspector");
    const { _id: inspectorId } = await User.findOne({ role: "inspector" }).select("_id").lean();
    const admin = api.browser();
    assert.equal((await admin.request("/admin/dashboard/inspectors")).status, 401);
    assert.equal((await admin.post("/auth/login", login)).status, 200);

    const date = "2025-04-01";
    const createdAt = new Date("2025-03-31T18:30:00Z"); // Midnight in India
    const earlier = new Date(createdAt.getTime() - 1);
    const serviceRequestId = new mongoose.Types.ObjectId();
    const base = { assignedInspectorId: inspectorId, createdAt };
    // Include a booking without an offer, and offers without a role from older records.
    await ServiceRequest.collection.insertMany([
        { ...base, _id: serviceRequestId, bookingReference: "DONE", status: "completed" },
        { ...base, bookingReference: "CANCEL", status: "cancelled" },
        { ...base, bookingReference: "SCHEDULED", createdAt: earlier, scheduledDate: date, status: "inspector_assigned" },
        { ...base, bookingReference: "OLD", createdAt: earlier, status: "completed" }
    ]);
    const offer = { inspectorId, serviceRequestId, createdAt };
    await AssignmentRequest.collection.insertMany([
        { ...offer, status: "accepted" },
        { ...offer, role: "inspector", status: "completed" },
        { ...offer, status: "rejected", createdAt: earlier, respondedAt: createdAt },
        { ...offer, role: "technician", status: "pending" }
    ]);

    const result = await admin.request(`/admin/dashboard?period=date&date=${date}`);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.metrics.bookings, { total: 3, active: 1, completed: 1 });
    assert.deepEqual(result.body.metrics.invoices, { total: 0, totalRevenue: 0 });
    assert.deepEqual(result.body.metrics.enquiries, { total: 0, pending: 0 });
    const [stats] = result.body.inspectorPerformance;
    assert.equal(stats.acceptedCount, 2);
    assert.equal(stats.completedCount, 1);
    assert.equal(stats.rejectedCount, 1);
    assert.equal(stats.pendingCount, 0);
    const allTime = await admin.request("/admin/dashboard/inspectors");
    assert.equal(allTime.body.inspectorPerformance[0].acceptedCount, 3);
    assert.equal(allTime.body.inspectorPerformance[0].completedCount, 2);
});
