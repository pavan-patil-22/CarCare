import { z } from "zod";

const email = z.string().trim().max(254).pipe(z.email("Enter a valid email address."));
const password = z.string().min(15, "Use at least 15 characters.").max(128, "Use no more than 128 characters.");
const confirmPassword = z.string().min(1, "Confirm your password.");
const passwordsMatch = { path: ["confirmPassword"], message: "The passwords must match." };
const matching = (values) => values.password === values.confirmPassword;

export const loginSchema = z.object({ email, password: z.string().min(1, "Enter your password.").max(128) });
export const mfaCodeSchema = z.object({
    code: z.string().trim().min(6, "Enter your 6-digit code or backup recovery code.").max(32)
});
export const recoverySchema = z.object({ email });
export const registrationSchema = z.object({
    name: z.string().trim().min(2, "Enter your full name.").max(100),
    email,
    phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Enter your number in international format, including +."),
    password,
    confirmPassword,
    acceptTerms: z.boolean().refine(Boolean, "Agree to the terms and privacy policy to continue.")
}).refine(matching, passwordsMatch);
export const verificationSchema = z.object({
    email,
    otp: z.string().regex(/^\d{6}$/, "Enter the six-digit code.")
});
export const resetSchema = z.object({ password, confirmPassword }).refine(matching, passwordsMatch);
