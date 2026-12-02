require("dotenv").config();
const mongoose = require("mongoose");
const websiteModel = require("../src/models/websiteModel");
const { seedWebsites } = require("./seedWebsites");

/**
 * Runs the website setup steps one after another, directly against the database
 * (no HTTP, no login). Safe to re-run: every step is idempotent.
 *
 *   node scripts/serial.js        (or: npm run serial)
 *
 * To add a step, append { name, run } to `steps`; each runs only after the
 * previous one finishes, and the first failure stops the run.
 */
const steps = [
    { name: "Seed websites and their sub-pages", run: seedWebsites },
    {
        name: "Summary of registered websites",
        run: async () => {
            const websites = await websiteModel.find({}).sort({ createdAt: 1 }).lean();
            websites.forEach(({ name, subPages = [] }) => {
                console.log(`  - ${name}${subPages.length ? ` (${subPages.length} sub-pages: ${subPages.join(", ")})` : ""}`);
            });
        }
    }
];

async function main() {
    if (!process.env.MONGODB_URL) {
        throw new Error("MONGODB_URL is not set");
    }
    await mongoose.connect(process.env.MONGODB_URL);
    console.log("Connected to database...");

    for (const [index, step] of steps.entries()) {
        console.log(`\n[${index + 1}/${steps.length}] ${step.name}`);
        await step.run();
    }
    console.log("\nAll steps complete.");
}

main()
    .catch((err) => {
        console.error("serial run failed:", err.message);
        process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
