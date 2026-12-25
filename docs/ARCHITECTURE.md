# Architecture — Alokdaar

| Field | Value |
|---|---|
| Project | Alokdaar — Education Aid Disbursement System |
| Stack | PERN (PostgreSQL, Express, React, Node) + TailwindCSS |
| Version | 1.1 |
| Date | 2026-11-02 (updated 2026-12-25 to match what was built) |

## 1. High-level diagram

```text
┌─────────────────────────────────────────────────────────────────┐
│  Clients                                                        │
│  React SPA (Render static site)  ·  Bangla/EN (react-i18next)   │
│  Public · Student · Provider · Admin · Donor shells             │
└────────────────────────────┬────────────────────────────────────┘
                             │ HTTPS + JWT (Authorization)
┌────────────────────────────▼────────────────────────────────────┐
│  API Gateway — Express (Render)                                 │
│  routes/ → controllers/ → services/ → repositories/             │
│  auth middleware · role guard · validation · rate limit         │
│  WebSocket /api/ws (live notifications) · in-process scheduler  │
└──┬──────────┬──────────┬──────────┬──────────┬──────────┬───────┘
   │          │          │          │          │          │
   ▼          ▼          ▼          ▼          ▼          ▼
PostgreSQL  Cloudinary  OCR:        Payments:  Email:     Google Calendar
(Neon)      (docs)      Tesseract   SSLCommerz Gmail API  + Meet links
                        (Vision     ShurjoPay  (nodemailer
                        optional)              SMTP alt)
   │
   ▼
SMS: BulkSMSBD / Twilio · Google Gemini (assistant + statement summary)
Leaflet + OpenStreetMap tiles + leaflet.heat (impact map) · pdfkit (PDFs)
```

## 2. Application shells (from shared Figma context)

| Shell | Audience | Nav |
|---|---|---|
| Landing & public | Anonymous / guests | Scholarships, Donate, Impact map, For providers, Help; বাংলা/EN, Sign in, Apply now |
| Student app | Students | Dashboard, Find scholarships, My applications, Document vault, Notifications, AI assistant, Ledger |
| Provider app | Providers | Programme review, weights, interviews, waitlist, disbursements, donations received, impact map |
| Admin app | Admins | Overview, Document verification, Help desk, Programs, Providers, Impact map, Analytics, Ledger, Donations, My giving |
| Donor app | Individual donors (role `donor`) | My donations, My impact, Donate now, Notifications |

Providers and admins also have **My giving** (their own donations), next to the
**Donations** page that lists money their programmes received.

Design tokens shared across shells: cream background, dark green sidebars, amber primary CTA, soft green success panels.

## 3. Backend structure (suggested)

```text
server/
  src/
    config/          # env, db pool, third-party clients
    middleware/      # authJwt, requireRole, errorHandler, upload
    modules/
      auth/          # register, login, refresh, password reset
      programs/      # program CRUD, lifecycle, eligibility rules
      applications/  # wizard, status timeline, edit/withdraw
      ranking/       # weights, score breakdown, re-rank jobs
      interviews/    # slots, calendar sync, SMS notify
      documents/     # vault, OCR pipeline, verification queue
      donations/     # campaigns, checkout, IPN webhook, receipts
      disbursements/ # installments, ledger chain, award PDF+QR
      notifications/ # in-app, email, SMS, preferences, STATUS shortcode
      tickets/       # help desk threads, AI suggest-before-ticket
      analytics/     # charts, report configs, PDF/CSV export
      impact/        # district/upazila aggregates, map tiles data
      dropout/       # risk scoring, follow-up notes
    jobs/            # node-cron: deadline close, reminders, re-rank
    routes/
  tests/
```

## 4. Core data model (entities)

```text
users (id, role: student|provider|admin|donor, name, email, phone, locale, ...)
students (user_id, institution, ...) 
providers (user_id, org_name, ...)
admins (user_id, ...)

academic_records (student_id, term, cgpa, attendance, institution, ...)
household_records (student_id, family_size, earners, monthly_income, source, ...)

programs (provider_id, title, criteria jsonb, fund, per_student, seats,
          required_docs, deadline, schedule, status: draft|open|paused|closed)
program_weights (program_id, merit, need, attendance)  -- must sum 100

applications (program_id, student_id, statement, status, score, rank, ...)
application_events (application_id, from, to, actor, at, note)

documents (student_id, kind, cloudinary_id, status, ocr_fields jsonb,
           mismatch jsonb, reject_reason, ...)

donations (donor_id|null, program_id|null, amount, tip_amount, recurring,
           renewal_of, last_reminded_at, tran_id, gateway_payload,
           status: pending|confirmed|failed, ...)
receipts (donation_id, receipt_no, ...)        -- PDF generated on request

installments (application_id, amount, due_date, status)
disbursements (installment_id, method, ref, prev_hash, hash, voided, ...)
award_letters (application_id, pdf_url, qr_payload)

interviews (application_id, slot_start, interviewer, meet_link, calendar_event_id, status)
waitlist (program_id, application_id, position)

tickets (user_id, category, status, ...)
ticket_messages (ticket_id, author, body, attachments)
notifications (user_id, channel, body, read_at, ...)
report_configs (owner, name, filters jsonb)   -- "saved reports" (analytics)
job_runs (name, last_run_at)                  -- last run per job + scheduler lease row
knowledge_articles (lang, title, tags, audience, body, published) -- admin-managed help articles
auth_sessions (refresh_token_hash, prev_refresh_token_hash, rotated_at, expires_at, revoked_at)
dropout_cases (student_id, level, notes...)
```

### 5. Critical flows

### 5.1 Eligibility check (Discovery)

```text
program.criteria  ×  student.academic + household
  → eligible | list[failed_criterion]
Cache per (student, program) invalidated on record change.
```

### 5.2 Ranking (Smart selection)

```text
score = w_m merit(cgpa) + w_n need(income_per_member, earners, family_size)
      + w_a attendance
weights per program; validate Σw = 100%; re-rank on save.
Every rank stores score_breakdown for “Why this rank?”.
Pre-approve: duplicate_aid check → conflict modal if active scholarship.
```

### 5.3 Donation + IPN (money in)

```text
POST /donations/order { provider: sslcommerz | shurjopay }   (donor picks at checkout)
  → gateway session → donor pays on the gateway page
  → SSLCommerz: IPN webhook / browser return → validator API (val_id, tran_id, amount)
    ShurjoPay:  browser return → /api/verification (sp_code 1000 = paid)
      paid   → confirmed → increment program.fund_raised (or general fund) → receipt
      failed → failed;  anything else stays pending
Monthly: no auto-debit; a scheduler job sends one "pay this month" reminder per month,
         each month is its own donation (renewal_of = first gift). Pause/cancel in My donations.
A provider can't donate to its own programme (409 OWN_PROGRAMME).
```

**Rule:** never increase the fund before the gateway confirms server-to-server.
Details: `documents/api-flows/donations.md`.

### 5.4 Document OCR

```text
upload (signed Cloudinary, type=private, overwrite=false) → server checks stored size/type → status=processing
  → OCR extract fields: Tesseract (eng+ben, free, default) | Google Vision (OCR_PROVIDER=vision) | dev
  → compare to student profile (users + latest_academic + latest_household)
      clean    → pending (admin queue)
      mismatch → action_required (student confirms per field, H1-4) → pending
  → admin: verified | rejected(reason) → notify student
Re-upload/replace supersedes the old row (history kept); one active doc per (student, kind).
Viewing = 15-minute signed link after an ownership/role check. In production, no OCR
configured → manual review (never demo values). Stuck in processing → retried, then manual.
Implemented: 008_documents.sql + modules/documents — see documents/api-flows/documents.md.
```

### 5.5 Disbursement ledger (tamper-evident)

```text
record payment → hash = H(prev_hash || row_payload)
void/edit only with reason; keeps trace of previous record
“Verify ledger integrity” walks chain; broken link = alert
PDF award letter + QR → public authenticity page
Each disbursement decrements program remaining fund real-time;
student confirms receipt.
```

### 5.6 Interview scheduling

```text
pick slot → create interview
  → Google Calendar event + Meet link (Asia/Dhaka time; one live interview per application)
  → notify student (in-app, email, SMS when configured)
  → toast + weekly summary
Auto-promote next waitlist on approved-student withdrawal.
```

### 5.7 Notifications

Channels: in-app (live over WebSocket) | email (Gmail API via nodemailer, or SMTP) | SMS (BulkSMSBD/Twilio).  
Each user switches channels on or off for **their own account** only.  
Events: status change, doc verification, deadlines, disbursements, donations.  
Scheduled jobs (every 15 min, one server copy via a lease row): auto-close programmes,
deadline reminders, re-upload reminders, monthly donation reminders, ShurjoPay
reconciliation (confirms paid orders whose donor closed the tab), and a sweep that retries
or hands to manual review any document stuck in OCR.  
Shortcode: `STATUS <application_id>` → SMS reply with current status.

### 5.8 AI surfaces

- **Assistant:** Gemini + live program retrieval → answer before ticket creation.
- **Reviewer:** summarize personal statement ≤3 lines; originality flag.
- **Dropout risk:** CGPA/attendance trend + household income → low/medium/high; provider/admin follow-up notes; recommend open programs to student.

## 6. Impact map data

- Aggregates: funds disbursed, students supported, districts reached, unfunded eligible — by district and upazila, filterable by program, provider, time range.
- **Built with Leaflet 1.9** (the assignment allows Google Maps or Leaflet; Leaflet needs no
  key or billing): OpenStreetMap tiles, district + upazila GeoJSON from geoBoundaries
  (CC BY 3.0 IGO, in `client/public/geo/`), a choropleth and a `leaflet.heat` heatmap
  layer, click a district to drill into its upazilas.
- Figures use real disbursed money from the ledger. Filters: programme, provider (admin),
  time range. Providers only ever see their own programmes.
- Details: `documents/api-flows/impact-dropout.md`.

## 7. Localization

- `react-i18next`; default toggleবাংলা | EN on landing and key app screens.
- Money: `৳` with en-BD formatting; dates locale-aware.

## 8. Security & compliance notes

- JWT access + refresh in an httpOnly cookie; refresh rotation with reuse detection and a
  15 s grace window for parallel tabs; email verification bound to the registration's password.
- Role guards are **allow-lists** (student / provider / admin / donor), never "not a student".
- Payments: confirm only after server-to-server verification; idempotent on `tran_id`.
- Rate limits on all `/api` routes, tighter on uploads and the AI assistant.
- Files: private Cloudinary uploads, short-lived signed links only.
- PII: donor impact views anonymized; anonymous donors' emails never reach providers;
  ledger public page shows confirmation only, not full PII.
- Secrets only in env (Render); never committed.

## 9. Deployment

| Piece | Target |
|---|---|
| Frontend | Render static site (`client/dist`, rewrites `/api/*` → API, `/*` → `index.html`). `client/vercel.json` kept as an alternative. |
| API | Render web service (`NODE_ENV=production` required) |
| DB | Neon PostgreSQL (pooled URL; direct URL derived for LISTEN) |
| Cron | In-process scheduler with a lease row (`job_runs`) |
| Media | Cloudinary |

Environment groups (names only, see `server/.env.example`): `DATABASE_URL`, `JWT_*`,
`CLIENT_URL`, `APP_URL`, `PUBLIC_APP_URL`, `CLOUDINARY_*`, `OCR_PROVIDER`,
`PAYMENT_PROVIDER`, `SSLCOMMERZ_*`, `SHURJOPAY_*`, `EMAIL_PROVIDER`, `GMAIL_REFRESH_TOKEN`,
`EMAIL_FROM`, `GOOGLE_CLIENT_ID/SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ID`,
`SMS_*`, `GEMINI_*`, `RATE_LIMIT_*`.
