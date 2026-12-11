// Manual alternative to the automatic startup bootstrap (see SUPER_ADMIN_AUTH.md).
require("dotenv").config();
const mongoose = require("mongoose");
const { ensureSuperAdmin } = require("../src/superAdmin/bootstrap");

async function run() {
    if (!process.env.MONGODB_URL) throw new Error("Set MONGODB_URL.");
    await mongoose.connect(process.env.MONGODB_URL, { serverSelectionTimeoutMS: 5000 });
    const result = await ensureSuperAdmin();
    console.log({
        disabled: "Set SUPER_ADMIN_BOOTSTRAP_EMAIL and SUPER_ADMIN_BOOTSTRAP_PASSWORD.",
        exists: "The super-admin account already exists. Its password was preserved.",
        created: "The super-admin account was created."
    }[result]);
}

run().catch((error) => {
    console.error(error.message.startsWith("Set ") || error.message.startsWith("SUPER_ADMIN_") || error.message.startsWith("The existing")
        ? error.message : "Unable to bootstrap the super-admin account.");
    process.exitCode = 1;
}).finally(() => mongoose.disconnect());
