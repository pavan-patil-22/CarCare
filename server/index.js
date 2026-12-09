import dotenv from "dotenv";
import { createApp } from "./app.js";
import { ensureAuthIndexes } from "./config/authIndexes.js";
import connectDB from "./config/db.js";

dotenv.config({ quiet: true });

const start = async () => {
    const app = await createApp();
    await connectDB();
    await ensureAuthIndexes();

    const port = process.env.PORT || 8000;
    app.listen(port, () => console.log("Server is running on Port: " + port));
};

try {
    await start();
} catch {
    console.error("Server startup failed. Check authentication configuration, MongoDB topology, and indexes.");
    process.exit(1);
}
