# API Flow — Analytics Dashboard & Report Export (M6.8)

Module: `server/src/modules/analytics/` · FR-M3-04 · Owner: Naved Abrar Nibir (22201025)
Base: `/api/analytics` · Roles: `provider` (own programmes only), `admin` (all)
Screen: `client/src/features/analytics/` → `/provider/analytics`, `/admin/analytics`

## Filters (same for dashboard, export and saved reports)

| Param | Format | Default |
|---|---|---|
| `program_ids` | comma list of ids, e.g. `3,7` | all programmes in scope |
| `districts` | comma list of district names | all regions |
| `from`, `to` | `YYYY-MM-DD`, Dhaka calendar days, inclusive | last ~6 months up to today |
| `granularity` | `auto` \| `week` \| `month` | `auto`: week for ≤ 92 days, else month |

- Ranges over 3 years, reversed ranges and impossible dates → `400 VALIDATION_ERROR`.
- A provider asking for a programme they don't own → `403 FORBIDDEN` (`details.program_ids` lists them).
- Draft programmes are never counted.
- **Region** = the student's district, falling back to the programme's district, else `Unknown`.
- Buckets are Dhaka-time `date_trunc` (weeks start Monday); empty buckets are returned as zeros.

## Metric definitions

| Metric | Definition |
|---|---|
| Applications | applications with `submitted_at` in range (drafts excluded) |
| Approved / rejected | distinct applications with an `application_events` row moving **to** `approved` / `rejected` in range |
| Approval rate | approved ÷ (approved + rejected), `null` when nothing was decided |
| Disbursed | non-voided `disbursements.amount` with `paid_at` in range |
| Disbursed to date | all non-voided payouts (ignores the date range) |
| Fund utilisation | disbursed to date ÷ `programs.total_fund` |
| Budget / raised | `programs.total_fund` / `programs.fund_raised` (current totals) |

With a region filter, all applicant-side numbers (applications, decisions, payouts) count only students from those regions; budget and raised stay programme-wide.

## Endpoints

| Method & path | Purpose |
|---|---|
| `GET /options` | `{ programs: [{id,title,status}], districts: [..] }` for the filter bar |
| `GET /dashboard?…filters` | `{ filters, kpis, series[], by_program[], by_region[], generated_at }` |
| `GET /export?format=csv\|pdf&…filters` | file download (`Content-Disposition: attachment`) |
| `GET /reports` | the caller's saved reports, newest first |
| `POST /reports` `{ name, filters }` | save → `201`; same name (case-insensitive) → `409 REPORT_NAME_TAKEN` |
| `PATCH /reports/:id` `{ name?, filters? }` | rename and/or replace filters |
| `DELETE /reports/:id` | `204`; someone else's report → `404` |

`series[]` rows: `{ period, applications, approved, rejected, disbursed, payouts }`.
`by_program[]` rows add `title, provider_name, status, district, total_fund, fund_raised, disbursed_to_date, approval_rate, utilization`.

**Saved report filters** (`report_configs.filters`, migration `020_report_configs.sql`):
`{ program_ids: [], districts: [], preset: '30d'|'3m'|'6m'|'12m'|'custom', from?, to?, granularity }`.
Presets stay relative, so "last 3 months" always covers the latest 3 months when reopened; `custom` stores fixed dates.

## Exports

- **CSV**: one UTF-8 file (with BOM for Excel) in sections: header, summary, trend, by programme, by region.
  Cells that start with `= + - @` are prefixed with `'` so spreadsheets don't run them as formulas.
- **PDF** (pdfkit, A4): KPI tiles, applications and disbursement bar charts, programme and region tables, page footer with the metric definitions.
  Uses the standard PDF fonts, so text is **English only**; non-Latin characters print as `?`. Bangla PDFs would need an embedded Bengali font.

## Client

- Filters live in the URL (`?program=&district=&preset=&from=&to=&group=&report=`), so a view can be bookmarked.
- Charts: Recharts, lazy-loaded with the page (students never download it). Palette checked with the dataviz validator:
  leaf `#4A7A35` (applications/approved), info `#2F5A9E` (rejected), amber `#B7791F` (paid out). Every time chart has a "Show as table" view.
- Opening a saved report marks it "Open now"; changing a filter shows **Update with current filters**.

## Tests

- `server/test/analytics.test.js`: filter parsing, ranges and buckets, KPI maths, CSV safety, PDF render, saved-report validation.
- E2E against the dev DB (2026-12-13): scope (admin 46 vs provider 29 applications), programme/region filters, 403 for foreign programmes, CSV/PDF downloads, report CRUD with 409/404 for duplicates and other users.
