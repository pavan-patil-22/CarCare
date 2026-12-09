import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import multer from "multer";
import { deleteCloudinaryImage, isCloudinaryConfigured, uploadImageToCloudinary } from "../services/cloudinary.js";
import { fail } from "../utills/auth.js";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_FOLDERS = new Set(["makes", "models"]);

const detectImageType = (buffer) => {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
        buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
    ) return { ext: "png", mime: "image/png" };

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return { ext: "jpg", mime: "image/jpeg" };
    }

    // WEBP: RIFF....WEBP
    if (
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
    ) return { ext: "webp", mime: "image/webp" };

    return null;
};

const createUploader = (maxFiles = 1) => multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES, files: maxFiles },
    fileFilter: (_req, file, cb) => {
        if (["image/png", "image/jpeg", "image/webp"].includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(Object.assign(new Error("Only PNG, JPEG, and WebP images are allowed."), { code: "INVALID_IMAGE_TYPE" }));
        }
    }
});

const singleUploader = createUploader(1);

export const handleImageUpload = (fieldName) => (req, res, next) => {
    singleUploader.single(fieldName)(req, res, (err) => {
        if (!err) return next();
        if (err.code === "LIMIT_FILE_SIZE") {
            return fail(res, 400, "IMAGE_TOO_LARGE", "Image file must be 2 MB or smaller.");
        }
        return fail(res, 400, err.code || "INVALID_UPLOAD", err.message || "Invalid image upload.");
    });
};

export const handleMultiImageUpload = (fields) => {
    const totalFiles = fields.reduce((sum, f) => sum + (f.maxCount || 1), 0);
    const multiUploader = createUploader(totalFiles);
    return (req, res, next) => {
        multiUploader.fields(fields)(req, res, (err) => {
            if (!err) return next();
            if (err.code === "LIMIT_FILE_SIZE") {
                return fail(res, 400, "IMAGE_TOO_LARGE", "Image file must be 2 MB or smaller.");
            }
            return fail(res, 400, err.code || "INVALID_UPLOAD", err.message || "Invalid image upload.");
        });
    };
};

export const saveUploadedImage = async (uploadsRoot, folder, file, cloudinaryConfig = null) => {
    if (!file) return "";
    if (!ALLOWED_FOLDERS.has(folder)) throw new Error("Invalid upload folder");

    const detected = detectImageType(file.buffer);
    if (!detected) {
        throw Object.assign(new Error("Uploaded file is not a valid PNG, JPEG, or WebP image."), {
            status: 400,
            code: "INVALID_IMAGE_SIGNATURE"
        });
    }

    if (isCloudinaryConfigured(cloudinaryConfig)) {
        const uploaded = await uploadImageToCloudinary(file.buffer, folder, cloudinaryConfig);
        return uploaded.url;
    }

    const dir = path.join(uploadsRoot, folder);
    await fs.mkdir(dir, { recursive: true });
    const filename = `${randomUUID()}.${detected.ext}`;
    await fs.writeFile(path.join(dir, filename), file.buffer);
    return `/api/uploads/${folder}/${filename}`;
};

export const removeUploadedImage = async (uploadsRoot, publicUrl, cloudinaryConfig = null) => {
    if (typeof publicUrl !== "string" || !publicUrl) return;
    if (publicUrl.startsWith("https://res.cloudinary.com/")) {
        await deleteCloudinaryImage(publicUrl, cloudinaryConfig);
        return;
    }
    if (!publicUrl.startsWith("/api/uploads/")) return;
    const relative = publicUrl.slice("/api/uploads/".length);
    const [folder, filename, extra] = relative.split("/");
    if (extra !== undefined || !ALLOWED_FOLDERS.has(folder) || !/^[a-f\d-]+\.(png|jpg|webp)$/i.test(filename)) {
        return;
    }
    const target = path.resolve(uploadsRoot, folder, filename);
    const base = path.resolve(uploadsRoot, folder);
    if (!target.startsWith(base + path.sep)) return;
    await fs.unlink(target).catch(() => {});
};
