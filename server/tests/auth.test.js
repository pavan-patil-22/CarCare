import test from "node:test";
import assert from "node:assert/strict";
import { AuthSession, PendingRegistration } from "../models/auth.js";
import User from "../models/User.js";
import { hashPassword } from "../utills/password.js";
import { digest } from "../utills/auth.js";
import { suspendAccount } from "../services/accountSecurity.js";
import { developmentTarget, initializeAdmin, seedRole } from "../scripts/seedAccounts.js";
import { authTestEnv, openAuthApi, openAuthDatabase } from "./authHarness.js";

const password = "Fictional testing password!";
const changed = "A different test password!";
const signup = (prefix) => ({
    name: "Test Customer",
    email: `${prefix}@example.test`,
    phone: "+12025550123",
    password,
    confirmPassword: password,
    acceptTerms: true
});
const latestOtp = (api, email) => api.messages.filter((message) => message.recipient === email)
    .at(-1).textContent.match(/Verification code: (\d{6})/)[1];
const credentials = (email, value = password) => ({ email, password: value });

test("authentication API with a disposable MongoDB and mocked Brevo", { timeout: 240_000 }, async (suite) => {
    const closeDatabase = await openAuthDatabase();
    suite.after(closeDatabase);
    const api = await openAuthApi();
    suite.after(api.close);

    await suite.test("only the browser that registered can verify and concurrent requests consume one OTP", async () => {
        const client = api.browser();
        const outsider = api.browser();
        const form = signup("register");
        assert.equal((await client.post("/auth/register", { ...form, role: "admin" })).status, 400);
        const registration = await client.post("/auth/register", form);
        assert.equal(registration.status, 202);
        assert.deepEqual(Object.keys(registration.body).sort(), ["message", "resendAfterSeconds"]);
        assert.equal(await User.countDocuments({ email: form.email }), 0);

        const otp = latestOtp(api, form.email);
        const pending = await PendingRegistration.findById(form.email);
        assert.notEqual(pending.otpHash, otp);
        assert.equal((await outsider.post("/auth/verify-email", { email: form.email, otp })).status, 400);
        const wrong = otp === "999999" ? "000000" : "999999";
        assert.equal((await client.post("/auth/verify-email", { email: form.email, otp: wrong })).status, 400);
        assert.equal((await PendingRegistration.findById(form.email)).attempts, 4);

        const csrf = await client.token();
        const body = { email: form.email, otp };
        const outcomes = await Promise.all([
            client.request("/auth/verify-email", { csrf, body }),
            client.request("/auth/verify-email", { csrf, body })
        ]);
        assert.deepEqual(outcomes.map(({ status }) => status).sort(), [200, 400]);
        assert.equal(await User.countDocuments({ email: form.email, role: "customer", isEmailVerified: true }), 1);
        assert.equal((await client.post("/auth/verify-email", body)).status, 400);
        const duplicates = await client.post("/auth/register", form);
        assert.deepEqual(duplicates.body, registration.body);
        assert.equal(api.messages.filter((item) => item.recipient === form.email).length, 2);
    });

    await suite.test("expired, superseded and exhausted OTPs are rejected and resend is capped", async () => {
        const client = api.browser();
        const form = signup("resend");
        await client.post("/auth/register", form);
        const initial = latestOtp(api, form.email);
        await client.post("/auth/resend-otp", { email: form.email });
        assert.equal(api.messages.filter((item) => item.recipient === form.email).length, 1);

        const backdate = async () => PendingRegistration.updateOne({ _id: form.email }, {
            sentAt: new Date(0), otpExpiresAt: new Date(0)
        });
        await backdate();
        assert.equal((await client.post("/auth/verify-email", { email: form.email, otp: initial })).status, 400);
        const previous = await PendingRegistration.findById(form.email);
        await client.post("/auth/resend-otp", { email: form.email });
        const next = await PendingRegistration.findById(form.email);
        assert.notEqual(previous.issuance, next.issuance);
        assert.notEqual(previous.otpHash, next.otpHash);
        const current = latestOtp(api, form.email);
        assert.notEqual(current, initial);
        const wrong = current === "999999" ? "000000" : "999999";
        for (let n = 0; n < 5; n++) {
            assert.equal((await client.post("/auth/verify-email", { email: form.email, otp: wrong })).status, 400);
        }
        assert.equal((await client.post("/auth/verify-email", { email: form.email, otp: current })).status, 400);
        for (let n = 0; n < 5; n++) {
            await backdate();
            await client.post("/auth/resend-otp", { email: form.email });
        }
        assert.ok(api.messages.filter((item) => item.recipient === form.email).length <= 5);
    });

    await suite.test("all roles log in with a safe response, restore sessions, and enforce API authorization", async () => {
        const lookup = (role) => `${role}@example.test`;
        for (const role of ["admin", "inspector", "technician"]) {
            const details = { name: `Test ${role}`, email: lookup(role), password };
            const seed = () => role === "admin" ? initializeAdmin(details) : seedRole(details, role);
            assert.equal(await seed(), true);
            assert.equal(await seed(), false);
        }
        for (const role of ["admin", "customer", "inspector", "technician"]) {
            const client = api.browser();
            const email = role === "customer" ? "register@example.test" : lookup(role);
            assert.equal((await client.request("/dashboard/" + role)).status, 401);
            const signedIn = await client.post("/auth/login", credentials(email));
            assert.equal(signedIn.status, 200);
            assert.deepEqual(Object.keys(signedIn.body.user).sort(), ["email", "id", "name", "role"]);
            assert.equal(signedIn.body.user.role, role);
            assert.match(signedIn.setCookie[0], /HttpOnly; SameSite=Lax/);
            assert.equal((await client.request("/auth/me")).body.user.role, role);
            assert.equal((await client.request("/dashboard/" + role)).status, 200);
            const otherRole = role === "admin" ? "customer" : "admin";
            assert.equal((await client.request("/dashboard/" + otherRole)).status, 403);
        }
    });

    await suite.test("activity writes are spaced out while roles and session revocations take effect immediately", async () => {
        const client = api.browser();
        const login = credentials("session-check@example.test");
        await seedRole({ ...login, name: "Session Check" }, "customer");
        assert.equal((await client.post("/auth/login", login)).status, 200);
        const _id = digest(client.cookies.get("carsarthi.session"));
        const session = await AuthSession.findById(_id).lean();
        assert.equal((await client.request("/customer/vehicles")).status, 200);
        assert.deepEqual((await AuthSession.findById(_id).lean()).lastActiveAt, session.lastActiveAt);

        const absoluteExpiresAt = new Date(Date.now() + 120_000);
        await AuthSession.updateOne({ _id }, {
            lastActiveAt: new Date(Date.now() - 120_000),
            expiresAt: new Date(Date.now() + 60_000),
            absoluteExpiresAt
        });
        assert.equal((await client.request("/auth/me")).status, 200);
        const refreshed = await AuthSession.findById(_id).lean();
        assert.deepEqual(refreshed.expiresAt, absoluteExpiresAt);
        assert.ok(refreshed.lastActiveAt >= session.lastActiveAt);

        await User.updateOne({ _id: session.userId }, { role: "inspector" });
        assert.equal((await client.request("/customer/vehicles")).status, 403);
        assert.equal((await client.request("/dashboard/inspector")).status, 200);
        await User.updateOne({ _id: session.userId }, { $inc: { authVersion: 1 } });
        assert.equal((await client.request("/auth/me")).body.code, "SESSION_EXPIRED");
        assert.equal(await AuthSession.findById(_id), null);
    });

    await suite.test("login errors are generic, suspended users lose access, and MFA gates production admins", async () => {
        const client = api.browser();
        const email = "inspector@example.test";
        const invalid = await client.post("/auth/login", credentials(email, "wrong"));
        const missing = await client.post("/auth/login", credentials("missing@example.test"));
        assert.equal(invalid.status, 401);
        assert.deepEqual(invalid.body, missing.body);
        await User.create({
            name: "Pending user", email: "pending@example.test", role: "customer",
            passwordHash: await hashPassword(password)
        });
        assert.deepEqual((await client.post("/auth/login", credentials("pending@example.test"))).body, invalid.body);
        const login = await client.post("/auth/login", credentials(email));
        assert.equal(login.status, 200);
        assert.equal(await suspendAccount(login.body.user.id), true);
        assert.equal(await AuthSession.countDocuments({ userId: login.body.user.id }), 0);
        assert.equal((await client.request("/auth/me")).body.code, "SESSION_EXPIRED");
        assert.equal((await client.post("/auth/login", credentials(email))).body.code, "ACCOUNT_SUSPENDED");

        const production = await openAuthApi({
            ...authTestEnv, NODE_ENV: "production", APP_URL: "https://carsarthi.example", CLIENT_URL: "https://carsarthi.example"
        });
        try {
            const browser = production.browser();
            const cookie = await browser.request("/auth/csrf");
            assert.match(cookie.setCookie[0], /^__Host-.*Secure/);
            assert.equal((await browser.post("/auth/login", credentials("admin@example.test"))).body.code, "ADMIN_MFA_REQUIRED");
        } finally {
            await production.close();
        }
    });

    await suite.test("CSRF rejects missing, untrusted and stale tokens; login rotates and logout revokes", async () => {
        const client = api.browser();
        const body = credentials("register@example.test");
        assert.equal((await client.request("/auth/login", { body })).body.code, "CSRF_INVALID");
        const csrf = await client.token();
        assert.equal((await client.request("/auth/login", { body, csrf, origin: "https://unknown.example" })).status, 403);
        assert.equal((await client.request("/auth/login", { body, csrf })).status, 200);
        const first = client.cookies.get("carsarthi.session");
        assert.equal((await client.request("/auth/logout", { body: {}, csrf })).status, 403);
        assert.equal((await client.post("/auth/login", body)).status, 200);
        const second = client.cookies.get("carsarthi.session");
        assert.notEqual(first, second);
        assert.equal(await AuthSession.exists({ _id: digest(first) }), null);
        assert.equal((await client.post("/auth/logout", {})).status, 204);
        assert.equal((await client.request("/auth/me", { cookie: "carsarthi.session=" + second })).body.code, "SESSION_EXPIRED");
    });

    await suite.test("expired idle and absolute sessions cannot be restored", async () => {
        for (const field of ["expiresAt", "absoluteExpiresAt"]) {
            const client = api.browser();
            await client.post("/auth/login", credentials("technician@example.test"));
            const token = client.cookies.get("carsarthi.session");
            await AuthSession.updateOne({ _id: digest(token) }, { [field]: new Date(0) });
            assert.equal((await client.request("/auth/me")).body.code, "SESSION_EXPIRED");
        }
    });

    await suite.test("password recovery is generic and reset consumes token and revokes sessions", async () => {
        const client = api.browser();
        const secondClient = api.browser();
        const email = "register@example.test";
        assert.equal((await client.post("/auth/login", credentials(email))).status, 200);
        assert.equal((await secondClient.post("/auth/login", credentials(email))).status, 200);
        const actual = await client.post("/auth/forgot-password", { email });
        const unknown = await client.post("/auth/forgot-password", { email: "unknown@example.test" });
        assert.equal(actual.status, 202);
        assert.deepEqual(actual.body, unknown.body);
        const passwordReset = api.messages.at(-1).textContent;
        const token = passwordReset.match(/#token=([a-zA-Z\d_-]{43})/)[1];
        const reset = { token, password: changed, confirmPassword: changed };
        assert.equal((await client.post("/auth/reset-password", reset)).status, 200);
        assert.equal((await client.post("/auth/reset-password", reset)).body.code, "INVALID_RESET");
        assert.equal((await client.request("/auth/me")).status, 401);
        assert.equal((await secondClient.request("/auth/me")).status, 401);
        assert.equal((await client.post("/auth/login", credentials(email))).status, 401);
        assert.equal((await client.post("/auth/login", credentials(email, changed))).status, 200);
    });

    await suite.test("legacy user documents without mfaEnabled field can still sign in", async () => {
        const legacyEmail = "legacy@example.test";
        await User.create({
            name: "Legacy User",
            email: legacyEmail,
            passwordHash: await hashPassword(password),
            role: "customer",
            status: "active",
            isEmailVerified: true
        });
        await User.collection.updateOne({ email: legacyEmail }, { $unset: { mfaEnabled: "" } });

        const client = api.browser();
        const res = await client.post("/auth/login", credentials(legacyEmail));
        assert.equal(res.status, 200);
        assert.equal(res.body.user.email, legacyEmail);
    });
});

test("development seed refuses production, remote and unverified database targets", () => {
    const env = {
        NODE_ENV: "development",
        MONGOURL: "mongodb://127.0.0.1:27017/?replicaSet=carcare-dev",
        DB_NAME: "carcare_dev",
        DEV_SEED_DB_NAME: "carcare_dev"
    };
    assert.equal(developmentTarget(env).dbName, "carcare_dev");
    assert.throws(() => developmentTarget({ ...env, NODE_ENV: "production" }));
    assert.throws(() => developmentTarget({ ...env, MONGOURL: "mongodb://remote.example:27017/" }));
    assert.throws(() => developmentTarget({ ...env, DEV_SEED_DB_NAME: "other" }));
    assert.throws(() => developmentTarget({ ...env, MONGOURL: "mongodb://127.0.0.1:27017/production" }));
});

