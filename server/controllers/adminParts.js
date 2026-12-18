import mongoose from "mongoose";
import { CatalogItem } from "../models/CatalogItem.js";
import { CatalogItemRequest } from "../models/CatalogItemRequest.js";
import { VehicleMake } from "../models/VehicleMake.js";
import { VehicleModel } from "../models/VehicleModel.js";
import { audit, condition, fail } from "../utills/auth.js";

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const slugify = (value) => String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96) || "item";

const uniqueItemSlug = async (itemType, name, excludeId = null) => {
    const base = `${itemType}-${slugify(name)}`.slice(0, 140);
    let candidate = base;
    let suffix = 2;
    while (await CatalogItem.exists({ slug: candidate, ...(excludeId ? { _id: condition("$ne", excludeId) } : {}) })) {
        candidate = `${base.slice(0, 128)}-${suffix++}`;
    }
    return candidate;
};

const resolveVehiclePricesInput = async (entries = []) => {
    const cleanEntries = Array.isArray(entries) ? entries.filter((e) => e?.modelId && Number(e.unitPrice) >= 0) : [];
    if (!cleanEntries.length) return [];

    const deduped = new Map();
    for (const entry of cleanEntries) {
        deduped.set(String(entry.modelId), Number(entry.unitPrice));
    }

    const modelIds = [...deduped.keys()];
    const models = await VehicleModel.find({ _id: condition("$in", modelIds) }).lean();
    const makeIds = [...new Set(models.map((m) => String(m.makeId)).filter(Boolean))];
    const makes = makeIds.length ? await VehicleMake.find({ _id: condition("$in", makeIds) }).lean() : [];
    const makeMap = new Map(makes.map((m) => [String(m._id), m]));

    return models.map((model) => ({
        makeId: model.makeId,
        modelId: model._id,
        makeName: makeMap.get(String(model.makeId))?.name ?? "",
        modelName: model.name,
        unitPrice: deduped.get(String(model._id)) ?? 0
    }));
};

export const serializeCatalogItem = (item) => ({
    id: String(item._id),
    name: item.name,
    slug: item.slug,
    itemType: item.itemType,
    unitPrice: Number(item.unitPrice ?? 0),
    vehiclePrices: (item.vehiclePrices || []).map((vp) => ({
        makeId: String(vp.makeId),
        modelId: String(vp.modelId),
        makeName: vp.makeName,
        modelName: vp.modelName,
        unitPrice: Number(vp.unitPrice ?? 0)
    })),
    currency: item.currency ?? "INR",
    unit: item.unit ?? "unit",
    sku: item.sku ?? "",
    description: item.description ?? "",
    isActive: Boolean(item.isActive),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt
});

const serializeItemRequest = (reqDoc) => ({
    id: String(reqDoc._id),
    name: reqDoc.name,
    itemType: reqDoc.itemType,
    suggestedPrice: Number(reqDoc.suggestedPrice ?? 0),
    currency: reqDoc.currency ?? "INR",
    unit: reqDoc.unit ?? "unit",
    notes: reqDoc.notes ?? "",
    bookingId: reqDoc.bookingId ? String(reqDoc.bookingId) : null,
    bookingReference: reqDoc.bookingReference ?? "",
    vehicleModelId: reqDoc.vehicleModelId ? String(reqDoc.vehicleModelId) : null,
    vehicleMakeName: reqDoc.vehicleMakeName ?? "",
    vehicleModelName: reqDoc.vehicleModelName ?? "",
    requestedByUserId: String(reqDoc.requestedByUserId),
    requestedByName: reqDoc.requestedByName ?? "",
    status: reqDoc.status,
    approvedCatalogItemId: reqDoc.approvedCatalogItemId ? String(reqDoc.approvedCatalogItemId) : null,
    adminNotes: reqDoc.adminNotes ?? "",
    reviewedAt: reqDoc.reviewedAt ?? null,
    createdAt: reqDoc.createdAt
});

export const adminPartsHandlers = () => ({
    listItems: async (req, res) => {
        const q = String(req.query.q || "").trim();
        const itemType = String(req.query.itemType || "").trim();
        const isActive = String(req.query.isActive || "").trim();

        const filter = {};
        if (["part", "service"].includes(itemType)) filter.itemType = itemType;
        if (isActive === "true") filter.isActive = true;
        if (isActive === "false") filter.isActive = false;
        if (q) {
            const pattern = new RegExp(escapeRegex(q), "i");
            filter.$or = [{ name: pattern }, { sku: pattern }, { description: pattern }];
        }

        const items = await CatalogItem.find(filter).sort({ itemType: 1, name: 1 }).lean();
        return res.json({ items: items.map(serializeCatalogItem) });
    },

    createItem: async (req, res) => {
        const input = req.input;
        const duplicate = await CatalogItem.exists({
            itemType: input.itemType,
            name: new RegExp(`^${escapeRegex(input.name)}$`, "i")
        });
        if (duplicate) {
            return fail(res, 409, "DUPLICATE_ITEM", `A ${input.itemType} with this name already exists in the catalog.`);
        }

        const vehiclePrices = await resolveVehiclePricesInput(input.vehiclePrices);
        const slug = await uniqueItemSlug(input.itemType, input.name);
        const created = await CatalogItem.create({
            ...input,
            vehiclePrices,
            slug,
            createdBy: req.user._id,
            updatedBy: req.user._id
        });

        await audit("catalog_item_created", req.user._id, {
            actorId: req.user._id,
            targetId: created._id,
            targetType: "catalog_item",
            summary: `Added ${created.itemType} catalog item ${created.name} (${vehiclePrices.length} car-specific price(s))`
        });

        return res.status(201).json({ item: serializeCatalogItem(created.toObject()) });
    },

    updateItem: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Catalog item not found.");

        const input = req.input;
        const duplicate = await CatalogItem.exists({
            _id: condition("$ne", id),
            itemType: input.itemType,
            name: new RegExp(`^${escapeRegex(input.name)}$`, "i")
        });
        if (duplicate) {
            return fail(res, 409, "DUPLICATE_ITEM", `Another ${input.itemType} already uses this name.`);
        }

        const vehiclePrices = await resolveVehiclePricesInput(input.vehiclePrices);
        const slug = await uniqueItemSlug(input.itemType, input.name, id);
        const updated = await CatalogItem.findByIdAndUpdate(
            id,
            { ...input, vehiclePrices, slug, updatedBy: req.user._id },
            { returnDocument: "after", runValidators: true }
        ).lean();
        if (!updated) return fail(res, 404, "NOT_FOUND", "Catalog item not found.");

        await audit("catalog_item_updated", req.user._id, {
            actorId: req.user._id,
            targetId: updated._id,
            targetType: "catalog_item",
            summary: `Updated ${updated.itemType} catalog item ${updated.name} (${vehiclePrices.length} car-specific price(s))`
        });

        return res.json({ item: serializeCatalogItem(updated) });
    },

    setItemStatus: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Catalog item not found.");

        const updated = await CatalogItem.findByIdAndUpdate(
            id,
            { isActive: req.input.isActive, updatedBy: req.user._id },
            { returnDocument: "after" }
        ).lean();
        if (!updated) return fail(res, 404, "NOT_FOUND", "Catalog item not found.");

        await audit("catalog_item_status_changed", req.user._id, {
            actorId: req.user._id,
            targetId: updated._id,
            targetType: "catalog_item",
            summary: `${updated.isActive ? "Activated" : "Deactivated"} ${updated.itemType} catalog item ${updated.name}`
        });

        return res.json({ item: serializeCatalogItem(updated) });
    },

    deleteItem: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Catalog item not found.");

        const removed = await CatalogItem.findByIdAndDelete(id).lean();
        if (!removed) return fail(res, 404, "NOT_FOUND", "Catalog item not found.");

        await audit("catalog_item_deleted", req.user._id, {
            actorId: req.user._id,
            targetId: removed._id,
            targetType: "catalog_item",
            summary: `Deleted ${removed.itemType} catalog item ${removed.name}`
        });

        return res.json({ message: "Catalog item deleted." });
    },

    listRequests: async (req, res) => {
        const status = String(req.query.status || "").trim();
        const filter = ["pending", "approved", "dismissed"].includes(status) ? { status } : {};

        const [requests, pendingCount] = await Promise.all([
            CatalogItemRequest.find(filter).sort({ createdAt: -1 }).limit(100).lean(),
            CatalogItemRequest.countDocuments({ status: "pending" })
        ]);
        const sorted = [...requests].sort((a, b) => {
            if (a.status === "pending" && b.status !== "pending") return -1;
            if (a.status !== "pending" && b.status === "pending") return 1;
            return new Date(b.createdAt) - new Date(a.createdAt);
        });

        return res.json({
            items: sorted.map(serializeItemRequest),
            pendingCount
        });
    },

    acceptRequest: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Item request not found.");

        const requestDoc = await CatalogItemRequest.findById(id).lean();
        if (!requestDoc || requestDoc.status !== "pending") {
            return fail(res, 404, "NOT_FOUND", "Pending item request not found.");
        }

        const input = req.input;
        const vehiclePricesInput = [...(input.vehiclePrices || [])];
        if (
            requestDoc.vehicleModelId &&
            !vehiclePricesInput.some((vp) => String(vp.modelId) === String(requestDoc.vehicleModelId)) &&
            Number(input.unitPrice) > 0
        ) {
            vehiclePricesInput.push({ modelId: String(requestDoc.vehicleModelId), unitPrice: Number(input.unitPrice) });
        }
        const resolvedVehiclePrices = await resolveVehiclePricesInput(vehiclePricesInput);

        let catalogItem = await CatalogItem.findOne({
            itemType: input.itemType,
            name: new RegExp(`^${escapeRegex(input.name)}$`, "i")
        }).lean();

        if (!catalogItem) {
            const slug = await uniqueItemSlug(input.itemType, input.name);
            const created = await CatalogItem.create({
                name: input.name,
                slug,
                itemType: input.itemType,
                unitPrice: input.unitPrice,
                vehiclePrices: resolvedVehiclePrices,
                currency: input.currency,
                unit: input.unit,
                sku: input.sku,
                description: input.description,
                isActive: true,
                createdBy: req.user._id,
                updatedBy: req.user._id
            });
            catalogItem = created.toObject();
        } else {
            const mergedMap = new Map(
                (catalogItem.vehiclePrices || []).map((vp) => [String(vp.modelId), vp])
            );
            for (const vp of resolvedVehiclePrices) mergedMap.set(String(vp.modelId), vp);
            catalogItem = await CatalogItem.findByIdAndUpdate(
                catalogItem._id,
                {
                    name: input.name,
                    unitPrice: input.unitPrice,
                    vehiclePrices: [...mergedMap.values()],
                    currency: input.currency,
                    unit: input.unit,
                    sku: input.sku || catalogItem.sku,
                    description: input.description || catalogItem.description,
                    isActive: true,
                    updatedBy: req.user._id
                },
                { returnDocument: "after", runValidators: true }
            ).lean();
        }

        const updatedRequest = await CatalogItemRequest.findOneAndUpdate(
            { _id: id, status: "pending" },
            {
                $set: {
                    status: "approved",
                    approvedCatalogItemId: catalogItem._id,
                    reviewedBy: req.user._id,
                    reviewedAt: new Date(),
                    adminNotes: input.adminNotes
                }
            },
            { returnDocument: "after" }
        ).lean();

        await audit("catalog_item_request_approved", req.user._id, {
            actorId: req.user._id,
            targetId: catalogItem._id,
            targetType: "catalog_item",
            summary: `Approved new ${catalogItem.itemType} request: ${catalogItem.name}`
        });

        return res.json({
            request: serializeItemRequest(updatedRequest),
            item: serializeCatalogItem(catalogItem),
            message: `${catalogItem.name} added to the Parts & Services catalog.`
        });
    },

    dismissRequest: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Item request not found.");

        const updated = await CatalogItemRequest.findOneAndUpdate(
            { _id: id, status: "pending" },
            {
                $set: {
                    status: "dismissed",
                    reviewedBy: req.user._id,
                    reviewedAt: new Date(),
                    adminNotes: req.input.adminNotes
                }
            },
            { returnDocument: "after" }
        ).lean();

        if (!updated) return fail(res, 404, "NOT_FOUND", "Pending item request not found.");

        await audit("catalog_item_request_dismissed", req.user._id, {
            actorId: req.user._id,
            targetId: updated._id,
            targetType: "catalog_item_request",
            summary: `Dismissed item request: ${updated.name}`
        });

        return res.json({
            request: serializeItemRequest(updated),
            message: "Item request dismissed."
        });
    }
});
