import { defineConfig } from "@playwright/test";

export default defineConfig({
    testDir: "./tests",
    workers: 1,
    timeout: 45_000,
    use: { channel: process.env.PLAYWRIGHT_CHANNEL || undefined, viewport: { width: 1440, height: 900 } }
});
