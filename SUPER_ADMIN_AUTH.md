# Central super-admin sign-in

Admin Controller uses the personal server as its identity and session service. SolveStack continues to serve dashboard data and product operations directly. The legacy personal-server `/admin/login` uses a separate session and keeps working next to the central tokens (see "Portfolio admin").

## Configure the rollout

Use Node.js 22, version 22.12 or newer. The existing personal-server JWT dependencies require Node APIs available in Node 22.

| Environment variable | Value |
| --- | --- |
| `MONGODB_URL` | Personal server's MongoDB connection |
| `SUPER_ADMIN_WEB_ORIGIN` | Exact browser origin of Admin Controller, such as `https://admin.example.test`. Use this same origin in SolveStack's API CORS configuration. |
| `SUPER_ADMIN_JWT_ISSUER` | A stable issuer identifier agreed with SolveStack. Verification uses an exact string match. |
| `SUPER_ADMIN_COOKIE_PATH` | Optional. Set it when a reverse proxy adds a path prefix, to the full public path, such as `/personal-server/api/super-admin`. Without it the browser drops the session cookie and `/auth/token` returns 401. |
| `SUPER_ADMIN_JWT_PRIVATE_KEY` | Personal-server-only RSA private key in PEM format. Multiline PEM and escaped newline PEM are supported. |

Generate a dedicated key pair. Keep the private PEM out of both product environment variables and frontend builds.

```sh
umask 077
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out super-admin-private.pem
openssl pkey -in super-admin-private.pem -pubout -out super-admin-public.pem
```

Give SolveStack the public PEM and the same issuer. Configure the frontend's `VITE_SUPER_ADMIN_API_BASE_URL` with the personal-server URL ending in `/api/super-admin`. In production serve the admin portal and personal-server API from the same HTTPS site, such as sibling subdomains under one registrable domain. This allows the host-only, SameSite=Lax session cookie on credentialed requests. Port differences are supported for localhost development. Use the same hostname locally for both.

The server creates the first central super admin on startup. Set `SUPER_ADMIN_BOOTSTRAP_EMAIL` and `SUPER_ADMIN_BOOTSTRAP_PASSWORD` (12 to 72 bytes) in the server environment. If that account does not exist, it is created. If it exists, its password is kept, so changing the variable later does not reset the password. To rotate the password, change it in the database or remove the account and restart. You can remove the password variable once the account exists.

To create it by hand instead, set `SUPER_ADMIN_BOOTSTRAP_EMAIL` and `SUPER_ADMIN_BOOTSTRAP_PASSWORD` in the command's secret environment alongside `MONGODB_URL`, then run:

```sh
npm run super-admin:bootstrap
```

Remove those bootstrap credentials from the environment afterwards. The script preserves an existing super admin's password. New passwords must be at least 12 characters and at most 72 UTF-8 bytes.

## Central API

All paths below start with `/api/super-admin`. The browser sends credentials on requests to this API. All writes require the configured browser Origin.

| Method and path | Behavior |
| --- | --- |
| `POST /auth/login` | Verify email and password, set a 12-hour session cookie, and return the account and product grants |
| `GET /auth/me` | Return the account and current grants for an active session |
| `POST /auth/token` | Accept `{ "product": "<id>" }` for `solve-stack`, `gpa-cgpa`, `nammakadai`, `portfolio`, `pathfinder`, `rental`, `numetry`, `deployment-maintainer`, or `daymark` and return a signed access token for that product |
| `POST /auth/logout` | End the central session and clear the cookie |
| `GET /products/solve-stack/admins` | List SolveStack-specific grants for a central super admin, with `page`, `limit`, and literal `email` search |
| `POST /products/solve-stack/admins` | Grant SolveStack access to the requested email. For a new account provide a password. Existing accounts keep their passwords. |
| `DELETE /products/solve-stack/admins/:id` | Remove the SolveStack grant from that account |

A central super admin always has SolveStack access and can manage its grants. A product admin can access SolveStack business operations when granted access. Tokens are signed with RS256 and include the issuer, central account ID, audience `solve-stack`, and read/write permissions. A product token lasts at most five minutes, including after session sign-out or grant removal. Grant removal takes effect immediately for new token issuance. Product APIs enforce these permissions when they verify the token.

Before switching SolveStack's backend, compare the legacy roster against the intended central access list. Create accounts and grants using the central SolveStack Admins screen. Provision credentials for new accounts through your existing secure channel. Verify affected administrators can access the central portal before retiring the legacy sign-in. The portal does not copy legacy password hashes. Give users who need only SolveStack a product grant.

## Other admins

A super admin can give other people access to any product from the Admins page of Admin Controller. All routes need a super-admin session.

| Method and path | Behavior |
| --- | --- |
| `GET /admins` | List the non-super admins with their access |
| `POST /admins` | Create an account from `email`, `password` (12 to 72 bytes) and `access`. An email already in use is 409 |
| `PATCH /admins/:id` | Change any of `access`, `disabled` or `password`. Disabling or a new password ends that person's sessions |
| `DELETE /admins/:id` | Delete the account and its sessions |

`access` is `{ "<product>": { "write": true, "pages": ["..."] } }`; `pages: null` means every page. Grants made before this existed have every page and may edit. A view-only grant gets a token with `<product>:read` only, and a limited grant also carries a `pages` claim.

What is enforced where: every product API enforces the product and view or edit. Page limits are enforced on the server only by this server's own Portfolio routes (`requirePage`). For the other products, Admin Controller hides and blocks the pages, but an admin's token can still call that product's whole API. Edit access to a product is full control of its API.

## GPA/CGPA calculator

Give the GPA backend the same public PEM and issuer as `SUPER_ADMIN_JWT_PUBLIC_KEY` and `SUPER_ADMIN_JWT_ISSUER`. Only a central super admin can obtain a `gpa-cgpa` token. The GPA backend keeps accepting its own admin logins until they are retired.

## Portfolio admin

The Portfolio admin screens in Admin Controller call the personal server's own endpoints with a central token (audience `portfolio`). Only a central super admin can obtain one. Nothing else needs configuring: the server derives the public key from `SUPER_ADMIN_JWT_PRIVATE_KEY` and uses `SUPER_ADMIN_JWT_ISSUER`, through the same settings object the sign-in router uses.

The middleware is `src/middlewares/authAdmin.js`. It accepts either:

- `Authorization: Bearer <token>`: RS256, exact issuer, audience `portfolio`, issued at most 300 seconds ago, and permission `portfolio:read` for GET and HEAD or `portfolio:write` for any other method. A bad token is 401, a missing permission is 403. A request that sends a bearer header is never retried against the legacy cookie.
- No Authorization header: the legacy `jwtToken` cookie from `/admin/login`, unchanged.

It sets `req.admin` to `{ type: "legacy" }` or `{ type: "central", id, permissions }`. No handler reads `req.user` or `req.admin` today.

Routes that use it: `GET /admin/count`, `GET /admin/portfolio/count/{date,range}`, `GET /bday/{jimmy,jeevia}/count[/date|/range]`, `GET /internalMark/count/{date,range}`, `GET /internalMark/getCount`, `GET /website/get-analytics[/range|/overview]`, `DELETE /website/delete-analytics/:id`, `POST /website/websites` and `POST /website/websites/:id/sub-pages`. These stay legacy-only: `POST /admin/addAdmin` and `GET /portfolio/leetcodeData`. `GET /website/websites` and the tracking endpoints stay public.

The browser calls these from the Admin Controller origin, so that origin must pass the global CORS allowlist in `server.js`. `https://admin.ashwinsi.in` is allowed (explicitly and by the `ashwinsi.in` subdomain rule). Localhost origins are allowed only when `ENV=DEV`. The admin frontend's `VITE_PORTFOLIO_API_URL` is the server's public root URL, such as `https://api.ashwinsi.in/personal-server`.

## Verify locally

Run `npm run test:super-admin` with Node.js 22 and `mongod` on PATH. The suite starts its own loopback MongoDB process in a temporary directory. It exercises login, session storage, CORS/Origin checks, signed claims, grant and revocation behavior, expiry, rate limiting, and Portfolio admin token checks (valid, wrong audience, wrong issuer, expired, missing permission, legacy cookie).

## Daymark

Daymark is an Admin Controller product at `/apps/daymark`, available to central super admins. Its API lives under `/api/daymark` and accepts central access tokens with audience `daymark`. The API uses the configured Admin Controller browser origin.

Set `DAYMARK_MONGODB_URL` to the MongoDB connection for this product. The server uses a dedicated connection and the database named `daymark`. Use a database user scoped to that database. Daymark stores its people and reminders in `daymark.people`, apart from the collections configured through `MONGODB_URL`.

For web and Flutter to share schedules, use the same MongoDB deployment and set Flutter’s `MONGODB_URI` to the `daymark` database. Both clients share the same ObjectId and date fields. Flutter refreshes and updates phone alerts when opened, resumed, or pulled to refresh. For records in an older database, copy only the intended people and reminders into `daymark` before switching the two clients.
