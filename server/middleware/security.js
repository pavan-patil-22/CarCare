import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { MINUTE } from "../config/auth.js";

const securityMiddleware = (app, clientOrigin = process.env.CLIENT_URL, isTestEnv = process.env.NODE_ENV === "test") => {

    // Hide Express technology information
    app.disable("x-powered-by");

    // Security headers
    app.use(helmet());

    // Allow approved frontend origin
    app.use(cors({
        origin: clientOrigin,
        credentials: true,

        methods: [
            "GET",
            "POST",
            "PUT",
            "PATCH",
            "DELETE"
        ],

        allowedHeaders: [
            "Content-Type",
            "Authorization",
            "X-CSRF-Token"
        ]
    }));

    // API request limit
    const apiLimiter = rateLimit({

        windowMs: 15 * MINUTE,

        limit: isTestEnv ? 2000 : 300,

        standardHeaders: "draft-8",

        legacyHeaders: false,

        message: {
            success: false,
            message: "Too many requests. Try again later."
        }
    });

    app.use("/api", apiLimiter);
};

export default securityMiddleware;