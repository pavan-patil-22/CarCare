import { readServiceRadius, updateServiceRadius } from "../models/ServiceSettings.js";
import { audit } from "../utills/auth.js";

export const getServiceSettings = async (req, res) =>
    res.json({ maxServiceRadiusKm: await readServiceRadius() });

export const setServiceSettings = async (req, res) => {
    const { maxServiceRadiusKm } = req.input;
    await updateServiceRadius(maxServiceRadiusKm);
    await audit("service_radius_updated", req.user._id, {
        targetType: "service_settings",
        summary: "Updated the maximum service distance",
        metadata: { maxServiceRadiusKm }
    });
    return res.json({ maxServiceRadiusKm, message: "Service coverage updated." });
};
