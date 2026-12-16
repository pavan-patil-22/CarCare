import { Router } from "express";
import rateLimit from "express-rate-limit";
import { authHandlers } from "../controllers/auth.js";
import { registrationHandlers } from "../controllers/registration.js";
import { staffInvitationHandlers } from "../controllers/staffInvitation.js";
import { readAuthCookies, requireAuth, requireCsrf, sendCsrf } from "../middleware/auth.js";
import { MINUTE } from "../config/auth.js";
import { changePasswordOtpConfirm, emailOnly, login, mfaVerify, registration, reset, tokenOnly, validate, verification } from "../validators/auth.js";

const limit = (windowMs, max) => rateLimit({
    windowMs,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, code: "RATE_LIMITED", message: "Too many attempts. Please try again later." }
});

export const createAuthRouter = (dependencies) => {
    const { config } = dependencies;
    const router = Router();
    const auth = authHandlers(dependencies);
    const signup = registrationHandlers(dependencies);
    const invitation = staffInvitationHandlers(dependencies);
    router.use(readAuthCookies);

    router.get("/csrf", sendCsrf(config));
    router.get("/me", requireAuth(config), auth.me);
    router.use(requireCsrf(config));
    router.post("/register", limit(60 * MINUTE, 12), validate(registration), signup.register);
    router.post("/verify-email", limit(15 * MINUTE, 30), validate(verification), signup.verify);
    router.post("/resend-otp", limit(60 * MINUTE, 12), validate(emailOnly), signup.resend);
    router.post("/login", limit(15 * MINUTE, 30), validate(login), auth.login);
    router.post("/login/mfa", limit(15 * MINUTE, 30), validate(mfaVerify), auth.verifyMfaLogin);
    router.post("/logout", auth.logout);
    router.post("/forgot-password", limit(60 * MINUTE, 12), validate(emailOnly), auth.forgot);
    router.post("/reset-password", limit(15 * MINUTE, 10), validate(reset), auth.reset);
    router.post("/email-change/confirm", limit(15 * MINUTE, 15), validate(tokenOnly), auth.confirmEmailChange);
    router.post("/invitation/inspect", limit(15 * MINUTE, 30), validate(tokenOnly), invitation.inspect);
    router.post("/invitation/accept", limit(15 * MINUTE, 15), validate(reset), invitation.accept);
    router.post("/change-password/request-otp", requireAuth(config), limit(60 * MINUTE, 10), auth.requestPasswordChangeOtp);
    router.post("/change-password/confirm", requireAuth(config), limit(15 * MINUTE, 15), validate(changePasswordOtpConfirm), auth.confirmPasswordChangeOtp);

    return router;
};
