import { once } from "node:events";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { createApp } from "../app.js";
import { ensureAuthIndexes } from "../config/authIndexes.js";

export const authTestEnv = {
    NODE_ENV: "test",
    AUTH_SECRET: "ac".repeat(32),
    CLIENT_URL: "http://localhost:3000",
    APP_NAME: "CarSarthi",
    APP_URL: "http://localhost:3000"
};

export const openAuthApi = async (env = authTestEnv) => {
    const messages = [];
    const app = await createApp({
        env,
        deliver: async (message) => {
            messages.push(message);
            return { status: "accepted" };
        }
    });
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api`;

    const browser = () => {
        const cookies = new Map();
        const request = async (endpoint, { body, method = body === undefined ? "GET" : "POST", csrf, origin = env.CLIENT_URL, cookie } = {}) => {
            const headers = { origin, cookie: cookie ?? [...cookies].map(([key, value]) => `${key}=${value}`).join("; ") };
            if (body !== undefined) headers["content-type"] = "application/json";
            if (csrf) headers["x-csrf-token"] = csrf;

            const response = await fetch(base + endpoint, {
                method,
                body: body === undefined ? undefined : JSON.stringify(body),
                headers
            });
            const setCookie = response.headers.getSetCookie();
            for (const entry of setCookie) {
                const [pair] = entry.split(";");
                const index = pair.indexOf("=");
                const key = pair.slice(0, index);
                const value = pair.slice(index + 1);
                if (value) cookies.set(key, value);
                else cookies.delete(key);
            }
            return { status: response.status, body: response.status === 204 ? null : await response.json(), setCookie };
        };

        const token = async () => (await request("/auth/csrf")).body.csrfToken;
        const post = async (endpoint, body) => request(endpoint, { body, csrf: await token() });
        return { request, post, token, cookies };
    };
    return { browser, messages, origin: base.slice(0, -4), close: () => new Promise((resolve) => server.close(resolve)) };
};

export const openAuthDatabase = async () => {
    const db = await MongoMemoryReplSet.create({
        replSet: { count: 1 },
        instanceOpts: [{ launchTimeout: 45_000 }]
    });
    try {
        mongoose.set("sanitizeFilter", true);
        mongoose.set("strictQuery", "throw");
        await mongoose.connect(db.getUri(), { dbName: "carcare_auth_test" });
        await ensureAuthIndexes();
        return async () => {
            await mongoose.disconnect();
            await db.stop();
        };
    } catch (error) {
        await mongoose.disconnect();
        await db.stop();
        throw error;
    }
};
