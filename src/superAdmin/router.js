const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { createHash, randomBytes } = require("node:crypto");
const { Account, Session, LoginWindow } = require("./models");
const { normalizedEmail, validPassword } = require("./credentials");
const { accessOf, productAccess } = require("./access");
const createAdminsRouter = require("./admins");
const {
    PRODUCT, PRODUCTS, SUPER_ADMIN, PRODUCT_ADMIN, permissionsFor, COOKIE,
    SESSION_LIFETIME_MS, TOKEN_LIFETIME_SECONDS
} = require("./config");

const DUMMY_PASSWORD_HASH = "$2b$12$UwFj1FUFo3VDEJuO8zIuqulqgjOJWfFmuya4/sJBBL6cApYbJOGHW";
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGINS_PER_WINDOW = 20;
const ADMINS_PATH = `/products/${PRODUCT}/admins`;

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const digest = (value) => createHash("sha256").update(value).digest("hex");
const problem = (res, status, message) => res.status(status).json({ message });
const permitProduct = (account, product) => account.role === SUPER_ADMIN || account.products.includes(product);

function accountResponse(account) {
    return {
        id: String(account._id),
        email: account.email,
        role: account.role,
        products: account.role === SUPER_ADMIN ? [...PRODUCTS] : account.products,
        ...(account.role !== SUPER_ADMIN && { access: accessOf(account) })
    };
}

function sessionId(req) {
    const token = req.cookies[COOKIE];
    return typeof token === "string" && /^[a-zA-Z0-9_-]{43}$/u.test(token) ? digest(token) : null;
}

async function limitLogin(req, res, next) {
    const now = Date.now();
    const expiresAt = (Math.floor(now / LOGIN_WINDOW_MS) + 1) * LOGIN_WINDOW_MS;
    const filter = { _id: digest(`${req.ip}:${expiresAt}`) };
    const window = await LoginWindow.findOneAndUpdate(
        filter,
        { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(expiresAt) } },
        { upsert: true, new: true }
    ).catch((error) => {
        if (error.code !== 11000) throw error;
        return LoginWindow.findOneAndUpdate(filter, { $inc: { count: 1 } }, { new: true });
    });

    if (window.count > MAX_LOGINS_PER_WINDOW) {
        res.set("Retry-After", String(Math.ceil((expiresAt - now) / 1000)));
        return problem(res, 429, "Too many sign-in attempts. Try again shortly.");
    }
    next();
}

function boundedInteger(value, fallback, max) {
    if (value === undefined) return fallback;
    if (typeof value !== "string" || !/^[1-9][0-9]*$/u.test(value)) return null;
    const integer = Number(value);
    return integer <= max ? integer : null;
}

function createSuperAdminRouter(settings) {
    const router = express.Router();
    router.use((_req, res, next) => {
        res.set("Cache-Control", "no-store");
        res.vary("Origin");
        next();
    });
    if (!settings) {
        router.use((_req, res) => problem(res, 503, "Super-admin sign-in is unavailable."));
        return router;
    }

    router.use((req, res, next) => {
        const origin = req.get("Origin");
        if (origin !== settings.origin && (origin || !["GET", "HEAD"].includes(req.method))) {
            return problem(res, 403, "Origin is not allowed.");
        }
        next();
    });
    router.use(cors({
        origin: settings.origin,
        credentials: true,
        methods: ["GET", "HEAD", "POST", "PATCH", "DELETE"],
        allowedHeaders: ["Content-Type"],
        exposedHeaders: ["Retry-After"],
        maxAge: 600
    }));
    router.use(express.json({ limit: "8kb" }), cookieParser());

    const requireSession = handle(async (req, res, next) => {
        const id = sessionId(req);
        const session = id && await Session.findOne({ _id: id, expiresAt: { $gt: new Date() } }).lean();
        const account = session && await Account.findById(session.accountId).lean();
        if (!account || account.disabled) {
            res.clearCookie(COOKIE, settings.cookie);
            return problem(res, 401, "Sign in to continue.");
        }
        res.locals.session = session;
        res.locals.account = account;
        next();
    });

    const requireSuperAdmin = (_req, res, next) => {
        if (res.locals.account.role !== SUPER_ADMIN) return problem(res, 403, "Super-admin access is required.");
        next();
    };

    router.post("/auth/login", handle(limitLogin), handle(async (req, res) => {
        const email = normalizedEmail(req.body?.email);
        const password = req.body?.password;
        if (!email || !validPassword(password)) return problem(res, 400, "Enter a valid email and password.");

        const account = await Account.findOne({ email }).select("+passwordHash").lean();
        const matches = await bcrypt.compare(password, account?.passwordHash ?? DUMMY_PASSWORD_HASH);
        if (!account || account.disabled || !matches) return problem(res, 401, "Email or password is incorrect.");

        const previous = sessionId(req);
        if (previous) await Session.deleteOne({ _id: previous });
        const token = randomBytes(32).toString("base64url");
        await Session.create({
            _id: digest(token),
            accountId: account._id,
            expiresAt: new Date(Date.now() + SESSION_LIFETIME_MS)
        });
        res.cookie(COOKIE, token, { ...settings.cookie, maxAge: SESSION_LIFETIME_MS });
        res.json({ data: { account: accountResponse(account) } });
    }));

    router.get("/auth/me", requireSession, (_req, res) => {
        res.json({ data: { account: accountResponse(res.locals.account) } });
    });

    router.post("/auth/logout", handle(async (req, res) => {
        const id = sessionId(req);
        if (id) await Session.deleteOne({ _id: id });
        res.clearCookie(COOKIE, settings.cookie);
        res.status(204).end();
    }));

    router.post("/auth/token", requireSession, (req, res) => {
        const { account, session } = res.locals;
        const product = req.body?.product;
        if (!PRODUCTS.includes(product)) return problem(res, 400, "Unknown product.");
        if (!permitProduct(account, product)) return problem(res, 403, "You do not have access to this product.");

        const issuedAt = Math.floor(Date.now() / 1000);
        const expiresAt = Math.min(issuedAt + TOKEN_LIFETIME_SECONDS, Math.floor(session.expiresAt.getTime() / 1000));
        if (expiresAt <= issuedAt) return problem(res, 401, "Sign in to continue.");
        const { write, pages } = account.role === SUPER_ADMIN ? { write: true, pages: null } : productAccess(account, product);
        const claims = { permissions: permissionsFor(product, write), ...(pages && { pages }), iat: issuedAt, exp: expiresAt };
        const accessToken = jwt.sign(claims, settings.privateKey, {
            algorithm: "RS256",
            issuer: settings.issuer,
            audience: product,
            subject: String(account._id)
        });
        res.json({ data: { accessToken } });
    });

    router.use("/admins", requireSession, requireSuperAdmin, createAdminsRouter({ handle, problem }));

    router.get(ADMINS_PATH, requireSession, requireSuperAdmin, handle(async (req, res) => {
        const page = boundedInteger(req.query.page, 1, 100000);
        const limit = boundedInteger(req.query.limit, 10, 100);
        const email = req.query.email;
        if (!page || !limit || (email !== undefined && (typeof email !== "string" || email.length > 254))) {
            return problem(res, 400, "Invalid search or pagination.");
        }
        const filter = { role: PRODUCT_ADMIN, products: PRODUCT };
        if (email?.trim()) filter.email = { $regex: email.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") };
        const [accounts, total] = await Promise.all([
            Account.find(filter).sort({ email: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
            Account.countDocuments(filter)
        ]);
        res.json({ data: { admins: accounts.map(account => ({ id: String(account._id), email: account.email })), total } });
    }));

    router.post(ADMINS_PATH, requireSession, requireSuperAdmin, handle(async (req, res) => {
        const email = normalizedEmail(req.body?.email);
        if (!email) return problem(res, 400, "Enter a valid email address.");
        let account = await Account.findOne({ email }).lean();
        if (!account) {
            const password = req.body?.password;
            if (!validPassword(password, 12)) {
                return problem(res, 400, "A new account needs a password of at least 12 characters and at most 72 bytes.");
            }
            try {
                account = await Account.create({
                    email,
                    passwordHash: await bcrypt.hash(password, 12),
                    role: PRODUCT_ADMIN,
                    products: [PRODUCT]
                });
                return res.status(201).json({ data: { id: String(account._id), email } });
            } catch (error) {
                if (error.code !== 11000) throw error;
                account = await Account.findOne({ email }).lean();
                if (!account) throw error;
            }
        }
        if (account.role === SUPER_ADMIN || account.disabled) {
            return problem(res, 409, "This account cannot be granted product-admin access.");
        }
        const granted = await Account.updateOne(
            { _id: account._id, role: PRODUCT_ADMIN, disabled: false },
            { $addToSet: { products: PRODUCT } }
        );
        if (!granted.matchedCount) return problem(res, 409, "This account cannot be granted product-admin access.");
        res.json({ data: { id: String(account._id), email } });
    }));

    router.delete(`${ADMINS_PATH}/:id`, requireSession, requireSuperAdmin, handle(async (req, res) => {
        if (!/^[a-f0-9]{24}$/iu.test(req.params.id)) return problem(res, 400, "Invalid account ID.");
        const result = await Account.updateOne(
            { _id: req.params.id, role: PRODUCT_ADMIN, products: PRODUCT },
            { $pull: { products: PRODUCT }, $unset: { [`access.${PRODUCT}`]: "" } }
        );
        if (!result.matchedCount) return problem(res, 404, "SolveStack admin account was not found.");
        res.status(204).end();
    }));

    router.use((_req, res) => problem(res, 404, "Route was not found."));
    router.use((error, _req, res, next) => {
        if (res.headersSent) return next(error);
        if (error.type === "entity.parse.failed") return problem(res, 400, "Invalid JSON request body.");
        if (error.type === "entity.too.large") return problem(res, 413, "Request body is too large.");
        console.error("Super-admin request failed", error.name);
        return problem(res, 500, "Super-admin request failed.");
    });

    return router;
}

module.exports = createSuperAdminRouter;
