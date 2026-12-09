import mongoose from "mongoose";
import { z } from "zod";
import User from "../models/User.js";
import { ACCOUNT_STATUS } from "../accountStatus.js";
import { ROLES } from "../middleware/role.js";
import { audit } from "../utills/auth.js";
import { hashPassword } from "../utills/password.js";
import { strongPassword } from "../validators/auth.js";

const account = z.strictObject({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().max(254).pipe(z.email()).transform((email) => email.toLowerCase()),
    password: strongPassword
});

export const parseAccount = (details) => {
    const validated = account.safeParse(details);
    if (!validated.success) throw new Error("Invalid account seed configuration");
    return validated.data;
};

const profile = async ({ name, email, password }, role) => ({
    name,
    email,
    passwordHash: await hashPassword(password),
    role,
    status: ACCOUNT_STATUS.ACTIVE,
    isEmailVerified: true
});

export const initializeAdmin = async (details) => {
    if (await User.exists({ role: ROLES.ADMIN })) return false;
    try {
        const user = await User.create({ ...await profile(details, ROLES.ADMIN), bootstrapAdmin: true });
        await audit("admin_initialized", user._id);
        return true;
    } catch (error) {
        if (error.code === 11000 && await User.exists({ role: ROLES.ADMIN })) return false;
        throw error;
    }
};

export const seedRole = async (details, role) => {
    const existing = await User.findOne({ email: details.email }).select("role");
    if (existing) {
        if (existing.role !== role) throw new Error("Conflicting development seed account");
        return false;
    }

    try {
        const user = await User.create(await profile(details, role));
        await audit("development_account_seeded", user._id);
        return true;
    } catch (error) {
        if (error.code === 11000 && await User.exists({ email: details.email, role })) return false;
        throw error;
    }
};

export const developmentTarget = (env) => {
    const match = /^mongodb:\/\/(127\.0\.0\.1|localhost):(\d{1,5})\/(carcare_dev(?:_[a-z\d]+)?)?(\?replicaSet=[-a-zA-Z\d_]+)?$/.exec(env.MONGOURL ?? "");
    const dbName = env.DB_NAME;

    if (
        env.NODE_ENV !== "development" ||
        !/^carcare_dev(?:_[a-z\d]+)?$/.test(dbName ?? "") ||
        dbName !== env.DEV_SEED_DB_NAME ||
        !match || (match[3] && match[3] !== dbName)
    ) {
        throw new Error("Development seed requires a verified local development database");
    }
    return { uri: env.MONGOURL, dbName };
};

export const runSeed = async (task) => {
    try {
        await task();
    } catch {
        console.error("Account initialization failed. Check seed configuration and database access.");
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
};
