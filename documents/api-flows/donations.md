# Online Donations — API Flows (M5.1–M5.8 · FR-DN-01..09 · FR-M3-02)

Feature owner: Rafi (22201075). API first built by Hemel (22299367); gateway choice,
ShurjoPay, donor accounts, monthly reminders, receipt PDF and "My giving" added
2026-12-18.

**Rules that never change** (RULES §2 Money):
- A programme's fund goes up **only after the gateway confirms the payment
  server-to-server**. A redirect or query string is never trusted on its own.
- Confirmation is idempotent: a replayed IPN / return URL never counts twice.
- Receipts exist only for confirmed donations. The 5% tip never goes into the fund.

```text
POST /donations/order { provider: sslcommerz | shurjopay }
  → donation row (pending) + gateway session → donor pays on the gateway page
  → SSLCommerz: IPN webhook + browser return → validator API (val_id, tran_id, amount)
  → ShurjoPay:  browser return ?order_id= → /api/verification (sp_code 1000 = paid)
      paid   → confirm (one transaction): status=confirmed · program.fund_raised += amount
               · receipt row · notifications (donor, provider)
      failed → status=failed, fund unchanged
Client "verifying" page polls GET /donations/:id/status (which also re-checks a pending
ShurjoPay order), and the 15-minute scheduler runs reconcileShurjopayDonations so a
paid order is still confirmed even if the donor closes the tab before redirecting.
```

## Gateways

| Gateway | Methods | Sandbox | Settings |
|---|---|---|---|
| **SSLCommerz** (the gateway named in the assignment) | cards, bKash, Nagad, Rocket, net banking | `sandbox.sslcommerz.com`; shared test store `testbox` / `qwerty`. **Offline since Dec 2026** (sign-up too), so untested end to end. | `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_SANDBOX` |
| **ShurjoPay** (added because the SSLCommerz sandbox was down) | cards, bKash, Nagad, Rocket, Upay, net banking | `sandbox.shurjopayment.com`; public merchant `sp_sandbox` / `pyyk97hu&6u6`, prefix `NOK`. Tested end to end. | `SHURJOPAY_USERNAME`, `SHURJOPAY_PASSWORD`, `SHURJOPAY_PREFIX`, `SHURJOPAY_SANDBOX` |

- **The donor picks the gateway** at checkout ("Payment option"). Gateways without
  credentials are shown but can't be selected. `PAYMENT_PROVIDER` only sets which one is
  pre-selected.
- **Return URLs** are built from `APP_URL` (the API's public address):
  `/api/donations/sslcommerz/return` and `/api/donations/shurjopay/return`. After
  verifying, the API redirects to `CLIENT_URL/donate/status/:id`. Don't set the old
  `SSLCOMMERZ_SUCCESS/FAIL/CANCEL_URL` values unless you need to override this.
- **Gateway unreachable** when creating an order → the donation is marked failed and the
  donor gets `502 GATEWAY_UNAVAILABLE` ("No money was taken").
- **Test card on ShurjoPay's sandbox:** 4111 1111 1111 1111, 12/2030, CVC 123, any name,
  then press SUCCESS or FAILED.

**Dev fallback:** with no gateway configured, `order` returns `{ dev: true }` and
`POST /api/donations/:id/dev-confirm` simulates a confirmed payment through the same
confirm transaction. It is refused in production and once any gateway is configured; the
checkout's "Simulate payment" button only appears in that mode.

## Who can donate

| Who | Where their own history is |
|---|---|
| Guest (no account) | No history page. Payment status page + receipt PDF, and an emailed receipt link. |
| Donor account | **My donations** `/donor/donations` (their home page) · My impact `/donor/my-impact` |
| Student | **My donations** `/student/donations` · `/student/my-impact` |
| Provider / admin | **My giving** `/provider/my-giving`, `/admin/my-giving` · `/…/my-impact`. Their **Donations** page is the list of money their programmes *received*. |

- **A provider can't donate to its own programme** → `409 OWN_PROGRAMME` (monthly
  payments too); the campaign and checkout pages disable the button and say why. Reason:
  the organisation's own money would inflate the programme's "raised" total.
- Guest donations are stored by email but are **not** attached to an account created
  later with the same email.

## Endpoints

### Public (optional sign-in)

| Endpoint | Notes |
|---|---|
| `GET /api/campaigns?closing_soon=true&page&limit` | Open programmes as campaign cards: `progress { raised, goal, pct, days_left }`, `donor_count`, plus a `general_fund` tile |
| `GET /api/campaigns/:id` | Detail incl. `provider_id` + `recent_donations` (first name + initial, e.g. "Sabrina C."; null for anonymous or guest gifts) |
| `GET /api/donations/gateways` | `{ providers: [{ id, available }], default, simulated }` for the payment picker |
| `POST /api/donations/order` | Signed-in **or guest** (guest needs `donor_name` + `donor_email` → else 400 `GUEST_DETAILS_REQUIRED`). Body: `program_id` (null = general fund), `amount` ≥ ৳10, `tip_amount`, `recurring`, `anonymous`, `provider`, and for a monthly payment `renewal_of` (+ `renew_token` for guests). **201** `{ donation_id, tran_id, provider, gateway_url \| dev: true }`. Errors: 409 `CAMPAIGN_CLOSED`, `OWN_PROGRAMME`, `GATEWAY_NOT_AVAILABLE`, `RECURRING_NOT_ACTIVE`; 502 `GATEWAY_UNAVAILABLE` |
| `POST /api/donations/ipn` | SSLCommerz webhook (form or JSON). Re-validates `val_id` with the validator API and checks `tran_id` + amount before confirming |
| `POST /api/donations/sslcommerz/return` | SSLCommerz browser return: validates, then 303 → client status page |
| `GET /api/donations/shurjopay/return?order_id=` | ShurjoPay browser return: verifies, then 302 → client status page |
| `GET /api/donations/:id/status?tran_id=` | Verifying-page poll. Owner by token, guest by `tran_id` |
| `GET /api/donations/:id/receipt[?format=pdf&tran_id=]` | Receipt JSON, or a one-page PDF with the Alokdaar seal. Owner or admin; guest with `tran_id`. An anonymous donor's email is never returned to a caller who only has `tran_id`. 409 `NOT_CONFIRMED` before confirmation |
| `GET /api/donations/:id/renewal[?t=]` | A monthly series: amount, tip, months paid, next due, due now, programme open. Owner, or guest with `t` = first gift's `tran_id` |
| `POST /api/donations/:id/dev-confirm` | Dev only (see above) |

### Signed in (any role)

| Endpoint | Notes |
|---|---|
| `GET /api/donations/mine` | History (with `renewal_of`, `months_paid`, `next_due_at`) + active/paused monthly plans |
| `POST /api/donations/:id/recurring/pause\|resume\|cancel` | First gift of a series only; cancel is final; 404 otherwise |
| `GET /api/donations/impact` | Anonymised (FR-DN-07): `total_given`, `students_supported`, `districts_reached`, `avg_cgpa_first_term → avg_cgpa_latest_term` |

### Provider / admin

`GET /api/providers/donations?program_id&from&to&format=json|csv` — donations **received**:
summary (`total_raised`, monthly vs one-time) + rows (name and email hidden when the donor
ticked anonymous). Rows carry `receipt_no`, never `tran_id`: `tran_id` doubles as a guest's
receipt and renewal token, so exposing it let a provider read anonymous donors' emails
(fixed 2026-12-25). Providers see their own programmes; admins see all, including
general-fund gifts. `format=csv` downloads `donations.csv` (FR-DN-08).

## Monthly gifts

No sandbox offers card-on-file subscriptions, so monthly giving works by reminder:

- The first gift starts a series (`recurring = true`, `renewal_of IS NULL`). Each later
  month is its own donation with `renewal_of = <first gift id>`, confirmed by the gateway
  like any other.
- The scheduler's `monthlyDonationReminders` job finds active series whose last confirmed
  payment is a month old and not yet reminded (`last_reminded_at`), and sends **one
  reminder per month**: in-app + email for account holders, email for guests. The link
  is `/donate/renew/:id` (guests: `?t=<first gift's tran_id>`).
- My donations shows a "due" banner, **Pay this month**, months paid and next due date.
  Pausing or cancelling stops reminders and blocks paying.

## Access rules (allow-lists)

Services used to say "students are blocked, everyone else is staff". Since donors exist,
they allow only the right roles: a donor gets 403 on applications, programmes,
installments, award letters, analytics and the received-donations list.

## Reliability

- A scheduler job, `reconcileShurjopayDonations`, re-verifies pending ShurjoPay orders
  every 15 minutes, so a donor who pays and closes the tab before the redirect is still
  confirmed (idempotent: running it twice adds the money once). A temporary verification
  error leaves the order pending rather than failing it.
- Monthly reminders keep coming after a missed month: the next one is due a month after
  the later of the last payment and the last reminder.

## Known limits (deliberate)

- No automatic card charging: monthly gifts are paid each month from the reminder link
  (true auto-debit needs a gateway subscription agreement).
- The PDF uses standard fonts, so Bangla names print as "?".
- SSLCommerz is untested end to end while its sandbox is offline.

## Migrations

- `010_donations.sql` — `donations`, `receipts`, `programs.fund_raised`.
- `023_donor_role_recurring.sql` — `donor` role, `donations.renewal_of`,
  `donations.last_reminded_at`, indexes.

## Testing log

- **2026-12-18, ShurjoPay sandbox:** paid → confirmed, receipt, fund +150 once; return URL
  replayed → no second increment; forged `order_id` → nothing; FAILED → failed.
- **2026-12-18, donor accounts:** 38/38 API checks (roles, one reminder per month, renewal
  copies amount/tip/programme, fund +amount only, pause blocks paying, PDFs, guest token
  rules, general fund for admin) + browser flow incl. Bangla on a phone.
- **2026-12-18, My giving:** provider → own programme 409; another provider's programme →
  201; gift listed on `/provider/my-giving`; own campaign's button disabled.
- All test rows removed afterwards.

## Happy path (dev, no gateway configured)

1. `POST /api/donations/order` (guest, `amount: 5000, tip_amount: 250`) → 201 `dev: true`
2. `GET /api/donations/:id/status?tran_id=…` → `pending`
3. `POST /api/donations/:id/dev-confirm` → `{ confirmed: true, receipt_no }`; `fund_raised` +5000 (tip excluded)
4. Repeat dev-confirm → `{ already: true }` (idempotent)
5. Signed in: `mine`, `receipt?format=pdf`, `recurring/pause` → `resume` → `cancel`
6. Provider: `GET /api/providers/donations?format=csv`
