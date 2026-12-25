# Tasks — Alokdaar

Status legend: `todo` · `in_progress` · `review` · `done` · `blocked`

Owners: **Rafi** = 22201075 · **Naved** = 22201025 · **Hemel** = 22299367

---

## M0 — Lab submission (CSE471 Figma)

| ID | Task | Owner | Status |
|---|---|---|---|
| M0.1 | Feature 01 boards: Discovery & Application (desktop + mobile) | Rafi | done |
| M0.2 | Feature 02 boards: Online Donations (desktop + mobile) | Rafi | done |
| M0.3 | Feature 03 boards: Review & Smart Selection (desktop + mobile) | Naved | done |
| M0.4 | Feature 04 boards: Regional Impact Map (desktop + mobile) | Naved | done |
| M0.5 | Feature 05 boards: Document Vault & OCR (desktop + mobile) | Hemel | done |
| M0.6 | Feature 06 boards: AI Assistant & Help Desk (desktop + mobile) | Hemel | done |
| M0.7 | Shared context: public / admin / student shells | All | done |
| M0.8 | Paste Figma file + prototype links into each assignment doc | Rafi, Naved | review |
| M0.9 | Submit assignment docs (Rafi + Naved filled; Hemel to fill if required) | All | todo |

---

## M1 — Foundation

| ID | Task | Owner | Status |
|---|---|---|---|
| M1.1 | Monorepo layout: `client/` (React+Vite+Tailwind), `server/` (Express), `docs/` | Rafi | done |
| M1.2 | Postgres schema v1 + migrations (users, programs, applications, documents, donations, ledger, tickets, …) | Rafi | done |
| M1.3 | JWT auth: register/login/refresh, role middleware (student/provider/admin) | Rafi | done |
| M1.4 | Design tokens in Tailwind matching DESIGN.md palette | Rafi | review |
| M1.5 | App shells: landing, student, provider, admin, donor routing + sidebar nav | Rafi | review — donor shell added 2026-12-18 |
| M1.6 | react-i18next setup (bn/en) + locale files | Naved | review |
| M1.7 | Error envelope, validation helper, global error boundary | Naved | review |
| M1.8 | CI: lint + test on PR; GitHub branch protection | Hemel | review |

---

## M2 — Students: discovery & applications (FR-DA / FR-M2-01 / FR-M1-03)

| ID | Task | FR | Owner | Status |
|---|---|---|---|---|
| M2.1 | Program search/filter API + UI (provider, district, amount, level, deadline) | FR-DA-01 | Rafi (API: Hemel) | review |
| M2.2 | Eligibility engine + per-card badge (exact fail reason) | FR-DA-02 | Rafi (engine: Hemel) | review |
| M2.3 | Bookmarks API + Bookmarked screen | FR-DA-03 | Rafi (API: Hemel) | review |
| M2.4 | Programme detail page | FR-DA-05 | Rafi | review |
| M2.5 | 4-step wizard (details → docs → statement → review) + confirm + success | FR-DA-04 | Rafi (API: Hemel) | review |
| M2.6 | Edit/withdraw + deadline lock + withdraw dialog | FR-DA-05 | Rafi (API: Hemel) | review |
| M2.7 | My Applications list + detail timeline + interview block | FR-DA-06 | Rafi (API: Hemel) | review |
| M2.8 | Loading / empty / error states for discovery | FR-DA-07 | Rafi | review |
| M2.9 | Academic & household records CRUD + history | FR-M1-03 | Rafi (API: Hemel) | review |
| M2.10 | Renewal: semester upload → CGPA hold + provider notify | FR-M1-03 | Rafi (API: Hemel) | done — record edit/delete + history, renewal threshold, auto installment hold + payout guard, provider-only Renewals page (`documents/api-flows/renewals.md`) |
| M2.11 | Mobile responsive pass for all student screens | — | Rafi | review |


**M2 notes (2026-11-13)** — backend APIs on `feature/discovery` (stacked on `feature/impact-dropout`): `012_discovery.sql` (`draft` status, nullable submitted_at, one live application per programme+student, `bookmarks`), `modules/discovery` (search with per-card eligibility + exact fail reasons, detail checklist, bookmarks, wizard draft→autosave→submit with server-side re-checks incl. vault docs, My Applications + timeline), `modules/records` (/api/me/records, /api/me/academic upsert with renewal provider notify, /api/me/household). Provider queue + ranking now exclude drafts; withdraw rejects drafts. Flow doc `documents/api-flows/discovery.md`. Remaining: all UI (Rafi), eligibility caching (ARCH §5.1 — computed live for now), M2.4/M2.8/M2.11 are UI-only.

---

## M3 — Documents & OCR (FR-DV / FR-M1-01)

| ID | Task | FR | Owner | Status |
|---|---|---|---|---|
| M3.1 | Cloudinary upload API (replace/delete) | FR-DV-01 | Hemel | done |
| M3.2 | Google Vision extract + mismatch compare job | FR-DV-02 | Hemel | in_progress |
| M3.3 | Status pipeline pending/verified/rejected + re-upload | FR-DV-03 | Hemel | done |
| M3.4 | Vault UI: list, upload, processing, check-what-we-read, error states | FR-DV-04 | Hemel | done |
| M3.5 | Admin verification queue + document detail actions | FR-DV-05 | Hemel | done |
| M3.6 | Mobile vault screens | FR-DV-06 | Hemel | review |

**M3 notes (2026-11-13)**
- **Backend APIs complete** for M3.1–M3.3 and M3.5 (queue + verify/reject) on `feature/documents` — see `documents/api-flows/documents.md`. Migration `008_documents.sql` (documents + document_events, one active doc per student×kind).
- Pipeline refinement vs ARCHITECTURE §5.4: OCR mismatch → `action_required` (student confirms, Figma H1-4) → `pending` (admin queue) → `verified | rejected`.
- Dev fallbacks: no Cloudinary keys → direct `file_url` register (dev only); no `GOOGLE_VISION_API_KEY` → deterministic OCR from the student's profile (file name containing `mismatch` forces one mismatch for demos).
- Remaining: real Vision call verification once `GOOGLE_VISION_API_KEY` exists (M3.2); admin UI + vault UI (M3.4–M3.6); DB smoke test pending shared Neon `DATABASE_URL` on this machine.

---

## M4 — Provider selection (FR-RS / FR-M1-02)

| ID | Task | FR | Owner | Status |
|---|---|---|---|---|
| M4.1 | Program management CRUD + lifecycle (draft/open/paused/closed + auto-close job) | FR-M1-02 | Naved | review |
| M4.2 | Review queue API + UI (rank, breakdown bar, filters, bulk actions) | FR-RS-01 | Naved | review |
| M4.3 | Ranking weights editor (Σ=100 validation, top-5 preview, re-rank) | FR-RS-02 | Naved | review |
| M4.4 | Applicant detail + score explanation + AI summary hook | FR-RS-03 | Naved | review |
| M4.5 | Duplicate-aid detection + conflict modal | FR-RS-04 | Naved | review |
| M4.6 | Approve / Reject / Waitlist decision modals | FR-RS-05 | Naved | review |
| M4.7 | Interview scheduling + Google Calendar/Meet + SMS | FR-RS-06 | Naved | review |
| M4.8 | Interviews list (Join / Reschedule) | FR-RS-07 | Naved | review |
| M4.9 | Waitlist + auto-promotion on withdrawal | FR-RS-08 | Naved | done |
| M4.10 | Student interview view (countdown, Join Meet) | FR-RS-09 | Naved | review |

**M4 notes (2026-11-13)**
- **Backend APIs complete & smoke-tested** for M4.1–M4.10 — see `documents/api-flows/` (`programs.md`, `ranking.md`, `review-queue.md`, `decisions.md`, `interviews.md`).
- Remaining: auto-close job (M4.1); client UI screens for queue/weights/modals/interviews (M4.2–M4.10); real Google Calendar/Meet + SMS gateway (M4.7, needs credentials); AI summary hook (M4.4, needs Gemini key — pairs with M6.12).
- M4.9 fully done (list/reorder/promote/withdraw auto-promote, notifications).

---

## M5 — Donations & disbursement (FR-DN / FR-M3-01 / FR-M3-02)

| ID | Task | FR | Owner | Status |
|---|---|---|---|---|
| M5.1 | Campaigns list + detail APIs/UI (progress, general fund) | FR-DN-01/02 | Rafi (API: Hemel) | review |
| M5.2 | Checkout + SSLCommerz session (one-time/monthly) | FR-DN-03 | Rafi (API: Hemel) | done — SSLCommerz or ShurjoPay picker; ShurjoPay sandbox tested end to end (2026-12-18) |
| M5.3 | IPN webhook: verify, idempotent confirm, fund increment | FR-DN-09 | Rafi (API: Hemel) | review — ShurjoPay verify tested on its sandbox; SSLCommerz IPN untested while its sandbox is offline |
| M5.4 | Redirect/verifying/success/pending/failed screens | FR-DN-04 | Rafi | review |
| M5.5 | Receipt generation (print + PDF) | FR-DN-05 | Rafi (JSON: Hemel) | done — real PDF (server), guests via tran_id + emailed link |
| M5.6 | My donations + recurring pause/change/cancel | FR-DN-06 | Rafi (API: Hemel) | done — donor accounts, monthly reminders + "pay this month" (migration 023) |
| M5.7 | My impact anonymized CGPA view | FR-DN-07 | Rafi (API: Hemel) | review |
| M5.8 | Provider donations received + CSV | FR-DN-08 | Rafi (API: Hemel) | review — admin list now includes general-fund gifts |
| M5.13 | Donor accounts (role `donor`) + role allow-lists on staff/student endpoints | FR-M3-02 | Rafi | done (2026-12-18) |
| M5.14 | "My giving" for providers/admins; block donating to your own programme (409 `OWN_PROGRAMME`) | FR-M3-02 | Rafi | done (2026-12-18) |

**M5.1–M5.8 notes (2026-11-13)** — backend APIs on `feature/donations` (branched off `feature/notifications`; merge in order): `010_donations.sql` (donations, receipts, `programs.fund_raised`), `services/sslcommerz.js` (session + validator with timeouts), `modules/donations/*` (campaigns, guest/signed-in checkout, idempotent IPN with server-side validation, dev-confirm fallback, status poll, mine + recurring pause/resume/cancel, receipt JSON, donor impact, provider received + CSV). Flow doc `documents/api-flows/donations.md`. Remaining: all UI screens (Rafi), SSLCommerz sandbox keys → real IPN test (M5.3 stays "review" until then), receipt PDF (M5.5/M5.11), recurring re-charge job (needs gateway agreement).
**Update 2026-12-18:** UI screens, receipt PDF, ShurjoPay, donor accounts, monthly reminders and My giving are done (see `documents/api-flows/donations.md`). Still open: SSLCommerz end-to-end test once its sandbox returns; automatic card charging (needs a gateway agreement).
| M5.9 | Installment schedule + disbursement record (method, ref) | FR-M3-01 | Rafi (API: Hemel) | done — UI + edit with reason (2026-12-14) |
| M5.10 | Hash-chained ledger + integrity verify | FR-M3-01 | Rafi (API: Hemel) | done — verify also cross-checks payment rows |
| M5.11 | PDF award letter + QR → public verify page | FR-M3-01 | Rafi (API: Hemel) | done — auto-issued on approval, real PDF, /verify/award page |
| M5.12 | Student confirm receipt + payment history | FR-M3-01 | Rafi (API: Hemel) | done — My scholarships page |

\* blocked on sandbox credentials


**M5.9–M5.12 notes (2026-11-14)** — backend on `feature/disbursements` (stacked on `feature/discovery`): `013_disbursements.sql` (installments, disbursements with one live payment per installment, append-only `ledger_entries`, `award_letters`, `programs.fund_disbursed`), `lib/ledger.js` (sha256 chain, unit-tested vs tamper/splice/re-hash), `modules/disbursements` (schedule, disburse under an advisory lock, void-with-reason, ledger views + verify, public PII-free ledger, award letter HTML+QR via new `qrcode` dep, public /verify/award/:code with initials only, student confirm-receipt + /api/me/payments). 8-stage E2E green on Neon incl. a live SQL-tamper detection (M7.3 ledger demo done; OCR mismatch demo covered by the 15-stage run). Remaining: UI (Rafi), server-side PDF if required (browser print of the HTML letter works for the demo).

---

## M6 — Impact, analytics, support (FR-IM / FR-M3-03/04/05/06 / FR-M2-03)

| ID | Task | FR | Owner | Status |
|---|---|---|---|---|
| M6.1 | Aggregate API: district/upazila funds, students, unfunded | FR-IM-01 | Naved (API: Hemel) | review |
| M6.2 | Tile map UI + filters + top districts + create-campaign CTA | FR-IM-01 | Naved | review |
| M6.3 | Bangla map + locale switch | FR-IM-02 | Naved | review |
| M6.4 | District panel + upazila drill-down + CSV | FR-IM-03/04 | Naved | review |
| M6.5 | Mobile map + public landing section | FR-IM-05/06 | Naved | review |
| M6.6 | Map loading/empty/error states | FR-IM-07 | Naved | review |
| M6.7 | Heatmap layer option (Google Maps or Leaflet) | FR-IM-08 | Naved | review (Leaflet + leaflet.heat, 2026-12-13) |
| M6.8 | Analytics dashboard + report configs + PDF/CSV export | FR-M3-04 | Naved (overview API + CSV: Hemel) | review |
| M6.9 | Notification center (in-app/email/SMS) + preferences + STATUS shortcode | FR-M2-03 | Hemel | done |
| M6.10 | Deadline reminder cron | FR-M2-03 | Hemel | done |
| M6.11 | Dropout risk scoring + follow-up notes + program suggestions | FR-M3-05 | Hemel | done |
| M6.12 | Gemini assistant (live data) + suggest-before-ticket | FR-AI-01 | Hemel | in_progress |
| M6.13 | Tickets: create, thread, My tickets | FR-AI-02/03 | Hemel | done |
| M6.14 | Admin help desk queue + resolve/close | FR-AI-03 | Hemel | done |
| M6.15 | AI reviewer: 3-line summary + originality flag | FR-AI-04 | Hemel | in_progress |
| M6.16 | Mobile assistant/tickets screens | FR-AI-05 | Hemel | review |
| M6.17 | Admin-managed help articles (create/edit/delete, test a question) | FR-AI-01 | Rafi (editor upgrade: Hemel) | done (2026-12-19, migration 025) |

---

## M7 — Hardening & demo

| ID | Task | Owner | Status |
|---|---|---|---|
| M7.1 | Seed script: demo programs, applications, donations, districts | All | in_progress |
| M7.2 | E2E happy paths: apply → review → approve; donate → IPN → receipt | All | todo |
| M7.3 | Ledger integrity audit demo + OCR mismatch demo | Rafi, Hemel | review |
| M7.4 | Performance pass (indexes on filters, map aggregates) | Naved | todo |
| M7.5 | Security pass (roles, webhook sig, PII in logs) | All | review — code audit fixed 2026-12-25 (Hemel, `21764ae`); open: reviewer-only fields sent to students, per-IP sign-in limits behind the proxy, `npm audit` (react-router high) |
| M7.6 | Deploy on Render (API web service + static site); production env vars | Rafi | in_progress — services exist; add OCR/email/ShurjoPay/PUBLIC_APP_URL settings (README "Deploy") |
| M7.7 | Final screenshots vs Figma parity check | All | todo |

---

**M6.1/M6.8/M6.11 notes (2026-11-13)** — backend APIs on `feature/impact-dropout` (stacked on `feature/donations`): `011_impact_dropout.sql` (`student_profiles`, `dropout_cases`, `dropout_notes`), `modules/profiles` (GET/PUT /api/me/profile — also unblocks M2.9), `modules/impact` (public headline, per-district summary + CSV, district/upazila drill-down, analytics overview), `modules/dropout` (pure scoring, recompute, cases, notes, status, programme recommendations + notify). Flow doc `documents/api-flows/impact-dropout.md`. Remaining: map/analytics UI (Naved), report configs + PDF (M6.8), funds_disbursed once the M5.9 ledger exists, Bangla map strings (client).

**Hemel frontend (2026-12-05, branch `feature/vault-helpdesk-ui`)** — every placeholder from `docs/HANDOFF_VAULT_HELPDESK.md` replaced and browser-tested against the shared Neon DB:
- `features/vault/` — My vault (H1-1), upload dialog with client checks + OCR "reading" state + replace-on-409 (H1-2/3/5), check-what-we-read with per-field choice (H1-4), preview / delete / history / rejected + re-upload (H1-6/7), admin queue (H1-8) and review with verify / reject-with-reason chips (H1-9).
- `features/notifications/` (moved out of helpdesk, handoff §3) — centre with unread filter, mark read / all, deep links; email/SMS preferences; STATUS-shortcode hint.
- `features/helpdesk/` — assistant chat with programme cards + "Not the answer? Create a ticket" carrying the transcript (H2-1/2), My tickets (H2-3), shared thread with rating / reopen (H2-4), admin inbox (H2-5) and thread with internal notes, assign-to-me, status (H2-6). Server: intent-aware bilingual fallback answers (stipend dates from real installments, document status, application status, ranking explained) when no Gemini key.
- `features/dropout/` — provider + admin risk list with re-score, factors, case detail with trend, household, follow-up notes, status, send-recommendations. Sidebar links added for provider + admin (`common/layouts/AppShell.jsx`, `nav.dropoutRisk`).
- FR-AI-04: applicant detail now returns `ai_summary` as newline text (Naved's panel) + `ai_originality` { flagged, confidence, note, advisory } — **Naved: render the flag from `application.ai_originality`**. Summaries are pre-generated on submit.
- Remaining: M6.12/M6.15 stay in_progress until a real `GEMINI_API_KEY` is exercised; M3.6/M6.16 mobile are built responsive (tables → cards) but not yet checked on a 390 px device; Cloudinary keys for real file previews.

## Deferred DB smoke tests — RUN 2026-11-13 ✅ (Neon URL now in server/.env; migrations 008–012 applied; 15-stage E2E all green)

- [x] Migrations 008–012 apply cleanly on the shared Neon DB
- [x] Documents happy path, steps 1–8 of `documents/api-flows/documents.md` (upload → dev-OCR mismatch → confirm → admin queue → verify; re-upload with `replace: true`)
- [x] `DOCUMENT_EXISTS` 409 on duplicate kind without `replace`
- [x] Notifications: list + unread badge, `:id/read`, `read-all`, preferences round-trip (`notifications.md` happy path)
- [x] `notify()` respects `sms_enabled=false` / `email_enabled=false` (rows logged `skipped`)
- [x] STATUS shortcode with a seeded application + matching phone; foreign phone gets the no-enumeration reply
- [x] Tickets/AI happy path (documents/api-flows/tickets-ai.md): chat → escalate with transcript → inbox/assign → internal note hidden → resolve → rate → reopen → reviewer summary cached + role-guarded
- [x] Disbursements happy path (documents/api-flows/disbursements.md): approve (duplicate-aid force) → schedule → disburse → ledger verify → SQL tamper detected + restored → void → award letter QR → public verify → confirm receipt
- [x] Jobs tick against real rows (auto-closed 1 stale past-deadline programme): auto-close past-deadline programme, 48h provider reminder, 24h re-upload nudge (dedup on second tick)
- [x] Discovery happy path (documents/api-flows/discovery.md): records + profile → search eligibility badge → bookmark → draft → autosave → submit blocked on missing docs → vault upload → submit → provider queue shows it (and never shows drafts)
- [x] Impact/dropout happy path (documents/api-flows/impact-dropout.md): profile PUT → recompute → high case → notes/recommend/status → impact summary + CSV → public headline
- [x] Donations happy path (double-confirm correctly rejected; fund incremented exactly once, tip excluded) (documents/api-flows/donations.md): order (guest + signed-in) → dev-confirm → fund_raised increment, tip excluded → receipt → idempotent re-confirm → recurring pause/resume/cancel → provider CSV

**M6.9/M6.10 notes (2026-11-13)** — backend complete on `feature/notifications`: migration `009_notifications_center.sql`, `services/sms.js` (BulkSMSBD/Twilio, dev fallback), `lib/notify.js` upgraded (real recipient, preferences, timeouts, `dedupHours`), `modules/notifications/*`, `jobs/scheduler.js` (also closes M4.1's auto-close job). Flow doc: `documents/api-flows/notifications.md`. Remaining for M6.9: client UI (center + prefs screens), real gateway keys.

**M6.1–M6.7 notes (2026-12-13)** — impact map rebuilt on Leaflet + heatmap (was an SVG choropleth; M6.7 had been marked review without a heatmap). Map now shows real `funds_disbursed`, has an admin provider filter, and the district panel follows the filters and is scoped to the provider (it used to return every provider's data).

**M6.8 notes (2026-12-13)** — built on `feature/module3`: `modules/analytics` (dashboard, CSV/PDF export via pdfkit, saved report configs in `020_report_configs.sql`) and `features/analytics` (Recharts, lazy-loaded; provider + admin nav). Flow doc `documents/api-flows/analytics.md`. PDF is English-only (standard fonts).

**Frontend notes (2026-12-03)** — client built per `docs/FRONTEND_PLAN.md`: shared foundation in `client/src/common/` (tokens, API client with token refresh, auth, bn/en i18n, UI kit, public + app shells, landing, dashboards) and feature folders `features/discovery` + `features/donations` (Rafi) and `features/review` + `features/impact` (Naved), each file headed with its owner. Status `review` = built and click-tested against the Neon demo data (`npm run db:seed:demo`), awaiting the owner's review + commit under their own name. Not built: Hemel's screens (`features/vault`, `features/helpdesk` are placeholders), analytics dashboard UI (M6.8), disbursement/ledger UI (M5.9–M5.12).

**Hardening notes (2026-12-04)** — shared error handler maps bad ids (Postgres 22P02/22003) to 400 `INVALID_INPUT` and never leaks DB codes on 500s (M1.7 partial: no client error boundary yet); `npm test` = 15 Node-runner unit tests for eligibility, Σ=100 weights, scoring, ledger tamper detection, dropout scoring, error mapping; GitHub Actions CI runs tests + client build (M1.8). Deploy prep for M7.6: `client/vercel.json` (SPA fallback + `/api` rewrite to Render — fill in the host) and a boot guard refusing to start on Render without NODE_ENV=production. Closed 6 leftover test programmes (E2E / Test / A3 demo) in the shared DB so they no longer show on public pages.

## Dependency notes

- M2.5 needs M3.1 (vault) for document attach — mock vault list until M3 lands.
- M4.6 duplicate-aid needs active scholarship data from M5.9/M2 approvals.
- M5.3 IPN needs SSLCommerz sandbox keys (M7 deploy env).
- M6.12 Gemini needs API key + program search tool schema.
