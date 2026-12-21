import { Router } from "express";
import { allowRoles, readAuthCookies, requireAuth, requireCsrf } from "../middleware/auth.js";
import { ROLES } from "../middleware/role.js";
import { adminDashboardHandlers } from "../controllers/adminDashboard.js";
import { adminSecurityHandlers } from "../controllers/adminSecurity.js";
import { adminStaffHandlers } from "../controllers/adminStaff.js";
import { adminCustomerHandlers } from "../controllers/adminCustomers.js";
import { adminCatalogHandlers } from "../controllers/adminCatalog.js";
import { adminPartsHandlers } from "../controllers/adminParts.js";
import { adminVehicleHandlers } from "../controllers/adminVehicles.js";
import { adminHistoryHandlers } from "../controllers/adminHistory.js";
import { adminReportHandlers } from "../controllers/adminReports.js";
import { enquiryHandlers } from "../controllers/enquiries.js";
import { getBookingSlots, getServiceSettings, setBookingSlots, setServiceSettings } from "../controllers/adminServiceSettings.js";
import { enquiryReplyInput } from "../validators/enquiries.js";
import { bookingSlotsInputSchema, serviceRadiusInput } from "../validators/bookings.js";
import { handleImageUpload, handleMultiImageUpload } from "../middleware/upload.js";
import { validate } from "../validators/auth.js";
import {
    accountActionSchema,
    adminEmailChange,
    adminPasswordChange,
    adminProfileUpdate,
    customerUpdateSchema,
    mfaConfirmPayload,
    packageStatusSchema,
    reauthPayload,
    reassignTechnicianSchema,
    serviceCategorySchema,
    servicePackageSchema,
    staffInviteSchema,
    staffUpdateSchema
} from "../validators/admin.js";
import {
    acceptSuggestionSchema,
    dismissSuggestionSchema,
    makeInputSchema,
    modelInputSchema
} from "../validators/vehicles.js";
import {
    acceptCatalogRequestSchema,
    catalogItemSchema,
    catalogItemStatusSchema,
    dismissCatalogRequestSchema
} from "../validators/parts.js";

export const createAdminRouter = (dependencies) => {
    const { config } = dependencies;
    const router = Router();

    const dashboard = adminDashboardHandlers();
    const security = adminSecurityHandlers(dependencies);
    const staff = adminStaffHandlers(dependencies);
    const customers = adminCustomerHandlers();
    const catalog = adminCatalogHandlers();
    const parts = adminPartsHandlers();
    const vehicles = adminVehicleHandlers(dependencies);
    const history = adminHistoryHandlers(dependencies);
    const reports = adminReportHandlers();
    const enquiries = enquiryHandlers(dependencies);

    router.use(readAuthCookies, requireAuth(config), allowRoles(ROLES.ADMIN));

    // Dashboard overview
    router.get("/dashboard", dashboard.overview);
    router.get("/dashboard/inspectors", dashboard.inspectors);
    router.get("/enquiries", enquiries.list);
    router.get("/settings/service", getServiceSettings);
    router.get("/settings/booking-slots", getBookingSlots);

    // Service requests history & invoices
    router.get("/service-requests", history.listServiceRequests);
    router.get("/technicians/options", history.listTechnicianOptions);
    router.get("/invoices", history.listInvoices);
    router.get("/invoices/:id/pdf", history.downloadInvoicePdf);
    router.get("/reports", reports.getReport);
    router.get("/reports/pdf", reports.downloadReportPdf);
    router.get("/reports/excel", reports.downloadReportExcel);

    // Admin profile & security
    router.get("/profile", security.getProfile);
    router.get("/security/sessions", security.listSessions);
    router.get("/security/activity", security.getSecurityActivity);

    // Staff (inspectors & technicians) read endpoints
    router.get("/staff/:role", staff.list);
    router.get("/staff/:role/:id", staff.getOne);

    // Customers read endpoints
    router.get("/customers", customers.list);
    router.get("/customers/:id", customers.getOne);

    // Service categories & packages read endpoints
    router.get("/categories", catalog.listCategories);
    router.get("/packages", catalog.listPackages);
    router.get("/packages/:id", catalog.getPackage);

    // Parts & services catalog read endpoints
    router.get("/parts", parts.listItems);
    router.get("/parts/requests", parts.listRequests);

    // Vehicle catalog (companies, models, new car requests) read endpoints
    router.get("/vehicles/makes", vehicles.listMakes);
    router.get("/vehicles/models", vehicles.listModels);
    router.get("/vehicles/suggestions", vehicles.listSuggestions);

    // Multipart upload routes (CSRF + Origin verified before Multer parses)
    const multipartCsrf = requireCsrf(config, { allowMultipart: true });
    router.post("/vehicles/makes", multipartCsrf, handleImageUpload("logo"), validate(makeInputSchema), vehicles.createMake);
    router.put("/vehicles/makes/:id", multipartCsrf, handleImageUpload("logo"), validate(makeInputSchema), vehicles.updateMake);
    router.post("/vehicles/models", multipartCsrf, handleImageUpload("image"), validate(modelInputSchema), vehicles.createModel);
    router.put("/vehicles/models/:id", multipartCsrf, handleImageUpload("image"), validate(modelInputSchema), vehicles.updateModel);
    router.post(
        "/vehicles/suggestions/:id/accept",
        multipartCsrf,
        handleMultiImageUpload([{ name: "companyLogo", maxCount: 1 }, { name: "carImage", maxCount: 1 }]),
        validate(acceptSuggestionSchema),
        vehicles.acceptSuggestion
    );

    // All JSON mutating routes require CSRF with application/json
    router.use(requireCsrf(config));
    router.post("/enquiries/:id/reply-email", validate(enquiryReplyInput), enquiries.reply);
    router.patch("/settings/service", validate(serviceRadiusInput), setServiceSettings);
    router.put("/settings/booking-slots", validate(bookingSlotsInputSchema), setBookingSlots);
    router.post("/vehicles/suggestions/:id/dismiss", validate(dismissSuggestionSchema), vehicles.dismissSuggestion);

    // Admin profile & security mutations
    router.patch("/profile", validate(adminProfileUpdate), security.updateProfile);
    router.post("/security/change-password", validate(adminPasswordChange), security.changePassword);
    router.post("/security/email-change", validate(adminEmailChange), security.requestEmailChange);
    router.delete("/security/sessions/:sessionId", security.revokeSession);
    router.post("/security/sessions/revoke-others", validate(reauthPayload), security.revokeOtherSessions);
    router.post("/security/mfa/setup", security.setupMfa);
    router.post("/security/mfa/confirm", validate(mfaConfirmPayload), security.confirmMfa);
    router.post("/security/mfa/recovery-codes", validate(reauthPayload), security.regenerateRecoveryCodes);
    router.post("/security/mfa/disable", validate(reauthPayload), security.disableMfa);

    // Staff management mutations
    router.post("/staff/:role", validate(staffInviteSchema), staff.invite);
    router.patch("/staff/:role/:id", validate(staffUpdateSchema), staff.update);
    router.post("/staff/:role/:id/resend-invitation", staff.resendInvitation);
    router.post("/staff/:role/:id/revoke-invitation", staff.revokeInvitation);
    router.post("/staff/:role/:id/suspend", validate(accountActionSchema), staff.suspend);
    router.post("/staff/:role/:id/activate", staff.activate);
    router.post("/staff/:role/:id/deactivate", validate(accountActionSchema), staff.deactivate);

    // Customer management mutations
    router.patch("/customers/:id", validate(customerUpdateSchema), customers.update);
    router.post("/customers/:id/suspend", validate(accountActionSchema), customers.suspend);
    router.post("/customers/:id/activate", customers.activate);
    router.post("/customers/:id/deactivate", validate(accountActionSchema), customers.deactivate);

    // Service categories & packages mutations
    router.post("/categories", validate(serviceCategorySchema), catalog.createCategory);
    router.put("/categories/:id", validate(serviceCategorySchema), catalog.updateCategory);
    router.patch("/categories/:id/status", validate(packageStatusSchema), catalog.setCategoryStatus);

    router.post("/packages", validate(servicePackageSchema), catalog.createPackage);
    router.put("/packages/:id", validate(servicePackageSchema), catalog.updatePackage);
    router.patch("/packages/:id/status", validate(packageStatusSchema), catalog.setPackageStatus);
    router.delete("/packages/:id", catalog.deletePackage);

    // Parts & services catalog mutations
    router.post("/service-requests/:id/assign-technician", validate(reassignTechnicianSchema), history.assignTechnician);
    router.post("/parts", validate(catalogItemSchema), parts.createItem);
    router.put("/parts/:id", validate(catalogItemSchema), parts.updateItem);
    router.patch("/parts/:id/status", validate(catalogItemStatusSchema), parts.setItemStatus);
    router.delete("/parts/:id", parts.deleteItem);
    router.post("/parts/requests/:id/accept", validate(acceptCatalogRequestSchema), parts.acceptRequest);
    router.post("/parts/requests/:id/dismiss", validate(dismissCatalogRequestSchema), parts.dismissRequest);

    return router;
};
