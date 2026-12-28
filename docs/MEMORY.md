# MEMORY — Alokdaar

Persistent context for humans and AI agents. Update when decisions change; keep short and factual.

## What this project is

**Alokdaar — Education Aid Disbursement System.** CSE471 Lab Section 03, Fall 2026, Group 03.  
Scholarship discovery, provider selection, donations, disbursement ledger, OCR document vault, regional impact, AI help desk — for Bangladesh students. Tagline: *Education aid, made transparent.*

## People

| Name | ID | Figma features owned | FR focus |
|---|---|---|---|
| Md. Rafi Uddin Auntik | 22201075 | Discovery & Application; Online Donations | Academic/household, applications, disbursement, donations |
| Naved Abrar Nibir | 22201025 | Review & Smart Selection; Regional Impact Map | Program mgmt, ranking, map, analytics |
| Md. Hemel Uddin Chowdhury | 22299367 | Document Vault & OCR; AI Assistant & Help Desk | Vault/OCR, notifications, dropout, AI/tickets |

## Repo map

```text
project-alokdaar/
  package.json          # npm workspaces: server + client; npm run dev = both
  .gitignore            # ignores .env, node_modules, keys, uploads
  README.md             # setup: Neon DATABASE_URL, migrate, dev
  documents/            # source of truth: assignment docx + Figma board PNGs
    Assignment 1 _group 3.docx          # functional requirements (read this first)
    CSE471_Assignment_02_Figma_Rafi_22201075.docx
    CSE471_Assignment_02_Figma_Naved.docx
    CSE471_Assignment 02 Figma_Naved.docx   # blank template duplicate
    Alokdaar — Assignment 02 (CSE471 Figma)/  # 7 PNG boards
  docs/
    PRD.md ARCHITECTURE.md RULES.md DESIGN.md TASKS.md MEMORY.md
    jira/               # FR import CSV/JSON (12 stories) + README
  server/               # Express + pg (Neon); npm test = node --test (269 tests)
    .env.example        # every env key, documented (never commit server/.env)
    src/index.js        # middleware, rate limits, routers, /api/health, jobs + realtime start
    src/config/db.js    # pg pool (max 10)
    src/db/migrations/  # 001–025 (run: npm run db:migrate); seed: db:seed, db:seed:demo
    src/modules/        # analytics applications assistant auth disbursements discovery documents donations
                        # dropout impact integrations interviews notifications profiles programs
                        # ranking records renewals tickets  (routes/service/repository/schemas)
    src/lib/            # notify.js (notify / notifyAfterCommit), ledger.js, grades.js, time.js (Dhaka time)
    src/services/       # calendar (Google), cloudinary, ocr (vision|tesseract|dev), gemini, sms, email, sslcommerz, shurjopay, knowledge (help articles)
    src/realtime/       # WebSocket hub at /api/ws, fed by Postgres LISTEN/NOTIFY
    src/middleware/     # auth.js (authJwt, requireRole), error.js, rateLimit.js
    src/jobs/scheduler.js  # 15-min jobs (auto-close, reminders, monthly donation reminders) behind a job_runs lease
    knowledge/          # en + bn help articles the AI assistant answers from (log.md = change log)
    test/               # node:test unit tests
  client/               # React + Vite + Tailwind; features/<feature>/ + common/
    .env.example        # VITE_API_BASE, VITE_WS_URL (optional)
  .github/workflows/    # CI: npm ci → server tests → client build (Node 20, no secrets)
```

## Canonical decisions

1. **Stack:** React + Tailwind, Express + PostgreSQL (Neon), JWT. PERN. **Deployed on Render**: API = Web Service (build `npm ci && npm run db:migrate`, start `npm start`, `NODE_ENV=production` required — the server refuses to boot on Render without it); client = Static Site (`npm ci && npm run build -w client`, publish `client/dist`, rewrites `/api/*` → API URL and `/*` → `/index.html`). The API has no `/` route; check `/api/health`.
2. **Figma lab:** 2 unique features per member, same Figma file, no login/signup/forgot/profile screens, no duplicates across members.
3. **Palette:** cream bg, deep green chrome, amber primary CTA — shared across all shells (see DESIGN.md).
4. **Money:** BDT; donations gated on **server-to-server gateway confirmation** (SSLCommerz IPN/validator or ShurjoPay verification) before fund increment; the donor picks the gateway at checkout; disbursement ledger is **hash-chained**, edits/voids only with reason.
5. **Ranking:** CGPA + need + attendance weights **sum to 100%**, per-program adjustable, always show breakdown.
6. **Map:** Figma shows a tile map; production uses **Leaflet + OpenStreetMap + leaflet.heat** with geoBoundaries district/upazila GeoJSON (ARCHITECTURE §6).
7. **i18n:** Bangla/English via react-i18next; toggle on landing + key screens.
8. **FR IDs** in PRD are stable identifiers — reference them in commits and tasks.
9. **Time:** interview slots and all shown date-times are **Bangladesh time** (`APP_TIMEZONE`, default Asia/Dhaka) on a **12-hour clock with AM/PM**. Server: `server/src/lib/time.js`; client: `formatDateTime / formatTime / formatClock` in `common/lib/format.js`. Never build a datetime by appending `Z` to a wall-clock time.
10. **Interviews:** free times are automatic (Sun–Thu 10 AM–5 PM Dhaka, `AUTO_*` in `interviews/service.js`); weekly times are optional and replace them; any length 5–480 min; one live interview per application (409 `INTERVIEW_EXISTS` — move it with Reschedule); the length the provider types wins.
11. **Applications:** the owning provider opening a submitted application moves it to `under_review` (event + student notification). Discovery level filter uses `criteria.education_levels`; search also filters by `provider_id`.
12. **Branches:** `main` + `feature/module3` (work branch; merge into main via PR, CI must be green). `module2` was deleted after merging. Old `feature/*` branches are fully merged — deleted locally, still on GitHub. Commit/push only when the user asks; commits under the user's own git name.

## External services (env keys)

| Service | Use | Status |
|---|---|---|
| Neon Postgres | Database | live. Pooled `DATABASE_URL`; realtime LISTEN needs a direct connection (derived by dropping `-pooler`, or set `DATABASE_URL_DIRECT`) |
| Cloudinary | Document storage | keys set |
| OCR | Vault field extraction | `OCR_PROVIDER=tesseract` (free, local, eng+ben). Google Vision key returns 403 ACCESS_DENIED (key restricted / API off / no billing) — use `vision` only after fixing it in GCP |
| Google Calendar | Interview events + Meet | OAuth refresh token (`GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN`); Calendar API must be enabled; consent screen is now **in production** (since 2026-12-14), so the Calendar and Gmail tokens don't expire weekly; they stop on a password change, revoked access or 6 months unused (`invalid_grant` in the log) |
| SSLCommerz | Donations (gateway 1) | code done; **sandbox + developer sign-up offline since Dec 2026** → order returns 502 `GATEWAY_UNAVAILABLE`. Shared test store `testbox`/`qwerty` |
| ShurjoPay | Donations (gateway 2) | public sandbox merchant `sp_sandbox` / prefix `NOK`; tested end to end 2026-12-18. Return URL = `APP_URL/api/donations/shurjopay/return` |
| Email (nodemailer) | OTP + notification emails | `EMAIL_PROVIDER=gmail` (Gmail API over HTTPS, works on Render free; `GMAIL_REFRESH_TOKEN` from `npm run google:connect -- --gmail`) or `smtp` (Gmail app password; Render free blocks SMTP ports) |
| BulkSMSBD / Twilio | SMS + STATUS shortcode | dev fallback |
| Google Gemini | Assistant + statement summary/originality | dev fallback without key |
| Map | Impact map | Leaflet + OpenStreetMap tiles (no key); GeoJSON in `client/public/geo/` |

Rate limits (optional env): `RATE_LIMIT_API_MAX` (1500 / 15 min), `RATE_LIMIT_HEAVY_MAX` (20 / min for uploads + assistant), `RATE_LIMIT_ENABLED=false` to turn off. Counted per signed-in user, per IP when anonymous.

## Lab submission status (as of 2026-11-02)

- Feature boards PNGs present for all 6 features + shared shells.
- Rafi’s assignment docx: features written; **Figma/prototype link placeholders still empty**.
- Naved’s assignment docx (filled): links present → `https://www.figma.com/design/PKlGDIyM8jSBx5KEJGkbll/...` and matching `/proto/...`.
- Naved second docx is an **unfilled template** (ignore or delete before submit).
- Hemel: boards exist; check whether a filled assignment docx is required.

## Session state (2026-12-25 · audit fixes on `main`)

- **Hemel ran a code audit** (list was in `PROBLEMS.md`, since removed) and fixed most findings in `21764ae` with regression tests (`server/test/fix-audit-2ea3f83.test.js`):
  - providers no longer receive `tran_id`; anonymous donors' emails are never returned to a `tran_id`-only caller;
  - `reconcileShurjopayDonations` job confirms paid ShurjoPay orders when the donor closed the tab;
  - vault files are **private** Cloudinary uploads (`overwrite=false`), viewed through 15-minute signed links; stored size/type checked server-side;
  - `verify-otp` now needs the registration password (stops sign-up takeover);
  - no demo OCR in production; stuck `processing` documents are retried, then sent to manual review;
  - monthly reminders continue after a missed month; drafts hidden from public/student detail; stale AI summary cleared on statement edit; originality flag shown to reviewers;
  - client: only real auth failures sign out; tabs share tokens with the user id; pool `connectionTimeoutMillis`; Gemini key sent in a header.
- **Migration 024** (session grace window + `expires_at`, re-apply after withdrawal, seat trigger fix) and **025** (`knowledge_articles`).
- **Rafi:** admin-managed help articles (`/admin/knowledge`, `/api/admin/knowledge`), merged into the assistant's search; disbursement rules (no past due dates, confirmed payments can't be edited or voided).
- **Hemel UI pass:** design tokens, error boundary, page titles, hold-to-confirm and progress buttons, segmented controls, upgraded help-articles editor, branded seal on award-letter and receipt PDFs, landing hero redesign (lantern mode back on by default), CSE471 business proposal report in `documents/`.
- **Still open from the audit:** students still receive reviewer-only fields (`ai_summary`, `force_reason`, score breakdown) via `a.*` in discovery — marked "ask first"; sign-in rate limits are per IP behind `trust proxy = 1` (ask first); `client/vercel.json` still has a placeholder; `npm audit`: 4 issues (1 high: react-router, 3 moderate); main bundle ≈ 848 kB (251 kB gzipped).

## Session state (2026-12-18 · FR-M3-02 Donations completed, on `feature/module3`)

- **ShurjoPay** added next to SSLCommerz (`services/shurjopay.js`); the donor picks the gateway at checkout; `PAYMENT_PROVIDER` only pre-selects. SSLCommerz browser return route added. Gateway down → donation marked failed + 502.
- **Donor role** (migration 023): Register offers Student / Provider / Donor; `/donor` shell (My donations, My impact, Donate now). Role checks converted to **allow-lists** (a donor used to be able to read any application).
- **Monthly gifts:** no auto-debit; `monthlyDonationReminders` sends one reminder per month → `/donate/renew/:id` creates that month's donation (`renewal_of` = first gift).
- **Receipt PDF** (pdfkit) for signed-in donors, admins and guests (`tran_id`); guests are emailed a link.
- **My giving** for providers/admins (`/provider/my-giving`, `/admin/my-giving`); providers can't donate to their own programme (409 `OWN_PROGRAMME`).
- Also this week: ⋯ menu portalled above cards; account menu closes on outside click; OCR confirm fixed for zod 4 (`z.partialRecord`); notification settings apply per account only (subtitle says so).
- Gmail sending works (`EMAIL_PROVIDER=gmail`); seeded `@alokdaar.local` / `@example.com` addresses are never emailed.
- Not done: SSLCommerz end-to-end test (sandbox offline), automatic card charging, guest gifts aren't linked to a later account with the same email, Bangla in PDFs.

## Session state (2026-12-14 · FR-M3-01 Disbursements completed, on `feature/module3`)

- Rafi's FR-M3-01 is now complete: `client/src/features/disbursements/` (provider/admin Disbursements page with Scholars + Ledger tabs, scholar page, student "My scholarships" at `/student/payments`, public `/verify/award/:code`), migration `022_disbursement_edits_awards.sql` (applied to Neon).
- Payments can be **corrected** (PATCH, reason required → `edit` ledger entry) or voided; never deleted. Unpaid installments can be changed/added.
- **Award letters are issued by a DB trigger** on any change to `approved`; the PDF (pdfkit, 1 page) QR opens the website page via `PUBLIC_APP_URL` (fallback `CLIENT_URL`) — set `PUBLIC_APP_URL` on Render to the static site URL.
- "Verify ledger integrity" = chain walk **plus** `crossCheck` (payment rows vs their latest ledger entry) — catches direct DB edits to `disbursements`, which the chain alone missed.
- Test leftovers that can't be removed without rewriting the chain (ledger is append-only and a later real entry #17 sits on top): scholarship #13 (E2E test data) installment #4 with a voided test payment; Arif Hossain #29 got a 3-installment schedule, one live ৳3,800 test payment and one voided one.

## Session state (2026-12-13 · Naved)

On `feature/module3` (from main 8ea5491; `module2` deleted after PR #9):
- **Analytics (FR-M3-04 / M6.8):** `server/src/modules/analytics` + `client/src/features/analytics` (provider + admin nav "Analytics"). Filters by programme, region, date range (presets stay relative), week/month buckets in Dhaka time; KPI tiles, 3 time charts, approval-rate and fund-utilisation bars, programme + region tables; CSV + PDF export (pdfkit, English-only fonts); saved report configs (`report_configs`, owner-only, unique name). Spec: `documents/api-flows/analytics.md`.
- **Impact map:** rebuilt with Leaflet 1.9.4 + leaflet.heat on OpenStreetMap tiles (no key; CARTO tiles now need a key — don't use them). Geo files in `client/public/geo/` from `client/scripts/build-geo.mjs`. Real `funds_disbursed`; admin provider filter; district panel follows filters + provider scope (was leaking other providers' data).
- Recharts is lazy-loaded with the Analytics page (main bundle unchanged ~266 kB gzip).
- `services/ocr.js`: tesseract worker now has an `errorHandler`; before, a failed language download (offline, empty `.ocr-cache`) crashed the whole API at start-up.

## Session state (2026-12-12 · Naved)

On `module2` (fast-forwarded to `main` 93bc93e, then 397c2e9 + 908a291; PR #8 → main):
- **Discovery (Rafi's module 2):** auto `under_review` on provider open; eligible-levels filter; provider filter + dropdown.
- **Interviews (Naved's module 2):** Dhaka-time fix (slots were read as UTC → 4:30 PM booked at 10:30 PM); From + Minutes slot form with Hour/Minute/AM-PM pickers; booking uses the slot length; double-booking blocked, applicant page offers Reschedule; student page lists every upcoming interview (+ "Awaiting result" for past ones); `GET /api/applications/:id/interview` now checks provider ownership.
- **Scalability:** scheduler lease (only one API copy runs jobs), app-wide rate limits.
- **Merged from Hemel:** live notifications over WebSocket (`ws`), bottom-right toast stack, vault PDF/CGPA fixes, profile approval flow. Dependencies: zod 4, i18next 27.
- **Data to tidy (not changed by code):** interviews booked before the time fix are 6 h late — reschedule them; application #69 had two live interviews (stale #13). Past interviews still `scheduled` need Completed / No-show from the provider's Past tab.
- **Module ownership:** Rafi module 2 = `client/src/features/discovery/` + `server/src/modules/discovery/` (API built by Hemel). Naved module 2 = `client/src/features/review/` + `server/src/modules/{applications,ranking,interviews,integrations}` + `services/calendar.js`; programme management (`modules/programs`, `Programmes.jsx`) is Naved's module 1.

## Session state (2026-12-03 · frontend)

Client built per `docs/FRONTEND_PLAN.md` (uncommitted at time of writing). Key decisions:
- **Feature folders are named by feature, never by person** (team request): `features/discovery`, `donations` (Rafi), `review`, `impact` (Naved), `vault`, `helpdesk` (Hemel, placeholders). Ownership lives in each file's `OWNER:` header and next to each import in `src/app/router.jsx`.
- Features never import each other; shared code only via `client/src/common/`. Each feature registers its own i18n namespace.
- Client calls relative `/api` (Vite proxy → :4000) so the httpOnly refresh cookie works; access token kept in memory only.
- Impact map is a **real district choropleth** (replaced the Figma tile cartogram, decision 6 / FR-IM-08): `features/impact/bdDistricts.js` holds pre-projected, simplified SVG paths generated from geoBoundaries BGD ADM2 (BBS/OCHA, **CC BY 3.0 IGO — keep the attribution line under the map**). Names mapped to app spellings (Barisal→Barishal, Bogra→Bogura, Chittagong→Chattogram…).
- `npm run db:seed:demo` (server/src/db/seed-demo.js) seeds realistic data via the HTTP API; resumable/idempotent.
- API shape gotchas: discovery draft/submit responses are wrapped in `{ application }`; stored `score_breakdown` parts use `normalized` (not `raw` as review-queue.md says).

## Session state (2026-11-14 · Hemel)

**All six backend feature branches merged into `main`** (merge commits c1c67c7..d673399, in stack order: documents → notifications → donations → impact-dropout → discovery → disbursements). `main` now has migrations 001–013, 11 modules, the seed script, and all flow docs; everything below referring to feature branches is history. Backend remaining: third-party keys and client UI only — tickets + AI assistant landed 2026-11-14 (modules/tickets, modules/assistant, services/gemini.js with dev fallback, 014_tickets_ai.sql; flow doc tickets-ai.md). M6.12/15 stay in_progress until a real GEMINI_API_KEY is exercised.

## Session state (2026-11-13 · Hemel)

**Done**
- Cloned repo to this PC; reviewed Naved's merged work (auth, programs, review/decisions, ranking, interviews, waitlist).
- **M3 Document Vault backend** on `feature/documents`: migration `008_documents.sql`, `services/cloudinary.js` (presigned, no SDK) + `services/ocr.js` (Vision REST + dev fallback), `modules/documents/*`, wired in `index.js`. Flow doc: `documents/api-flows/documents.md`.
- Pipeline decision: `processing → action_required (student confirms mismatch) → pending → verified|rejected`; one active doc per (student, kind), replace supersedes.
- Smoke-tested without DB: route mount, 401/403 role guards, Zod validation, upload-sign dev fallback; pure-logic unit checks for OCR parse/compare + Cloudinary signature.

- **M6.9/M6.10 Notifications backend** on `feature/notifications`: `009_notifications_center.sql` (read_at, preferences, job_runs), `services/sms.js`, upgraded `lib/notify.js` (real recipient + preferences + dedupHours), notification center endpoints, public STATUS-shortcode webhook (`SMS_WEBHOOK_SECRET`), in-process jobs (auto-close programs — closes M4.1 leftover — deadline + re-upload reminders). Flow doc: `documents/api-flows/notifications.md`.

- **M5 Donations backend** on `feature/donations`: SSLCommerz session + validated idempotent IPN (fund increments only there), campaigns, receipts, recurring pause/resume/cancel, donor impact, provider CSV. Dev-confirm fallback without sandbox keys. `010_donations.sql`.
- **M6.1/M6.8/M6.11 backend** on `feature/impact-dropout`: `student_profiles` + /api/me/profile, per-district impact aggregates + CSV, analytics overview, dropout scoring/cases/notes/recommendations. `011_impact_dropout.sql`. Branch order: documents -> notifications -> donations -> impact-dropout.
- **M2 Discovery backend** on `feature/discovery`: eligibility engine (pure), search/detail/bookmarks, wizard with `draft` application status, records CRUD + renewal notify. Branch order now: documents -> notifications -> donations -> impact-dropout -> discovery.
- **M5.9–M5.12 Disbursements backend** on `feature/disbursements`: hash-chained ledger (advisory-locked appends, verify endpoint, live tamper demo passed), installments, void-with-reason, award letter HTML+QR (`qrcode` dep), public verify + public ledger (no PII), student confirm-receipt. Branch order: documents → notifications → donations → impact-dropout → discovery → disbursements.

**Waiting on**
- ~~Neon `DATABASE_URL`~~ — set 2026-11-13; migrations 008–012 applied, full 15-stage E2E green (see TASKS checklist). `npm run db:seed` creates demo admin/provider/student (`*@alokdaar.local`, password via SEED_PASSWORD, default in README).
- `GOOGLE_VISION_API_KEY` + `CLOUDINARY_*` for real OCR/storage (dev fallbacks in place).

## Session state (2026-11-02)

**Done**
- Read all documents (4 docx + 7 Figma PNGs); wrote six `docs/*.md`.
- Monorepo scaffolded: `npm install` at root; `npm run dev` → server :4000 + client :5173.
- `GET /api/health` verified (db down until real Neon URL set).
- Neon chosen for Postgres (user decision — realtime-friendly managed DB).
- Jira FR import ready in `docs/jira/`: 12 Stories, labels `rafi`/`naved`/`hemel`, epic name *Alokdaar Functional Requirements*.

**Blocked / waiting on user**
- Jira: need **existing project key** + three members’ **Jira usernames/emails** to rewrite CSV `Assignee` and JSON `"project": { "key": ... }`. User said project + team already exist — do not create a new Jira project.
- Neon: paste pooled `DATABASE_URL` into `server/.env`, then `npm run db:migrate`.
- SSLCommerz sandbox keys (IPN work).
- Rafi Figma/prototype links still placeholders in his assignment docx.

**How to import Jira once keys known**
- CSV: Jira → Create → Import from CSV → pick existing project → map columns (see `docs/jira/README.md`).
- JSON: `curl -X POST .../rest/api/3/issue/bulk` with API token after replacing `ALOK`.

## Gotchas

- Ledger test data can't simply be deleted: every entry stores the previous entry's hash, so removing anything but the newest entries breaks `/api/ledger/verify`. Test on a throwaway DB, or clean up before anyone else adds entries.
- `sr-only` text inside a horizontally scrolling table escapes its container unless the container is `relative` → the whole page scrolls sideways on phones.

- Two Naved docx files — use the filled `CSE471_Assignment_02_Figma_Naved.docx`, not `CSE471_Assignment 02 Figma_Naved.docx`.
- Assignment 1 assigns FRs by bracketed ID `[22201075]` etc. — don’t reassign casually.
- Do not invent new common auth screens in Figma submissions.
- IPN handler must be idempotent (webhook retries).
- `STATUS <application_id>` SMS path is in requirements — don’t drop it.
- Public verify page for award QR must not leak full student PII.
- **CI runs Node 20; local is Node 24.** Node 20's ICU puts a narrow no-break space (U+202F) before am/pm — normalise it (done in `time.js` / `format.js`). Tests also run without `server/.env`.
- **Time zones:** Render runs in UTC. Convert wall-clock times with `zonedToDate()`; show times with the formatters, not raw `toLocaleTimeString()`.
- **Student interview/application queries** must pick one interview per application (LATERAL / DISTINCT ON) — a plain join duplicates rows.
- `express-rate-limit` counters are per process; with N API copies the effective limit is N×.
- `.env` is never committed; treat `GOOGLE_REFRESH_TOKEN` and API keys like passwords.
- tesseract.js re-throws failed jobs as uncaught errors unless `createWorker` gets an `errorHandler`.
- Leaflet custom panes above the overlay pane (heat, mask) need `pointerEvents = 'none'` or they swallow hover/click on districts.
- Analytics PDFs use pdfkit standard fonts: Latin only, Bangla text would print as `?`.
- A stale dev server may hold port 4000 — restart it after pulling, or test on another `PORT`.
- **zod 4:** `z.record(z.enum(...), …)` requires every enum key; use `z.partialRecord` when only some keys are sent.
- **Run `npm install` after pulling** when `package.json` changed (a missing `nodemailer` once stopped the API from starting; the client then shows ECONNREFUSED proxy errors).
- **PowerShell + npm workspaces:** `npm run x -w server -- --flag` fails with "Unknown cli flag"; run the script with `node` directly (e.g. `node server/src/scripts/google-connect.js --gmail`).
- `notify()` writes one row per channel (in_app, email, sms) — count `channel = 'in_app'` in tests.
- **verify-otp needs the password** too (since 2026-12-25) — scripts and Postman calls must send it.
- Vault file links expire after 15 minutes; never store them — store the document id.
- Payment return URLs depend on `APP_URL` (API) and `CLIENT_URL` (website); wrong values send donors to a dead page.

## Quick links (in-repo)

- Requirements: `docs/PRD.md`
- Flows & schema: `docs/ARCHITECTURE.md`
- Do/don’t: `docs/RULES.md`
- Screens & tokens: `docs/DESIGN.md`
- Board: `docs/TASKS.md`
- Jira import: `docs/jira/README.md`
- Setup: `README.md` (root)
- API flows: `documents/api-flows/*.md` (discovery, decisions, interviews, ranking, renewals, notifications, …)
