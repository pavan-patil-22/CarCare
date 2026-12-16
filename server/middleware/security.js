import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
const positiveInteger = (value, fallback, name, max = Number.MAX_SAFE_INTEGER) => {
    if (value == null || value === "") return fallback;
    const number = Number(value);
    if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(number) || number < 1 || number > max) {
        throw new Error(`Invalid ${name}: expected a positive integer up to ${max}`);
    }
    return number;
};

const securityMiddleware = (app, clientOrigin, env = process.env) => {
    const isTestEnv = env.NODE_ENV === "test";
    const maxRequests = positiveInteger(env.API_RATE_LIMIT_MAX, isTestEnv ? 2000 : 1200, "API_RATE_LIMIT_MAX");
    const windowSeconds = positiveInteger(
        env.API_RATE_LIMIT_WINDOW_SECONDS, isTestEnv ? 900 : 300, "API_RATE_LIMIT_WINDOW_SECONDS", 2_147_483
    );

    // Hide Express technology information
    app.disable("x-powered-by");

    // Security headers
    app.use(helmet());

    // Allow approved frontend origin
    app.use(cors({
        origin: clientOrigin,
        credentials: true,
        exposedHeaders: ["Retry-After"],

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

        windowMs: windowSeconds * 1000,
        limit: maxRequests,

        standardHeaders: "draft-8",

        legacyHeaders: false,

        message: {
            success: false,
            code: "RATE_LIMITED",
            message: "Too many requests. Try again later."
        }
    });

    app.use("/api", apiLimiter);
};

export default securityMiddleware;
