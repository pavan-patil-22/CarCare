import test from "node:test";
import assert from "node:assert/strict";

import User from "../models/User.js";

import { ROLES } from "../middleware/role.js";

import {
    hashPassword,
    verifyPassword
} from "../utills/password.js";

test("Password hashing works", async () => {

    const password = "CarSarthi@Example2026";

    const hash = await hashPassword(password);

    assert.notEqual(password, hash);

    assert.equal(
        await verifyPassword(password, hash),
        true
    );

});

test("Incorrect password is rejected", async () => {

    const hash = await hashPassword(
        "CarSarthi@Example2026"
    );

    assert.equal(
        await verifyPassword("WrongPassword", hash),
        false
    );

});

test("Same passwords produce different hashes", async () => {

    const first = await hashPassword(
        "CarSarthi@Example2026"
    );

    const second = await hashPassword(
        "CarSarthi@Example2026"
    );

    assert.notEqual(first, second);

});

test("User model hides password hash", async () => {

    const user = new User({

        name: "Test Customer",

        email: "test@example.com",

        role: ROLES.CUSTOMER,

        passwordHash: await hashPassword(
            "CarSarthi@Example2026"
        )

    });

    assert.equal(user.validateSync(), undefined);

    assert.equal(
        user.toJSON().passwordHash,
        undefined
    );

});

test("Invalid user role is rejected", async () => {

    const user = new User({

        name: "Test User",

        email: "test@example.com",

        role: "unknown_role",

        passwordHash: await hashPassword(
            "CarSarthi@Example2026"
        )

    });

    assert.ok(user.validateSync()?.errors?.role);

});