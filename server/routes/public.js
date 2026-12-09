import { Router } from "express";
import rateLimit from "express-rate-limit";
import { publicCatalogHandlers } from "../controllers/publicCatalog.js";
import { allowRoles, readAuthCookies, requireAuth, requireCsrf } from "../middleware/auth.js";
import { ROLES } from "../middleware/role.js";
import { MINUTE } from "../config/auth.js";
import { validate } from "../validators/auth.js";
import { publicSuggestionSchema } from "../validators/vehicles.js";
import { submitEnquiry } from "../controllers/enquiries.js";
import { enquiryInput } from "../validators/enquiries.js";

const limit = (max) => rateLimit({
    windowMs: 15 * MINUTE,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, code: "RATE_LIMITED", message: "Too many requests. Try again later." }
});

export const createPublicRouter = (dependencies) => {
    const { config } = dependencies;
    const router = Router();
    const pub = publicCatalogHandlers(dependencies);

    router.get("/services", pub.listServices);
    router.get("/vehicles", pub.listVehicles);
    router.post("/enquiries", limit(6), readAuthCookies, requireCsrf(config), validate(enquiryInput), submitEnquiry);

    router.post(
        "/vehicle-requests",
        limit(40),
        readAuthCookies,
        requireAuth(config),
        allowRoles(ROLES.CUSTOMER),
        requireCsrf(config),
        validate(publicSuggestionSchema),
        pub.submitVehicleRequest
    );

    return router;
};
