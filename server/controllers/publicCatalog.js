import mongoose from "mongoose";
import { ServiceCategory } from "../models/ServiceCategory.js";
import { ServicePackage } from "../models/ServicePackage.js";
import { CatalogItem } from "../models/CatalogItem.js";
import { VehicleMake } from "../models/VehicleMake.js";
import { VehicleModel } from "../models/VehicleModel.js";
import { VehicleSuggestion } from "../models/VehicleSuggestion.js";
import { MINUTE } from "../config/auth.js";
import { audit, condition, fail, withinLimit } from "../utills/auth.js";

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const publicCatalogHandlers = ({ config }) => ({
    listServices: async (req, res) => {
        const categoryId = String(req.query.categoryId || "").trim();
        const vehicleCategory = String(req.query.vehicleCategory || "").trim();
        const q = String(req.query.q || "").trim();

        const activeCategories = await ServiceCategory.find({ isActive: true })
            .sort({ displayOrder: 1, name: 1 })
            .lean();
        const activeCatIds = activeCategories.map((c) => c._id);
        const categoryMap = new Map(activeCategories.map((c) => [String(c._id), c]));

        const filter = {
            isActive: true,
            categoryId: condition("$in", activeCatIds)
        };
        if (categoryId && mongoose.Types.ObjectId.isValid(categoryId)) {
            filter.categoryId = categoryId;
        }
        if (vehicleCategory) filter.vehicleCategories = vehicleCategory;
        if (q) {
            const pattern = new RegExp(escapeRegex(q), "i");
            filter.$or = [{ name: pattern }, { summary: pattern }, { description: pattern }];
        }

        const [packages, catalogItems] = await Promise.all([
            activeCatIds.length
                ? ServicePackage.find(filter)
                    .sort({ isFeatured: -1, basePrice: 1, createdAt: -1 })
                    .lean()
                : [],
            CatalogItem.find().lean()
        ]);
        const catalogMap = new Map(catalogItems.map((c) => [String(c._id), c]));

        return res.json({
            categories: activeCategories.map((c) => ({
                id: String(c._id),
                name: c.name,
                slug: c.slug,
                description: c.description ?? ""
            })),
            packages: packages.map((p) => ({
                id: String(p._id),
                code: p.code,
                name: p.name,
                slug: p.slug,
                categoryId: String(p.categoryId),
                categoryName: categoryMap.get(String(p.categoryId))?.name ?? "Service",
                summary: p.summary ?? "",
                description: p.description,
                vehicleCategories: p.vehicleCategories ?? [],
                basePrice: Number(p.basePrice ?? 0),
                discountType: p.discountType ?? "percent",
                discountValue: Number(p.discountValue ?? 0),
                currency: p.currency ?? "INR",
                estimatedDurationMinutes: p.estimatedDurationMinutes,
                requiresInspection: Boolean(p.requiresInspection),
                includedChecklist: p.includedChecklist ?? [],
                includedItems: (p.includedItems ?? []).map((item) => {
                    const liveCat = item.catalogItemId ? catalogMap.get(String(item.catalogItemId)) : null;
                    return {
                        catalogItemId: item.catalogItemId ? String(item.catalogItemId) : null,
                        name: liveCat?.name ?? item.name,
                        itemType: liveCat?.itemType ?? item.itemType ?? "service",
                        unitPrice: Number(liveCat?.unitPrice ?? item.unitPrice ?? 0),
                        vehiclePrices: (liveCat?.vehiclePrices ?? []).map((vp) => ({
                            makeId: String(vp.makeId),
                            modelId: String(vp.modelId),
                            makeName: vp.makeName,
                            modelName: vp.modelName,
                            unitPrice: Number(vp.unitPrice ?? 0)
                        })),
                        quantity: Number(item.quantity ?? 1)
                    };
                }),
                calculatedItemsTotal: Number(p.calculatedItemsTotal ?? 0),
                recommendedIntervalKm: p.recommendedIntervalKm ?? null,
                recommendedIntervalMonths: p.recommendedIntervalMonths ?? null,
                warrantyDays: p.warrantyDays ?? 0,
                isFeatured: Boolean(p.isFeatured)
            }))
        });
    },

    listVehicles: async (req, res) => {
        const makeId = String(req.query.makeId || "").trim();
        const makes = await VehicleMake.find({ isActive: true })
            .sort({ displayOrder: 1, name: 1 })
            .lean();
        const activeMakeIds = makes.map((m) => m._id);

        const modelFilter = {
            isActive: true,
            makeId: makeId && mongoose.Types.ObjectId.isValid(makeId)
                ? makeId
                : condition("$in", activeMakeIds)
        };
        const models = activeMakeIds.length
            ? await VehicleModel.find(modelFilter).sort({ name: 1 }).lean()
            : [];

        return res.json({
            makes: makes.map((m) => ({
                id: String(m._id),
                name: m.name,
                slug: m.slug,
                logoUrl: m.logoUrl ?? ""
            })),
            models: models.map((m) => ({
                id: String(m._id),
                makeId: String(m.makeId),
                name: m.name,
                slug: m.slug,
                vehicleCategory: m.vehicleCategory,
                fuelTypes: m.fuelTypes ?? ["petrol"],
                imageUrl: m.imageUrl ?? ""
            }))
        });
    },

    submitVehicleRequest: async (req, res) => {
        if (!await withinLimit(config.secret, "customer-car-request", String(req.user._id), 12, 60 * MINUTE)) {
            return fail(res, 429, "RATE_LIMITED", "Too many vehicle requests. Please try again later.");
        }

        const input = req.input;
        let resolvedMakeName = input.requestedMakeName;
        if (input.makeId) {
            const make = await VehicleMake.findById(input.makeId).lean();
            if (!make) return fail(res, 400, "INVALID_MAKE", "Selected car company was not found.");
            resolvedMakeName = make.name;
        }

        const existingModel = await VehicleModel.findOne({
            name: new RegExp(`^${escapeRegex(input.requestedModelName)}$`, "i"),
            ...(input.makeId ? { makeId: input.makeId } : {})
        }).lean();
        if (existingModel) {
            return res.status(200).json({
                message: "This car model is already in our catalog.",
                alreadyExists: true
            });
        }

        const existingPending = await VehicleSuggestion.findOne({
            status: "pending",
            requestedMakeName: new RegExp(`^${escapeRegex(resolvedMakeName)}$`, "i"),
            requestedModelName: new RegExp(`^${escapeRegex(input.requestedModelName)}$`, "i")
        }).lean();

        if (existingPending) {
            return res.status(202).json({
                message: "Thanks! This car has already been submitted for admin review.",
                suggestionId: String(existingPending._id)
            });
        }

        const created = await VehicleSuggestion.create({
            makeId: input.makeId,
            requestedMakeName: resolvedMakeName,
            requestedModelName: input.requestedModelName,
            vehicleCategory: input.vehicleCategory,
            fuelType: input.fuelType,
            sourceRole: "customer",
            requestedByUserId: req.user._id,
            status: "pending"
        });

        await audit("vehicle_suggestion_submitted", req.user._id, {
            targetId: created._id,
            targetType: "vehicle_suggestion",
            summary: `Customer requested new car: ${resolvedMakeName} ${input.requestedModelName}`
        });

        return res.status(201).json({
            message: "Thanks! Your car name has been sent to the CarSarthi team for review.",
            suggestionId: String(created._id)
        });
    }
});
