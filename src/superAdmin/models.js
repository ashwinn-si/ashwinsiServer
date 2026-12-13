const mongoose = require("mongoose");
const { SUPER_ADMIN, PRODUCT_ADMIN } = require("./config");

const accountSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: [SUPER_ADMIN, PRODUCT_ADMIN], required: true },
    products: { type: [String], default: [] },
    // Per product: { write: Boolean, pages: [String] | null }. A product in `products`
    // with no entry here has every page and may edit, which covers older grants.
    access: { type: mongoose.Schema.Types.Mixed, default: {} },
    disabled: { type: Boolean, default: false }
}, { timestamps: true });
accountSchema.index({ role: 1, products: 1, email: 1 });

const sessionSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    accountId: { type: mongoose.Schema.Types.ObjectId, required: true },
    expiresAt: { type: Date, required: true, expires: 0 }
});

const loginWindowSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    count: Number,
    expiresAt: { type: Date, required: true, expires: 0 }
});

const Account = mongoose.model("SuperAdminAccount", accountSchema);
const Session = mongoose.model("SuperAdminSession", sessionSchema);
const LoginWindow = mongoose.model("SuperAdminLoginWindow", loginWindowSchema);

module.exports = { Account, Session, LoginWindow };
