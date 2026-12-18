import mongoose from "mongoose";
import { CustomerVehicle } from "../models/CustomerVehicle.js";
import { VehicleMake } from "../models/VehicleMake.js";
import { VehicleModel } from "../models/VehicleModel.js";
import { VehicleSuggestion } from "../models/VehicleSuggestion.js";
import { audit, condition, fail } from "../utills/auth.js";

const MAX_VEHICLES_PER_CUSTOMER = 20;
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const serializeVehicle = (v, makeMap, modelMap) => {
    const make = v.makeId ? makeMap.get(String(v.makeId)) : null;
    const model = v.modelId ? modelMap.get(String(v.modelId)) : null;
    return {
        id: String(v._id),
        makeId: v.makeId ? String(v.makeId) : null,
        modelId: v.modelId ? String(v.modelId) : null,
        makeName: make?.name ?? v.makeName,
        modelName: model?.name ?? v.modelName,
        makeLogoUrl: make?.logoUrl ?? "",
        modelImageUrl: model?.imageUrl ?? "",
        vehicleCategory: v.vehicleCategory,
        fuelType: v.fuelType,
        registrationNumber: v.registrationNumber ?? "",
        year: v.year ?? null,
        color: v.color ?? "",
        nickname: v.nickname ?? "",
        ownershipType: v.ownershipType ?? "own",
        isPrimary: Boolean(v.isPrimary),
        isCustomRequest: Boolean(v.isCustomRequest),
        createdAt: v.createdAt
    };
};

const hydrateVehicles = async (vehicles) => {
    const makeIds = [...new Set(vehicles.map((v) => v.makeId).filter(Boolean).map(String))];
    const modelIds = [...new Set(vehicles.map((v) => v.modelId).filter(Boolean).map(String))];
    const [makes, models] = await Promise.all([
        makeIds.length ? VehicleMake.find({ _id: condition("$in", makeIds) }).select("name logoUrl").lean() : [],
        modelIds.length ? VehicleModel.find({ _id: condition("$in", modelIds) }).select("name imageUrl").lean() : []
    ]);
    return {
        makeMap: new Map(makes.map((m) => [String(m._id), m])),
        modelMap: new Map(models.map((m) => [String(m._id), m]))
    };
};

export const listCustomerVehicles = async (userId) => {
    const vehicles = await CustomerVehicle.find({ userId }).sort({ isPrimary: -1, createdAt: -1 }).lean();
    const { makeMap, modelMap } = await hydrateVehicles(vehicles);
    return vehicles.map((v) => serializeVehicle(v, makeMap, modelMap));
};

export const customerVehicleHandlers = () => ({
    list: async (req, res) => {
        return res.json({ items: await listCustomerVehicles(req.user._id) });
    },

    create: async (req, res) => {
        const count = await CustomerVehicle.countDocuments({ userId: req.user._id });
        if (count >= MAX_VEHICLES_PER_CUSTOMER) {
            return fail(res, 400, "VEHICLE_LIMIT_REACHED", `You can save up to ${MAX_VEHICLES_PER_CUSTOMER} vehicles.`);
        }

        const input = req.input;
        let make = null;
        let model = null;
        let makeName = input.requestedMakeName;
        let modelName = input.requestedModelName;
        let vehicleCategory = input.vehicleCategory || "sedan";
        let isCustomRequest = false;

        if (input.modelId) {
            model = await VehicleModel.findOne({ _id: input.modelId, isActive: true }).lean();
            if (!model) return fail(res, 400, "INVALID_MODEL", "Selected car model was not found.");
            make = await VehicleMake.findOne({ _id: model.makeId, isActive: true }).lean();
            if (!make) return fail(res, 400, "INVALID_MAKE", "Selected car company is unavailable.");
            makeName = make.name;
            modelName = model.name;
            vehicleCategory = model.vehicleCategory;
        } else {
            if (input.makeId) {
                make = await VehicleMake.findOne({ _id: input.makeId, isActive: true }).lean();
                if (!make) return fail(res, 400, "INVALID_MAKE", "Selected car company was not found.");
                makeName = make.name;
            }
            if (!makeName || !modelName) {
                return fail(res, 400, "INVALID_INPUT", "Enter both the car company and car model name.");
            }
            const existingModel = await VehicleModel.findOne({
                name: new RegExp(`^${escapeRegex(modelName)}$`, "i"),
                ...(make ? { makeId: make._id } : {})
            }).lean();
            if (existingModel) {
                model = existingModel;
                if (!make) make = await VehicleMake.findById(existingModel.makeId).lean();
                makeName = make?.name ?? makeName;
                modelName = existingModel.name;
                vehicleCategory = existingModel.vehicleCategory;
            } else {
                isCustomRequest = true;
            }
        }

        const makePrimary = count === 0 || Boolean(input.isPrimary);

        const created = await mongoose.connection.transaction(async (session) => {
            let suggestionId = null;
            if (isCustomRequest) {
                const existingPending = await VehicleSuggestion.findOne({
                    status: "pending",
                    requestedMakeName: new RegExp(`^${escapeRegex(makeName)}$`, "i"),
                    requestedModelName: new RegExp(`^${escapeRegex(modelName)}$`, "i")
                }).session(session).lean();

                if (existingPending) {
                    suggestionId = existingPending._id;
                } else {
                    const [suggestion] = await VehicleSuggestion.create([{
                        makeId: make?._id ?? null,
                        requestedMakeName: makeName,
                        requestedModelName: modelName,
                        vehicleCategory,
                        fuelType: input.fuelType,
                        sourceRole: "customer",
                        requestedByUserId: req.user._id,
                        status: "pending"
                    }], { session });
                    suggestionId = suggestion._id;
                }
            }

            if (makePrimary) {
                await CustomerVehicle.updateMany(
                    { userId: req.user._id, isPrimary: true },
                    { $set: { isPrimary: false } },
                    { session }
                );
            }

            const [vehicle] = await CustomerVehicle.create([{
                userId: req.user._id,
                makeId: make?._id ?? null,
                modelId: model?._id ?? null,
                makeName,
                modelName,
                vehicleCategory,
                fuelType: input.fuelType,
                registrationNumber: input.registrationNumber,
                year: input.year,
                color: input.color,
                nickname: input.nickname,
                ownershipType: input.ownershipType,
                isPrimary: makePrimary,
                isCustomRequest,
                suggestionId
            }], { session });

            return vehicle.toObject();
        });

        await audit("customer_vehicle_added", req.user._id, {
            targetId: created._id,
            targetType: "customer_vehicle",
            summary: `Customer added vehicle ${makeName} ${modelName}${isCustomRequest ? " (custom car request)" : ""}`
        });

        const { makeMap, modelMap } = await hydrateVehicles([created]);
        return res.status(201).json({
            vehicle: serializeVehicle(created, makeMap, modelMap),
            message: isCustomRequest
                ? "Vehicle saved! We also notified the CarSarthi team to add this car model to the catalog."
                : "Vehicle added to your garage."
        });
    },

    update: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Vehicle not found.");

        const existing = await CustomerVehicle.findOne({ _id: id, userId: req.user._id }).lean();
        if (!existing) return fail(res, 404, "NOT_FOUND", "Vehicle not found.");

        const input = req.input;
        const updated = await mongoose.connection.transaction(async (session) => {
            if (input.isPrimary === true && !existing.isPrimary) {
                await CustomerVehicle.updateMany(
                    { userId: req.user._id, isPrimary: true, _id: condition("$ne", id) },
                    { $set: { isPrimary: false } },
                    { session }
                );
            }

            return CustomerVehicle.findOneAndUpdate(
                { _id: id, userId: req.user._id },
                { $set: input },
                { returnDocument: "after", runValidators: true, session }
            ).lean();
        });

        const { makeMap, modelMap } = await hydrateVehicles([updated]);
        return res.json({ vehicle: serializeVehicle(updated, makeMap, modelMap) });
    },

    setPrimary: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Vehicle not found.");

        const existing = await CustomerVehicle.findOne({ _id: id, userId: req.user._id }).lean();
        if (!existing) return fail(res, 404, "NOT_FOUND", "Vehicle not found.");

        const updated = await mongoose.connection.transaction(async (session) => {
            await CustomerVehicle.updateMany(
                { userId: req.user._id, isPrimary: true, _id: condition("$ne", id) },
                { $set: { isPrimary: false } },
                { session }
            );
            return CustomerVehicle.findOneAndUpdate(
                { _id: id, userId: req.user._id },
                { $set: { isPrimary: true, ownershipType: "own" } },
                { returnDocument: "after", session }
            ).lean();
        });

        const { makeMap, modelMap } = await hydrateVehicles([updated]);
        return res.json({ vehicle: serializeVehicle(updated, makeMap, modelMap), message: "Set as your primary own vehicle." });
    },

    remove: async (req, res) => {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return fail(res, 404, "NOT_FOUND", "Vehicle not found.");

        const removed = await mongoose.connection.transaction(async (session) => {
            const doc = await CustomerVehicle.findOneAndDelete({ _id: id, userId: req.user._id }, { session }).lean();
            if (!doc) return null;
            if (doc.isPrimary) {
                const next = await CustomerVehicle.findOne({ userId: req.user._id })
                    .sort({ createdAt: -1 })
                    .session(session);
                if (next) {
                    next.isPrimary = true;
                    await next.save({ session });
                }
            }
            return doc;
        });

        if (!removed) return fail(res, 404, "NOT_FOUND", "Vehicle not found.");
        return res.json({ message: "Vehicle removed." });
    }
});
