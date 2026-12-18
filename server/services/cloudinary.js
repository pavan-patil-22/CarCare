import { v2 as cloudinary } from "cloudinary";

export const isCloudinaryConfigured = (cfg) =>
    Boolean(cfg && typeof cfg.cloudName === "string" && cfg.cloudName && cfg.apiKey && cfg.apiSecret);

/**
 * Extracts the Cloudinary public_id from a secure delivery URL such as:
 * https://res.cloudinary.com/<cloud>/image/upload/v123456/carsarthi/models/abc123.png
 */
export const extractCloudinaryPublicId = (publicUrl, cloudName = "") => {
    if (typeof publicUrl !== "string" || !publicUrl.startsWith("https://res.cloudinary.com/")) {
        return "";
    }
    let parsed;
    try {
        parsed = new URL(publicUrl);
    } catch {
        return "";
    }
    const prefix = cloudName ? `/${cloudName}/image/upload/` : "";
    if (prefix && !parsed.pathname.startsWith(prefix)) return "";

    const uploadMarker = "/image/upload/";
    const idx = parsed.pathname.indexOf(uploadMarker);
    if (idx === -1) return "";

    let remainder = parsed.pathname.slice(idx + uploadMarker.length);
    // Strip optional transformation/version segments such as "v1712345678/"
    const segments = remainder.split("/").filter(Boolean);
    while (segments.length > 1 && (/^v\d+$/.test(segments[0]) || segments[0].includes(","))) {
        segments.shift();
    }
    if (segments.length === 0) return "";
    const joined = segments.join("/");
    return joined.replace(/\.[a-z0-9]+$/i, "");
};

export const uploadImageToCloudinary = (buffer, subFolder, cfg, uploader = cloudinary.uploader) =>
    new Promise((resolve, reject) => {
        if (!isCloudinaryConfigured(cfg)) {
            reject(new Error("Cloudinary is not configured."));
            return;
        }
        const baseFolder = (cfg.folder || "carsarthi").replace(/^\/+|\/+$/g, "");
        const targetFolder = subFolder ? `${baseFolder}/${subFolder}` : baseFolder;

        const stream = uploader.upload_stream(
            {
                cloud_name: cfg.cloudName,
                api_key: cfg.apiKey,
                api_secret: cfg.apiSecret,
                folder: targetFolder,
                resource_type: "image"
            },
            (err, result) => {
                if (err || !result?.secure_url) {
                    reject(Object.assign(
                        new Error("Could not upload image to cloud storage. Please try again."),
                        { status: 502, code: "IMAGE_UPLOAD_FAILED" }
                    ));
                    return;
                }
                resolve({
                    url: result.secure_url,
                    publicId: result.public_id || ""
                });
            }
        );
        stream.end(buffer);
    });

export const deleteCloudinaryImage = async (publicUrl, cfg, uploader = cloudinary.uploader) => {
    if (!isCloudinaryConfigured(cfg)) return;
    const publicId = extractCloudinaryPublicId(publicUrl, cfg.cloudName);
    if (!publicId) return;

    await uploader.destroy(publicId, {
        cloud_name: cfg.cloudName,
        api_key: cfg.apiKey,
        api_secret: cfg.apiSecret,
        resource_type: "image",
        invalidate: true
    }).catch(() => {});
};
