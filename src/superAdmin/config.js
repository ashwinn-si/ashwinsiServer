const { createPrivateKey } = require("node:crypto");

const API_PATH = "/api/super-admin";
const PRODUCT = "solve-stack";
// Accepts the PEM however the host mangled it: wrapped in quotes, literal \\n instead of newlines, or
// newlines collapsed to spaces. Returns a clean PEM, or the trimmed input when it is not a PEM.
function normalizePem(raw) {
  const text = String(raw ?? '').trim().replace(/^(['"])([\s\S]*)\1$/, '$2').replace(/\\r\\n|\\n|\\r/g, '\n').trim();
  const m = /-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/.exec(text);
  if (!m) return text;
  const body = m[2].replace(/\s+/g, '');
  return `-----BEGIN ${m[1]}-----\n${(body.match(/.{1,64}/g) ?? []).join('\n')}\n-----END ${m[1]}-----\n`;
}

// Products that may be issued a token. A super admin reaches all of them; a product
// admin reaches the ones granted to them. PRODUCT also keeps its own admin routes.
const PRODUCTS = Object.freeze([PRODUCT, "gpa-cgpa", "nammakadai", "portfolio", "pathfinder", "rental", "numetry", "deployment-maintainer", "daymark"]);
const SUPER_ADMIN = "super_admin";
const PRODUCT_ADMIN = "product_admin";
const permissionsFor = (product, write = true) => write ? [`${product}:read`, `${product}:write`] : [`${product}:read`];
const COOKIE = "super_admin_session";
const SESSION_LIFETIME_MS = 12 * 60 * 60 * 1000;
const TOKEN_LIFETIME_SECONDS = 300;

function settingsFromEnv(env = process.env) {
    const configured = ["SUPER_ADMIN_WEB_ORIGIN", "SUPER_ADMIN_JWT_ISSUER", "SUPER_ADMIN_JWT_PRIVATE_KEY"];
    if (configured.every(name => !env[name])) return null;
    if (configured.some(name => !env[name]?.trim())) {
        throw new Error("Configure all three SUPER_ADMIN settings together.");
    }

    let origin;
    try {
        origin = new URL(env.SUPER_ADMIN_WEB_ORIGIN);
    } catch {
        throw new Error("SUPER_ADMIN_WEB_ORIGIN must be a valid origin.");
    }
    const production = env.NODE_ENV === "production";
    const localHttp = origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
    if (origin.origin !== env.SUPER_ADMIN_WEB_ORIGIN || (origin.protocol !== "https:" && (production || !localHttp))) {
        throw new Error("SUPER_ADMIN_WEB_ORIGIN must be an exact HTTPS origin or a local development origin.");
    }

    let privateKey;
    try {
        privateKey = createPrivateKey(normalizePem(env.SUPER_ADMIN_JWT_PRIVATE_KEY));
    } catch {
        throw new Error("SUPER_ADMIN_JWT_PRIVATE_KEY must be a valid PEM private key.");
    }
    if (privateKey.asymmetricKeyType !== "rsa" || privateKey.asymmetricKeyDetails.modulusLength < 2048) {
        throw new Error("SUPER_ADMIN_JWT_PRIVATE_KEY must be an RSA private key of at least 2048 bits.");
    }

    // Behind a reverse proxy that adds a prefix (for example /personal-server), the browser
    // sees a longer path than this app does, and the cookie must be scoped to that path.
    const cookiePath = env.SUPER_ADMIN_COOKIE_PATH?.trim() || API_PATH;
    if (!/^\/[A-Za-z0-9._~/-]*$/u.test(cookiePath) || !cookiePath.endsWith(API_PATH)) {
        throw new Error(`SUPER_ADMIN_COOKIE_PATH must be the public path of ${API_PATH}, such as /prefix${API_PATH}.`);
    }

    return {
        issuer: env.SUPER_ADMIN_JWT_ISSUER.trim(),
        privateKey,
        origin: origin.origin,
        cookie: { httpOnly: true, secure: origin.protocol === "https:", sameSite: "lax", path: cookiePath }
    };
}

module.exports = {
    API_PATH, PRODUCT, PRODUCTS, SUPER_ADMIN, PRODUCT_ADMIN, permissionsFor, COOKIE,
    SESSION_LIFETIME_MS, TOKEN_LIFETIME_SECONDS, settingsFromEnv
};
