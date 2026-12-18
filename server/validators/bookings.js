import { z } from "zod";
import { TIME_SLOTS } from "../models/ServiceRequest.js";
import { ALL_AVAILABILITY_STATUS } from "../models/constants.js";

const objectId = z.string().regex(/^[a-f\d]{24}$/i);

export const coveragePointSchema = z.strictObject({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180)
});

export const serviceRadiusInput = z.strictObject({
    maxServiceRadiusKm: z.number().positive().nullable(),
    serviceCenter: coveragePointSchema.nullable().default(null)
}).refine(({ maxServiceRadiusKm, serviceCenter }) => maxServiceRadiusKm === null || serviceCenter !== null);

export const addressSchema = z.strictObject({
    label: z.string().trim().min(1).max(40).default("Home"),
    formattedAddress: z.string().trim().min(3).max(300),
    landmark: z.string().trim().max(120).optional().default(""),
    city: z.string().trim().max(80).optional().default(""),
    state: z.string().trim().max(80).optional().default(""),
    postalCode: z.string().trim().max(20).optional().default(""),
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    isDefault: z.boolean().optional().default(false)
});

export const createBookingSchema = z.strictObject({
    vehicleId: objectId,
    packageId: objectId,
    addressId: z.union([z.literal(""), z.null(), objectId]).optional().transform((v) => v || null),
    location: z.strictObject({
        label: z.string().trim().max(40).optional().default("Service location"),
        formattedAddress: z.string().trim().min(3).max(300),
        landmark: z.string().trim().max(120).optional().default(""),
        city: z.string().trim().max(80).optional().default(""),
        postalCode: z.string().trim().max(20).optional().default(""),
        ...coveragePointSchema.shape
    }),
    saveAddress: z.boolean().optional().default(false),
    setAsDefaultAddress: z.boolean().optional().default(false),
    scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timeSlot: z.enum(TIME_SLOTS),
    customerNotes: z.string().trim().max(1000).optional().default("")
});

export const cancelBookingSchema = z.strictObject({
    reason: z.string().trim().max(300).optional().default("")
});

export const inspectorAvailabilitySchema = z.strictObject({
    availabilityStatus: z.enum(ALL_AVAILABILITY_STATUS),
    lastKnownLocation: z.strictObject({
        label: z.string().trim().max(160).optional().default(""),
        lat: z.coerce.number().min(-90).max(90),
        lng: z.coerce.number().min(-180).max(180)
    }).optional()
});

export const assignmentRejectSchema = z.strictObject({
    reason: z.string().trim().max(300).optional().default("")
});

const optionalCatalogItemId = z.union([z.null(), z.literal(""), z.string().regex(/^[a-f\d]{24}$/i)])
    .optional()
    .transform((v) => (v ? v : null));

const requiredPartSchema = z.strictObject({
    catalogItemId: optionalCatalogItemId,
    name: z.string().trim().min(1).max(120),
    quantity: z.coerce.number().int().min(1).max(100).default(1),
    estimatedUnitCost: z.coerce.number().min(0).max(1_000_000).default(0),
    isManualNewItem: z.boolean().optional().default(false),
    notes: z.string().trim().max(200).optional().default("")
});

const customServiceSchema = z.strictObject({
    catalogItemId: optionalCatalogItemId,
    name: z.string().trim().min(1).max(160),
    estimatedCost: z.coerce.number().min(0).max(10_000_000).default(0),
    isManualNewItem: z.boolean().optional().default(false),
    notes: z.string().trim().max(200).optional().default("")
});

const planAndPartsFields = {
    planModified: z.boolean().optional().default(false),
    modifiedPackagePrice: z.union([z.null(), z.coerce.number().min(0).max(10_000_000)]).optional().default(null),
    retainedChecklistItems: z.array(z.string().trim().min(1).max(160)).max(40).optional().default([]),
    removedChecklistItems: z.array(z.string().trim().min(1).max(160)).max(40).optional().default([]),
    addedCustomServices: z.array(customServiceSchema).max(30).optional().default([]),
    requiresParts: z.boolean().default(false),
    requiredParts: z.array(requiredPartSchema).max(30).default([]),
    estimatedLaborCost: z.coerce.number().min(0).max(10_000_000).default(0)
};

export const inspectionReportSchema = z.strictObject({
    otp: z.string().trim().regex(/^\d{6}$/),
    findings: z.string().trim().min(5).max(2000),
    recommendedServices: z.array(z.string().trim().min(1).max(160)).max(30).default([]),
    ...planAndPartsFields,
    preferredTechnicianId: optionalCatalogItemId
});

export const technicianUpdateItemsSchema = z.strictObject({
    findings: z.string().trim().min(5).max(2000).optional(),
    ...planAndPartsFields
});

export const serviceCompleteSchema = z.strictObject({
    otp: z.string().trim().regex(/^\d{6}$/),
    serviceNotes: z.string().trim().max(1000).optional().default(""),
    findings: z.string().trim().min(5).max(2000).optional(),
    planModified: z.boolean().optional(),
    modifiedPackagePrice: z.union([z.null(), z.coerce.number().min(0).max(10_000_000)]).optional(),
    retainedChecklistItems: z.array(z.string().trim().min(1).max(160)).max(40).optional(),
    removedChecklistItems: z.array(z.string().trim().min(1).max(160)).max(40).optional(),
    addedCustomServices: z.array(customServiceSchema).max(30).optional(),
    requiresParts: z.boolean().optional(),
    requiredParts: z.array(requiredPartSchema).max(30).optional(),
    estimatedLaborCost: z.coerce.number().min(0).max(10_000_000).optional()
});

export const quotationRejectSchema = z.strictObject({
    reason: z.string().trim().max(300).optional().default("")
});
