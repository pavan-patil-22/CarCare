import { z } from "zod";

const email = z.string().trim().max(254).pipe(z.email()).transform((value) => value.toLowerCase());
export const strongPassword = z.string().min(5).max(128);
const passwordFields = { password: strongPassword, confirmPassword: z.string().max(128) };
const passwordsMatch = (value) => value.password === value.confirmPassword;

export const registration = z.strictObject({
    name: z.string().trim().min(2).max(100).regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u),
    email,
    phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/),
    ...passwordFields,
    acceptTerms: z.literal(true)
}).refine(passwordsMatch, { path: ["confirmPassword"] });

export const emailOnly = z.strictObject({ email });
export const verification = z.strictObject({ email, otp: z.string().regex(/^\d{6}$/) });
export const login = z.strictObject({ email, password: z.string().min(1).max(128) });
export const mfaVerify = z.strictObject({ code: z.string().trim().min(6).max(32) });
export const reset = z.strictObject({
    token: z.string().regex(/^[a-zA-Z\d_-]{43}$/),
    ...passwordFields
}).refine(passwordsMatch, { path: ["confirmPassword"] });
export const changePasswordOtpConfirm = z.strictObject({
    otp: z.string().trim().regex(/^\d{6}$/),
    ...passwordFields
}).refine(passwordsMatch, { path: ["confirmPassword"] });
export const tokenOnly = z.strictObject({
    token: z.string().regex(/^[a-zA-Z\d_-]{43}$/)
});

export const validate = (schema) => (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({
            success: false,
            code: "INVALID_INPUT",
            message: "Check the entered information and try again."
        });
    }
    req.input = parsed.data;
    next();
};
