import { Router } from "express";
import { allowRoles, readAuthCookies, requireAuth, requireCsrf } from "../middleware/auth.js";
import { ROLES } from "../middleware/role.js";
import { staffAssignmentHandlers } from "../controllers/staffAssignments.js";
import { validate } from "../validators/auth.js";
import {
    assignmentRejectSchema,
    inspectionReportSchema,
    inspectorAvailabilitySchema,
    serviceCompleteSchema,
    technicianUpdateItemsSchema
} from "../validators/bookings.js";

export const createInspectorRouter = (dependencies) => {
    const { config } = dependencies;
    const router = Router();
    const handler = staffAssignmentHandlers({ ...dependencies, role: ROLES.INSPECTOR });

    router.use(readAuthCookies, requireAuth(config), allowRoles(ROLES.INSPECTOR));

    router.get("/availability", handler.getAvailability);
    router.get("/assignments", handler.listAssignments);
    router.get("/catalog-items", handler.listCatalogItems);
    router.get("/technicians", handler.listTechnicians);

    router.use(requireCsrf(config));
    router.patch("/availability", validate(inspectorAvailabilitySchema), handler.updateAvailability);
    router.post("/assignments/:id/accept", handler.accept);
    router.post("/assignments/:id/reject", validate(assignmentRejectSchema), handler.reject);
    router.post("/assignments/:id/report", validate(inspectionReportSchema), handler.submitReport);

    return router;
};

export const createTechnicianRouter = (dependencies) => {
    const { config } = dependencies;
    const router = Router();
    const handler = staffAssignmentHandlers({ ...dependencies, role: ROLES.TECHNICIAN });

    router.use(readAuthCookies, requireAuth(config), allowRoles(ROLES.TECHNICIAN));

    router.get("/availability", handler.getAvailability);
    router.get("/assignments", handler.listAssignments);
    router.get("/catalog-items", handler.listCatalogItems);
    router.get("/technicians", handler.listTechnicians);
    router.get("/invoices/:id/pdf", handler.downloadInvoicePdf);

    router.use(requireCsrf(config));
    router.patch("/availability", validate(inspectorAvailabilitySchema), handler.updateAvailability);
    router.post("/assignments/:id/accept", handler.accept);
    router.post("/assignments/:id/reject", validate(assignmentRejectSchema), handler.reject);
    router.patch("/assignments/:id/items", validate(technicianUpdateItemsSchema), handler.updateServiceItems);
    router.post("/assignments/:id/complete", validate(serviceCompleteSchema), handler.completeService);

    return router;
};
