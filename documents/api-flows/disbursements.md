# Disbursements, Hash-Chained Ledger & Award Letters — API Flows (M5.9–M5.12 · FR-M3-01)

Owner: Rafi (22201075) — first backend by Hemel (22299367); completed with the UI,
edits, auto-issued award letters, the record cross-check and the PDF on 2026-12-14. Implements ARCHITECTURE §5.5 and RULES §2 Money: **append-only** ledger,
voids only with a reason, fund decremented in real time, student confirms receipt.

## The chain

Every payment, correction (`edit`) and void appends a `ledger_entries` row:
`hash = sha256(prev_hash || canonical(payload))` with the full payload stored
(`lib/ledger.js`, pure + unit-tested against tamper / splice / re-hash attacks).
Appends are serialised with a Postgres advisory lock, so the chain never forks.
`GET /api/ledger/verify` does two checks:
1. **Chain** — re-walks every entry; an edited payload, rewritten hash or removed row
   reports `chain: { ok: false, broken_at, reason }`.
2. **Records vs ledger** (`crossCheck` in `lib/ledger.js`) — every `disbursements` row
   must equal its LATEST ledger entry (amount, method, ref, paid_at, installment, void
   flag + reason). A payment changed or inserted directly in the database (bypassing the
   app) is listed in `mismatches` with the changed `fields` or `missing_from_ledger`.
   Providers get their own programmes' mismatches + `other_mismatches` (a count).

Response: `{ ok, checked_at, chain, records_checked, mismatches[], other_mismatches }`.

## Provider / admin

| Endpoint | Notes |
|---|---|
| `POST /api/applications/:id/installments` `{ months, amount?, start_date? }` or `{ custom: [{amount, due_date}] }` | Approved applications only (409 `NOT_APPROVED`); 409 `INSTALLMENTS_EXIST` on re-schedule; notifies the student |
| `GET /api/applications/:id/installments` | Scholar page: application, fund, award (+ `verify_url`), installments, **all** payments (voided/edited included), ledger trail (not for students), totals |
| `POST /api/installments/:id/disburse` `{ method: bkash\|nagad\|bank\|cash, ref, amount?, note? }` | One transaction: disbursement row → ledger entry → installment `paid` → `programs.fund_disbursed += amount` → notify student. 409 `ALREADY_PAID` (one live payment per installment), 409 `FUND_EXHAUSTED` when `total_fund` would be exceeded |
| `PATCH /api/disbursements/:id` `{ amount?, method?, ref?, note?, reason }` | **Correct a wrong payment.** Reason (5+ chars) required; updates the row AND appends an `edit` entry with the new values + reason; fund adjusted by the difference (409 `FUND_EXHAUSTED`); 400 `NO_CHANGES`; voided payments can't be edited; student notified |
| `PATCH /api/installments/:id` `{ amount?, due_date? }` | Change an **unpaid** installment (409 `INVALID_STATUS` once paid — correct the payment instead) |
| `POST /api/applications/:id/installments/add` `{ amount, due_date }` | One more installment (next seq) on an existing schedule |
| `GET /api/disbursements/scholars?program_id&q` | Approved scholars + schedule progress (paid/overdue/on hold/unconfirmed, next due, award code) and programme funds (budget, disbursed, left, still scheduled) |
| `POST /api/disbursements/:id/void` `{ reason }` | **Reason required.** Flags the row and APPENDS a `void` ledger entry — nothing is deleted; installment back to `scheduled`, fund restored, student notified |
| `GET /api/ledger?program_id&page` | Business view (providers scoped to their programmes) |
| `GET /api/ledger/verify` | Chain + records check (see above) |
| `POST /api/applications/:id/award-letter` | Issue (idempotent). Rarely needed now: **a DB trigger issues the letter the moment an application becomes approved** (any path — decision, bulk, waitlist promotion, auto-promotion) |

## Student

| Endpoint | Notes |
|---|---|
| `GET /api/me/payments` | `items` (installments), `scholarships` (+ award code, `verify_url`), `history` (every payment incl. voided with reason / corrected), `totals { received, upcoming, to_confirm }` |
| `POST /api/disbursements/:id/confirm-receipt` | "I received it" (M5.12); idempotent |
| `GET /api/applications/:id/award-letter?format=pdf` | One-page **PDF** (pdfkit) with a QR code → `verify_url`. Without `format`: JSON record + `verify_url`. Owner student / owning provider / admin |

## Public (no auth)

| Endpoint | Notes |
|---|---|
| `GET /api/verify/award/:code` | Authenticity data: valid flag, status, programme, provider, amount, payout progress (installments, paid, amount paid), **student initials only** (never full PII — ARCH §8) |
| `GET /api/ledger/public` | Recent entries: programme, district, month, amount, `hash_prefix` — no names, no refs |

## Screens (client/src/features/disbursements/)

- **Provider / admin → Disbursements** (`/provider/disbursements`, `/admin/disbursements`):
  Scholars tab (stat cards, programme fund cards, scholar table) and Ledger tab
  (ledger + **Verify ledger integrity**, naming any mismatched record).
- **Scholar page** (`…/disbursements/:applicationId`, also linked from the applicant page):
  award letter (PDF, copy/open verify link), create schedule (equal monthly or custom),
  change/add installments, record payment, correct or void a payment with a reason,
  ledger trail.
- **Student → My scholarships** (`/student/payments`): award letters, schedule,
  "I received it", full history incl. voided/corrected. Payment notifications open it.
- **Public** `/verify/award/:code` — the QR target; genuine / no longer active / not found.

## Migration & deps

`013_disbursements.sql` — `installments`, `disbursements` (one live per
installment), `ledger_entries`, `award_letters`, `programs.fund_disbursed`.
New dependency: `qrcode` (award-letter QR).
`022_disbursement_edits_awards.sql` — `ledger_entry_type` gains `edit`;
`disbursements.edited_at/edit_count`; trigger `trg_award_letter_on_approval` +
back-fill for scholars approved earlier. The QR link uses `PUBLIC_APP_URL` (the
website), falling back to `CLIENT_URL` — set it on Render to the static site URL. `programs` responses now also expose
`fund_raised` / `fund_disbursed` (COLS updated in Naved's repository).

## Verified on Neon (2026-11-14, 8-stage E2E)

approve (incl. duplicate-aid **force path**) → schedule 3 → disburse (double-pay
rejected, fund +3000 live) → verify ok → **SQL tamper demo: edited a stored amount,
verify reported `broken_at` that entry; restored, verify ok** (M7.3 audit demo) →
void (reason enforced, fund restored, chain still verifies) → re-disburse →
award letter (idempotent, QR in HTML, public verify shows initials only, bad code
invalid) → student confirm-receipt + history → public ledger PII-free.

## Verified (2026-12-14)

`server/test/ledger.test.js` (5 cross-check tests). API: schedule / change / add,
pay (fund −1000 live), paid installment locked, correction needs a reason, no-op
refused, fund adjusted, edit on the trail, other provider 403 on edit/void/view,
student history + confirm, **SQL tamper: amount changed → named; void flag flipped →
named; restored → clean**, void kept with reason, PDF (1 page) + QR → website page,
initials only, fake code invalid. Browser: the whole provider flow, phone layout,
student page in English + Bangla, public page.

## Known limits

- The PDF uses the standard PDF fonts: Bangla names print as "?" (amounts as BDT).
- Recurring donation charging and gateway-side payouts remain out of scope until
  SSLCommerz sandbox keys exist (see donations.md).
