import { z } from "zod";
import { CURRENCIES } from "../models/constants.js";
import { CATALOG_ITEM_TYPES } from "../models/CatalogItem.js";

const cleanText = (min, max) => z.string().trim().min(min).max(max);

export const catalogItemSchema = z.strictObject({
    name: cleanText(2, 140),
    itemType: z.enum(CATALOG_ITEM_TYPES).default("part"),
    unitPrice: z.coerce.number().min(0).max(10_000_000),
    currency: z.enum(CURRENCIES).default("INR"),
    unit: z.string().trim().min(1).max(30).optional().default("unit"),
    sku: z.string().trim().max(40).optional().default(""),
    description: z.string().trim().max(400).optional().default(""),
    isActive: z.boolean().optional().default(true)
});

export const catalogItemStatusSchema = z.strictObject({
    isActive: z.boolean()
});

export const acceptCatalogRequestSchema = z.strictObject({
    name: cleanText(2, 140),
    itemType: z.enum(CATALOG_ITEM_TYPES).default("part"),
    unitPrice: z.coerce.number().min(0).max(10_000_000),
    currency: z.enum(CURRENCIES).default("INR"),
    unit: z.string().trim().min(1).max(30).optional().default("unit"),
    sku: z.string().trim().max(40).optional().default(""),
    description: z.string().trim().max(400).optional().default(""),
    adminNotes: z.string().trim().max(400).optional().default("")
});

export const dismissCatalogRequestSchema = z.strictObject({
    adminNotes: z.string().trim().max(400).optional().default("")
});
