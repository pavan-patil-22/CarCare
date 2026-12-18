import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CustomerVehicle } from "../models/CustomerVehicle.js";
import { initializeAdmin, seedRole } from "../scripts/seedAccounts.js";
import { authTestEnv, openAuthApi, openAuthDatabase } from "./authHarness.js";

const password = "VehicleTestPassword!2026";
// Minimal valid 1x1 PNG bytes
const VALID_PNG = Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
    "hex"
);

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
        return { status: res.status, body: res.status === 204 ? null : await res.json(), headers: res.headers };
    };
    const multipart = async (method, ep, formData) => {
        const token = await csrf();
        const headers = { origin, cookie: cookieHeader(), "x-csrf-token": token };
        const res = await fetch(`${api.origin}/api${ep}`, { method, headers, body: formData });
        applyCookies(res);
        return { status: res.status, body: await res.json() };
    };
    return {
        get: (ep) => json("GET", ep),
        post: (ep, body) => json("POST", ep, body),
        patch: (ep, body) => json("PATCH", ep, body),
        del: (ep) => json("DELETE", ep),
        multipart
    };
};

test("public services, multer car catalog, guest suggestions, and customer vehicles", { timeout: 240_000 }, async (suite) => {
    const tempUploads = await fs.mkdtemp(path.join(os.tmpdir(), "carsarthi-uploads-"));
    suite.after(() => fs.rm(tempUploads, { recursive: true, force: true }));

    const closeDatabase = await openAuthDatabase();
    suite.after(closeDatabase);
    const api = await openAuthApi({ ...authTestEnv, UPLOADS_DIR: tempUploads });
    suite.after(api.close);

    assert.equal(await initializeAdmin({ name: "Catalog Admin", email: "catalog-admin@carsarthi.test", password }), true);
    assert.equal(await seedRole({ name: "Garage Customer", email: "garage-customer@carsarthi.test", password }, "customer"), true);

    const admin = createBrowser(api, authTestEnv.CLIENT_URL);
    const customer = createBrowser(api, authTestEnv.CLIENT_URL);
    const guest = createBrowser(api, authTestEnv.CLIENT_URL);

    assert.equal((await admin.post("/auth/login", { email: "catalog-admin@carsarthi.test", password })).status, 200);
    assert.equal((await customer.post("/auth/login", { email: "garage-customer@carsarthi.test", password })).status, 200);

    // 1. Admin creates active and inactive service packages; guest sees only active
    const cat = await admin.post("/admin/categories", { name: "General Service", displayOrder: 1, isActive: true });
    assert.equal(cat.status, 201);
    const pkgActive = await admin.post("/admin/packages", {
        name: "Basic Periodic Service",
        categoryId: cat.body.category.id,
        description: "Engine oil, oil filter, and 25-point inspection at your doorstep.",
        vehicleCategories: ["hatchback", "sedan"],
        basePrice: 1999,
        currency: "INR",
        estimatedDurationMinutes: 90,
        isActive: true
    });
    assert.equal(pkgActive.status, 201);
    const pkgInactive = await admin.post("/admin/packages", {
        name: "Internal Draft Package",
        categoryId: cat.body.category.id,
        description: "Hidden inactive package that guests should not see.",
        vehicleCategories: ["suv"],
        basePrice: 3999,
        currency: "INR",
        estimatedDurationMinutes: 120,
        isActive: false
    });
    assert.equal(pkgInactive.status, 201);

    const guestServices = await guest.get("/public/services");
    assert.equal(guestServices.status, 200);
    assert.equal(guestServices.body.packages.length, 1);
    assert.equal(guestServices.body.packages[0].name, "Basic Periodic Service");

    // 2. Multer rejects disguised HTML file and accepts valid PNG for car company logo
    const badForm = new FormData();
    badForm.append("name", "FakeMake");
    badForm.append("logo", new Blob(["<script>alert(1)</script>"], { type: "image/png" }), "evil.png");
    assert.equal((await admin.multipart("POST", "/admin/vehicles/makes", badForm)).status, 400);

    const makeForm = new FormData();
    makeForm.append("name", "Tata Motors");
    makeForm.append("displayOrder", "1");
    makeForm.append("isActive", "true");
    makeForm.append("logo", new Blob([VALID_PNG], { type: "image/png" }), "tata.png");
    const makeRes = await admin.multipart("POST", "/admin/vehicles/makes", makeForm);
    assert.equal(makeRes.status, 201);
    assert.match(makeRes.body.make.logoUrl, /^\/api\/uploads\/makes\/[a-f\d-]+\.png$/);

    // Uploaded image is served cleanly with nosniff
    const imgFetch = await fetch(`${api.origin}${makeRes.body.make.logoUrl}`);
    assert.equal(imgFetch.status, 200);
    assert.equal(imgFetch.headers.get("x-content-type-options"), "nosniff");

    // 3. Admin adds a car model under Tata Motors with uploaded image
    const modelForm = new FormData();
    modelForm.append("makeId", makeRes.body.make.id);
    modelForm.append("name", "Nexon");
    modelForm.append("vehicleCategory", "suv");
    modelForm.append("fuelTypes", "petrol,ev");
    modelForm.append("image", new Blob([VALID_PNG], { type: "image/png" }), "nexon.png");
    const modelRes = await admin.multipart("POST", "/admin/vehicles/models", modelForm);
    assert.equal(modelRes.status, 201);
    assert.match(modelRes.body.model.imageUrl, /^\/api\/uploads\/models\/[a-f\d-]+\.png$/);

    const guestVehicles = await guest.get("/public/vehicles");
    assert.equal(guestVehicles.status, 200);
    assert.equal(guestVehicles.body.makes.length, 1);
    assert.equal(guestVehicles.body.models.length, 1);

    // 4. A signed-in customer requests an unlisted car; Admin approves it
    const suggestion = {
        makeId: makeRes.body.make.id,
        requestedMakeName: "Tata Motors",
        requestedModelName: "Curvv EV",
        vehicleCategory: "suv",
        fuelType: "ev"
    };
    assert.equal((await guest.post("/public/vehicle-requests", suggestion)).status, 401);
    assert.equal((await customer.post("/public/vehicle-requests", suggestion)).status, 201);

    const sugList = await admin.get("/admin/vehicles/suggestions?status=pending");
    assert.equal(sugList.status, 200);
    assert.equal(sugList.body.pendingCount, 1);

    const acceptForm = new FormData();
    acceptForm.append("makeId", makeRes.body.make.id);
    acceptForm.append("modelName", "Curvv EV");
    acceptForm.append("vehicleCategory", "suv");
    acceptForm.append("fuelTypes", "ev");
    acceptForm.append("carImage", new Blob([VALID_PNG], { type: "image/png" }), "curvv.png");
    const acceptRes = await admin.multipart("POST", `/admin/vehicles/suggestions/${sugList.body.items[0].id}/accept`, acceptForm);
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.body.model.name, "Curvv EV");

    // 5. Customer adds multiple vehicles + custom vehicle, marks one as primary/own vehicle, and admin approval links custom vehicle
    const v1 = await customer.post("/customer/vehicles", {
        makeId: makeRes.body.make.id,
        modelId: modelRes.body.model.id,
        fuelType: "petrol",
        registrationNumber: "KA01AB1234",
        year: 2023,
        ownershipType: "own",
        isPrimary: true
    });
    assert.equal(v1.status, 201);
    assert.equal(v1.body.vehicle.isPrimary, true);

    const v2 = await customer.post("/customer/vehicles", {
        requestedMakeName: "Mahindra",
        requestedModelName: "XUV 3XO",
        vehicleCategory: "suv",
        fuelType: "diesel",
        registrationNumber: "KA02CD5678",
        ownershipType: "family",
        isPrimary: true
    });
    assert.equal(v2.status, 201);
    assert.equal(v2.body.vehicle.isCustomRequest, true);
    assert.equal(v2.body.vehicle.isPrimary, true);

    // Only one primary vehicle exists for customer
    const primaryCount = await CustomerVehicle.countDocuments({ isPrimary: true });
    assert.equal(primaryCount, 1);

    // Customer switches primary back to v1
    assert.equal((await customer.post(`/customer/vehicles/${v1.body.vehicle.id}/primary`, {})).status, 200);
    const custList = await customer.get("/customer/vehicles");
    assert.equal(custList.body.items[0].id, v1.body.vehicle.id);
    assert.equal(custList.body.items[0].isPrimary, true);
    assert.equal(custList.body.items[1].isPrimary, false);

    // Admin accepts customer's custom car request and links CustomerVehicle automatically
    const custSugList = await admin.get("/admin/vehicles/suggestions?status=pending");
    assert.equal(custSugList.body.items.length, 1);
    const acceptCustSug = new FormData();
    acceptCustSug.append("makeName", "Mahindra");
    acceptCustSug.append("modelName", "XUV 3XO");
    acceptCustSug.append("vehicleCategory", "suv");
    acceptCustSug.append("fuelTypes", "diesel,petrol");
    acceptCustSug.append("companyLogo", new Blob([VALID_PNG], { type: "image/png" }), "mahindra.png");
    acceptCustSug.append("carImage", new Blob([VALID_PNG], { type: "image/png" }), "xuv3xo.png");
    assert.equal((await admin.multipart("POST", `/admin/vehicles/suggestions/${custSugList.body.items[0].id}/accept`, acceptCustSug)).status, 200);

    const updatedGarage = await customer.get("/customer/vehicles");
    const linked = updatedGarage.body.items.find((item) => item.id === v2.body.vehicle.id);
    assert.equal(linked.isCustomRequest, false);
    assert.match(linked.modelImageUrl, /^\/api\/uploads\/models\//);
});
