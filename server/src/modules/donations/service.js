import crypto from 'crypto';
import { getClient } from '../../config/db.js';
import { notify, notifyAfterCommit } from '../../lib/notify.js';
import * as gateway from '../../services/sslcommerz.js';
import * as shurjopay from '../../services/shurjopay.js';
import * as repo from './repository.js';

function err(message, code, status = 400, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}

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

const GATEWAYS = { sslcommerz: gateway, shurjopay };

/** Gateways a donor can pick at checkout, with which ones are usable right now. */
export function listGateways() {
  return {
    providers: Object.entries(GATEWAYS).map(([id, g]) => ({ id, available: g.isConfigured() })),
    default: activeProvider(),
    simulated: !Object.values(GATEWAYS).some((g) => g.isConfigured()),
  };
}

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
  if (!p) throw err('Campaign not found', 'NOT_FOUND', 404);
  return {
    campaign: { ...p, progress: progress(p) },
    recent_donations: await repo.recentDonations(programId),
  };
}

/**
 * Checkout (FR-DN-03): create a pending donation + SSLCommerz session.
 * Fund is NOT touched here — only the validated IPN confirms (RULES §2 Money).
 */
export async function createOrder(user, data) {
  if (!user && !(data.donor_name && data.donor_email)) {
    throw err('Guest donations need donor_name and donor_email', 'GUEST_DETAILS_REQUIRED', 400);
  }
  if (data.program_id) {
    const p = await repo.campaignDetail(data.program_id);
    if (!p) throw err('Campaign not found', 'NOT_FOUND', 404);
    if (p.status !== 'open') throw err('This campaign is not accepting donations', 'CAMPAIGN_CLOSED', 409);
  }

  const tranId = `ALOK-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const donation = await repo.insert({
    donor_id: user?.id ?? null,
    program_id: data.program_id,
    amount: data.amount,
    tip_amount: data.tip_amount,
    recurring: data.recurring,
    anonymous: data.anonymous,
    donor_name: data.donor_name ?? user?.name ?? null,
    donor_email: data.donor_email ?? null,
    donor_phone: data.donor_phone ?? null,
    tran_id: tranId,
  });

  const anyConfigured = Object.values(GATEWAYS).some((g) => g.isConfigured());
  let provider = activeProvider();
  if (data.provider && anyConfigured) {
    if (!GATEWAYS[data.provider].isConfigured()) {
      throw err('That payment option is not available right now. Please choose the other one.', 'GATEWAY_NOT_AVAILABLE', 409);
    }
    provider = data.provider;
  }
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

async function confirmDonation(donation, { valId, payload }) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const confirmed = await repo.confirm(client, donation, { valId, payload });
    if (!confirmed) {
      await client.query('ROLLBACK');
      return { already: true }; // idempotent retry
    }
    if (donation.donor_id) {
      await notify(client, {
        userId: donation.donor_id,
        kind: `donation_confirmed:${donation.id}`,
        title: 'Thank you — donation confirmed',
        body: `Your ৳${donation.amount} donation is confirmed. Receipt ${confirmed.receipt_no}.`,
      });
    }
    await client.query('COMMIT');
    if (donation.program_id) {
      const { rows } = await client.query('SELECT provider_id, title FROM programs WHERE id = $1', [donation.program_id]);
      if (rows[0]) {
        notifyAfterCommit({
          userId: rows[0].provider_id, kind: `donation_received:${donation.id}`,
          title: `New donation — ${rows[0].title}`,
          body: `${donation.anonymous ? 'An anonymous donor' : donation.donor_name || 'A donor'} gave ৳${donation.amount} to "${rows[0].title}".`,
        });
      }
    }
    return { confirmed: true, receipt_no: confirmed.receipt_no };
  } catch (e) {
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
    const paid = records.find((r) => ['VALID', 'VALIDATED'].includes(String(r.status).toUpperCase()));
    if (paid) return handleIpn({ tran_id: donation.tran_id, val_id: paid.val_id, status: 'VALID' });
    const failed = records.some((r) => ['FAILED', 'CANCELLED', 'EXPIRED', 'UNATTEMPTED'].includes(String(r.status).toUpperCase()));
    if (!failed) return { ok: false, reason: 'gateway has no failure on record' };
    await repo.markFailed(donation.tran_id, { ipn: body, gateway: records });
    return { ok: true, marked: 'failed' };
  }
  if (!body.val_id) return { ok: false, reason: 'missing val_id' };

  const v = await gateway.validateIpn(body.val_id);
  const vStatus = (v.status || '').toUpperCase();
  const expected = Number(donation.amount) + Number(donation.tip_amount);
  if (!['VALID', 'VALIDATED'].includes(vStatus)) {
    return { ok: false, reason: `validator says ${v.status}` };
  }
  if (v.tran_id !== donation.tran_id || Math.abs(Number(v.amount) - expected) > 0.01) {
    return { ok: false, reason: 'tran_id/amount mismatch' };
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
    const expected = Number(donation.amount) + Number(donation.tip_amount);
    if (Math.abs(Number(record.amount) - expected) > 0.01 || record.currency !== 'BDT') {
      console.error(`[donations] ShurjoPay amount mismatch on donation ${donation.id}`);
      return { donation, status: 'pending' };
    }
    await confirmDonation(donation, {
      valId: `SP-${record.order_id}`,
      payload: { provider: 'shurjopay', sp_order_id: record.order_id, verification: record },
    });
    return { donation, status: 'confirmed' };
  }
  if (result === 'failed') {
    await repo.markFailed(donation.tran_id, { provider: 'shurjopay', sp_order_id: record.order_id, verification: record });
    return { donation, status: 'failed' };
  }
  return { donation, status: 'pending' };
}

/** Look up an order by our tran_id for a gateway's browser return. */
export async function findForReturn(tranId) {
  const d = await repo.findByTranId(tranId);
  return d ? { id: d.id, tran_id: d.tran_id } : null;
}

/** Dev-only IPN simulator — blocked in production or when the gateway is configured. */
export async function devConfirm(id) {
  if (process.env.NODE_ENV === 'production' || activeProvider()) {
    throw err('dev-confirm is disabled', 'FORBIDDEN', 403);
  }
  const donation = await repo.findById(id);
  if (!donation) throw err('Donation not found', 'NOT_FOUND', 404);
  if (donation.status !== 'pending') throw err(`Donation is ${donation.status}`, 'INVALID_STATUS', 409);
  return confirmDonation(donation, { valId: `DEV-${id}`, payload: { dev: true } });
}

/** Verifying-screen poll (FR-DN-04). Owner or guest with the tran_id. */
export async function statusOf(user, id, tranId) {
  const d = await repo.findById(id);
  if (!d) throw err('Donation not found', 'NOT_FOUND', 404);
  const owner = user && d.donor_id && Number(d.donor_id) === user.id;
  if (!owner && d.tran_id !== tranId) throw err('Not your donation', 'FORBIDDEN', 403);
  // ShurjoPay has no IPN in sandbox: if the donor closed the tab before the
  // redirect, the verifying screen's poll asks the gateway itself.
  if (d.status === 'pending' && d.gateway_payload?.sp_order_id && shurjopay.isConfigured()) {
    try {
      const r = await settleShurjopay(d.gateway_payload.sp_order_id);
      if (r.status && r.status !== d.status) return statusOf(user, id, tranId);
    } catch (e) {
      console.error('[donations] ShurjoPay verify on poll failed:', e.cause?.code || e.message);
    }
  }
  return {
    simulated: !d.gateway_payload?.provider && !activeProvider(),
    provider: d.gateway_payload?.provider || null,
    id: d.id, status: d.status, amount: d.amount, tip_amount: d.tip_amount,
    recurring: d.recurring, recurring_state: d.recurring_state,
    program_title: d.program_title, receipt_no: d.receipt_no, confirmed_at: d.confirmed_at,
  };
}

export async function listMine(user, filters) {
  const rows = await repo.listMine(user.id, filters);
  const total = rows.length ? Number(rows[0].total_count) : 0;
  return {
    items: rows.map(({ total_count, ...d }) => d),
    recurring: rows.filter((d) => d.recurring && d.recurring_state !== 'cancelled')
      .map(({ total_count, ...d }) => d),
    page: filters.page, limit: filters.limit, total,
  };
}

/** Pause / resume / cancel a monthly gift (FR-DN-06). */
export async function setRecurring(user, id, action) {
  const state = { pause: 'paused', resume: 'active', cancel: 'cancelled' }[action];
  const row = await repo.setRecurringState(user.id, id, state);
  if (!row) throw err('No active recurring donation found', 'NOT_FOUND', 404);
  return { id: row.id, recurring_state: row.recurring_state };
}

/** Printable receipt JSON — confirmed donations only (FR-DN-05). */
export async function receipt(user, id) {
  const d = await repo.findById(id);
  if (!d) throw err('Donation not found', 'NOT_FOUND', 404);
  if (user.role !== 'admin' && Number(d.donor_id) !== user.id) {
    throw err('Not your donation', 'FORBIDDEN', 403);
  }
  if (d.status !== 'confirmed') throw err('Receipts exist only for confirmed donations', 'NOT_CONFIRMED', 409);
  return {
    receipt: {
      receipt_no: d.receipt_no,
      issued_at: d.receipt_issued_at,
      donor: d.anonymous ? 'Anonymous donor' : (d.account_name || d.donor_name),
      email: d.donor_email,
      program: d.program_title || 'General fund',
      type: d.recurring ? 'Monthly recurring' : 'One-time',
      amount: d.amount,
      tip_amount: d.tip_amount,
      total: Number(d.amount) + Number(d.tip_amount),
      currency: 'BDT',
      transaction_ref: d.tran_id,
      confirmed_at: d.confirmed_at,
    },
  };
}

/** Provider "Donations received" + CSV (FR-DN-08). */
export async function providerReceived(user, filters) {
  // Admins see donations to every programme; providers only their own.
  const rows = await repo.providerDonations(user.role === 'admin' ? null : user.id, filters);
  const first = rows[0];
  const summary = {
    total_raised: first ? Number(first.sum_amount) : 0,
    recurring_amount: first ? Number(first.sum_recurring || 0) : 0,
    recurring_count: first ? Number(first.count_recurring || 0) : 0,
    donations: first ? Number(first.total_count) : 0,
  };
  const items = rows.map(({ total_count, sum_amount, sum_recurring, count_recurring, ...d }) => d);
  if (filters.format === 'csv') {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [
      'date,program,donor,email,type,amount_bdt,reference',
      ...items.map((d) =>
        [d.confirmed_at, d.program_title, d.donor_name ?? 'Anonymous', d.donor_email ?? '',
          d.recurring ? 'monthly' : 'one-time', d.amount, d.tran_id].map(esc).join(','),
      ),
    ].join('\n');
    return { csv };
  }
  return { summary, items, page: filters.page, limit: filters.limit, total: summary.donations };
}

export function donorImpact(user) {
  return repo.donorImpact(user.id);
}
