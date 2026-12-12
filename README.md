# Alokdaar — Education Aid Disbursement System

CSE471 course project monorepo. Docs live in [`docs/`](docs/) — start with [`docs/PRD.md`](docs/PRD.md).

## Prerequisites

- Node.js 20+
- A [Neon](https://neon.tech) Postgres database

## Setup

```bash
# 1. install (root workspaces: server + client)
npm install

# 2. env files — copy examples and fill real values
copy server\.env.example server\.env     # Windows
copy client\.env.example client\.env
# macOS/Linux: cp server/.env.example server/.env && cp client/.env.example client/.env

# 3. set DATABASE_URL in server/.env to your Neon connection string
#    (use the pooled -pooler URL for the app)

# 4. run migrations against Neon
npm run db:migrate

# 5. start API (4000) + Vite (5173) together
npm run dev

# 6. (optional) fill the dev DB with demo data — run while the API is up
npm run db:seed && npm run db:seed:demo
```

| Command | What it does |
|---|---|
| `npm run dev` | server + client together (concurrently) |
| `npm run dev:server` | API only → http://localhost:4000 |
| `npm run dev:client` | Vite only → http://localhost:5173 |
| `npm run db:migrate` | apply `server/src/db/migrations/*.sql` once each |
| `npm run db:seed` | demo logins (admin / provider / student) |
| `npm run db:seed:demo` | full demo data through the API — programmes, applicants, interviews, donations (API must be running) |
| `npm run build` | build client (server runs from source) |

Health check: `GET http://localhost:4000/api/health` → `{ ok, db, service }`.

## Layout

```
/
├── package.json      # workspaces + concurrently
├── docs/             # PRD, ARCHITECTURE, RULES, DESIGN, TASKS, MEMORY
├── documents/        # assignment sources + Figma board exports
├── server/           # Express + pg (Neon)
│   ├── .env.example
│   └── src/
└── client/           # React + Vite + Tailwind (plan: docs/FRONTEND_PLAN.md)
    ├── .env.example
    └── src/
        ├── app/          # router: composes the feature route modules
        ├── common/       # shared shell, UI kit, API client, auth, i18n
        └── features/     # discovery · donations · review · impact · vault · helpdesk
```

## Tests & CI

`npm test` runs the server unit tests (eligibility, Σ=100 weights, scoring, ledger tamper
detection, dropout scoring, error mapping) with Node's built-in runner — no DB needed.
GitHub Actions (`.github/workflows/ci.yml`) runs the tests and the client build on every PR.

## Deploy (Render API + Vercel client)

- **Render (server):** set `NODE_ENV=production` plus the real env vars from `server/.env.example`
  (incl. `CLIENT_URL` = your Vercel URL). The server refuses to start on Render without
  `NODE_ENV=production`, because dev fallbacks (simulated payment confirm, direct document URLs,
  console OTP codes) are only disabled in production.
- **Vercel (client, root directory `client/`):** edit `client/vercel.json` and replace
  `REPLACE-WITH-RENDER-SERVICE` with the Render service host. Vercel then forwards `/api/*` to Render,
  so the login refresh cookie stays first-party (browsers block cross-site cookies) — leave
  `VITE_API_BASE` unset. The same file serves `index.html` for deep links like `/student/applications/20`.

### Live notifications (WebSocket)

The API serves a WebSocket at `/api/ws` (`server/src/realtime/`). `notify()` sends a Postgres
`NOTIFY` inside the caller's transaction; the API `LISTEN`s and pushes the new notification to the
user's open tabs on COMMIT (never on rollback). Nothing polls while the socket is up; the client
falls back to one check a minute only while it can't connect.

- **LISTEN needs a direct Neon connection.** If `DATABASE_URL` is the `-pooler` host, the server
  strips `-pooler` automatically, or set `DATABASE_URL_DIRECT` explicitly.
- **Vercel can't proxy WebSockets.** When the client is on Vercel, set `VITE_WS_URL` to the Render
  API, e.g. `wss://<render-service>.onrender.com/api/ws`, and make sure `CLIENT_URL` on Render lists
  the Vercel origin (sockets from other origins are refused). Same-origin deploys need nothing.
- `REALTIME_ENABLED=false` turns it off (the client then just uses the fallback check).

## Rules for the team

- Never commit `.env` — only `*.env.example`.
- Use Neon **pooled** URL in `DATABASE_URL`.
- FR IDs and conventions: see [`docs/RULES.md`](docs/RULES.md).

## Demo accounts (dev only)

`npm run db:seed` (in `server/`) creates verified demo logins — refuses to run in production:

| Role | Email | Password |
|---|---|---|
| admin | admin@alokdaar.local | `Alokdaar123!dev` (override: `SEED_PASSWORD`) |
| provider | provider@alokdaar.local | same |
| student | student@alokdaar.local | same |
