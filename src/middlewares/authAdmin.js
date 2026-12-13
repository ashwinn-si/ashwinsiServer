const { createPublicKey } = require("node:crypto");
const jwt = require("jsonwebtoken");
const authRequest = require("./authRequest");
const { TOKEN_LIFETIME_SECONDS } = require("../superAdmin/config");

const READ_METHODS = new Set(["GET", "HEAD"]);

// Set once at startup from the same settings object the central sign-in router uses.
let central = null;

/**
 * Lets the Portfolio admin routes verify central tokens. The server only holds the
 * private key, so the public half is derived from it. Pass null to disable.
 */
function configureCentralAuth(settings) {
    central = settings ? { issuer: settings.issuer, publicKey: createPublicKey(settings.privateKey) } : null;
}

function unauthorized(res, message) {
    return res.status(401).json({ message });
}

/**
 * Accepts either a central access token (Authorization: Bearer, audience "portfolio")
 * or, when no bearer token is sent, the legacy /admin/login cookie.
 *
 * Nothing downstream reads req.user; req.admin records who was let in:
 *   { type: "legacy" } or { type: "central", id: <account id>, permissions: [...] }
 */
function authAdmin(req, res, next) {
    const header = req.get("Authorization");
    if (header === undefined) {
        return authRequest(req, res, () => {
            req.admin = { type: "legacy" };
            next();
        });
    }

    return authorizeProduct("portfolio", header, req, res, next);
}

function requireProductAccess(product) {
    return (req, res, next) => authorizeProduct(product, req.get("Authorization"), req, res, next);
}

function authorizeProduct(product, header, req, res, next) {
    const token = /^Bearer ([A-Za-z0-9._~+/=-]+)$/u.exec(header)?.[1];
    if (!token || !central) return unauthorized(res, "Unauthorized: Invalid token");

    let claims;
    try {
        claims = jwt.verify(token, central.publicKey, {
            algorithms: ["RS256"],
            issuer: central.issuer,
            audience: product,
            maxAge: `${TOKEN_LIFETIME_SECONDS}s`,
            clockTolerance: 30
        });
    } catch {
        return unauthorized(res, "Unauthorized: Invalid token");
    }

    const needed = `${product}:${READ_METHODS.has(req.method) ? "read" : "write"}`;
    if (!Array.isArray(claims.permissions) || !claims.permissions.includes(needed) || typeof claims.sub !== "string") {
        return res.status(403).json({ message: "Forbidden: Missing permission" });
    }

    req.admin = { type: "central", id: claims.sub, permissions: claims.permissions, pages: claims.pages };
    next();
}

/**
 * After authAdmin: an admin limited to some pages only reaches those pages' routes.
 * Super admins, admins with every page and the legacy cookie carry no page list.
 */
function requirePage(page) {
    return (req, res, next) => {
        const pages = req.admin?.pages;
        if (pages && !pages.includes(page)) return res.status(403).json({ message: "Forbidden: No access to this page" });
        next();
    };
}

module.exports = authAdmin;
module.exports.requirePage = requirePage;
module.exports.configureCentralAuth = configureCentralAuth;
module.exports.requireProductAccess = requireProductAccess;
