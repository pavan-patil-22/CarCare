import connectDB from "../config/db.js";
import { ensureAuthIndexes } from "../config/authIndexes.js";
import { initializeAdmin, parseAccount, runSeed } from "./seedAccounts.js";

await runSeed(async () => {
    const details = parseAccount({
        name: process.env.ADMIN_NAME,
        email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD
    });
    await connectDB();
    await ensureAuthIndexes();
    const created = await initializeAdmin(details);
    console.log(created ? "Verified administrator initialized." : "An administrator already exists.");
});
