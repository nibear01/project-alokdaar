# Online Donations — API Flows (M5.1–M5.8 · FR-DN-01..09)

Owner: Hemel (22299367), feature originally scoped to Rafi — coordinate before UI work.
Implements ARCHITECTURE §5.3. **Fund increments only after the IPN is validated
server-to-server** (RULES §2 Money); receipts exist only for confirmed donations;
IPN processing is idempotent on `tran_id`/`val_id`.

```text
POST /donations/order → pending + SSLCommerz session → gateway redirect
  → IPN webhook → validator API check (status, tran_id, amount)
      VALID → confirm (tx): status=confirmed · program.fund_raised += amount · receipt row · notify donor
      FAILED/CANCELLED → failed
Client "verifying" screen polls GET /donations/:id/status.
```

**Dev fallback** (no `SSLCOMMERZ_STORE_ID/PASSWORD`): `order` returns `{ dev: true }`
and `POST /api/donations/:id/dev-confirm` simulates a validated IPN through the
same confirm transaction. Blocked in production or once the gateway is configured.

## Public

| Endpoint | Notes |
|---|---|
| `GET /api/campaigns?closing_soon=true&page&limit` | Open programmes as campaign cards: `progress { raised, goal, pct, days_left }`, `donor_count`, + `general_fund` tile |
| `GET /api/campaigns/:id` | Detail + `recent_donations` (anonymised: "Sabrina C." or null for anonymous/guest) |
| `POST /api/donations/order` | Signed-in **or guest** (then `donor_name` + `donor_email` required → 400 `GUEST_DETAILS_REQUIRED`). Body: `program_id` (null = general fund), `amount` ≥ ৳10, `tip_amount`, `recurring`, `anonymous`. **201** `{ donation_id, tran_id, gateway_url | dev: true }` · 409 `CAMPAIGN_CLOSED` |
| `POST /api/donations/ipn` | Gateway webhook (form-encoded or JSON — `express.urlencoded` added). Never trusts the body: re-validates `val_id` against the validator API and checks `tran_id` + amount before confirming |
| `GET /api/donations/:id/status?tran_id=…` | Poll for the verifying screen; owner by token or guest by `tran_id` |

## Donor (any authenticated role)

| Endpoint | Notes |
|---|---|
| `GET /api/donations/mine` | History + active/paused `recurring` list |
| `POST /api/donations/:id/recurring/pause\|resume\|cancel` | Cancel is terminal; 404 when not an active recurring gift of yours |
| `GET /api/donations/:id/receipt` | Printable receipt JSON (no., donor, program, type, amounts, `tran_id`); 409 `NOT_CONFIRMED` before IPN |
| `GET /api/donations/impact` | Anonymised (FR-DN-07): `total_given`, `students_supported` (approved apps in funded programmes), `districts_reached`, `avg_cgpa_first_term → avg_cgpa_latest_term` |

## Provider / admin

`GET /api/providers/donations?program_id&from&to&format=json|csv` — summary
(`total_raised`, recurring vs one-time split) + rows (donor hidden when anonymous);
`format=csv` streams `donations.csv` (FR-DN-08).

## Second gateway: ShurjoPay (added 2026-12-18)

The SSLCommerz sandbox (and its developer sign-up site) was offline, so ShurjoPay was
added **next to** SSLCommerz behind the same order → verify → confirm flow. SSLCommerz
code is unchanged and works again as soon as its sandbox is back.

- `PAYMENT_PROVIDER=sslcommerz | shurjopay` picks the gateway for new orders. Unset →
  whichever has credentials (SSLCommerz first). Chosen gateway without credentials →
  dev mode (`dev-confirm`), never a silent switch to the other one.
- `services/shurjopay.js`: `get_token` (cached ~15 min) → `secret-pay` (our `tran_id`
  is sent as `order_id`; ShurjoPay's `sp_order_id` is stored in `gateway_payload`) →
  donor pays on ShurjoPay → browser returns to
  `GET /api/donations/shurjopay/return?order_id=<sp_order_id>`.
- **Confirmation is server-to-server only:** the return route calls ShurjoPay's
  `/api/verification`; `sp_code 1000` = paid (amount + currency must match) →
  `confirmDonation` (fund +amount once, receipt, notifications). 1001/1002 → failed.
  Anything else stays pending. The query string itself is never trusted.
- The verifying screen's status poll also asks ShurjoPay for pending orders, so a donor
  who closes the tab before the redirect still gets confirmed.
- Sandbox: `https://sandbox.shurjopayment.com` with ShurjoPay's published shared test
  merchant (`SHURJOPAY_USERNAME=sp_sandbox`, prefix `NOK`). The checkout page has test
  SUCCESS / FAILED buttons after a test card is entered.
- Verified 2026-12-18 against the real sandbox: paid order → confirmed, receipt issued,
  fund +150 once; return URL replayed twice → no second increment; forged `order_id` →
  nothing changed; FAILED → donation failed, fund unchanged. Test rows removed afterwards.
- Gateway unreachable when creating an order (either gateway) → the order is marked
  failed and the donor gets `502 GATEWAY_UNAVAILABLE` ("No money was taken").

## Donor accounts, monthly gifts and receipt PDF (added 2026-12-18, migration 023)

- **Donor role.** `user_role` gains `donor`; Register offers Student / Provider / Donor.
  Donors land on `/donor/donations` (My donations, My impact, Donate now, Notifications,
  Profile). Students who give keep using `/student/donations`.
- **Access is now allow-list based.** Several services used to say "students are blocked,
  everyone else is staff". They now allow only the right roles, so a donor gets 403 on
  applications, programmes, installments, award letters, analytics, the donor list, etc.
  (verified: 9 endpoints → 403).
- **Monthly gifts.** The sandboxes have no card-on-file subscription, so the first gift
  starts a series (`recurring = true`, `renewal_of IS NULL`) and each later month is its
  own donation with `renewal_of = <first gift id>`. The scheduler's
  `monthlyDonationReminders` job finds active series whose last confirmed payment is a
  month old and not yet reminded (`last_reminded_at`), and sends one reminder per month:
  in-app + email for account holders, email for guests. Link: `/donate/renew/:id`
  (guests: `?t=<first gift's tran_id>`).
- `GET /api/donations/:id/renewal[?t=]` → series (amount, tip, months paid, next due,
  due now, programme open?). `POST /api/donations/order { renewal_of, renew_token?, provider? }`
  creates this month's payment with the same programme, amount, tip and donor; it is
  confirmed by the gateway exactly like any other donation. Paused/cancelled series → 409
  `RECURRING_NOT_ACTIVE`; only the owner (or the guest holding the token) can use it.
- **Receipt PDF.** `GET /api/donations/:id/receipt?format=pdf` (pdfkit, one A4 page).
  Signed-in donor or admin, or a guest with `&tran_id=`. The status page and the receipt
  page both download it. Guests are also emailed a link to their receipt.
- Admin donations list/CSV now includes **general-fund** gifts (it used to drop them).
- Verified 2026-12-18: 38/38 API checks (roles, reminder sent once per month, renewal
  copies amount/tip/programme, fund +amount only, pause blocks paying, PDFs, guest token
  rules, general fund for admin) and the donor flow in a browser (register, sidebar, due
  banner → pay this month → confirmed → PDF from status + receipt pages, Bangla phone).
  All test rows removed.

## Providers and admins as donors (added 2026-12-18)

- Providers and admins can give like anyone else. Their own gifts are on **My giving** (`/provider/my-giving`, `/admin/my-giving`) with **My impact** next to it; `/provider/donations` and `/admin/donations` stay the list of donations their programmes *received*.
- A provider can't donate to its **own** programme: `POST /donations/order` returns `409 OWN_PROGRAMME` (renewals too), because the organisation's own money would inflate the programme's "raised" total. `GET /campaigns/:id` now includes `provider_id` so the page can disable the donate button and show why.
- Notifications about a gift the provider/admin made (`donation_confirmed`, `donation_recurring_due`) open the receipt / renewal page instead of the received list.

## Known limits (deliberate)

- No automatic card charging: monthly gifts are paid each month from a reminder link
  (true auto-debit needs a gateway subscription agreement).
- The PDF uses standard fonts, so Bangla names print as "?".

## Migration

`010_donations.sql` — `donations`, `receipts`, `programs.fund_raised`.

## Happy path (dev, once DB is up)

1. `POST /api/donations/order` (guest, `amount: 5000, tip_amount: 250`) → 201 `dev: true`
2. `GET /api/donations/:id/status?tran_id=…` → `pending`
3. `POST /api/donations/:id/dev-confirm` → `{ confirmed: true, receipt_no }`; campaign `fund_raised` +5000 (tip excluded)
4. Repeat dev-confirm → `{ already: true }` (idempotency)
5. Signed-in donor: `mine`, `receipt`, `recurring/pause` → `resume` → `cancel`
6. Provider: `GET /api/providers/donations?format=csv`
