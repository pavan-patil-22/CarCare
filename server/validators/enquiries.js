import { z } from "zod";

const singleLine = (min, max) =>
    z.string().trim().min(min).max(max).regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u);
const message = z.string().trim().min(1).max(2500).refine((text) => !text.includes("\0"));
const phone = z.string().trim().max(30)
    .transform((text) => text.replace(/[\s().-]/g, ""))
    .pipe(z.union([z.literal(""), z.string().regex(/^\+[1-9]\d{7,14}$/)]));

export const enquiryInput = z.strictObject({
    name: singleLine(2, 100),
    email: z.string().trim().max(254).pipe(z.email()).transform((text) => text.toLowerCase()),
    phone: phone.optional().default(""),
    subject: singleLine(3, 120),
    message
});

export const enquiryReplyInput = z.strictObject({ message });
export const serviceRadiusInput = z.strictObject({ maxServiceRadiusKm: z.number().positive().nullable() });
