// What a product admin may do, and validation of the access sent by the Admins page.
const { PRODUCTS } = require("./config");

const PAGE_PATTERN = /^[a-z0-9-]{1,40}$/u;
const MAX_PAGES = 30;

/** The access of one granted product. `pages: null` means every page. */
function productAccess(account, product) {
    const entry = account.access?.[product];
    return { write: entry ? entry.write === true : true, pages: entry?.pages ?? null };
}

const accessOf = (account) =>
    Object.fromEntries(account.products.map((product) => [product, productAccess(account, product)]));

/**
 * Turns `{ "<product>": { write, pages } }` into { products, access }, or null when
 * anything is invalid. A product listed with an empty page list is invalid: leave
 * the product out instead.
 */
function parseAccess(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return null;
    const products = [];
    const access = {};
    for (const [product, value] of Object.entries(input)) {
        if (!PRODUCTS.includes(product) || !value || typeof value !== "object") return null;
        const { write, pages = null } = value;
        if (typeof write !== "boolean") return null;
        if (pages !== null && (!Array.isArray(pages) || !pages.length || pages.length > MAX_PAGES ||
            !pages.every((page) => typeof page === "string" && PAGE_PATTERN.test(page)))) return null;
        products.push(product);
        access[product] = { write, pages: pages && [...new Set(pages)] };
    }
    return { products, access };
}

module.exports = { productAccess, accessOf, parseAccess };
