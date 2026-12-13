// Super-admin management of the other admins: who they are and what they may open.
const express = require("express");
const bcrypt = require("bcrypt");
const { Account, Session } = require("./models");
const { normalizedEmail, validPassword } = require("./credentials");
const { accessOf, parseAccess } = require("./access");
const { PRODUCT_ADMIN } = require("./config");

const NEW_PASSWORD_MESSAGE = "Use a password of at least 12 characters and at most 72 bytes.";
const ACCESS_MESSAGE = "Choose the products and pages this admin can open.";

const view = (account) => ({
    id: String(account._id),
    email: account.email,
    disabled: account.disabled,
    access: accessOf(account),
    createdAt: account.createdAt
});

function createAdminsRouter({ handle, problem }) {
    const router = express.Router();

    router.param("id", (req, res, next, id) => {
        if (!/^[a-f0-9]{24}$/iu.test(id)) return problem(res, 400, "Invalid account ID.");
        next();
    });

    router.get("/", handle(async (_req, res) => {
        const accounts = await Account.find({ role: PRODUCT_ADMIN }).sort({ email: 1, _id: 1 }).limit(500).lean();
        res.json({ data: { admins: accounts.map(view) } });
    }));

    router.post("/", handle(async (req, res) => {
        const email = normalizedEmail(req.body?.email);
        if (!email) return problem(res, 400, "Enter a valid email address.");
        const password = req.body?.password;
        if (!validPassword(password, 12)) return problem(res, 400, NEW_PASSWORD_MESSAGE);
        const grants = parseAccess(req.body?.access);
        if (!grants) return problem(res, 400, ACCESS_MESSAGE);
        try {
            const account = await Account.create({
                email,
                passwordHash: await bcrypt.hash(password, 12),
                role: PRODUCT_ADMIN,
                ...grants
            });
            res.status(201).json({ data: { admin: view(account.toObject()) } });
        } catch (error) {
            if (error.code !== 11000) throw error;
            problem(res, 409, "An account with this email already exists.");
        }
    }));

    router.patch("/:id", handle(async (req, res) => {
        const { access, disabled, password } = req.body ?? {};
        const update = {};
        if (access !== undefined) {
            const grants = parseAccess(access);
            if (!grants) return problem(res, 400, ACCESS_MESSAGE);
            Object.assign(update, grants);
        }
        if (disabled !== undefined) {
            if (typeof disabled !== "boolean") return problem(res, 400, "Invalid account status.");
            update.disabled = disabled;
        }
        if (password !== undefined) {
            if (!validPassword(password, 12)) return problem(res, 400, NEW_PASSWORD_MESSAGE);
            update.passwordHash = await bcrypt.hash(password, 12);
        }
        const account = await Account.findOneAndUpdate(
            { _id: req.params.id, role: PRODUCT_ADMIN }, { $set: update }, { new: true }
        ).lean();
        if (!account) return problem(res, 404, "Admin account was not found.");
        // A new password or a blocked account signs that person out everywhere.
        if (update.passwordHash || update.disabled) await Session.deleteMany({ accountId: account._id });
        res.json({ data: { admin: view(account) } });
    }));

    router.delete("/:id", handle(async (req, res) => {
        const account = await Account.findOneAndDelete({ _id: req.params.id, role: PRODUCT_ADMIN }).lean();
        if (!account) return problem(res, 404, "Admin account was not found.");
        await Session.deleteMany({ accountId: account._id });
        res.status(204).end();
    }));

    return router;
}

module.exports = createAdminsRouter;
