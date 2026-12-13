const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createHash, generateKeyPairSync } = require("node:crypto");
const { once } = require("node:events");
const { mkdtemp, rm } = require("node:fs/promises");
const { createServer } = require("node:net");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { test } = require("node:test");
const bcrypt = require("bcrypt");
const cookieParser = require("cookie-parser");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const createSuperAdminRouter = require("../src/superAdmin/router");
const { Account, Session, LoginWindow } = require("../src/superAdmin/models");
const { API_PATH, COOKIE, settingsFromEnv } = require("../src/superAdmin/config");
const { parseAccess } = require("../src/superAdmin/access");
const authAdmin = require("../src/middlewares/authAdmin");
const createDaymarkRouter = require("../src/routes/daymark");

const origin = "http://localhost:5173";
const issuer = "urn:admin-controller:test";
const password = "fixture-only-password";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const settings = settingsFromEnv({
    SUPER_ADMIN_WEB_ORIGIN: origin,
    SUPER_ADMIN_JWT_ISSUER: issuer,
    SUPER_ADMIN_JWT_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }).replace(/\n/g, "\\n")
});

test("the session cookie path can follow a proxy prefix and rejects unsafe values", () => {
    const env = {
        SUPER_ADMIN_WEB_ORIGIN: origin,
        SUPER_ADMIN_JWT_ISSUER: issuer,
        SUPER_ADMIN_JWT_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" })
    };
    assert.equal(settingsFromEnv(env).cookie.path, API_PATH);
    assert.equal(
        settingsFromEnv({ ...env, SUPER_ADMIN_COOKIE_PATH: "/personal-server/api/super-admin" }).cookie.path,
        "/personal-server/api/super-admin"
    );
    for (const bad of ["/other", "api/super-admin", "/x/api/super-admin; Domain=evil.test"]) {
        assert.throws(() => settingsFromEnv({ ...env, SUPER_ADMIN_COOKIE_PATH: bad }), /SUPER_ADMIN_COOKIE_PATH/);
    }
});

test("admin access input is validated", () => {
    assert.deepEqual(parseAccess({ portfolio: { write: false, pages: ["marks", "marks"] } }), {
        products: ["portfolio"], access: { portfolio: { write: false, pages: ["marks"] } }
    });
    assert.deepEqual(parseAccess({}), { products: [], access: {} });
    for (const bad of [null, [], { unknown: { write: true } }, { portfolio: {} }, { portfolio: { write: "yes" } },
        { portfolio: { write: true, pages: [] } }, { portfolio: { write: true, pages: ["../x"] } }]) {
        assert.equal(parseAccess(bad), null);
    }
});

test("a super admin manages other admins and their tokens follow the granted access", { timeout: 30000 }, async (t) => {
    await isolatedMongo(t);
    await Account.create({ email: "owner@example.test", passwordHash: await bcrypt.hash(password, 12), role: "super_admin" });
    const app = express();
    app.use(API_PATH, createSuperAdminRouter(settings));
    const pageApp = express.Router();
    authAdmin.configureCentralAuth(settings);
    t.after(() => authAdmin.configureCentralAuth(null));
    pageApp.get("/:page", authAdmin, (req, res, next) => authAdmin.requirePage(req.params.page)(req, res, next), (_req, res) => res.sendStatus(204));
    app.use("/pages", pageApp);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => new Promise(resolve => server.close(resolve)));
    const root = `http://127.0.0.1:${server.address().port}`;
    const request = (path, { method = "GET", cookie, body } = {}) => fetch(`${root}${API_PATH}${path}`, {
        method,
        headers: { Origin: origin, ...(cookie && { Cookie: cookie }), ...(body && { "Content-Type": "application/json" }) },
        body: body && JSON.stringify(body)
    });
    const login = async (email, secret = password) => {
        const response = await request("/auth/login", { method: "POST", body: { email, password: secret } });
        return { status: response.status, cookie: response.headers.get("set-cookie")?.split(";")[0] };
    };
    const claimsFor = async (cookie, product) => {
        const response = await request("/auth/token", { method: "POST", cookie, body: { product } });
        if (response.status !== 200) return { status: response.status };
        const { accessToken } = (await response.json()).data;
        return { status: 200, accessToken, ...jwt.verify(accessToken, publicKey, { algorithms: ["RS256"], audience: product }) };
    };
    const owner = (await login("owner@example.test")).cookie;
    const created = await request("/admins", {
        method: "POST", cookie: owner,
        body: { email: "Helper@Example.Test", password, access: { portfolio: { write: false, pages: ["marks"] } } }
    });
    assert.equal(created.status, 201);
    const { admin } = (await created.json()).data;
    assert.equal(admin.email, "helper@example.test");
    assert.equal((await request("/admins", { method: "POST", cookie: owner, body: { email: admin.email, password, access: {} } })).status, 409);

    const helper = (await login(admin.email)).cookie;
    assert.equal((await request("/admins", { cookie: helper })).status, 403);
    assert.equal((await claimsFor(helper, "rental")).status, 403);
    const limited = await claimsFor(helper, "portfolio");
    assert.deepEqual(limited.permissions, ["portfolio:read"]);
    assert.deepEqual(limited.pages, ["marks"]);
    const page = (name) => fetch(`${root}/pages/${name}`, { headers: { Authorization: `Bearer ${limited.accessToken}` } });
    assert.equal((await page("marks")).status, 204);
    assert.equal((await page("websites")).status, 403);

    const patched = await request(`/admins/${admin.id}`, { method: "PATCH", cookie: owner, body: { access: { rental: { write: true, pages: null } } } });
    assert.equal(patched.status, 200);
    assert.equal((await claimsFor(helper, "portfolio")).status, 403);
    const full = await claimsFor(helper, "rental");
    assert.deepEqual(full.permissions, ["rental:read", "rental:write"]);
    assert.equal(full.pages, undefined);

    assert.equal((await request(`/admins/${admin.id}`, { method: "PATCH", cookie: owner, body: { disabled: true } })).status, 200);
    assert.equal((await claimsFor(helper, "rental")).status, 401);
    assert.equal((await login(admin.email)).status, 401);
    assert.equal((await request(`/admins/${admin.id}`, { method: "DELETE", cookie: owner })).status, 204);
    assert.equal((await request(`/admins/${admin.id}`, { method: "DELETE", cookie: owner })).status, 404);
});

test("central auth validates its settings and refuses partial and insecure production settings", () => {
    assert.equal(settingsFromEnv({}), null);
    assert.throws(() => settingsFromEnv({ SUPER_ADMIN_WEB_ORIGIN: origin }), /all three/);
    assert.throws(() => settingsFromEnv({
        NODE_ENV: "production",
        SUPER_ADMIN_WEB_ORIGIN: origin,
        SUPER_ADMIN_JWT_ISSUER: issuer,
        SUPER_ADMIN_JWT_PRIVATE_KEY: "not a key"
    }), /HTTPS origin/);
    assert.throws(() => settingsFromEnv({
        SUPER_ADMIN_WEB_ORIGIN: "https://admin.example.test",
        SUPER_ADMIN_JWT_ISSUER: issuer,
        SUPER_ADMIN_JWT_PRIVATE_KEY: "not a key"
    }), /valid PEM/);
});

async function isolatedMongo(t) {
    const dbpath = await mkdtemp(join(tmpdir(), "personalserver-admin-test-"));
    const probe = createServer();
    probe.listen(0, "127.0.0.1");
    await once(probe, "listening");
    const { port } = probe.address();
    await new Promise(resolve => probe.close(resolve));

    const process = spawn("mongod", [
        "--dbpath", dbpath, "--bind_ip", "127.0.0.1", "--port", String(port), "--logpath", join(dbpath, "mongod.log")
    ], { stdio: "ignore" });
    let spawnFailure;
    process.once("error", (error) => { spawnFailure = error; });
    t.after(async () => {
        await mongoose.disconnect();
        if (process.pid && process.exitCode === null && process.signalCode === null) {
            const stopped = once(process, "exit");
            process.kill("SIGTERM");
            await stopped;
        }
        await rm(dbpath, { recursive: true, force: true });
    });

    for (let attempt = 0; attempt < 12; attempt++) {
        if (spawnFailure || process.exitCode !== null) throw spawnFailure || new Error("Test MongoDB exited before startup.");
        try {
            const uri = `mongodb://127.0.0.1:${port}/super_admin_test`;
            await mongoose.connect(uri, { serverSelectionTimeoutMS: 500 });
            await Promise.all([Account.init(), Session.init(), LoginWindow.init()]);
            return uri;
        } catch (error) {
            if (attempt === 11) throw error;
            await delay(50);
        }
    }
}

test("central session, scoped signing, grants, revocation, and origin controls", { timeout: 30000 }, async (t) => {
    const uri = await isolatedMongo(t);
    authAdmin.configureCentralAuth(settings);
    t.after(() => authAdmin.configureCentralAuth(null));
    const superAdmin = await Account.create({
        email: "owner@example.test",
        passwordHash: await bcrypt.hash(password, 12),
        role: "super_admin"
    });
    const app = express().set("trust proxy", 1);
    app.use(API_PATH, createSuperAdminRouter(settings));
    app.use("/api/daymark", express.json(), createDaymarkRouter(uri));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => new Promise(resolve => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}${API_PATH}`;

    function request(path, { method = "GET", browserOrigin = origin, cookie, body, headers } = {}) {
        return fetch(`${base}${path}`, {
            method,
            headers: {
                ...(browserOrigin && { Origin: browserOrigin }),
                ...(cookie && { Cookie: cookie }),
                ...(body && { "Content-Type": "application/json" }),
                ...headers
            },
            body: body && JSON.stringify(body)
        });
    }

    assert.equal((await request("/auth/token", { method: "POST", body: { product: "solve-stack" } })).status, 401);
    assert.equal((await request("/auth/login", { method: "POST", browserOrigin: "http://evil.example.test", body: {} })).status, 403);
    assert.equal((await request("/auth/login", { method: "POST", browserOrigin: "", body: {} })).status, 403);
    const preflight = await request("/auth/login", {
        method: "OPTIONS", headers: { "Access-Control-Request-Method": "POST" }
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), origin);

    const bad = await request("/auth/login", {
        method: "POST", body: { email: "owner@example.test", password: "incorrect" }
    });
    assert.equal(bad.status, 401);
    assert.equal(bad.headers.get("set-cookie"), null);

    function login(email) {
        return request("/auth/login", { method: "POST", body: { email, password } });
    }
    const signedIn = await login(" Owner@Example.Test ");
    assert.equal(signedIn.status, 200);
    assert.equal(signedIn.headers.get("access-control-allow-credentials"), "true");
    assert.equal(signedIn.headers.get("cache-control"), "no-store");
    const ownerSetCookie = signedIn.headers.get("set-cookie");
    assert.match(ownerSetCookie, /HttpOnly/);
    assert.match(ownerSetCookie, /SameSite=Lax/);
    assert.match(ownerSetCookie, /Path=\/api\/super-admin/);
    const ownerCookie = ownerSetCookie.split(";")[0];
    const opaque = ownerCookie.slice(COOKIE.length + 1);
    assert.equal(await Session.exists({ _id: opaque }), null);
    assert.ok(await Session.exists({ _id: createHash("sha256").update(opaque).digest("hex") }));

    const { data: { account } } = await signedIn.json();
    assert.deepEqual(account, {
        id: String(superAdmin._id), email: "owner@example.test", role: "super_admin", products: ["solve-stack", "gpa-cgpa", "nammakadai", "portfolio", "pathfinder", "rental", "numetry", "deployment-maintainer", "daymark"]
    });
    assert.equal((await request("/auth/me", { cookie: ownerCookie })).status, 200);
    assert.equal((await request("/auth/token", {
        method: "POST", cookie: ownerCookie, body: { product: "other-product" }
    })).status, 400);
    const grantedToken = await request("/auth/token", {
        method: "POST", cookie: ownerCookie, body: { product: "solve-stack" }
    });
    const { data: { accessToken } } = await grantedToken.json();
    const claims = jwt.verify(accessToken, publicKey, {
        algorithms: ["RS256"], issuer, audience: "solve-stack", subject: String(superAdmin._id)
    });
    assert.deepEqual(claims.permissions, ["solve-stack:read", "solve-stack:write"]);
    assert.equal(claims.exp - claims.iat, 300);

    const gpaToken = await request("/auth/token", {
        method: "POST", cookie: ownerCookie, body: { product: "gpa-cgpa" }
    });
    const gpaClaims = jwt.verify((await gpaToken.json()).data.accessToken, publicKey, {
        algorithms: ["RS256"], issuer, audience: "gpa-cgpa"
    });
    assert.deepEqual(gpaClaims.permissions, ["gpa-cgpa:read", "gpa-cgpa:write"]);

    const portfolioToken = await request("/auth/token", {
        method: "POST", cookie: ownerCookie, body: { product: "portfolio" }
    });
    const portfolioClaims = jwt.verify((await portfolioToken.json()).data.accessToken, publicKey, {
        algorithms: ["RS256"], issuer, audience: "portfolio"
    });
    assert.deepEqual(portfolioClaims.permissions, ["portfolio:read", "portfolio:write"]);

    const daymarkToken = await request("/auth/token", {
        method: "POST", cookie: ownerCookie, body: { product: "daymark" }
    });
    const daymarkAccess = (await daymarkToken.json()).data.accessToken;
    const daymark = (path, { method = "GET", body, token = daymarkAccess } = {}) =>
        fetch(`http://127.0.0.1:${server.address().port}/api/daymark/people${path}`, {
            method,
            headers: {
                ...(token && { Authorization: `Bearer ${token}` }),
                ...(body && { "Content-Type": "application/json" })
            },
            body: body && JSON.stringify(body)
        });
    assert.equal((await daymark("", { token: "" })).status, 401);
    assert.equal((await daymark("", { token: accessToken })).status, 401);

    const createdPerson = await daymark("", { method: "POST", body: { name: "Anu" } });
    assert.equal(createdPerson.status, 201);
    const personPath = `/${(await createdPerson.json()).person._id}`;
    const reminders = `${personPath}/reminders`;
    const daily = { title: "Walk", hour: 8, minute: 15, onceAt: null };
    assert.equal((await daymark(reminders, { method: "POST", body: { ...daily, hour: 24 } })).status, 400);
    const createdReminder = await daymark(reminders, { method: "POST", body: daily });
    assert.equal(createdReminder.status, 201);
    const [saved] = (await createdReminder.json()).person.reminders;
    const reminderPath = `${reminders}/${saved._id}`;
    const onceAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    assert.equal((await daymark(reminderPath, { method: "PATCH", body: { ...daily, onceAt } })).status, 200);
    assert.equal((await daymark(personPath, { method: "PATCH", body: { name: "Ananya" } })).status, 200);
    const [person] = (await (await daymark("")).json()).people;
    assert.equal(person.name, "Ananya");
    assert.equal(person.reminders[0].onceAt, onceAt);

    const objectId = new mongoose.Types.ObjectId(person._id);
    const database = mongoose.connection.getClient().db("daymark");
    const stored = await database.collection("people").findOne({ _id: objectId });
    assert.ok(stored.reminders[0]._id instanceof mongoose.Types.ObjectId);
    assert.ok(stored.reminders[0].onceAt instanceof Date);
    assert.equal(await mongoose.connection.db.collection("people").findOne({ _id: objectId }), null);
    assert.deepEqual((await (await daymark(reminderPath, { method: "DELETE" })).json()).person.reminders, []);
    assert.equal((await daymark(personPath, { method: "DELETE" })).status, 204);

    const admins = "/products/solve-stack/admins";
    const added = await request(admins, {
        method: "POST", cookie: ownerCookie, body: { email: "worker@example.test", password }
    });
    assert.equal(added.status, 201);
    const { data: { id } } = await added.json();
    const search = await request(`${admins}?page=1&limit=1&email=worker`, { cookie: ownerCookie });
    assert.deepEqual((await search.json()).data, { admins: [{ id, email: "worker@example.test" }], total: 1 });
    const literalSearch = await request(`${admins}?email=.*`, { cookie: ownerCookie });
    assert.deepEqual((await literalSearch.json()).data, { admins: [], total: 0 });

    const grantedAgain = await request(admins, {
        method: "POST", cookie: ownerCookie, body: { email: "worker@example.test", password: "not-the-workers-password" }
    });
    assert.equal(grantedAgain.status, 200);
    const worker = await login("worker@example.test");
    assert.equal(worker.status, 200);
    const workerCookie = worker.headers.get("set-cookie").split(";")[0];
    assert.equal((await request(admins, { cookie: workerCookie })).status, 403);
    assert.equal((await request("/auth/token", {
        method: "POST", cookie: workerCookie, body: { product: "gpa-cgpa" }
    })).status, 403);
    assert.equal((await request("/auth/token", {
        method: "POST", cookie: workerCookie, body: { product: "solve-stack" }
    })).status, 200);

    await Account.updateOne({ _id: id }, { $addToSet: { products: "another-product" } });
    assert.equal((await request(`${admins}/${id}`, { method: "DELETE", cookie: ownerCookie })).status, 204);
    const workerSession = await request("/auth/me", { cookie: workerCookie });
    assert.deepEqual((await workerSession.json()).data.account.products, ["another-product"]);
    assert.equal((await request("/auth/token", {
        method: "POST", cookie: workerCookie, body: { product: "solve-stack" }
    })).status, 403);

    const signedOut = await request("/auth/logout", { method: "POST", cookie: ownerCookie });
    assert.equal(signedOut.status, 204);
    assert.equal((await request("/auth/me", { cookie: ownerCookie })).status, 401);
    await Session.updateMany({ accountId: id }, { expiresAt: new Date(0) });
    assert.equal((await request("/auth/me", { cookie: workerCookie })).status, 401);

    for (let i = 0; i < 20; i++) {
        const response = await request("/auth/login", {
            method: "POST", headers: { "X-Forwarded-For": "192.0.2.11" }, body: {}
        });
        assert.equal(response.status, 400);
    }
    const limited = await request("/auth/login", {
        method: "POST", headers: { "X-Forwarded-For": "192.0.2.11" }, body: {}
    });
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get("retry-after")) > 0);
});

test("Portfolio admin routes accept central tokens and still accept the legacy cookie", async (t) => {
    process.env.JWT_TOKEN = "fixture-legacy-secret";
    const { configureCentralAuth } = authAdmin;
    configureCentralAuth(settings);
    t.after(() => configureCentralAuth(null));

    const app = express().use(cookieParser());
    app.all("/guarded", authAdmin, (req, res) => res.json({ admin: req.admin }));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => new Promise(resolve => server.close(resolve)));
    const url = `http://127.0.0.1:${server.address().port}/guarded`;

    const now = Math.floor(Date.now() / 1000);
    const sign = ({ audience = "portfolio", permissions = ["portfolio:read", "portfolio:write"], iat = now, exp = iat + 300, key = privateKey, iss = issuer } = {}) =>
        jwt.sign({ permissions, iat, exp }, key, { algorithm: "RS256", issuer: iss, audience, subject: "account-1" });
    const call = (token, method = "GET", headers = {}) =>
        fetch(url, { method, headers: { ...(token && { Authorization: `Bearer ${token}` }), ...headers } });

    const ok = await call(sign());
    assert.equal(ok.status, 200);
    assert.deepEqual((await ok.json()).admin, { type: "central", id: "account-1", permissions: ["portfolio:read", "portfolio:write"] });
    assert.equal((await call(sign(), "DELETE")).status, 200);

    assert.equal((await call(sign({ audience: "gpa-cgpa" }))).status, 401);
    assert.equal((await call(sign({ iss: "urn:someone-else" }))).status, 401);
    assert.equal((await call(sign({ iat: now - 600, exp: now - 300 }))).status, 401);
    assert.equal((await call(sign({ iat: now - 400, exp: now + 300 }))).status, 401, "older than 300 seconds plus the 30 s clock tolerance");
    assert.equal((await call(sign({ key: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey }))).status, 401);
    assert.equal((await call(jwt.sign({ permissions: ["portfolio:read"] }, "secret", { audience: "portfolio", issuer }))).status, 401);
    assert.equal((await call("not-a-token")).status, 401);

    const readOnly = sign({ permissions: ["portfolio:read"] });
    assert.equal((await call(readOnly)).status, 200);
    assert.equal((await call(readOnly, "POST")).status, 403);
    assert.equal((await call(sign({ permissions: ["portfolio:write"] }))).status, 403);
    assert.equal((await call(sign({ permissions: [] }))).status, 403);

    // A bearer header never falls back to the cookie
    const legacy = jwt.sign({ role: "admin" }, process.env.JWT_TOKEN, { expiresIn: "15min" });
    assert.equal((await call(undefined, "GET", { Cookie: `jwtToken=${legacy}` })).status, 200);
    assert.deepEqual((await (await call(undefined, "GET", { Cookie: `jwtToken=${legacy}` })).json()).admin, { type: "legacy" });
    assert.equal((await call("not-a-token", "GET", { Cookie: `jwtToken=${legacy}` })).status, 401);
    assert.equal((await call(undefined)).status, 401);
    assert.equal((await call(undefined, "GET", { Cookie: "jwtToken=forged" })).status, 401);

    configureCentralAuth(null);
    assert.equal((await call(sign())).status, 401);
});
