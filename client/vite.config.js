import { fileURLToPath, URL } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), "");
    const proxyTarget = env.VITE_SERVER_BASE_URL || "http://127.0.0.1:8000";

    return {
        plugins: [react(), tailwindcss()],
        resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
        build: {
            rollupOptions: {
                output: {
                    manualChunks: {
                        react: ["react", "react-dom/client", "react-router-dom"],
                        maps: ["leaflet"]
                    }
                }
            }
        },
        server: {
            port: 3000,
            proxy: { "/api": { target: proxyTarget, changeOrigin: true } }
        }
    };
});
