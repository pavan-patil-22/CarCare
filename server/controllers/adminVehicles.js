import mongoose from "mongoose";
import { VehicleMake } from "../models/VehicleMake.js";
import { VehicleModel } from "../models/VehicleModel.js";
import { VehicleSuggestion } from "../models/VehicleSuggestion.js";
import { CustomerVehicle } from "../models/CustomerVehicle.js";
import { removeUploadedImage, saveUploadedImage } from "../middleware/upload.js";
import { audit, condition, fail } from "../utills/auth.js";

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const slugify = (value) => String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96) || "item";

const uniqueMakeSlug = async (name, excludeId = null) => {
    const base = slugify(name);
    let candidate = base;
    let suffix = 2;
    while (await VehicleMake.exists({ slug: candidate, ...(excludeId ? { _id: condition("$ne", excludeId) } : {}) })) {
        candidate = `${base.slice(0, 88)}-${suffix++}`;
    }
    return candidate;
};

const uniqueModelSlug = async (makeId, name, excludeId = null) => {
    const base = slugify(name);
    let candidate = base;
    let suffix = 2;
    while (await VehicleModel.exists({ makeId, slug: candidate, ...(excludeId ? { _id: condition("$ne", excludeId) } : {}) })) {
        candidate = `${base.slice(0, 88)}-${suffix++}`;
    }
    return candidate;
};

const serializeMake = (make, modelCount = 0) => ({
    id: String(make._id),
    name: make.name,
    slug: make.slug,
    logoUrl: make.logoUrl ?? "",
    displayOrder: make.displayOrder ?? 0,
    isActive: Boolean(make.isActive),
    modelCount,
    createdAt: make.createdAt,
    updatedAt: make.updatedAt
});

const serializeModel = (model, make) => ({
    id: String(model._id),
    makeId: String(model.makeId),
    makeName: make?.name ?? "Unknown",
    makeLogoUrl: make?.logoUrl ?? "",
    name: model.name,
    slug: model.slug,
    vehicleCategory: model.vehicleCategory,
    fuelTypes: model.fuelTypes ?? ["petrol"],
    imageUrl: model.imageUrl ?? "",
    isActive: Boolean(model.isActive),
    createdAt: model.createdAt,
    updatedAt: model.updatedAt
});

const serializeSuggestion = (item) => ({
    id: String(item._id),
    makeId: item.makeId ? String(item.makeId) : null,
    requestedMakeName: item.requestedMakeName,
    requestedModelName: item.requestedModelName,
    vehicleCategory: item.vehicleCategory,
    fuelType: item.fuelType,
    sourceRole: item.sourceRole,
    status: item.status,
    approvedMakeId: item.approvedMakeId ? String(item.approvedMakeId) : null,
    approvedModelId: item.approvedModelId ? String(item.approvedModelId) : null,
    adminNotes: item.adminNotes ?? "",
    reviewedAt: item.reviewedAt ?? null,
    createdAt: item.createdAt
});

export const adminVehicleHandlers = ({ config }) => ({
    listMakes: async (req, res) => {
        const [makes, counts] = await Promise.all([
            VehicleMake.find().sort({ displayOrder: 1, name: 1 }).lean(),
            VehicleModel.aggregate([{ $group: { _id: "$makeId", count: { $sum: 1 } } }])
        ]);
        const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
        return res.json({
            items: makes.map((make) => serializeMake(make, countMap.get(String(make._id)) ?? 0))
        });
    },

    createMake: async (req, res) => {
        const input = req.input;
        const duplicate = await VehicleMake.exists({ name: new RegExp(`^${escapeRegex(input.name)}$`, "i") });
        if (duplicate) return fail(res, 409, "DUPLICATE_MAKE", "A car company with this name already exists.");

        let logoUrl = "";
        try {
            logoUrl = await saveUploadedImage(config.uploadsDir, "makes", req.file, config.cloudinary);
        } catch (err) {
            return fail(res, err.status || 400, err.code || "INVALID_UPLOAD", err.message);
        }

        const slug = await uniqueMakeSlug(input.name);
        try {
            const created = await VehicleMake.create({
                ...input,
                slug,
                logoUrl,
                createdBy: req.user._id,
                updatedBy: req.user._id
            });
            await audit("vehicle_make_created", req.user._id, {
                actorId: req.user._id,
                targetId: created._id,
                targetType: "vehicle_make",
                summary: `Added car company ${created.name}`
            });
            return res.status(201).json({ make: serializeMake(created.toObject(), 0) });
        } catch (err) {
            await removeUploadedImage(config.uploadsDir, logoUrl, config.cloudinary);
            throw err;
        }
    },

    updateMake: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Car company not found.");

        const existing = await VehicleMake.findById(id).lean();
        if (!existing) return fail(res, 404, "NOT_FOUND", "Car company not found.");

        const input = req.input;
        const duplicate = await VehicleMake.exists({
            _id: condition("$ne", id),
            name: new RegExp(`^${escapeRegex(input.name)}$`, "i")
        });
        if (duplicate) return fail(res, 409, "DUPLICATE_MAKE", "Another car company already uses this name.");

        let nextLogo = existing.logoUrl;
        let uploadedNew = "";
        if (req.file) {
            try {
                uploadedNew = await saveUploadedImage(config.uploadsDir, "makes", req.file, config.cloudinary);
                nextLogo = uploadedNew;
            } catch (err) {
                return fail(res, err.status || 400, err.code || "INVALID_UPLOAD", err.message);
            }
        }

        const slug = await uniqueMakeSlug(input.name, id);
        const updated = await VehicleMake.findByIdAndUpdate(
            id,
            { ...input, slug, logoUrl: nextLogo, updatedBy: req.user._id },
            { returnDocument: "after", runValidators: true }
        ).lean();

        if (uploadedNew && existing.logoUrl) {
            await removeUploadedImage(config.uploadsDir, existing.logoUrl, config.cloudinary);
        }

        const modelCount = await VehicleModel.countDocuments({ makeId: id });
        await audit("vehicle_make_updated", req.user._id, {
            actorId: req.user._id,
            targetId: updated._id,
            targetType: "vehicle_make",
            summary: `Updated car company ${updated.name}`
        });

        return res.json({ make: serializeMake(updated, modelCount) });
    },

    listModels: async (req, res) => {
        const makeId = String(req.query.makeId || "").trim();
        const vehicleCategory = String(req.query.vehicleCategory || "").trim();
        const q = String(req.query.q || "").trim();

        const filter = {};
        if (makeId && mongoose.Types.ObjectId.isValid(makeId)) filter.makeId = makeId;
        if (vehicleCategory) filter.vehicleCategory = vehicleCategory;
        if (q) filter.name = new RegExp(escapeRegex(q), "i");

        const [models, makes] = await Promise.all([
            VehicleModel.find(filter).sort({ name: 1 }).lean(),
            VehicleMake.find().lean()
        ]);
        const makeMap = new Map(makes.map((m) => [String(m._id), m]));

        return res.json({
            items: models.map((model) => serializeModel(model, makeMap.get(String(model.makeId))))
        });
    },

    createModel: async (req, res) => {
        const input = req.input;
        const make = await VehicleMake.findById(input.makeId).lean();
        if (!make) return fail(res, 400, "INVALID_MAKE", "Select a valid car company.");

        const duplicate = await VehicleModel.exists({
            makeId: input.makeId,
            name: new RegExp(`^${escapeRegex(input.name)}$`, "i")
        });
        if (duplicate) return fail(res, 409, "DUPLICATE_MODEL", "This car model already exists under the selected company.");

        let imageUrl = "";
        try {
            imageUrl = await saveUploadedImage(config.uploadsDir, "models", req.file, config.cloudinary);
        } catch (err) {
            return fail(res, err.status || 400, err.code || "INVALID_UPLOAD", err.message);
        }

        const slug = await uniqueModelSlug(input.makeId, input.name);
        try {
            const created = await VehicleModel.create({
                ...input,
                slug,
                imageUrl,
                createdBy: req.user._id,
                updatedBy: req.user._id
            });
            await audit("vehicle_model_created", req.user._id, {
                actorId: req.user._id,
                targetId: created._id,
                targetType: "vehicle_model",
                summary: `Added car model ${make.name} ${created.name}`
            });
            return res.status(201).json({ model: serializeModel(created.toObject(), make) });
        } catch (err) {
            await removeUploadedImage(config.uploadsDir, imageUrl, config.cloudinary);
            throw err;
        }
    },

    updateModel: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Car model not found.");

        const existing = await VehicleModel.findById(id).lean();
        if (!existing) return fail(res, 404, "NOT_FOUND", "Car model not found.");

        const input = req.input;
        const make = await VehicleMake.findById(input.makeId).lean();
        if (!make) return fail(res, 400, "INVALID_MAKE", "Select a valid car company.");

        const duplicate = await VehicleModel.exists({
            _id: condition("$ne", id),
            makeId: input.makeId,
            name: new RegExp(`^${escapeRegex(input.name)}$`, "i")
        });
        if (duplicate) return fail(res, 409, "DUPLICATE_MODEL", "Another car model under this company already uses that name.");

        let nextImage = existing.imageUrl;
        let uploadedNew = "";
        if (req.file) {
            try {
                uploadedNew = await saveUploadedImage(config.uploadsDir, "models", req.file, config.cloudinary);
                nextImage = uploadedNew;
            } catch (err) {
                return fail(res, err.status || 400, err.code || "INVALID_UPLOAD", err.message);
            }
        }

        const slug = await uniqueModelSlug(input.makeId, input.name, id);
        const updated = await VehicleModel.findByIdAndUpdate(
            id,
            { ...input, slug, imageUrl: nextImage, updatedBy: req.user._id },
            { returnDocument: "after", runValidators: true }
        ).lean();

        if (uploadedNew && existing.imageUrl) {
            await removeUploadedImage(config.uploadsDir, existing.imageUrl, config.cloudinary);
        }

        await audit("vehicle_model_updated", req.user._id, {
            actorId: req.user._id,
            targetId: updated._id,
            targetType: "vehicle_model",
            summary: `Updated car model ${make.name} ${updated.name}`
        });

        return res.json({ model: serializeModel(updated, make) });
    },

    listSuggestions: async (req, res) => {
        const status = String(req.query.status || "").trim();
        const filter = status ? { status } : {};
        const [items, pendingCount] = await Promise.all([
            VehicleSuggestion.find(filter).sort({ status: 1, createdAt: -1 }).limit(100).lean(),
            VehicleSuggestion.countDocuments({ status: "pending" })
        ]);
        return res.json({
            pendingCount,
            items: items.map(serializeSuggestion)
        });
    },

    acceptSuggestion: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Car request not found.");

        const suggestion = await VehicleSuggestion.findById(id).lean();
        if (!suggestion) return fail(res, 404, "NOT_FOUND", "Car request not found.");
        if (suggestion.status !== "pending") {
            return fail(res, 409, "ALREADY_REVIEWED", "This car request has already been reviewed.");
        }

        const input = req.input;
        const files = req.files || {};
        const companyFile = files.companyLogo?.[0] || null;
        const carFile = files.carImage?.[0] || null;

        let logoUrl = "";
        let imageUrl = "";
        try {
            if (companyFile) logoUrl = await saveUploadedImage(config.uploadsDir, "makes", companyFile, config.cloudinary);
            if (carFile) imageUrl = await saveUploadedImage(config.uploadsDir, "models", carFile, config.cloudinary);
        } catch (err) {
            await removeUploadedImage(config.uploadsDir, logoUrl, config.cloudinary);
            await removeUploadedImage(config.uploadsDir, imageUrl, config.cloudinary);
            return fail(res, err.status || 400, err.code || "INVALID_UPLOAD", err.message);
        }

        let make;
        if (input.makeId) {
            make = await VehicleMake.findById(input.makeId).lean();
            if (!make) {
                await removeUploadedImage(config.uploadsDir, logoUrl, config.cloudinary);
                await removeUploadedImage(config.uploadsDir, imageUrl, config.cloudinary);
                return fail(res, 400, "INVALID_MAKE", "Selected car company was not found.");
            }
        } else {
            const targetMakeName = input.makeName || suggestion.requestedMakeName;
            make = await VehicleMake.findOne({ name: new RegExp(`^${escapeRegex(targetMakeName)}$`, "i") }).lean();
            if (!make) {
                const slug = await uniqueMakeSlug(targetMakeName);
                const createdMake = await VehicleMake.create({
                    name: targetMakeName,
                    slug,
                    logoUrl,
                    isActive: true,
                    createdBy: req.user._id,
                    updatedBy: req.user._id
                });
                make = createdMake.toObject();
            } else if (logoUrl) {
                await removeUploadedImage(config.uploadsDir, logoUrl, config.cloudinary);
            }
        }

        let model = await VehicleModel.findOne({
            makeId: make._id,
            name: new RegExp(`^${escapeRegex(input.modelName)}$`, "i")
        }).lean();

        if (!model) {
            const slug = await uniqueModelSlug(make._id, input.modelName);
            const createdModel = await VehicleModel.create({
                makeId: make._id,
                name: input.modelName,
                slug,
                vehicleCategory: input.vehicleCategory,
                fuelTypes: input.fuelTypes,
                imageUrl,
                isActive: true,
                createdBy: req.user._id,
                updatedBy: req.user._id
            });
            model = createdModel.toObject();
        } else {
            if (imageUrl) {
                const prev = model.imageUrl;
                model = await VehicleModel.findByIdAndUpdate(
                    model._id,
                    { imageUrl, vehicleCategory: input.vehicleCategory, updatedBy: req.user._id },
                    { returnDocument: "after" }
                ).lean();
                if (prev) await removeUploadedImage(config.uploadsDir, prev, config.cloudinary);
            }
        }

        const updatedSuggestion = await VehicleSuggestion.findOneAndUpdate(
            { _id: id, status: "pending" },
            {
                $set: {
                    status: "approved",
                    approvedMakeId: make._id,
                    approvedModelId: model._id,
                    reviewedBy: req.user._id,
                    reviewedAt: new Date(),
                    adminNotes: input.adminNotes
                }
            },
            { returnDocument: "after" }
        ).lean();

        await CustomerVehicle.updateMany(
            { suggestionId: id },
            {
                $set: {
                    makeId: make._id,
                    modelId: model._id,
                    makeName: make.name,
                    modelName: model.name,
                    vehicleCategory: model.vehicleCategory,
                    isCustomRequest: false
                }
            }
        );

        await audit("vehicle_suggestion_approved", req.user._id, {
            actorId: req.user._id,
            targetId: model._id,
            targetType: "vehicle_model",
            summary: `Approved new car request: ${make.name} ${model.name}`
        });

        return res.json({
            suggestion: serializeSuggestion(updatedSuggestion),
            model: serializeModel(model, make),
            message: `${make.name} ${model.name} added to the vehicle catalog.`
        });
    },

    dismissSuggestion: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Car request not found.");

        const updated = await VehicleSuggestion.findOneAndUpdate(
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

        if (!updated) return fail(res, 404, "NOT_FOUND", "Pending car request not found.");

        await audit("vehicle_suggestion_dismissed", req.user._id, {
            actorId: req.user._id,
            targetId: updated._id,
            targetType: "vehicle_suggestion",
            summary: `Dismissed car request: ${updated.requestedMakeName} ${updated.requestedModelName}`
        });

        return res.json({ suggestion: serializeSuggestion(updated), message: "Car request dismissed." });
    }
});
