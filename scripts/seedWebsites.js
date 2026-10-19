require("dotenv").config();
const mongoose = require("mongoose");
const websiteModel = require("../src/models/websiteModel");

const initialWebsites = [
    "solvestack",
    "pathfinder",
    "pdf",
    "convert",
    "internalmarkcalculator"
];

async function seed() {
    try {
        await mongoose.connect(process.env.MONGODB_URL);
        console.log("Connected to database...");

        const result = await websiteModel.bulkWrite(
            initialWebsites.map((name) => ({
                updateOne: {
                    filter: { name },
                    update: { $setOnInsert: { name } },
                    upsert: true
                }
            }))
        );
        console.log(`Created ${result.upsertedCount} websites, ${initialWebsites.length - result.upsertedCount} already existed.`);

        console.log("Seeding complete.");
    } catch (err) {
        console.error("Error seeding websites:", err);
    } finally {
        mongoose.disconnect();
    }
}

seed();
