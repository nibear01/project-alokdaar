# Alokdaar — Education Aid Disbursement System

*Education aid, made transparent.* A scholarship and education-aid platform for Bangladesh:
students find programmes they qualify for and apply once, providers select and pay
scholars through a tamper-evident ledger, and donors fund programmes and see the impact.

CSE471 Lab Section 03, Fall 2026, Group 03. Requirements are in [`docs/PRD.md`](docs/PRD.md).

| Member | ID | Features |
|---|---|---|
| Md. Rafi Uddin Auntik | 22201075 | Scholarship discovery & applications · Disbursement & installment tracking · Online donations |
| Naved Abrar Nibir | 22201025 | Programme management · Review & smart selection · Regional impact map · Analytics & report export |
| Md. Hemel Uddin Chowdhury | 22299367 | Document vault & OCR · Notifications · Dropout risk · AI assistant & help desk |

## Stack

- **Client:** React + Vite + Tailwind, react-i18next (English / বাংলা), Recharts, Leaflet
- **Server:** Node.js + Express, PostgreSQL on [Neon](https://neon.tech), JWT auth, WebSocket live notifications
- **Services:** Cloudinary (documents), Tesseract or Google Vision (OCR), SSLCommerz + ShurjoPay
  (payments), Gmail API (email), Google Calendar + Meet (interviews), BulkSMSBD / Twilio (SMS),
  Google Gemini (assistant), OpenStreetMap tiles (map), pdfkit (PDFs)

Every external service has a development fallback, so the app runs with only a database.

## Accounts

| Role | Signs up as | Home |
|---|---|---|
| Student | Register → Student | `/student` — find scholarships, applications, document vault, payments |
| Provider | Register → Provider | `/provider` — programmes, review queue, interviews, disbursements, donations received, analytics, impact map |
| Donor | Register → Donor | `/donor/donations` — donation history, monthly gifts, receipts, impact |
| Admin | seeded only | `/admin` — document verification, help desk, help articles, ledger, analytics, all donations |

Anyone can also donate as a guest. Providers and admins see their own gifts under **My giving**.

## Setup

Requires **Node.js 20+** and a Neon Postgres database.

```bash
# 1. install (npm workspaces: server + client)
npm install

# 2. env files — copy the examples and fill in values
copy server\.env.example server\.env     # Windows
copy client\.env.example client\.env
# macOS/Linux: cp server/.env.example server/.env && cp client/.env.example client/.env

# 3. set DATABASE_URL in server/.env to your Neon pooled (-pooler) connection string

# 4. create the tables
npm run db:migrate

# 5. start the API (4000) and the website (5173) together
npm run dev

# 6. (optional) demo data — run while the API is up
npm run db:seed && npm run db:seed:demo
```

Run `npm install` again after every pull that changes a `package.json`.

| Command | What it does |
|---|---|
| `npm run dev` | API + website together |
| `npm run dev:server` / `npm run dev:client` | API only (http://localhost:4000) / website only (http://localhost:5173) |
| `npm run db:migrate` | apply `server/src/db/migrations/*.sql` (001–025), each once |
| `npm run db:seed` | demo logins (admin / provider / student) |
| `npm run db:seed:demo` | demo programmes, applicants, interviews and donations through the API |
| `npm test` | server unit tests (269, no database needed) |
| `npm run build` | build the website (the server runs from source) |
| `node server/src/scripts/google-connect.js [--gmail]` | get a Google refresh token for Calendar, or with `--gmail` for sending email |

Health check: `GET http://localhost:4000/api/health` → `{ ok, db, service }`.

## Configuration

All server settings are documented in [`server/.env.example`](server/.env.example). The main ones:

| Area | Settings | Without them |
|---|---|---|
| Database | `DATABASE_URL` (pooled). Live notifications derive a direct URL, or set `DATABASE_URL_DIRECT` | required |
| Auth | `JWT_SECRET`, `JWT_REFRESH_SECRET`, `CLIENT_URL` (website), `APP_URL` (API) | required |
| OCR | `OCR_PROVIDER=tesseract` (free, English + Bangla) or `vision` + `GOOGLE_VISION_API_KEY` | demo values |
| Documents | `CLOUDINARY_*` | dev only: a direct file URL is accepted instead of an upload |
| Payments | `SHURJOPAY_*`, `SSLCOMMERZ_*`; `PAYMENT_PROVIDER` pre-selects one at checkout | simulated payment button |
| Email | `EMAIL_PROVIDER=gmail`, `GMAIL_REFRESH_TOKEN`, `EMAIL_FROM`, `GOOGLE_CLIENT_ID/SECRET` | codes printed to the server log (dev only) |
| Interviews | `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ID` | no Calendar event or Meet link |
| SMS | `SMS_PROVIDER` + BulkSMSBD or Twilio keys | in-app and email only |
| Assistant | `GEMINI_API_KEY` | answers from the built-in help articles |
| Award-letter QR | `PUBLIC_APP_URL` (website address) | falls back to `CLIENT_URL` |
| Rate limits | `RATE_LIMIT_API_MAX`, `RATE_LIMIT_HEAVY_MAX`, `RATE_LIMIT_ENABLED` | sensible defaults |

**Test payments:** ShurjoPay's public sandbox merchant is `sp_sandbox` / `pyyk97hu&6u6`, prefix
`NOK`, `SHURJOPAY_SANDBOX=true`. Pay with test card 4111 1111 1111 1111, 12/2030, CVC 123, then
press SUCCESS. The SSLCommerz sandbox has been offline since December 2026.

**Google tokens:** with the OAuth consent screen published (production), the Calendar and Gmail
refresh tokens don't expire weekly. If the log shows `invalid_grant`, run `google-connect` again
and update the token.

## Layout

```
/
├── package.json        # workspaces + concurrently
├── docs/               # PRD, ARCHITECTURE, RULES, DESIGN, TASKS, MEMORY
├── documents/
│   └── api-flows/      # one flow doc per feature (endpoints, rules, test notes)
├── server/             # Express + pg
│   ├── knowledge/      # English + Bangla help articles for the AI assistant
│   ├── test/           # node:test unit tests
│   └── src/
│       ├── modules/    # one folder per feature: routes / service / repository / schemas
│       ├── services/   # gateways and third-party clients
│       ├── jobs/       # 15-minute scheduler (one server copy runs it)
│       ├── realtime/   # WebSocket hub at /api/ws
│       └── db/         # migrations + seeds
└── client/             # React + Vite + Tailwind
    ├── public/geo/     # district / upazila boundaries for the map
    └── src/
        ├── app/        # router: composes the feature route modules
        ├── common/     # shell, UI kit, API client, auth, i18n, notifications
        └── features/   # analytics · disbursements · discovery · donations · dropout ·
                        # helpdesk · impact · notifications · renewals · review · vault
```

## Documentation

- [`docs/PRD.md`](docs/PRD.md) — requirements and feature owners
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — system diagram, data model, critical flows, deployment
- [`docs/RULES.md`](docs/RULES.md) — conventions and rules · [`docs/DESIGN.md`](docs/DESIGN.md) — screens and tokens
- [`docs/TASKS.md`](docs/TASKS.md) — task board · [`docs/MEMORY.md`](docs/MEMORY.md) — current state and gotchas
- [`documents/api-flows/`](documents/api-flows/) — per-feature API flows, starting from
  [`api-reference.md`](documents/api-flows/api-reference.md)

## Tests & CI

`npm test` runs the server unit tests with Node's built-in runner, no database needed:
eligibility, ranking weights and scoring, ledger tamper detection, dropout scoring, time
zones, payment-gateway outcomes, PDFs, the assistant's knowledge search, validation schemas,
error mapping, and regression tests for every fixed audit finding. GitHub Actions
([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the tests and the client build on
Node 20 for every pull request.

## Deploy (Render)

**API — Web Service**
- Build: `npm ci && npm run db:migrate` · Start: `npm start`
- Set `NODE_ENV=production` (the server refuses to start on Render without it, because the dev
  fallbacks — simulated payments, console codes — only switch off in production), plus the
  settings above. `APP_URL` = the API's address, `CLIENT_URL` and `PUBLIC_APP_URL` = the
  website's address, no trailing `/`.
- Don't set `PORT` (Render sets it) or the `SMTP_*` settings (Render's free plan blocks SMTP;
  use `EMAIL_PROVIDER=gmail`).
- The API has no `/` page; check `/api/health`.

**Website — Static Site**
- Build: `npm ci && npm run build -w client` · Publish directory: `client/dist`
- Rewrites: `/api/*` → `https://<api-service>.onrender.com/api/*`, then `/*` → `/index.html`.
  Forwarding `/api` keeps the login refresh cookie first-party, so leave `VITE_API_BASE` as `/api`.

**Live notifications** use a WebSocket at `/api/ws`. The API listens with Postgres
`LISTEN/NOTIFY`, which needs a direct (non-pooler) Neon connection; it's derived from
`DATABASE_URL` automatically. If the log shows `[realtime] LISTEN lost`, set
`DATABASE_URL_DIRECT`. If the website's host can't forward WebSockets, set `VITE_WS_URL` to
`wss://<api-service>.onrender.com/api/ws`. `REALTIME_ENABLED=false` turns it off; the
website then checks once a minute.

[`client/vercel.json`](client/vercel.json) is kept for hosting the website on Vercel instead.

## Rules for the team

- Never commit `.env`, only the `*.env.example` files. Treat refresh tokens and API keys like passwords.
- Use the Neon **pooled** URL in `DATABASE_URL`.
- Work on a feature branch and merge into `main` by pull request with CI green.
- FR IDs and conventions: [`docs/RULES.md`](docs/RULES.md).

## Demo accounts (dev only)

`npm run db:seed` creates verified logins (it refuses to run in production):

| Role | Email | Password |
|---|---|---|
| admin | admin@alokdaar.local | `Alokdaar123!dev` (override with `SEED_PASSWORD`) |
| provider | provider@alokdaar.local | same |
| student | student@alokdaar.local | same |

For a donor, register with the **Donor** role. Seeded `@alokdaar.local` and `@example.com`
addresses are never emailed, so use a real address to test email.
