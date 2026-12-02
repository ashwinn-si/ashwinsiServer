require("dotenv").config();
const mongoose = require("mongoose");
const websiteModel = require("../src/models/websiteModel");

// A website can list sub-pages; hits for them are tracked as `<name>_<subPage>`.
const initialWebsites = [
    { name: "solvestack" },
    { name: "pathfinder" },
    { name: "pdf" },
    { name: "convert" },
    { name: "internalmarkcalculator" },
    {
        name: "palakbday",
        subPages: ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
    }
];

// Idempotent: creates missing websites and adds missing sub-pages. Assumes mongoose is already connected.
async function seedWebsites() {
    const result = await websiteModel.bulkWrite(
        initialWebsites.map(({ name, subPages = [] }) => ({
            updateOne: {
                filter: { name },
                update: {
                    $setOnInsert: { name },
                    // Adds any missing sub-pages without touching existing ones
                    ...(subPages.length > 0 && { $addToSet: { subPages: { $each: subPages } } })
                },
                upsert: true
            }
        }))
    );
    console.log(`Created ${result.upsertedCount} websites, ${initialWebsites.length - result.upsertedCount} already existed.`);
    return result;
}

module.exports = { seedWebsites, initialWebsites };

// Run directly: `node scripts/seedWebsites.js`
if (require.main === module) {
    (async () => {
        try {
            await mongoose.connect(process.env.MONGODB_URL);
            console.log("Connected to database...");
            await seedWebsites();
            console.log("Seeding complete.");
        } catch (err) {
            console.error("Error seeding websites:", err);
            process.exitCode = 1;
        } finally {
            await mongoose.disconnect();
        }
    })();
}
