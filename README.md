# CarSarthi India authentication milestone

CarSarthi India provides one authentication system for customers, inspectors, technicians, and administrators. The client includes public information pages and four guarded workspaces. The health endpoint, MongoDB configuration, role and account status definitions, Argon2id helper, and Brevo service remain the foundation.

## Start locally

Use Node.js 22.12 or newer and a MongoDB replica set. Signup verification uses a transaction to consume the pending registration and create the verified user together. A single-node replica set is sufficient for local development. Use a dedicated development database and initialize its replica set before starting CarSarthi India.

In `server/.env`, retain your existing settings and add the values shown in `server/.env.example`. When working locally, use `NODE_ENV=development`, `CLIENT_URL=http://localhost:3000`, and `APP_URL=http://localhost:3000`. Generate a random 32-byte hexadecimal secret and keep it in the server environment.

```powershell
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

In separate PowerShell windows:

```powershell
cd server
npm ci
npm run dev
```

```powershell
cd client
npm ci
npm run dev
```

The client listens on port 3000 and proxies `/api` to port 8000. For deployment, serve the client and API on the same HTTPS origin when possible. Configure the host to rewrite non-API client routes to `index.html` so refreshing a dashboard works. The optional public `VITE_API_BASE_URL` sets a different API URL at build time. Set `CLIENT_URL` to the exact browser origin without a trailing slash. If proxy headers are required, configure `TRUST_PROXY` for the known proxy IPs or CIDRs. Use `SESSION_SAME_SITE=none` only for an HTTPS cross-site deployment where browser cookie policy allows it.

## Environment settings

| Setting | Purpose |
| --- | --- |
| `AUTH_SECRET` | Required 64-character hexadecimal server secret for OTP HMACs, CSRF and principal rate limits. |
| `SESSION_SAME_SITE` | `lax` by default. Also supports `strict` and production HTTPS `none`. |
| `TRUST_PROXY` | Optional Express proxy trust setting. Leave blank for a direct connection. |
| `API_RATE_LIMIT_MAX` | Global request allowance per resolved client IP and window. Defaults to 1200 outside tests. |
| `API_RATE_LIMIT_WINDOW_SECONDS` | Global rate-limit window in seconds. Defaults to 300 outside tests. |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | One-time administrator initializer inputs. |
| `DEV_SEED_DB_NAME` | Explicit confirmation of the development database. Must match `DB_NAME`. |
| `DEV_ADMIN_PASSWORD`, `DEV_CUSTOMER_PASSWORD`, `DEV_INSPECTOR_PASSWORD`, `DEV_TECHNICIAN_PASSWORD` | Local seed passwords, 15 to 128 characters. |
| `VITE_API_BASE_URL` | Optional public frontend API URL. Defaults to `/api`. |
| `APP_NAME`, `BREVO_SENDER_NAME` | Set both to `CarSarthi` on the backend for branded transactional emails and sender display. |

Existing database, origin and Brevo settings remain required for their respective features. Configure your Brevo API key, verified sender and app branding before trying real signup or password recovery.

## Initialize accounts

Run the following from `server` after confirming the target database and setting the applicable environment values. The scripts read `.env` and never print passwords or overwrite existing accounts. The admin initializer creates the first verified administrator if one does not already exist. Admin sign-in is blocked under `NODE_ENV=production` until MFA is implemented.

```powershell
npm run seed:admin
npm run seed:dev
```

Use `seed:dev` only with a loopback MongoDB URI, an isolated database named `carcare_dev` or `carcare_dev_<suffix>`, and a matching `DEV_SEED_DB_NAME`. The operation is idempotent. If an administrator already exists, use that developer account or a fresh development database.

New development accounts use the addresses below. Existing accounts keep their original email addresses.

| Role | Fictional email | Dashboard |
| --- | --- | --- |
| Admin | `admin@carsarthi.example.test` | `/admin` |
| Customer | `customer@carsarthi.example.test` | `/customer` |
| Inspector | `inspector@carsarthi.example.test` | `/inspector` |
| Technician | `technician@carsarthi.example.test` | `/technician` |

Open `/login` and enter the role's email and corresponding seed password. Refresh the dashboard to verify the session restores. Try a different role's dashboard to verify the 403 page. Sign out from the account menu. To exercise registration or recovery manually, use an approved inbox that can receive Brevo email.

## Authentication API

Authentication endpoints use the `/api/auth` prefix. Send credentialed requests. Before each series of POST requests, fetch `/csrf`, then send the issued token as `X-CSRF-Token` with a JSON body, the session cookies, and the configured browser origin. Refresh the CSRF token after signing in or out.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/csrf` | Issue or recover a CSRF token. |
| POST | `/register` | Start pending customer registration. |
| POST | `/verify-email` | Verify the OTP from the registration browser. |
| POST | `/resend-otp` | Replace an OTP, subject to the send limits and cooldown. |
| POST | `/login` | Rotate the session and return the authorized user summary. |
| GET | `/me` | Restore and check the current session. |
| POST | `/logout` | Revoke the current session. |
| POST | `/forgot-password` | Request a password reset using a generic response. |
| POST | `/reset-password` | Consume the reset token and revoke earlier sessions. |
| GET | `/api/dashboard/<role>` | Verify access for the four role-specific dashboard routes. |

The frontend navigation uses the server-confirmed role. Dashboard APIs independently enforce authorization. Sessions have a 30-minute idle timeout and an eight-hour absolute limit. OTPs expire after five minutes and have a 60-second resend cooldown and five attempts per code. Auth audit events expire after 90 days.

## Routes and structure

- Public pages use `/`, `/services`, `/about`, `/how-it-works`, `/contact` and `/faq`.
- Authentication pages use `/register`, `/verify-email`, `/login`, `/forgot-password` and `/reset-password`.
- Draft policies use `/privacy`, `/terms`, `/cancellation-refunds` and `/service-warranty`.
- System pages use `/unauthorized`, `/account-suspended`, `/session-expired`, `/error` and the global 404 fallback.
- Protected workspaces use `/admin/*`, `/customer/*`, `/inspector/*` and `/technician/*`. All non-authentication service features remain placeholders.

The server organizes auth under `config/`, `controllers/`, `middleware/`, `models/`, `routes/`, `services/`, `validators/` and the existing `utills/`. Account initialization lives in `scripts/`. The client organizes auth and workspaces under `src/features/`, shared primitives and layouts under `src/components/`, and public routes under `src/pages/`. The Axios client is in `src/lib/api.js`.

## Test and build

From `server`:

```powershell
npm test
```

From `client`, after installing both projects' dependencies:

```powershell
npx playwright install chromium
npm test
npm run build
```

For an existing desktop Chrome installation, set `$env:PLAYWRIGHT_CHANNEL = 'chrome'` before `npm test`. The tests use a disposable MongoDB replica set and mock Brevo. The test helper downloads a MongoDB binary on first use unless one is available in its cache.

## Production sign-off

Keep admin access gated until MFA enrollment, login challenge and recovery are implemented and audited. Obtain business and legal approval for all draft policies and publish real contact details. Configure HTTPS, proxy trust, verified Brevo sending, and appropriate provider log retention for authentication emails. For multiple backend processes, use a shared store for IP-level rate limits. For delivery that must survive process restarts, add a durable email outbox with deduplication. The current flow lets users request a fresh code or link after an interrupted send.
