/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * MOCK 2 (drill 10 in my notes)
 *   "A monthly donation must be at least ৳200. A one-time donation can stay as it is
 *   now. Check it on the page and on the server."
 *   line    398
 *   before  nothing, start here
 *   after   donations/Checkout.jsx
 *
 * If I add lines, these numbers move. Then search for the name, like:  MOCK 2 (1
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * user             who is logged in (null = guest). user.id, user.role
 * data             what the page sent. In createOrder:
 * data.amount      the donation
 * data.tip_amount  the tip
 * data.recurring   true = a NEW monthly gift
 * data.renewal_of  filled = paying the next month of an OLD monthly gift
 * data.program_id  the campaign (null = general fund)
 * data.provider    the payment company, NOT the scholarship provider
 * root             the first donation of a monthly gift. Exists only where it was created
 * p                the campaign (p.status, p.provider_id)
 * donation, d      a donation row from the database
 * tranId           our order number for the payment
 * provider         the payment company used
 * action, state    pause / resume / cancel, and the word saved for it (setRecurring)
 * repo             the functions in repository.js, where the SQL is
 *
 * To see every field inside data, look at orderSchema in schemas.js.
 */

import crypto from 'crypto';
import { getClient } from '../../config/db.js';
import { notify, notifyAfterCommit } from '../../lib/notify.js';
import { drawBrandMark, drawSeal } from '../../lib/pdfBrand.js';
import { sendEmail } from '../../services/email.js';
import * as gateway from '../../services/sslcommerz.js';
import * as shurjopay from '../../services/shurjopay.js';
import * as repo from './repository.js';










// ============================================================================
// HELPER: ERROR WITH A CODE
// ============================================================================
// Builds an error with an HTTP status and a code. The client uses the code to pick the message.
function err(message, code, status = 400, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}










// ============================================================================
// PAYMENT GATEWAYS
// ============================================================================
/**
 * Which payment gateway takes new orders. PAYMENT_PROVIDER picks one explicitly
 * (sslcommerz | shurjopay); unset → whichever has credentials, SSLCommerz first.
 * null → no gateway: dev-confirm simulates the confirmation (never in production).
 */
export function activeProvider() {
  const wanted = (process.env.PAYMENT_PROVIDER || '').toLowerCase();
  if (wanted === 'shurjopay') return shurjopay.isConfigured() ? 'shurjopay' : null;
  if (wanted === 'sslcommerz') return gateway.isConfigured() ? 'sslcommerz' : null;
  if (gateway.isConfigured()) return 'sslcommerz';
  if (shurjopay.isConfigured()) return 'shurjopay';
  return null;
}










// CODE SEGMENT 107 - a new gateway: write services/<name>.js with isConfigured() and createSession(), then add it here.
// Both gateways have the same function names, so the code can use GATEWAYS[provider] without if/else.
const GATEWAYS = { sslcommerz: gateway, shurjopay };










export function anyGatewayConfigured() {
  return Object.values(GATEWAYS).some((g) => g.isConfigured());
}










/** Gateways a donor can pick at checkout, with which ones are usable right now. */
export function listGateways() {
  return {
    providers: Object.entries(GATEWAYS).map(([id, g]) => ({ id, available: g.isConfigured() })),
    default: activeProvider(),
    simulated: !anyGatewayConfigured(),
  };
}










// ============================================================================
// CAMPAIGN PAGES
// ============================================================================
// Numbers for the progress bar. Math.min(100, ...) stops the bar at 100% if more was given.
// 864e5 = milliseconds in one day. Math.max(0, ...) avoids negative days after the deadline.
function progress(p) {
  const goal = Number(p.total_fund) || 0;
  const raised = Number(p.fund_raised) || 0;



  return {
    raised,
    goal,
    pct: goal > 0 ? Math.min(100, Math.round((raised / goal) * 100)) : null,
    days_left: p.deadline ? Math.max(0, Math.ceil((new Date(p.deadline) - Date.now()) / 864e5)) : null,
  };
}










/** Public campaigns page (FR-DN-01): cards + general fund tile. */
export async function listCampaigns(filters) {
  const rows = await repo.listCampaigns(filters);
  const total = rows.length ? Number(rows[0].total_count) : 0;



  return {
    items: rows.map(({ total_count, ...p }) => ({ ...p, progress: progress(p) })),
    general_fund: await repo.generalFundStats(),
    page: filters.page,
    limit: filters.limit,
    total,
  };
}










/** Campaign detail + recent anonymised donations (FR-DN-02). */
export async function campaignDetail(programId) {
  const p = await repo.campaignDetail(programId);



  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!p) throw err('Campaign not found', 'NOT_FOUND', 404);



  return {
    campaign: { ...p, progress: progress(p) },
    recent_donations: await repo.recentDonations(programId),
  };
}










// ============================================================================
// LINKS AND MONTHLY DATES
// ============================================================================
/**
 * Checkout (FR-DN-03): create a pending donation + SSLCommerz session.
 * Fund is NOT touched here — only the validated IPN confirms (RULES §2 Money).
 */
/** First trimmed origin from PUBLIC_APP_URL or comma-separated CLIENT_URL. */
export function primaryClientUrl(raw = process.env.PUBLIC_APP_URL || process.env.CLIENT_URL || 'http://localhost:5173') {
  const first = String(raw || '').split(',').map((s) => s.trim()).find(Boolean) || 'http://localhost:5173';
  return first.replace(/\/+$/, '');
}










/** The website's address, for links in emails and gateway redirects. */
function siteUrl() {
  return primaryClientUrl();
}










/** Add 1 calendar month in UTC, clamping month-end days like Postgres `interval '1 month'`. */
export function addOneMonthClamped(dateLike) {
  if (!dateLike) return null;
  const src = new Date(dateLike);
  if (Number.isNaN(src.getTime())) return null;
  const y = src.getUTCFullYear();
  const m = src.getUTCMonth();
  const d = src.getUTCDate();



  // Day 0 of a month = the last day of the month before it. So 31 January + 1 month gives 28 February.
  const lastDayOfNext = new Date(Date.UTC(y, m + 2, 0)).getUTCDate();



  return new Date(Date.UTC(
    y, m + 1, Math.min(d, lastDayOfNext),
    src.getUTCHours(), src.getUTCMinutes(), src.getUTCSeconds(), src.getUTCMilliseconds(),
  ));
}










/**
 * Load a monthly series for "pay this month" (FR-DN-06). Signed-in donors must
 * own it; guests prove it with the first donation's transaction ref (it was in
 * their reminder link). Returns the root donation + next due date.
 */
async function loadSeriesFor(user, rootId, token) {
  const root = await repo.seriesRoot(rootId);



  // Checks. The function stops here with an error if one fails: NOT_FOUND, FORBIDDEN.
  if (!root) throw err('Monthly donation not found', 'NOT_FOUND', 404);



  // A signed-in donor has to be the owner. A guest has to have the secret tran_id from the email link.
  const isOwner = Boolean(user && root.donor_id && Number(root.donor_id) === user.id);
  const hasGuestToken = Boolean(token && !root.donor_id && token === root.tran_id);
  if (!isOwner && !hasGuestToken) throw err('Not your monthly donation', 'FORBIDDEN', 403);
  return root;
}










// Turns the database row into what the "pay this month" page needs, without private fields.
export function seriesView(root) {
  const due = addOneMonthClamped(root.last_paid_at);



  return {
    id: root.id,
    program_id: root.program_id,
    program_title: root.program_title,
    program_open: !root.program_id || root.program_status === 'open',
    amount: root.amount,
    tip_amount: root.tip_amount,
    recurring_state: root.recurring_state,
    months_paid: root.months_paid,
    last_paid_at: root.last_paid_at,
    next_due_at: due,
    due_now: Boolean(due && due <= new Date()),
  };
}










/** GET /api/donations/:id/renewal — what the "pay this month" page shows. */
export async function renewalInfo(user, rootId, token) {
  return { series: seriesView(await loadSeriesFor(user, rootId, token)) };
}










// ============================================================================
// START A DONATION
// ============================================================================
// Step 1 of a donation. It only creates a "pending" order and gives back the gateway's payment page.
// The full way is: createOrder, donor pays at the gateway, gateway tells us (handleIpn or
// settleShurjopay), we ask the gateway if it is true, then confirmDonation adds the money.
export async function createOrder(user, data) {
  if (data.renewal_of) {
    // This month's payment of a monthly gift: same programme, amount and donor as the first one.
    const root = await loadSeriesFor(user, data.renewal_of, data.renew_token);
    if (root.recurring_state !== 'active') {
      throw err('This monthly donation is paused or cancelled', 'RECURRING_NOT_ACTIVE', 409);
    }



    // The amount is taken from the first donation, not from the browser, so it cannot be changed.
    data = {
      ...data,
      program_id: root.program_id,
      amount: Number(root.amount),
      tip_amount: Number(root.tip_amount),
      recurring: false,
      anonymous: root.anonymous,
      donor_name: root.donor_name ?? undefined,
      donor_email: root.donor_email ?? undefined,
      donor_phone: root.donor_phone ?? undefined,
    };
  }



  // MOCK 2 (1 of 2): a monthly donation must be at least 200 taka. Uncomment the 3 lines below. Also change Checkout.jsx (1 line).
  // if (data.recurring && data.amount < 200) {
  //   throw err('Donation amount must be at least ৳200', 'AMOUNT_TOO_LOW', 400);
  // }



  // Guests must give a name and email, because we have no account to send the receipt to.
  if (!user && !(data.donor_name && data.donor_email)) {
    throw err('Guest donations need donor_name and donor_email', 'GUEST_DETAILS_REQUIRED', 400);
  }



  if (data.program_id) {
    const p = await repo.campaignDetail(data.program_id);



    // Checks. The function stops here with an error if one fails: NOT_FOUND, CAMPAIGN_CLOSED, OWN_PROGRAMME.
    if (!p) throw err('Campaign not found', 'NOT_FOUND', 404);
    if (p.status !== 'open') throw err('This campaign is not accepting donations', 'CAMPAIGN_CLOSED', 409);



    // A provider funding its own programme would inflate its "raised" total with its own money.
    if (user?.role === 'provider' && Number(p.provider_id) === user.id) {
      throw err('You can\'t donate to your own programme. You can give to other campaigns or the general fund.', 'OWN_PROGRAMME', 409);
    }
  }



  // Validate gateway availability BEFORE inserting a pending donation row (N9).
  const anyConfigured = anyGatewayConfigured();
  let provider = activeProvider();



  if (data.provider && anyConfigured) {
    // Checks. The function stops here with an error if one fails: GATEWAY_NOT_AVAILABLE.
    if (!GATEWAYS[data.provider].isConfigured()) {
      throw err('That payment option is not available right now. Please choose the other one.', 'GATEWAY_NOT_AVAILABLE', 409);
    }
    provider = data.provider;
  } else if (!provider && anyConfigured) {
    throw err('That payment option is not available right now. Please choose the other one.', 'GATEWAY_NOT_AVAILABLE', 409);
  }



  // Checks. The function stops here with an error if one fails: GATEWAY_UNAVAILABLE.
  if (!provider && process.env.NODE_ENV === 'production') {
    throw err('No payment gateway is configured right now. Please try again later.', 'GATEWAY_UNAVAILABLE', 503);
  }



  // Only look up the account if something is missing from the form.
  let account = null;
  if (user && (!data.donor_email || !data.donor_name || !data.donor_phone)) {
    account = await repo.findUserContact(user.id);
  }



  // Our own order number: time + 8 random characters, so it is unique and cannot be guessed.
  const tranId = `ALOK-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;



  const donation = await repo.insert({
    donor_id: user?.id ?? null,
    program_id: data.program_id,
    amount: data.amount,
    tip_amount: data.tip_amount,
    recurring: data.recurring,
    anonymous: data.anonymous,
    donor_name: data.donor_name ?? account?.name ?? user?.name ?? null,
    donor_email: data.donor_email ?? user?.email ?? account?.email ?? null,
    donor_phone: data.donor_phone ?? user?.phone ?? account?.phone ?? null,
    tran_id: tranId,
    renewal_of: data.renewal_of ?? null,
  });



  // No gateway set up on this computer: the client then shows a "simulate payment" button (dev only).
  if (!provider) {
    return {
      donation_id: donation.id,
      tran_id: tranId,
      dev: true,
      message:
        'SSLCommerz is not configured — POST /api/donations/:id/dev-confirm to simulate a validated IPN (dev only)',
    };
  }



  let session;



  try {
    // The donor pays donation + tip together.
    session = await GATEWAYS[provider].createSession({
      tranId,
      total: Number(data.amount) + Number(data.tip_amount),
      donorName: donation.donor_name,
      donorEmail: donation.donor_email,
      donorPhone: donation.donor_phone,
      purpose: data.program_id ? `Donation — programme #${data.program_id}` : 'Donation — general fund',
    });
  } catch (e) {
    // Gateway down/unreachable: don't leave a dangling "pending" order, and tell the donor why.
    console.error(`[donations] ${provider} session failed:`, e.cause?.code || e.message);
    await repo.markFailed(tranId, { provider, error: 'gateway_unavailable', detail: e.cause?.code || e.message });



    throw err(
      'The payment gateway is not responding right now. No money was taken — please try again in a few minutes.',
      'GATEWAY_UNAVAILABLE', 502,
    );
  }



  // Remember which gateway took the order (and ShurjoPay's own order id: its verification is looked up by it).
  await repo.setGatewayPayload(donation.id, provider === 'shurjopay'
    ? { provider, sp_order_id: session.spOrderId }
    : { provider });
  return { donation_id: donation.id, tran_id: tranId, dev: false, provider, gateway_url: session.gatewayUrl };
}










// ============================================================================
// PAYMENT RESULT FROM THE GATEWAY
// CODE SEGMENT 108 - "run once after payment" logic. Anything new after a donation (badge, message) goes here.
// ============================================================================
// Step 3: the payment is proven, so save it. Called by handleIpn, settleShurjopay and devConfirm.
// The donation, fund and receipt are saved in one transaction (see repo.confirm).
async function confirmDonation(donation, { valId, payload }) {
  const client = await getClient();



  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    const confirmed = await repo.confirm(client, donation, { valId, payload });



    // null = another request confirmed it first. Nothing to do, and the fund is not increased twice.
    if (!confirmed) {
      // Something failed: undo every change since BEGIN.
      await client.query('ROLLBACK');
      return { already: true }; // idempotent retry
    }



    if (donation.donor_id) {
      // Tell the user with a notification.
      await notify(client, {
        userId: donation.donor_id,
        kind: `donation_confirmed:${donation.id}`,
        title: donation.renewal_of ? 'Thank you — this month\'s gift is confirmed' : 'Thank you — donation confirmed',
        body: `Your ৳${donation.amount} donation is confirmed. Receipt ${confirmed.receipt_no}.`,
      });
    }



    // Everything worked: save it.
    await client.query('COMMIT');



    // From here on the money is saved. If the email or a notification fails, the donation still stays confirmed.
    if (!donation.donor_id && donation.donor_email) {
      // Guests have no account inbox: email them the receipt link (the status page lets them download the PDF).
      const link = `${siteUrl()}/donate/status/${donation.id}?tran_id=${encodeURIComponent(donation.tran_id)}`;
      const monthly = donation.recurring
        ? `\n\nThis is a monthly gift. Each month we'll email you a link to give again; you can stop any time by not paying.`
        : '';



      sendEmail({
        to: donation.donor_email,
        name: donation.donor_name || undefined,
        subject: `Your Alokdaar donation receipt ${confirmed.receipt_no}`,
        text: `Thank you! Your ৳${donation.amount} donation is confirmed.\n\nReceipt: ${confirmed.receipt_no}\nView or download your receipt: ${link}${monthly}\n\n— Alokdaar`,
      }).catch((e) => console.error('[donations] guest receipt email failed:', e.message));
    }



    if (donation.program_id) {
      // Database: reads programs.
      const { rows } = await client.query('SELECT provider_id, title FROM programs WHERE id = $1', [donation.program_id]);



      if (rows[0]) {
        // Tell the user, but only after the data is really saved.
        notifyAfterCommit({
          userId: rows[0].provider_id, kind: `donation_received:${donation.id}`,
          title: `New donation — ${rows[0].title}`,
          body: `${donation.anonymous ? 'An anonymous donor' : donation.donor_name || 'A donor'} gave ৳${donation.amount} to "${rows[0].title}".`,
        });
      }
    }



    return { confirmed: true, receipt_no: confirmed.receipt_no };
  } catch (e) {
    // Something failed: undo every change since BEGIN.
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}










/**
 * IPN webhook (FR-DN-09): verify with the validator API before any DB write;
 * idempotent on tran_id/val_id; always answers 200 so the gateway stops retrying
 * only once we've durably recorded the outcome.
 */
// Step 2 for SSLCommerz. IPN = Instant Payment Notification: the gateway's server calls us.
// Anyone could send a fake request to this address, so the body is only a hint. The real answer
// comes from asking the gateway (validateIpn / queryByTranId).
export async function handleIpn(body) {
  const donation = await repo.findByTranId(body.tran_id);
  if (!donation) return { ok: false, reason: 'unknown tran_id' };
  if (donation.status === 'confirmed') return { ok: true, already: true };



  const status = (body.status || '').toUpperCase();



  if (['FAILED', 'CANCELLED', 'EXPIRED'].includes(status)) {
    // The endpoint is public: a forged "FAILED" must not be able to block a real payment.
    // Ask the gateway what actually happened to this transaction before marking anything.
    if (!gateway.isConfigured()) return { ok: false, reason: 'gateway not configured' };
    const records = await gateway.queryByTranId(donation.tran_id);



    // It was reported as failed but the gateway says paid: continue as a normal successful payment.
    const paid = records.find((r) => ['VALID', 'VALIDATED'].includes(String(r.status).toUpperCase()));
    if (paid) return handleIpn({ tran_id: donation.tran_id, val_id: paid.val_id, status: 'VALID' });
    const failed = records.some((r) => ['FAILED', 'CANCELLED', 'EXPIRED', 'UNATTEMPTED'].includes(String(r.status).toUpperCase()));
    if (!failed) return { ok: false, reason: 'gateway has no failure on record' };
    await repo.markFailed(donation.tran_id, { ipn: body, gateway: records });
    return { ok: true, marked: 'failed' };
  }



  if (!body.val_id) return { ok: false, reason: 'missing val_id' };
  if (!gateway.isConfigured()) return { ok: false, reason: 'gateway not configured' };



  // Ask the gateway about this payment. From here on we use only its answer (v) and not the body.
  const v = await gateway.validateIpn(body.val_id);
  const vStatus = (v.status || '').toUpperCase();
  const expected = Number(donation.amount) + Number(donation.tip_amount);
  if (!['VALID', 'VALIDATED'].includes(vStatus)) {
    return { ok: false, reason: `validator says ${v.status}` };
  }
  const paid = Number(v.amount);
  const currency = v.currency_type || v.currency;



  // The payment must be for THIS order, with the right amount and in BDT. Otherwise somebody could pay
  // 10 taka and use that proof for a 10,000 taka donation. 0.01 is allowed for rounding.
  if (
    v.tran_id !== donation.tran_id
    || !Number.isFinite(paid)
    || Math.abs(paid - expected) > 0.01
    || (currency && String(currency).toUpperCase() !== 'BDT')
  ) {
    return { ok: false, reason: 'tran_id/amount/currency mismatch' };
  }



  return confirmDonation(donation, { valId: body.val_id, payload: v });
}










/**
 * Settle a ShurjoPay payment from the gateway's own verification API (never
 * from the redirect's query string). Idempotent: a confirmed donation stays
 * confirmed; the fund goes up exactly once inside confirmDonation.
 * @returns { donation, status: 'confirmed'|'failed'|'pending'|null }
 */
export async function settleShurjopay(spOrderId) {
  if (!spOrderId || !shurjopay.isConfigured()) return { donation: null, status: null };
  const record = await shurjopay.verify(spOrderId);
  if (!record) return { donation: null, status: null };
  const donation = await repo.findByTranId(record.customer_order_id);
  if (!donation) return { donation: null, status: null };
  if (donation.status === 'confirmed') return { donation, status: 'confirmed' };



  const result = shurjopay.outcome(record);



  if (result === 'paid') {
    // Same amount and currency check as in handleIpn. On a mismatch it stays pending and is only logged.
    const expected = Number(donation.amount) + Number(donation.tip_amount);
    const paid = Number(record.amount);



    if (!Number.isFinite(paid) || Math.abs(paid - expected) > 0.01 || String(record.currency || '').toUpperCase() !== 'BDT') {
      console.error(`[donations] ShurjoPay amount/currency mismatch on donation ${donation.id}`);
      return { donation, status: 'pending' };
    }



    await confirmDonation(donation, {
      valId: `SP-${record.order_id}`,
      payload: { provider: 'shurjopay', sp_order_id: record.order_id, verification: record },
    });



    return { donation, status: 'confirmed' };
  }



  if (result === 'failed') {
    // Ask the database: mark failed (repo.markFailed, in repository.js).
    await repo.markFailed(donation.tran_id, { provider: 'shurjopay', sp_order_id: record.order_id, verification: record });
    return { donation, status: 'failed' };
  }



  return { donation, status: 'pending' };
}










/**
 * Background reconciliation for ShurjoPay orders stuck in 'pending' (e.g. donor closed
 * the tab before the redirect). Reuses the idempotent settleShurjopay flow and NEVER
 * marks an order failed just because verification is temporarily unavailable.
 */
export async function reconcilePendingShurjopay({ limit = 50 } = {}) {
  if (!shurjopay.isConfigured()) return { checked: 0, confirmed: 0, failed: 0, errors: 0 };
  const pending = await repo.pendingShurjopayOrders(limit);
  let confirmed = 0;
  let failed = 0;
  let errors = 0;



  // One by one on purpose. try/catch is inside the loop, so one bad order does not stop the others.
  for (const row of pending) {
    try {
      // Before the gateway call, so an order that keeps failing can't block the queue.
      await repo.markReconcileChecked(row.id);
      const r = await settleShurjopay(row.sp_order_id);
      if (r.status === 'confirmed') confirmed += 1;
      else if (r.status === 'failed') failed += 1;
    } catch (e) {
      errors += 1;
      console.error(`[donations] reconcile ShurjoPay order ${row.id} failed:`, e.cause?.code || e.message);
    }
  }



  return { checked: pending.length, confirmed, failed, errors };
}










/** Look up an order by our tran_id for a gateway's browser return. */
export async function findForReturn(tranId) {
  const d = await repo.findByTranId(tranId);
  return d ? { id: d.id, tran_id: d.tran_id } : null;
}










/** Look up an order locally by ShurjoPay's sp_order_id before calling verify(). */
export async function findForShurjopayReturn(spOrderId) {
  if (!spOrderId) return null;
  const d = await repo.findBySpOrderId(spOrderId);
  return d ? { id: d.id, tran_id: d.tran_id } : null;
}










// ============================================================================
// STATUS PAGE AFTER PAYMENT
// ============================================================================
/** Dev-only IPN simulator — blocked in production or when any gateway is configured. */
export async function devConfirm(id) {
  if (process.env.NODE_ENV === 'production' || anyGatewayConfigured()) {
    throw err('dev-confirm is disabled', 'FORBIDDEN', 403);
  }
  const donation = await repo.findById(id);



  // Checks. The function stops here with an error if one fails: NOT_FOUND, INVALID_STATUS.
  if (!donation) throw err('Donation not found', 'NOT_FOUND', 404);
  if (donation.status !== 'pending') throw err(`Donation is ${donation.status}`, 'INVALID_STATUS', 409);
  return confirmDonation(donation, { valId: `DEV-${id}`, payload: { dev: true } });
}










// Allowed for the donor who owns it, or for a guest who knows its tran_id.
/** Verifying-screen poll (FR-DN-04). Owner or guest with the tran_id. */
export async function statusOf(user, id, tranId) {
  const d = await repo.findById(id);



  // Checks. The function stops here with an error if one fails: NOT_FOUND, FORBIDDEN.
  if (!d) throw err('Donation not found', 'NOT_FOUND', 404);
  const owner = user && d.donor_id && Number(d.donor_id) === user.id;
  if (!owner && d.tran_id !== tranId) throw err('Not your donation', 'FORBIDDEN', 403);



  // ShurjoPay has no IPN in sandbox: if the donor closed the tab before the
  // redirect, the verifying screen's poll asks the gateway itself.
  if (d.status === 'pending' && d.gateway_payload?.sp_order_id && shurjopay.isConfigured()) {
    try {
      const r = await settleShurjopay(d.gateway_payload.sp_order_id);



      // The status changed just now, so read it again from the start to send back the new one.
      if (r.status && r.status !== d.status) return statusOf(user, id, tranId);
    } catch (e) {
      console.error('[donations] ShurjoPay verify on poll failed:', e.cause?.code || e.message);
    }
  }



  // The answer that is sent back.
  return {
    simulated: !d.gateway_payload?.provider && !anyGatewayConfigured() && process.env.NODE_ENV !== 'production',
    provider: d.gateway_payload?.provider || null,
    id: d.id, status: d.status, amount: d.amount, tip_amount: d.tip_amount,
    recurring: d.recurring, recurring_state: d.recurring_state,
    program_title: d.program_title, receipt_no: d.receipt_no, confirmed_at: d.confirmed_at,
    renewal_of: d.renewal_of,
  };
}










// ============================================================================
// MY DONATIONS AND MONTHLY GIVING
// ============================================================================
// Three queries at the same time: this page of donations, the monthly gifts, and the totals.
export async function listMine(user, filters) {
  const [rows, recurring, summary] = await Promise.all([
    repo.listMine(user.id, filters),
    repo.listMineRecurring(user.id),
    repo.listMineSummary(user.id),
  ]);



  const total = rows.length ? Number(rows[0].total_count) : 0;



  // The answer that is sent back.
  return {
    items: rows.map(({ total_count, ...d }) => d),
    recurring,
    summary: {
      total_given: Number(summary.total_given || 0),
      confirmed_count: Number(summary.confirmed_count || 0),
      programmes_count: Number(summary.programmes_count || 0),
    },
    page: filters.page, limit: filters.limit, total,
  };
}










// CODE SEGMENT 109 - pause / resume / cancel buttons for any record.
/** Pause / resume / cancel a monthly gift (FR-DN-06). */
export async function setRecurring(user, id, action) {
  // Turns the word from the URL into the state saved in the database.
  const state = { pause: 'paused', resume: 'active', cancel: 'cancelled' }[action];
  const row = await repo.setRecurringState(user.id, id, state);



  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!row) throw err('No active recurring donation found', 'NOT_FOUND', 404);
  return { id: row.id, recurring_state: row.recurring_state };
}










// ============================================================================
// DONATION RECEIPT (JSON AND PDF)
// ============================================================================
/** Printable receipt JSON — confirmed donations only (FR-DN-05). */
/**
 * Receipt (FR-DN-05): JSON for the receipt page, or a real PDF (format=pdf).
 * The donor, an admin, or a guest holding the donation's transaction ref.
 */
export async function receipt(user, id, { format = 'json', tranId } = {}) {
  const d = await repo.findById(id);



  // Checks. The function stops here with an error if one fails: NOT_FOUND, FORBIDDEN, NOT_CONFIRMED.
  if (!d) throw err('Donation not found', 'NOT_FOUND', 404);



  // Who may see it: the donor, an admin, or a guest with the right tran_id.
  const isOwnerOrAdmin = Boolean(user && (user.role === 'admin' || (d.donor_id && Number(d.donor_id) === user.id)));
  const hasValidTran = Boolean(tranId && tranId === d.tran_id);
  if (!isOwnerOrAdmin && !hasValidTran) throw err('Not your donation', 'FORBIDDEN', 403);
  if (d.status !== 'confirmed') throw err('Receipts exist only for confirmed donations', 'NOT_CONFIRMED', 409);



  const r = {
      receipt_no: d.receipt_no,
      issued_at: d.receipt_issued_at,
      donor: d.anonymous ? 'Anonymous donor' : (d.account_name || d.donor_name),
      // Never expose an anonymous donor's email to a caller holding only tran_id.
      email: (!isOwnerOrAdmin && d.anonymous) ? null : (d.account_email || d.donor_email),
      program: d.program_title || 'General fund',
      type: d.recurring || d.renewal_of ? 'Monthly recurring' : 'One-time',
      amount: d.amount,
      tip_amount: d.tip_amount,
      total: Number(d.amount) + Number(d.tip_amount),
      currency: 'BDT',
      transaction_ref: d.tran_id,
      confirmed_at: d.confirmed_at,
      gateway: d.gateway_payload?.provider || null,
  };



  if (format === 'pdf') {
    return { pdf: await receiptPdf(r), filename: `alokdaar-receipt-${r.receipt_no}.pdf` };
  }
  return { receipt: r };
}










// Standard PDF fonts cover Latin-1 only; anything else (e.g. Bangla) would print as "?".
const latin = (v) => String(v ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');










const bdt = (n) => `BDT ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;










const dhakaDate = (v) => (v ? new Date(v).toLocaleString('en-GB', {
  day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Dhaka',
}).replace(/\u202f/g, ' ') : '-');










// CODE SEGMENT 110 - a one-page PDF made with pdfkit.
// Draws the receipt with pdfkit. y is the current height on the page and grows as we write down.
export async function receiptPdf(r) {
  const { default: PDFDocument } = await import('pdfkit');



  // pdfkit sends the file in small pieces. We collect them and join them when it is finished.
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: `Alokdaar receipt ${r.receipt_no}`, Author: 'Alokdaar' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);



    const W = doc.page.width;
    const X = 56;
    const inner = W - X * 2;
    const ink = '#1E2A14';
    const muted = '#55604B';



    // Header: dark bar, logo and the word PAID.
    doc.rect(0, 0, W, 96).fill(ink);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(22).text('Alokdaar', X + 56, 30);
    doc.font('Helvetica').fontSize(10).fillColor('#D9E4CF').text('Education aid, made transparent', X + 56, 58);
    drawBrandMark(doc, X, 27, 44);
    doc.roundedRect(W - X - 92, 34, 92, 28, 8).fill('#F2B705');
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(11).text('PAID', W - X - 92, 43, { width: 92, align: 'center' });



    // y is how far down the page we are. It grows after every line of text.
    let y = 130;
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(20).text('Donation Receipt', X, y);
    y += 32;
    doc.font('Helvetica').fontSize(10).fillColor(muted)
      .text(`Receipt ${latin(r.receipt_no)}   |   Issued ${dhakaDate(r.issued_at || r.confirmed_at)} (Dhaka)`, X, y);
    y += 36;



    doc.font('Helvetica').fontSize(12).fillColor(ink).text('Received with thanks from', X, y);
    y += 20;
    doc.font('Helvetica-Bold').fontSize(17).text(latin(r.donor || 'Donor'), X, y, { width: inner });
    y = doc.y + 2;
    if (r.email) { doc.font('Helvetica').fontSize(10).fillColor(muted).text(latin(r.email), X, y); y = doc.y; }
    y += 22;



    const rows = [
      // The rows of the receipt table. A new row: add one line here.
      ['Donation to', latin(r.program)],
      ['Type', r.type],
      ['Donation', bdt(r.amount)],
      ['Tip to Alokdaar', bdt(r.tip_amount)],
      ['Total paid', bdt(r.total)],
      ['Paid on', `${dhakaDate(r.confirmed_at)} (Dhaka)`],
      ['Payment gateway', r.gateway === 'shurjopay' ? 'ShurjoPay' : r.gateway === 'sslcommerz' ? 'SSLCommerz' : 'Test payment'],
      ['Transaction ref', latin(r.transaction_ref)],
    ];



    // Measures each row first, because a long value may take two lines and need a taller box.
    // Table: first measure how high every row will be, then draw the box, then the text in it.
    const rowHeights = rows.map(([k, v]) => {
      const strong = k === 'Total paid';
      doc.font('Helvetica').fontSize(10);
      const kh = doc.heightOfString(k, { width: 150 });
      doc.font(strong ? 'Helvetica-Bold' : 'Helvetica').fontSize(strong ? 12 : 10);
      const vh = doc.heightOfString(String(v ?? ''), { width: inner - 186 });
      return Math.max(24, Math.ceil(Math.max(kh, vh)) + 10);
    });



    const boxH = 24 + rowHeights.reduce((sum, h) => sum + h, 0);
    doc.roundedRect(X, y, inner, boxH, 10).fill('#F6F3EA');
    let ry = y + 14;



    for (let i = 0; i < rows.length; i += 1) {
      const [k, v] = rows[i];
      const strong = k === 'Total paid';
      doc.fillColor(muted).font('Helvetica').fontSize(10).text(k, X + 16, ry, { width: 150 });
      const leftBottom = doc.y;
      doc.fillColor(ink).font(strong ? 'Helvetica-Bold' : 'Helvetica').fontSize(strong ? 12 : 10).text(v, X + 170, ry - (strong ? 1 : 0), { width: inner - 186 });
      const rightBottom = doc.y;
      ry = Math.max(ry + rowHeights[i], Math.max(leftBottom, rightBottom) + 8);
    }



    y = Math.max(y + boxH, ry + 10) + 20;



    doc.fillColor(ink).font('Helvetica').fontSize(10.5).text(
      'Your donation is added to the programme\'s fund only after the payment gateway confirms the payment '
      + 'server-to-server. Every payout to students is written to Alokdaar\'s tamper-evident ledger, and your '
      + 'impact page shows anonymised results for the students your gifts support.',
      X, y, { width: inner, lineGap: 2 },
    );



    doc.page.margins.bottom = 0;
    const fy = doc.page.height - 80;



    // Seal in the space above the footer; a little smaller if long names pushed the text down.
    const sealSize = Math.min(130, fy - doc.y - 30);
    if (sealSize >= 70) drawSeal(doc, W - X - sealSize, doc.y + 18, sealSize);
    doc.moveTo(X, fy).lineTo(W - X, fy).lineWidth(0.6).strokeColor('#D5D9CC').stroke();



    doc.fillColor(muted).font('Helvetica').fontSize(8.5).text(
      'This receipt was generated by Alokdaar. Keep it for your records. Questions: support@alokdaar.org',
      X, fy + 10, { width: inner },
    );



    doc.end();
  });
}










// ============================================================================
// REMINDER JOB (CALLED FROM JOBS/SCHEDULER.JS)
// ============================================================================
/**
 * Monthly reminders (FR-DN-06). The sandboxes have no card-on-file subscription,
 * so when a monthly gift falls due the donor gets a "pay this month" link
 * (in-app + email for account holders, email for guests). One reminder per month.
 */
// Started by the scheduled job, not by a user. It charges nobody, it only sends a link to pay.
export async function sendRecurringReminders() {
  const due = await repo.dueRecurringSeries();
  let sent = 0;



  for (const s of due) {
    const where = s.program_title ? `"${s.program_title}"` : 'the general fund';
    const closed = s.program_id && s.program_status !== 'open';
    const link = s.donor_id
      ? `${siteUrl()}/donate/renew/${s.id}`
      : `${siteUrl()}/donate/renew/${s.id}?t=${encodeURIComponent(s.tran_id)}`;
    const body = closed
      ? `Your monthly gift of ৳${s.amount} to ${where} is due, but that programme has closed. You can give to another campaign or the general fund instead.`
      : `Your monthly gift of ৳${s.amount} to ${where} is due. Pay this month's gift: ${link}`;



    try {
      if (s.donor_id) {
        // Await it (not fire-and-forget): the series is only marked reminded once the notification is saved.
        const client = await getClient();



        try {
          // Tell the user with a notification.
          await notify(client, {
            userId: s.donor_id,
            kind: `donation_recurring_due:${s.id}:${new Date().toISOString().slice(0, 7)}`,
            title: 'Your monthly gift is due',
            body,
          });
        } finally {
          client.release();
        }
      } else if (s.email) {
        await sendEmail({ to: s.email, name: s.name || undefined, subject: 'Your monthly Alokdaar gift is due', text: `${body}\n\n— Alokdaar` });
      }



      // Ask the database: mark reminded (repo.markReminded, in repository.js).
      await repo.markReminded(s.id);
      sent += 1;
    // One failed reminder is logged and the loop goes on. It is not marked as sent, so it is tried again.
    } catch (e) {
      console.error(`[donations] reminder for series ${s.id} failed:`, e.message);
    }
  }



  return { due: due.length, sent };
}










// ============================================================================
// PROVIDER REPORT AND CSV
// ============================================================================
/** Escape one CSV cell and neutralize spreadsheet formula triggers (=, +, -, @, \t, \r). */
export function escapeCsvCell(v) {
  let s = String(v ?? '');



  // A cell that starts with = would run as a formula in Excel. A ' in front makes it plain text.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}










// CODE SEGMENT 111 - a CSV download: header row, then rows.map(...), with every cell through escapeCsvCell().
/** Provider "Donations received" + CSV (FR-DN-08). */
export async function providerReceived(user, filters) {
  // Admins see donations to every programme; providers only their own.
  const rows = await repo.providerDonations(user.role === 'admin' ? null : user.id, filters);



  // The sums are repeated on every row by the query, so the first row is enough.
  const first = rows[0];



  const summary = {
    total_raised: first ? Number(first.sum_amount) : 0,
    recurring_amount: first ? Number(first.sum_recurring || 0) : 0,
    recurring_count: first ? Number(first.count_recurring || 0) : 0,
    donations: first ? Number(first.total_count) : 0,
  };



  const items = rows.map(({ total_count, sum_amount, sum_recurring, count_recurring, ...d }) => d);



  if (filters.format === 'csv') {
    // \uFEFF at the start tells Excel that the file is UTF-8, otherwise Bangla text is shown broken.
    const csv = `\uFEFF${[
      'date,program,donor,email,type,amount_bdt,reference',
      ...items.map((d) =>
        [d.confirmed_at, d.program_title ?? 'General fund', d.donor_name ?? 'Anonymous', d.donor_email ?? '',
          d.monthly ? 'monthly' : 'one-time', d.amount, d.receipt_no ?? ''].map(escapeCsvCell).join(','),
      ),
    ].join('\n')}`;



    return { csv };
  }



  return { summary, items, page: filters.page, limit: filters.limit, total: summary.donations };
}










// The query already gives exactly what the My impact page needs, so it is only passed on.
export function donorImpact(user) {
  return repo.donorImpact(user.id);
}
