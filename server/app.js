import express from "express";
import fs from "node:fs";
import { getAuthConfig } from "./config/auth.js";
import { allowRoles, readAuthCookies, requireAuth } from "./middleware/auth.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { ALL_ROLES } from "./middleware/role.js";
import securityMiddleware from "./middleware/security.js";
import { createAuthRouter } from "./routes/auth.js";
import { createAdminRouter } from "./routes/admin.js";
import { createPublicRouter } from "./routes/public.js";
import { createCustomerRouter } from "./routes/customer.js";
import { createInspectorRouter, createTechnicianRouter } from "./routes/inspector.js";
import { sendEmail } from "./services/emailService.js";
import { createEmailTemplates } from "./services/emailTemplates.js";
import { audit, randomToken } from "./utills/auth.js";
import { hashPassword } from "./utills/password.js";

export const createApp = async ({ env = process.env, deliver = sendEmail } = {}) => {
    const config = getAuthConfig(env);
    const templates = createEmailTemplates(env);
    const app = express();

    if (config.trustProxy) app.set("trust proxy", config.trustProxy);
    securityMiddleware(app, config.origin, env.NODE_ENV === "test");
    app.use(express.json({ limit: "100kb" }));
    app.use(express.urlencoded({ extended: false, limit: "100kb" }));

    app.get("/api/health", (req, res) => {
        res.json({ success: true, message: "CarCare API is running" });
    });

    const send = async (template, recipient, fields, attachments = []) => {
        try {
            const delivery = await deliver({
                recipient,
                ...templates[template](fields),
                ...(attachments?.length ? { attachments } : {})
            });
            if (delivery.status === "accepted") return true;
        } catch {
            // Keep provider failures and payloads out of public responses and logs.
        }
        await audit("authentication_email_unconfirmed");
        return false;
    };
    fs.mkdirSync(config.uploadsDir, { recursive: true });
    app.use("/api/uploads", express.static(config.uploadsDir, {
        fallthrough: false,
        index: false,
        maxAge: "7d",
        setHeaders: (res) => {
            res.setHeader("X-Content-Type-Options", "nosniff");
        }
    }));

    const dummyHash = await hashPassword(randomToken());
    app.use("/api/public", createPublicRouter({ config }));
    app.use("/api/auth", createAuthRouter({ config, send, dummyHash }));
    app.use("/api/admin", createAdminRouter({ config, send }));
    app.use("/api/customer", createCustomerRouter({ config, send }));
    app.use("/api/inspector", createInspectorRouter({ config, send }));
    app.use("/api/technician", createTechnicianRouter({ config, send }));

    for (const role of ALL_ROLES) {
        app.get(`/api/dashboard/${role}`, readAuthCookies, requireAuth(config), allowRoles(role), (req, res) => {
            res.json({ role: req.user.role });
        });
    }

    app.use(notFound);
    app.use(errorHandler);
    return app;
};
