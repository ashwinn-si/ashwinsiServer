const bcrypt = require("bcrypt");
const { Account } = require("./models");
const { SUPER_ADMIN } = require("./config");
const { normalizedEmail, validPassword } = require("./credentials");

// Creates the first super admin from SUPER_ADMIN_BOOTSTRAP_EMAIL and
// SUPER_ADMIN_BOOTSTRAP_PASSWORD. An existing account keeps its password, so
// changing the variable later does not reset it. Returns "disabled" (variables
// not set), "exists" or "created". Never logs the password.
async function ensureSuperAdmin(env = process.env) {
    const rawEmail = env.SUPER_ADMIN_BOOTSTRAP_EMAIL;
    const password = env.SUPER_ADMIN_BOOTSTRAP_PASSWORD;
    if (!rawEmail && !password) return "disabled";

    const email = normalizedEmail(rawEmail);
    if (!email || !validPassword(password, 12)) {
        throw new Error("SUPER_ADMIN_BOOTSTRAP_EMAIL must be a valid email and SUPER_ADMIN_BOOTSTRAP_PASSWORD must be 12 to 72 bytes.");
    }

    await Account.init();
    const existing = await Account.findOne({ email }).lean();
    if (existing) {
        if (existing.role !== SUPER_ADMIN || existing.disabled) {
            throw new Error("The existing bootstrap account is not an enabled super admin.");
        }
        return "exists";
    }

    try {
        await Account.create({ email, passwordHash: await bcrypt.hash(password, 12), role: SUPER_ADMIN });
    } catch (error) {
        if (error.code === 11000) return "exists"; // another instance created it first
        throw error;
    }
    return "created";
}

module.exports = { ensureSuperAdmin };
