import { Router } from "express";
import { allowRoles, readAuthCookies, requireAuth, requireCsrf } from "../middleware/auth.js";
import { ROLES } from "../middleware/role.js";
import { customerVehicleHandlers } from "../controllers/customerVehicles.js";
import { customerAddressHandlers } from "../controllers/customerAddresses.js";
import { customerBookingHandlers } from "../controllers/customerBookings.js";
import { validate } from "../validators/auth.js";
import { customerVehicleCreateSchema, customerVehicleUpdateSchema } from "../validators/vehicles.js";
import { addressSchema, cancelBookingSchema, coveragePointSchema, createBookingSchema, quotationRejectSchema } from "../validators/bookings.js";

export const createCustomerRouter = (dependencies) => {
    const { config } = dependencies;
    const router = Router();
    const vehicles = customerVehicleHandlers();
    const addresses = customerAddressHandlers();
    const bookings = customerBookingHandlers(dependencies);

    router.use(readAuthCookies, requireAuth(config), allowRoles(ROLES.CUSTOMER));

    router.get("/vehicles", vehicles.list);
    router.get("/addresses", addresses.list);
    router.get("/summary", bookings.summary);
    router.get("/dashboard", bookings.dashboard);
    router.get("/bookings", bookings.list);
    router.get("/bookings/updates", bookings.updates);
    router.get("/bookings/schedule", bookings.schedule);
    router.get("/invoices", bookings.listInvoices);
    router.get("/invoices/:id", bookings.invoice);
    router.get("/invoices/:id/pdf", bookings.downloadInvoicePdf);

    router.use(requireCsrf(config));
    router.post("/vehicles", validate(customerVehicleCreateSchema), vehicles.create);
    router.patch("/vehicles/:id", validate(customerVehicleUpdateSchema), vehicles.update);
    router.post("/vehicles/:id/primary", vehicles.setPrimary);
    router.delete("/vehicles/:id", vehicles.remove);

    router.post("/addresses", validate(addressSchema), addresses.create);
    router.post("/addresses/:id/default", addresses.setDefault);
    router.delete("/addresses/:id", addresses.remove);

    router.post("/bookings", validate(createBookingSchema), bookings.create);
    router.post("/bookings/check-coverage", validate(coveragePointSchema), bookings.checkCoverage);
    router.post("/bookings/:id/retry-assignment", bookings.retryAssignment);
    router.post("/bookings/:id/approve-quotation", bookings.approveQuotation);
    router.post("/bookings/:id/reject-quotation", validate(quotationRejectSchema), bookings.rejectQuotation);
    router.post("/bookings/:id/cancel", validate(cancelBookingSchema), bookings.cancel);

    return router;
};
