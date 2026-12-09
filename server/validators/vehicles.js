import { z } from "zod";
import { VEHICLE_CATEGORIES } from "../models/constants.js";
import { FUEL_TYPES } from "../models/VehicleModel.js";
import { OWNERSHIP_TYPES } from "../models/CustomerVehicle.js";

const cleanLine = (min, max) => z.string().trim().min(min).max(max).regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u);
const objectId = z.string().regex(/^[a-f\d]{24}$/i);

const coerceBool = (defaultValue = true) =>
    z.preprocess((val) => {
        if (val === undefined || val === "") return defaultValue;
        if (val === true || val === "true") return true;
        if (val === false || val === "false") return false;
        return val;
    }, z.boolean());

const parseFuelList = z.preprocess((val) => {
    if (Array.isArray(val)) return val.map((item) => String(item).trim()).filter(Boolean);
    if (typeof val === "string") {
        return val.split(",").map((item) => item.trim()).filter(Boolean);
    }
    return ["petrol"];
}, z.array(z.enum(FUEL_TYPES)).min(1).max(FUEL_TYPES.length));

export const makeInputSchema = z.strictObject({
    name: cleanLine(1, 80),
    displayOrder: z.coerce.number().int().min(0).max(9999).default(0),
    isActive: coerceBool(true)
});

export const modelInputSchema = z.strictObject({
    makeId: objectId,
    name: cleanLine(1, 80),
    vehicleCategory: z.enum(VEHICLE_CATEGORIES),
    fuelTypes: parseFuelList.default(["petrol"]),
    isActive: coerceBool(true)
});

export const publicSuggestionSchema = z.strictObject({
    makeId: z.union([z.literal(""), z.null(), objectId]).optional().transform((v) => v || null),
    requestedMakeName: cleanLine(1, 80),
    requestedModelName: cleanLine(1, 80),
    vehicleCategory: z.enum(VEHICLE_CATEGORIES).default("sedan"),
    fuelType: z.enum(FUEL_TYPES).default("petrol")
});

export const acceptSuggestionSchema = z.strictObject({
    makeId: z.union([z.literal(""), z.null(), objectId]).optional().transform((v) => v || null),
    makeName: z.union([z.literal(""), cleanLine(1, 80)]).optional().transform((v) => v || ""),
    modelName: cleanLine(1, 80),
    vehicleCategory: z.enum(VEHICLE_CATEGORIES),
    fuelTypes: parseFuelList.default(["petrol"]),
    adminNotes: z.string().trim().max(400).optional().default("")
});

export const dismissSuggestionSchema = z.strictObject({
    adminNotes: z.string().trim().max(400).optional().default("")
});

export const customerVehicleCreateSchema = z.strictObject({
    makeId: z.union([z.literal(""), z.null(), objectId]).optional().transform((v) => v || null),
    modelId: z.union([z.literal(""), z.null(), objectId]).optional().transform((v) => v || null),
    requestedMakeName: z.union([z.literal(""), cleanLine(1, 80)]).optional().transform((v) => v || ""),
    requestedModelName: z.union([z.literal(""), cleanLine(1, 80)]).optional().transform((v) => v || ""),
    vehicleCategory: z.enum(VEHICLE_CATEGORIES).optional(),
    fuelType: z.enum(FUEL_TYPES).default("petrol"),
    registrationNumber: z.string().trim().max(24).optional().default("").transform((v) => v.toUpperCase()),
    year: z.union([z.literal(""), z.null(), z.coerce.number().int().min(1950).max(2035)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
    color: z.string().trim().max(40).optional().default(""),
    nickname: z.string().trim().max(60).optional().default(""),
    ownershipType: z.enum(OWNERSHIP_TYPES).default("own"),
    isPrimary: z.boolean().optional().default(false)
});

export const customerVehicleUpdateSchema = z.strictObject({
    fuelType: z.enum(FUEL_TYPES).optional(),
    registrationNumber: z.string().trim().max(24).optional().transform((v) => (v === undefined ? undefined : v.toUpperCase())),
    year: z.union([z.literal(""), z.null(), z.coerce.number().int().min(1950).max(2035)]).optional().transform((v) => (v === "" ? null : v)),
    color: z.string().trim().max(40).optional(),
    nickname: z.string().trim().max(60).optional(),
    ownershipType: z.enum(OWNERSHIP_TYPES).optional(),
    isPrimary: z.boolean().optional()
});
