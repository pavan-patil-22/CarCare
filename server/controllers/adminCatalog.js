import mongoose from "mongoose";
import { ServiceCategory } from "../models/ServiceCategory.js";
import { ServicePackage } from "../models/ServicePackage.js";
import { CatalogItem } from "../models/CatalogItem.js";
import { nextSequenceCode } from "../models/Counter.js";
import { audit, condition, fail } from "../utills/auth.js";

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const slugify = (value) => String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96) || "item";

const uniqueSlug = async (Model, baseName, excludeId = null) => {
    const base = slugify(baseName);
    let candidate = base;
    let suffix = 2;
    while (await Model.exists({ slug: candidate, ...(excludeId ? { _id: condition("$ne", excludeId) } : {}) })) {
        candidate = `${base.slice(0, 88)}-${suffix++}`;
    }
    return candidate;
};

const serializeCategory = (cat, packageCount = 0) => ({
    id: String(cat._id),
    name: cat.name,
    slug: cat.slug,
    description: cat.description ?? "",
    displayOrder: cat.displayOrder ?? 0,
    isActive: Boolean(cat.isActive),
    packageCount,
    createdAt: cat.createdAt,
    updatedAt: cat.updatedAt
});

const resolvePackageCatalogItems = async (includedItemsInput = [], checklistInput = []) => {
    const catalogIds = includedItemsInput.map((i) => i.catalogItemId);
    const catalogDocs = catalogIds.length
        ? await CatalogItem.find({ _id: condition("$in", catalogIds) }).lean()
        : [];
    const catalogMap = new Map(catalogDocs.map((c) => [String(c._id), c]));
    const includedItems = includedItemsInput
        .map((entry) => {
            const cat = catalogMap.get(String(entry.catalogItemId));
            if (!cat) return null;
            return {
                catalogItemId: cat._id,
                name: cat.name,
                itemType: cat.itemType,
                unitPrice: Number(cat.unitPrice ?? 0),
                quantity: Number(entry.quantity ?? 1)
            };
        })
        .filter(Boolean);
    const calculatedItemsTotal = Number(includedItems.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0).toFixed(2));
    const mergedChecklist = [...checklistInput];
    for (const item of includedItems) {
        if (!mergedChecklist.includes(item.name)) mergedChecklist.push(item.name);
    }
    return { includedItems, calculatedItemsTotal, mergedChecklist };
};

const serializePackage = (pkg, category, catalogMap = null) => ({
    id: String(pkg._id),
    code: pkg.code,
    name: pkg.name,
    slug: pkg.slug,
    categoryId: String(pkg.categoryId),
    categoryName: category?.name ?? "Uncategorized",
    categoryActive: category ? Boolean(category.isActive) : true,
    summary: pkg.summary ?? "",
    description: pkg.description,
    vehicleCategories: pkg.vehicleCategories ?? [],
    basePrice: Number(pkg.basePrice ?? 0),
    discountType: pkg.discountType ?? "percent",
    discountValue: Number(pkg.discountValue ?? 0),
    currency: pkg.currency ?? "INR",
    estimatedDurationMinutes: pkg.estimatedDurationMinutes,
    requiresInspection: Boolean(pkg.requiresInspection),
    includedChecklist: pkg.includedChecklist ?? [],
    includedItems: (pkg.includedItems ?? []).map((item) => {
        const liveCat = item.catalogItemId ? catalogMap?.get(String(item.catalogItemId)) : null;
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
    calculatedItemsTotal: Number(pkg.calculatedItemsTotal ?? 0),
    recommendedIntervalKm: pkg.recommendedIntervalKm ?? null,
    recommendedIntervalMonths: pkg.recommendedIntervalMonths ?? null,
    warrantyDays: pkg.warrantyDays ?? 0,
    isActive: Boolean(pkg.isActive),
    isFeatured: Boolean(pkg.isFeatured),
    hasBookings: Boolean(pkg.hasBookings),
    createdAt: pkg.createdAt,
    updatedAt: pkg.updatedAt
});

export const adminCatalogHandlers = () => ({
    listCategories: async (req, res) => {
        const [categories, counts] = await Promise.all([
            ServiceCategory.find().sort({ displayOrder: 1, name: 1 }).lean(),
            ServicePackage.aggregate([{ $group: { _id: "$categoryId", count: { $sum: 1 } } }])
        ]);
        const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
        return res.json({
            items: categories.map((cat) => serializeCategory(cat, countMap.get(String(cat._id)) ?? 0))
        });
    },

    createCategory: async (req, res) => {
        const input = req.input;
        const duplicate = await ServiceCategory.exists({ name: new RegExp(`^${escapeRegex(input.name)}$`, "i") });
        if (duplicate) return fail(res, 409, "DUPLICATE_CATEGORY", "A service category with this name already exists.");

        const slug = await uniqueSlug(ServiceCategory, input.name);
        const created = await ServiceCategory.create({
            ...input,
            slug,
            createdBy: req.user._id,
            updatedBy: req.user._id
        });

        await audit("service_category_created", req.user._id, {
            actorId: req.user._id,
            targetId: created._id,
            targetType: "service_category",
            summary: `Created service category ${created.name}`
        });

        return res.status(201).json({ category: serializeCategory(created.toObject(), 0) });
    },

    updateCategory: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Service category not found.");

        const input = req.input;
        const duplicate = await ServiceCategory.exists({
            _id: condition("$ne", id),
            name: new RegExp(`^${escapeRegex(input.name)}$`, "i")
        });
        if (duplicate) return fail(res, 409, "DUPLICATE_CATEGORY", "Another service category already uses this name.");

        const slug = await uniqueSlug(ServiceCategory, input.name, id);
        const updated = await ServiceCategory.findByIdAndUpdate(
            id,
            { ...input, slug, updatedBy: req.user._id },
            { returnDocument: "after", runValidators: true }
        ).lean();
        if (!updated) return fail(res, 404, "NOT_FOUND", "Service category not found.");

        const count = await ServicePackage.countDocuments({ categoryId: id });
        await audit("service_category_updated", req.user._id, {
            actorId: req.user._id,
            targetId: updated._id,
            targetType: "service_category",
            summary: `Updated service category ${updated.name}`
        });

        return res.json({ category: serializeCategory(updated, count) });
    },

    setCategoryStatus: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Service category not found.");

        const updated = await ServiceCategory.findByIdAndUpdate(
            id,
            { isActive: req.input.isActive, updatedBy: req.user._id },
            { returnDocument: "after" }
        ).lean();
        if (!updated) return fail(res, 404, "NOT_FOUND", "Service category not found.");

        const count = await ServicePackage.countDocuments({ categoryId: id });
        await audit("service_category_status_changed", req.user._id, {
            actorId: req.user._id,
            targetId: updated._id,
            targetType: "service_category",
            summary: `${updated.isActive ? "Activated" : "Deactivated"} service category ${updated.name}`
        });

        return res.json({ category: serializeCategory(updated, count) });
    },

    listPackages: async (req, res) => {
        const q = String(req.query.q || "").trim();
        const categoryId = String(req.query.categoryId || "").trim();
        const vehicleCategory = String(req.query.vehicleCategory || "").trim();
        const isActive = String(req.query.isActive || "").trim();
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));

        const filter = {};
        if (categoryId && mongoose.Types.ObjectId.isValid(categoryId)) filter.categoryId = categoryId;
        if (vehicleCategory) filter.vehicleCategories = vehicleCategory;
        if (isActive === "true") filter.isActive = true;
        if (isActive === "false") filter.isActive = false;
        if (q) {
            const pattern = new RegExp(escapeRegex(q), "i");
            filter.$or = [{ name: pattern }, { code: pattern }, { summary: pattern }];
        }

        const [total, packages, categories, catalogItems] = await Promise.all([
            ServicePackage.countDocuments(filter),
            ServicePackage.find(filter)
                .sort({ isActive: -1, isFeatured: -1, createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            ServiceCategory.find().lean(),
            CatalogItem.find().lean()
        ]);
        const categoryMap = new Map(categories.map((c) => [String(c._id), c]));
        const catalogMap = new Map(catalogItems.map((c) => [String(c._id), c]));

        return res.json({
            items: packages.map((pkg) => serializePackage(pkg, categoryMap.get(String(pkg.categoryId)), catalogMap)),
            pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }
        });
    },

    getPackage: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Service package not found.");

        const pkg = await ServicePackage.findById(id).lean();
        if (!pkg) return fail(res, 404, "NOT_FOUND", "Service package not found.");
        const [category, catalogItems] = await Promise.all([
            ServiceCategory.findById(pkg.categoryId).lean(),
            CatalogItem.find().lean()
        ]);
        const catalogMap = new Map(catalogItems.map((c) => [String(c._id), c]));
        return res.json({ servicePackage: serializePackage(pkg, category, catalogMap) });
    },

    createPackage: async (req, res) => {
        const input = req.input;
        if (input.discountType === "percent" && Number(input.discountValue || 0) > 100) {
            return fail(res, 400, "VALIDATION_ERROR", "Percentage discount cannot exceed 100%.");
        }
        const category = await ServiceCategory.findById(input.categoryId).lean();
        if (!category) return fail(res, 400, "INVALID_CATEGORY", "Select a valid service category.");

        const duplicate = await ServicePackage.exists({ name: new RegExp(`^${escapeRegex(input.name)}$`, "i") });
        if (duplicate) return fail(res, 409, "DUPLICATE_PACKAGE", "A service package with this name already exists.");

        const slug = await uniqueSlug(ServicePackage, input.name);
        const code = await nextSequenceCode("service_package", "CC-PKG", 4);
        const { includedItems, calculatedItemsTotal, mergedChecklist } = await resolvePackageCatalogItems(
            input.includedItems || [],
            input.includedChecklist || []
        );

        const created = await ServicePackage.create({
            ...input,
            basePrice: includedItems.length > 0 ? 0 : Number(input.basePrice ?? 0),
            includedItems,
            calculatedItemsTotal,
            includedChecklist: mergedChecklist,
            code,
            slug,
            createdBy: req.user._id,
            updatedBy: req.user._id
        });

        await audit("service_package_created", req.user._id, {
            actorId: req.user._id,
            targetId: created._id,
            targetType: "service_package",
            summary: `Created service package ${created.code} (${created.name})`,
            metadata: { packageCode: created.code }
        });

        const catalogItems = await CatalogItem.find().lean();
        const catalogMap = new Map(catalogItems.map((c) => [String(c._id), c]));
        return res.status(201).json({ servicePackage: serializePackage(created.toObject(), category, catalogMap) });
    },

    updatePackage: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Service package not found.");

        const input = req.input;
        if (input.discountType === "percent" && Number(input.discountValue || 0) > 100) {
            return fail(res, 400, "VALIDATION_ERROR", "Percentage discount cannot exceed 100%.");
        }
        const category = await ServiceCategory.findById(input.categoryId).lean();
        if (!category) return fail(res, 400, "INVALID_CATEGORY", "Select a valid service category.");

        const duplicate = await ServicePackage.exists({
            _id: condition("$ne", id),
            name: new RegExp(`^${escapeRegex(input.name)}$`, "i")
        });
        if (duplicate) return fail(res, 409, "DUPLICATE_PACKAGE", "Another service package already uses this name.");

        const slug = await uniqueSlug(ServicePackage, input.name, id);
        const { includedItems, calculatedItemsTotal, mergedChecklist } = await resolvePackageCatalogItems(
            input.includedItems || [],
            input.includedChecklist || []
        );

        const updated = await ServicePackage.findByIdAndUpdate(
            id,
            {
                ...input,
                basePrice: includedItems.length > 0 ? 0 : Number(input.basePrice ?? 0),
                includedItems,
                calculatedItemsTotal,
                includedChecklist: mergedChecklist,
                slug,
                updatedBy: req.user._id
            },
            { returnDocument: "after", runValidators: true }
        ).lean();
        if (!updated) return fail(res, 404, "NOT_FOUND", "Service package not found.");

        await audit("service_package_updated", req.user._id, {
            actorId: req.user._id,
            targetId: updated._id,
            targetType: "service_package",
            summary: `Updated service package ${updated.code} (${updated.name})`,
            metadata: { packageCode: updated.code }
        });

        const catalogItems = await CatalogItem.find().lean();
        const catalogMap = new Map(catalogItems.map((c) => [String(c._id), c]));
        return res.json({ servicePackage: serializePackage(updated, category, catalogMap) });
    },

    setPackageStatus: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Service package not found.");

        const updated = await ServicePackage.findByIdAndUpdate(
            id,
            { isActive: req.input.isActive, updatedBy: req.user._id },
            { returnDocument: "after" }
        ).lean();
        if (!updated) return fail(res, 404, "NOT_FOUND", "Service package not found.");

        const category = await ServiceCategory.findById(updated.categoryId).lean();
        await audit("service_package_status_changed", req.user._id, {
            actorId: req.user._id,
            targetId: updated._id,
            targetType: "service_package",
            summary: `${updated.isActive ? "Activated" : "Deactivated"} service package ${updated.code}`,
            metadata: { packageCode: updated.code }
        });

        return res.json({ servicePackage: serializePackage(updated, category) });
    },

    deletePackage: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Service package not found.");

        const existing = await ServicePackage.findById(id).lean();
        if (!existing) return fail(res, 404, "NOT_FOUND", "Service package not found.");
        if (existing.hasBookings) {
            return fail(res, 409, "PACKAGE_IN_USE", "Packages with associated bookings cannot be deleted. Deactivate it instead.");
        }

        await ServicePackage.deleteOne({ _id: id });
        await audit("service_package_deleted", req.user._id, {
            actorId: req.user._id,
            targetId: existing._id,
            targetType: "service_package",
            summary: `Deleted unused service package ${existing.code} (${existing.name})`,
            metadata: { packageCode: existing.code }
        });

        return res.json({ message: "Service package deleted." });
    }
});
