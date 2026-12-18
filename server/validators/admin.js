import { z } from "zod";
import { ROLES, STAFF_ROLES } from "../middleware/role.js";
import { ACCOUNT_STATUS, ALL_ACCOUNT_STATUS } from "../accountStatus.js";
import {
    ALL_AVAILABILITY_STATUS,
    ALL_EMPLOYMENT_STATUS,
    CURRENCIES,
    VEHICLE_CATEGORIES,
    WORKING_DAYS
} from "../models/constants.js";
import { strongPassword } from "./auth.js";

const trimmedString = (min, max) => z.string().trim().min(min).max(max);
const cleanLine = (min, max) => z.string().trim().min(min).max(max).regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u);
const email = z.string().trim().max(254).pipe(z.email()).transform((value) => value.toLowerCase());
const phone = z.string().trim().regex(/^\+[1-9]\d{7,14}$/);
const optionalPhone = z.union([z.literal(""), phone]).optional().transform((v) => v || undefined);
const stringList = (maxItemLen, maxItems = 30, minItems = 0) =>
    z.array(z.string().trim().min(1).max(maxItemLen)).min(minItems).max(maxItems).transform((items) => [...new Set(items)]);

export const adminProfileUpdate = z.strictObject({
    name: cleanLine(2, 100),
    phone: optionalPhone
});

export const adminPasswordChange = z.strictObject({
    currentPassword: z.string().min(1).max(128),
    newPassword: strongPassword,
    confirmPassword: z.string().max(128),
    mfaCode: z.string().trim().max(32).optional()
}).refine((v) => v.newPassword === v.confirmPassword, { path: ["confirmPassword"] });

export const adminEmailChange = z.strictObject({
    newEmail: email,
    currentPassword: z.string().min(1).max(128),
    mfaCode: z.string().trim().max(32).optional()
});

export const reauthPayload = z.strictObject({
    currentPassword: z.string().min(1).max(128),
    mfaCode: z.string().trim().max(32).optional()
});

export const mfaConfirmPayload = z.strictObject({
    currentPassword: z.string().min(1).max(128),
    code: z.string().trim().regex(/^\d{6}$/)
});

const addressSchema = z.strictObject({
    line1: z.string().trim().max(160).default(""),
    line2: z.string().trim().max(160).default(""),
    city: z.string().trim().max(80).default(""),
    state: z.string().trim().max(80).default(""),
    postalCode: z.string().trim().max(20).default(""),
    country: z.string().trim().max(80).default("")
}).default({});

const workScheduleSchema = z.strictObject({
    workingDays: z.array(z.enum(WORKING_DAYS)).min(1).max(7).default(["mon", "tue", "wed", "thu", "fri", "sat"]),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default("09:00"),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default("18:00"),
    timezone: z.string().trim().min(1).max(64).default("Asia/Kolkata")
}).default({});

export const staffInviteSchema = z.strictObject({
    name: cleanLine(2, 100),
    email,
    phone,
    profilePhotoUrl: z.string().trim().max(512).refine(
        (v) => !v || /^https:\/\/[^\s]+$/i.test(v),
        "Profile photograph URL must use HTTPS."
    ).optional().default(""),
    address: addressSchema,
    qualifications: stringList(120, 20).default([]),
    certifications: stringList(120, 20).default([]),
    yearsOfExperience: z.coerce.number().min(0).max(60).default(0),
    skills: stringList(80, 30).default([]),
    specializations: stringList(80, 30).default([]),
    supportedVehicleCategories: z.array(z.enum(VEHICLE_CATEGORIES)).min(1).max(VEHICLE_CATEGORIES.length),
    serviceAreas: stringList(100, 30, 1),
    workSchedule: workScheduleSchema,
    joiningDate: z.coerce.date().optional(),
    notes: z.string().trim().max(1000).optional().default("")
});

export const staffUpdateSchema = z.strictObject({
    name: cleanLine(2, 100),
    phone,
    profilePhotoUrl: z.string().trim().max(512).refine(
        (v) => !v || /^https:\/\/[^\s]+$/i.test(v),
        "Profile photograph URL must use HTTPS."
    ).optional().default(""),
    address: addressSchema,
    qualifications: stringList(120, 20).default([]),
    certifications: stringList(120, 20).default([]),
    yearsOfExperience: z.coerce.number().min(0).max(60).default(0),
    skills: stringList(80, 30).default([]),
    specializations: stringList(80, 30).default([]),
    supportedVehicleCategories: z.array(z.enum(VEHICLE_CATEGORIES)).min(1).max(VEHICLE_CATEGORIES.length),
    serviceAreas: stringList(100, 30, 1),
    workSchedule: workScheduleSchema,
    joiningDate: z.coerce.date().optional(),
    employmentStatus: z.enum(ALL_EMPLOYMENT_STATUS).optional(),
    availabilityStatus: z.enum(ALL_AVAILABILITY_STATUS).optional(),
    notes: z.string().trim().max(1000).optional().default("")
});

export const accountActionSchema = z.strictObject({
    reason: z.string().trim().max(300).optional().default("")
});

export const customerUpdateSchema = z.strictObject({
    name: cleanLine(2, 100),
    phone: optionalPhone
});

export const serviceCategorySchema = z.strictObject({
    name: cleanLine(2, 80),
    description: z.string().trim().max(500).optional().default(""),
    displayOrder: z.coerce.number().int().min(0).max(9999).default(0),
    isActive: z.boolean().default(true)
});

export const servicePackageSchema = z.strictObject({
    name: cleanLine(3, 120),
    categoryId: z.string().regex(/^[a-f\d]{24}$/i),
    summary: z.string().trim().max(240).optional().default(""),
    description: trimmedString(10, 2000),
    vehicleCategories: z.array(z.enum(VEHICLE_CATEGORIES)).min(1).max(VEHICLE_CATEGORIES.length),
    basePrice: z.coerce.number().min(0).max(10_000_000).optional().default(0),
    discountType: z.enum(["percent", "fixed"]).optional().default("percent"),
    discountValue: z.coerce.number().min(0).max(10_000_000).optional().default(0),
    currency: z.enum(CURRENCIES).default("INR"),
    estimatedDurationMinutes: z.coerce.number().int().min(15).max(1440),
    requiresInspection: z.boolean().default(true),
    includedChecklist: stringList(160, 40).default([]),
    includedItems: z.array(z.strictObject({
        catalogItemId: z.string().regex(/^[a-f\d]{24}$/i),
        quantity: z.coerce.number().int().min(1).max(100).default(1)
    })).max(60).optional().default([]),
    recommendedIntervalKm: z.union([z.literal(""), z.null(), z.coerce.number().int().min(0).max(500_000)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
    recommendedIntervalMonths: z.union([z.literal(""), z.null(), z.coerce.number().int().min(0).max(240)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
    warrantyDays: z.coerce.number().int().min(0).max(3650).default(0),
    isActive: z.boolean().default(true),
    isFeatured: z.boolean().default(false)
});

export const packageStatusSchema = z.strictObject({
    isActive: z.boolean()
});

export const reassignTechnicianSchema = z.strictObject({
    technicianId: z.string().regex(/^[a-f\d]{24}$/i)
});

export const staffRoleParam = (role) => STAFF_ROLES.includes(role);
export const isValidStatusQuery = (status) => !status || ALL_ACCOUNT_STATUS.includes(status) || Object.values(ACCOUNT_STATUS).includes(status);
export { ROLES };
