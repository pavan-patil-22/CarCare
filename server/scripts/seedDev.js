import mongoose from "mongoose";
import { ensureAuthIndexes } from "../config/authIndexes.js";
import { ROLES } from "../middleware/role.js";
import { developmentTarget, initializeAdmin, parseAccount, runSeed, seedRole } from "./seedAccounts.js";

await runSeed(async () => {
    const { uri, dbName } = developmentTarget(process.env);
    const roles = [ROLES.ADMIN, ROLES.CUSTOMER, ROLES.INSPECTOR, ROLES.TECHNICIAN];
    const accounts = roles.map((role) => [role, parseAccount({
        name: `Development ${role}`,
        email: `${role}@carsarthi.example.test`,
        password: process.env[`DEV_${role.toUpperCase()}_PASSWORD`]
    })]);

    await mongoose.connect(uri, { dbName, directConnection: true, serverSelectionTimeoutMS: 5000 });
    if (mongoose.connection.name !== dbName) throw new Error("Development database mismatch");
    await ensureAuthIndexes();
    for (const [role, details] of accounts) {
        const created = role === ROLES.ADMIN ? await initializeAdmin(details) : await seedRole(details, role);
        console.log(`${role}: ${created ? "created" : "already exists"}`);
    }
});
