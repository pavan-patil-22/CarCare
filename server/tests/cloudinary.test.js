import test from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { getAuthConfig } from "../config/auth.js";
import {
    deleteCloudinaryImage,
    extractCloudinaryPublicId,
    isCloudinaryConfigured,
    uploadImageToCloudinary
} from "../services/cloudinary.js";
import { authTestEnv } from "./authHarness.js";

test("getAuthConfig exposes cloudinary configuration only when required credentials are present", () => {
    const withoutCloud = getAuthConfig({ ...authTestEnv });
    assert.equal(withoutCloud.cloudinary, null);
    assert.equal(isCloudinaryConfigured(withoutCloud.cloudinary), false);

    const withCloud = getAuthConfig({
        ...authTestEnv,
        CLOUDINARY_CLOUD_NAME: "dj4tc4ih1",
        CLOUDINARY_API_KEY: "516638181163164",
        CLOUDINARY_API_SECRET: "sample-secret",
        CLOUDINARY_FOLDER: "carsarthi"
    });
    assert.deepEqual(withCloud.cloudinary, {
        cloudName: "dj4tc4ih1",
        apiKey: "516638181163164",
        apiSecret: "sample-secret",
        folder: "carsarthi"
    });
    assert.equal(isCloudinaryConfigured(withCloud.cloudinary), true);
});

test("extractCloudinaryPublicId parses versioned, transformed, and nested folder URLs safely", () => {
    assert.equal(
        extractCloudinaryPublicId("https://res.cloudinary.com/dj4tc4ih1/image/upload/v1796840000/carsarthi/models/city-img.png", "dj4tc4ih1"),
        "carsarthi/models/city-img"
    );
    assert.equal(
        extractCloudinaryPublicId("https://res.cloudinary.com/dj4tc4ih1/image/upload/f_jpg,q_auto/carsarthi/makes/honda-logo.webp", "dj4tc4ih1"),
        "carsarthi/makes/honda-logo"
    );
    assert.equal(
        extractCloudinaryPublicId("https://res.cloudinary.com/othercloud/image/upload/v1/carsarthi/models/a.png", "dj4tc4ih1"),
        ""
    );
    assert.equal(extractCloudinaryPublicId("/api/uploads/models/abc.png", "dj4tc4ih1"), "");
});

test("uploadImageToCloudinary streams buffers and deleteCloudinaryImage destroys uploaded assets", async () => {
    const cfg = {
        cloudName: "dj4tc4ih1",
        apiKey: "12345",
        apiSecret: "secret",
        folder: "carsarthi"
    };
    const calls = { uploadOptions: null, destroyed: null };
    const uploader = {
        upload_stream: (options, cb) => {
            calls.uploadOptions = options;
            const chunks = [];
            return new Writable({
                write(chunk, _enc, next) {
                    chunks.push(chunk);
                    next();
                },
                final(next) {
                    cb(null, {
                        secure_url: "https://res.cloudinary.com/dj4tc4ih1/image/upload/v1/carsarthi/models/car1.png",
                        public_id: "carsarthi/models/car1",
                        bytes: Buffer.concat(chunks).length
                    });
                    next();
                }
            });
        },
        destroy: async (publicId, options) => {
            calls.destroyed = { publicId, options };
            return { result: "ok" };
        }
    };

    const sampleBuffer = Buffer.from("89504e470d0a1a0a", "hex");
    const uploaded = await uploadImageToCloudinary(sampleBuffer, "models", cfg, uploader);
    assert.equal(uploaded.url, "https://res.cloudinary.com/dj4tc4ih1/image/upload/v1/carsarthi/models/car1.png");
    assert.equal(calls.uploadOptions.folder, "carsarthi/models");
    assert.equal(calls.uploadOptions.cloud_name, "dj4tc4ih1");

    await deleteCloudinaryImage(uploaded.url, cfg, uploader);
    assert.equal(calls.destroyed.publicId, "carsarthi/models/car1");
    assert.equal(calls.destroyed.options.invalidate, true);

    await assert.rejects(
        uploadImageToCloudinary(sampleBuffer, "models", cfg, {
            upload_stream: (_opt, cb) => new Writable({
                write(_c, _e, n) { n(); },
                final(n) { cb(new Error("network timeout")); n(); }
            })
        }),
        { code: "IMAGE_UPLOAD_FAILED", status: 502 }
    );
});
