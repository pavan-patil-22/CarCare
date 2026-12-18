import { once } from "node:events";
import { createServer as createHttpServer } from "node:http";
import path from "node:path";
import { test as base } from "@playwright/test";
import { createServer as createViteServer } from "vite";
import { openAuthApi, openAuthDatabase, authTestEnv } from "../../server/tests/authHarness.js";
import { initializeAdmin, seedRole } from "../../server/scripts/seedAccounts.js";

export const password = "CarSarthi test account only!";
export const browserEmail = (role) => `${role}@browser.example.test`;
export const dismissSuccess = (page) => page.getByRole("dialog", { name: "Success", exact: true })
    .getByRole("button", { name: "Close" }).click();

export const test = base.extend({
    carSarthi: [async ({}, use, workerInfo) => {
        const closeDatabase = await openAuthDatabase();
        let api;
        let vite;
        const server = createHttpServer((req, res) => {
            if (vite) return vite.middlewares(req, res);
            res.writeHead(503).end();
        });

        try {
            server.listen(0, "127.0.0.1");
            await once(server, "listening");
            const origin = `http://127.0.0.1:${server.address().port}`;
            for (const role of ["admin", "customer", "inspector", "technician"]) {
                const account = { name: `Test ${role}`, email: browserEmail(role), password };
                if (role === "admin") await initializeAdmin(account);
                else await seedRole(account, role);
            }
            const recovery = { name: "Recovery test", email: "recovery@browser.example.test", password };
            await seedRole(recovery, "customer");
            const uploadsDir = path.join(workerInfo.project.outputDir, `uploads-${workerInfo.workerIndex}`);
            api = await openAuthApi({ ...authTestEnv, CLIENT_URL: origin, APP_URL: origin, UPLOADS_DIR: uploadsDir });
            vite = await createViteServer({
                define: { "import.meta.env.VITE_API_BASE_URL": JSON.stringify("/api") },
                server: { middlewareMode: true, hmr: false, proxy: { "/api": { target: api.origin } } }
            });
            await use({ origin, messages: api.messages });
        } finally {
            await vite?.close();
            await new Promise((resolve) => server.close(resolve));
            await api?.close();
            await closeDatabase();
        }
    }, { scope: "worker", timeout: 180_000 }]
});

test.beforeEach(async ({ context, carSarthi }) => {
    await context.route("**/*", (route) => {
        const origin = new URL(route.request().url()).origin;
        return origin === carSarthi.origin ? route.continue() : route.abort();
    });
});
