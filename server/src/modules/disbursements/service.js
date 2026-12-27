import crypto from 'crypto';
import { getClient } from '../../config/db.js';
import { GENESIS, crossCheck, entryHash, verifyChain } from '../../lib/ledger.js';
import { notify } from '../../lib/notify.js';
import { drawBrandMark, drawSeal } from '../../lib/pdfBrand.js';
import * as repo from './repository.js';
import { assertPayable } from '../renewals/service.js';

function err(message, code, status = 400, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}

const LEDGER_LOCK = 471_0001; // advisory lock key: serialises chain appends

/** First trimmed origin from PUBLIC_APP_URL or comma-separated CLIENT_URL. */
export function primaryClientUrl(raw = process.env.PUBLIC_APP_URL || process.env.CLIENT_URL || 'http://localhost:5173') {
  const first = String(raw || '').split(',').map((s) => s.trim()).find(Boolean) || 'http://localhost:5173';
  return first.replace(/\/+$/, '');
}

/** True iff `s` is a real YYYY-MM-DD calendar date (rejects 2026-02-31, 2026-13-01, etc.). */
export function isValidCalendarDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Add `n` calendar months to a YYYY-MM-DD date in UTC, clamping month-end days without rollover. */
export function addMonthsIso(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

/** Today's YYYY-MM-DD in Asia/Dhaka. */
export function todayDhakaIso(now = new Date()) {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Dhaka' });
}

/** A new or changed due date cannot be before today (Dhaka). ISO strings compare correctly as text. */
function assertNotPast(iso, field = 'due_date') {
  if (iso < todayDhakaIso()) {
    throw err(`${field} cannot be in the past`, 'DUE_DATE_IN_PAST', 400, { [field]: iso });
  }
}

function assertProviderOwns(ctx, actor) {
  if (actor.role === 'admin') return;
  if (actor.role !== 'provider' || Number(ctx.provider_id) !== actor.id) {
    throw err('Not your programme', 'FORBIDDEN', 403);
  }
}

// ----------------------------------------------- installments (M5.9)

/** Create the schedule for an approved application: N monthly, or a custom list. */
export async function createSchedule(actor, applicationId, data) {
  const ctx = await repo.appContext(applicationId);
  if (!ctx) throw err('Application not found', 'NOT_FOUND', 404);
  assertProviderOwns(ctx, actor);
  if (ctx.status !== 'approved') {
    throw err('Installments can only be scheduled for approved applications', 'NOT_APPROVED', 409);
  }
  if (ctx.renewal_terminated) {
    throw err('This scholarship was ended at renewal', 'SCHOLARSHIP_TERMINATED', 409);
  }
  let items;
  if (data.custom?.length) {
    for (const c of data.custom) {
      if (!isValidCalendarDate(c.due_date)) {
        throw err(`Invalid due_date: ${c.due_date}`, 'VALIDATION_ERROR', 400);
      }
      assertNotPast(c.due_date);
    }
    items = data.custom.map((c, i) => ({ seq: i + 1, amount: c.amount, due_date: c.due_date }));
  } else {
    const amount = data.amount ?? Number(ctx.amount_per_student);
    if (!amount || amount <= 0) throw err('No amount per installment', 'AMOUNT_REQUIRED', 400);
    const startIso = data.start_date || todayDhakaIso();
    if (!isValidCalendarDate(startIso)) {
      throw err(`Invalid start_date: ${startIso}`, 'VALIDATION_ERROR', 400);
    }
    assertNotPast(startIso, 'start_date');
    items = Array.from({ length: data.months }, (_, i) => ({
      seq: i + 1,
      amount,
      due_date: addMonthsIso(startIso, i),
    }));
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    // Lock the application row so concurrent double-submits return 409 instead of a unique-constraint 500.
    await client.query('SELECT id FROM applications WHERE id = $1 FOR UPDATE', [applicationId]);
    const existing = await client.query('SELECT count(*)::int AS cnt FROM installments WHERE application_id = $1', [applicationId]);
    if (existing.rows[0]?.cnt > 0) {
      throw err('A schedule already exists for this application', 'INSTALLMENTS_EXIST', 409, {
        count: existing.rows[0].cnt,
      });
    }
    const rows = await repo.insertInstallments(client, applicationId, items);
    await notify(client, {
      userId: ctx.student_id,
      applicationId,
      kind: `installments_scheduled:${applicationId}`,
      title: `Payment schedule for ${ctx.program_title}`,
      body: `${rows.length} installments scheduled, first due ${rows[0].due_date instanceof Date ? rows[0].due_date.toISOString().slice(0, 10) : rows[0].due_date}.`,
    });
    await client.query('COMMIT');
    return { installments: rows };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function schedule(actor, applicationId) {
  const ctx = await repo.appContext(applicationId);
  if (!ctx) throw err('Application not found', 'NOT_FOUND', 404);
  if (!['student', 'provider', 'admin'].includes(actor.role)) throw err('Forbidden', 'FORBIDDEN', 403);
  if (actor.role === 'student' && Number(ctx.student_id) !== actor.id) {
    throw err('Not your application', 'FORBIDDEN', 403);
  }
  if (actor.role === 'provider') assertProviderOwns(ctx, actor);
  const [installments, payments, award, trail] = await Promise.all([
    repo.installmentsFor(applicationId),
    repo.paymentsForApplication(applicationId),
    repo.awardByApplication(applicationId),
    actor.role === 'student' ? Promise.resolve([]) : repo.ledgerForApplication(applicationId),
  ]);
  const live = payments.filter((p) => !p.voided);
  const total = Number(ctx.total_fund);
  return {
    application: {
      id: ctx.id, status: ctx.status, student_name: ctx.student_name,
      program_id: ctx.program_id, program_title: ctx.program_title,
      amount_per_student: ctx.amount_per_student,
    },
    fund: {
      total, disbursed: Number(ctx.fund_disbursed),
      remaining: total > 0 ? total - Number(ctx.fund_disbursed) : null,
    },
    award: award ? { code: award.code, issued_at: award.issued_at, verify_url: verifyUrl(award.code) } : null,
    installments,
    payments,
    ledger: trail.map((e) => ({
      id: e.id, entry_type: e.entry_type, disbursement_id: e.disbursement_id,
      amount: e.payload?.amount, method: e.payload?.method, ref: e.payload?.ref,
      reason: e.payload?.reason ?? null, hash: e.hash, created_at: e.created_at,
    })),
    totals: {
      scheduled: installments.filter((i) => i.status !== 'void').length,
      paid: installments.filter((i) => i.status === 'paid').length,
      amount_paid: live.reduce((sum, p) => sum + Number(p.amount), 0),
      amount_total: installments.filter((i) => i.status !== 'void').reduce((sum, i) => sum + Number(i.amount), 0),
      unconfirmed: live.filter((p) => !p.receipt_confirmed_at).length,
    },
  };
}

const isoDay = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

/** Fix an unpaid installment's amount or due date (paid ones are corrected via their payment). */
export async function editInstallment(actor, installmentId, data) {
  if (data.due_date !== undefined && !isValidCalendarDate(data.due_date)) {
    throw err(`Invalid due_date: ${data.due_date}`, 'VALIDATION_ERROR', 400);
  }
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const inst = await repo.installmentContext(installmentId, client, { forUpdate: true });
    if (!inst) throw err('Installment not found', 'NOT_FOUND', 404);
    assertProviderOwns(inst, actor);
    if (inst.application_status !== 'approved') {
      throw err('Only installments for approved applications can be changed', 'NOT_APPROVED', 409);
    }
    if (inst.status !== 'scheduled') {
      throw err('Only unpaid installments can be changed — correct a paid one by editing its payment', 'INVALID_STATUS', 409);
    }
    // only a CHANGED date is checked (pg gives DATE as local-midnight Date, so format in local time), so fixing the amount of an already-overdue installment still works
    if (data.due_date !== undefined && data.due_date !== (inst.due_date instanceof Date ? inst.due_date.toLocaleDateString('sv-SE') : String(inst.due_date).slice(0, 10))) {
      assertNotPast(data.due_date);
    }
    const { rows } = await client.query(
      `UPDATE installments SET amount = COALESCE($2, amount), due_date = COALESCE($3::date, due_date), updated_at = now()
       WHERE id = $1 AND status = 'scheduled' RETURNING *`,
      [installmentId, data.amount ?? null, data.due_date ?? null],
    );
    if (!rows[0]) {
      throw err('Only unpaid installments can be changed — correct a paid one by editing its payment', 'INVALID_STATUS', 409);
    }
    await notify(client, {
      userId: inst.student_id,
      applicationId: inst.application_id,
      kind: `installment_changed:${installmentId}:${Date.now()}`,
      title: `Payment schedule updated — ${inst.program_title}`,
      body: `Installment ${inst.seq} is now ৳${Number(rows[0].amount)}, due ${isoDay(rows[0].due_date)}.`,
    });
    await client.query('COMMIT');
    return { installment: rows[0] };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

/** Add one more installment to an existing schedule (next sequence number). */
export async function addInstallment(actor, applicationId, data) {
  if (!isValidCalendarDate(data.due_date)) {
    throw err(`Invalid due_date: ${data.due_date}`, 'VALIDATION_ERROR', 400);
  }
  assertNotPast(data.due_date);
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const ctx = await repo.appContext(applicationId, client, { forUpdate: true });
    if (!ctx) throw err('Application not found', 'NOT_FOUND', 404);
    assertProviderOwns(ctx, actor);
    if (ctx.status !== 'approved') throw err('Installments can only be added to approved scholarships', 'NOT_APPROVED', 409);
    if (ctx.renewal_terminated) throw err('This scholarship was ended at renewal', 'SCHOLARSHIP_TERMINATED', 409);

    const { rows: stats } = await client.query(
      `SELECT count(*)::int AS cnt, COALESCE(max(seq), 0)::int AS max_seq
       FROM installments WHERE application_id = $1`,
      [applicationId],
    );
    if (!stats[0] || stats[0].cnt === 0) throw err('Create the schedule first', 'NO_SCHEDULE', 409);
    const seq = Number(stats[0].max_seq) + 1;
    if (seq > 60) throw err('Too many installments', 'TOO_MANY', 409);

    const [row] = await repo.insertInstallments(client, applicationId, [{ seq, amount: data.amount, due_date: data.due_date }]);
    await notify(client, {
      userId: ctx.student_id,
      applicationId,
      kind: `installment_added:${row.id}`,
      title: `Payment schedule updated — ${ctx.program_title}`,
      body: `Installment ${seq} of ৳${Number(data.amount)} was added, due ${data.due_date}.`,
    });
    await client.query('COMMIT');
    return { installment: row };
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.code === '23505') throw err('Schedule was updated concurrently — please retry', 'CONFLICT', 409);
    throw e;
  } finally {
    client.release();
  }
}

// ----------------------------------------------- disburse + ledger (M5.9/M5.10)

/**
 * Record a payment: disbursement row + chained ledger entry + fund decrement,
 * one transaction under an advisory lock so the chain never forks.
 */
export async function disburse(actor, installmentId, data) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [LEDGER_LOCK]);

    const inst = await repo.installmentContext(installmentId, client, { forUpdate: true });
    if (!inst) throw err('Installment not found', 'NOT_FOUND', 404);
    assertProviderOwns(inst, actor);
    if (inst.application_status !== 'approved') {
      throw err('Only approved applications can be disbursed', 'NOT_APPROVED', 409);
    }
    if (inst.status === 'paid') throw err('Installment is already paid', 'ALREADY_PAID', 409);
    if (inst.status === 'void') throw err('Installment is void', 'INVALID_STATUS', 409);
    // FR-M1-03 renewal hold: a held installment, or any installment of a scholarship whose
    // renewal is on hold / ended, cannot be paid (applies to admins too).
    await assertPayable(client, inst);

    const amount = data.amount ?? Number(inst.amount);
    const total = Number(inst.total_fund);
    if (total > 0 && Number(inst.fund_disbursed) + amount > total) {
      throw err('Programme fund exhausted', 'FUND_EXHAUSTED', 409, {
        remaining: total - Number(inst.fund_disbursed),
      });
    }

    const paidAt = new Date().toISOString();
    const { rows: dRows } = await client.query(
      `INSERT INTO disbursements (installment_id, amount, method, ref, note, paid_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [installmentId, amount, data.method, data.ref, data.note ?? null, paidAt, actor.id],
    );
    const disb = dRows[0];

    const payload = {
      entry_type: 'disbursement',
      disbursement_id: Number(disb.id),
      installment_id: Number(installmentId),
      application_id: Number(inst.application_id),
      program_id: Number(inst.program_id),
      amount,
      method: data.method,
      ref: data.ref,
      paid_at: paidAt,
      reason: null,
    };
    const prevHash = (await repo.lastLedgerHash(client)) ?? GENESIS;
    const hash = entryHash(prevHash, payload);
    const entry = await repo.appendLedger(client, {
      entryType: 'disbursement', disbursementId: disb.id, payload, prevHash, hash,
    });

    await client.query(
      `UPDATE installments SET status = 'paid', updated_at = now() WHERE id = $1`,
      [installmentId],
    );
    await client.query(
      `UPDATE programs SET fund_disbursed = fund_disbursed + $2, updated_at = now() WHERE id = $1`,
      [inst.program_id, amount],
    );
    await notify(client, {
      userId: inst.student_id,
      applicationId: inst.application_id,
      kind: `disbursement_paid:${disb.id}`,
      title: `৳${amount} sent — ${inst.program_title}`,
      body: `Installment ${inst.seq} was paid by ${data.method} (ref ${data.ref}). Please confirm you received it.`,
    });
    await client.query('COMMIT');
    return { disbursement: disb, ledger: { id: entry.id, hash: entry.hash, prev_hash: prevHash } };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

/** Void with a reason: flags the row and APPENDS a 'void' entry — never deletes. */
export async function voidDisbursement(actor, disbursementId, { reason }) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [LEDGER_LOCK]);

    const d = await repo.disbursementContext(disbursementId, client);
    if (!d) throw err('Disbursement not found', 'NOT_FOUND', 404);
    assertProviderOwns(d, actor);
    if (d.voided) throw err('Already voided', 'ALREADY_VOIDED', 409);
    if (d.receipt_confirmed_at) throw err('The student has confirmed receiving this payment', 'RECEIPT_CONFIRMED', 409);

    const upd = await client.query(
      `UPDATE disbursements SET voided = TRUE, void_reason = $2, voided_by = $3, voided_at = now()
       WHERE id = $1 AND NOT voided AND receipt_confirmed_at IS NULL`,
      [disbursementId, reason, actor.id],
    );
    // 0 rows: voided or confirmed by someone else after the read above
    if (upd.rowCount !== 1) throw err('This payment was voided or confirmed in the meantime', 'ALREADY_VOIDED', 409);

    const nextInstallmentStatus = d.application_status === 'approved' && !d.renewal_terminated ? 'scheduled' : 'void';
    await client.query(
      `UPDATE installments SET status = $2, updated_at = now() WHERE id = $1`,
      [d.installment_id, nextInstallmentStatus],
    );
    await client.query(
      `UPDATE programs SET fund_disbursed = fund_disbursed - $2, updated_at = now() WHERE id = $1`,
      [d.program_id, d.amount],
    );

    const payload = {
      entry_type: 'void',
      disbursement_id: Number(disbursementId),
      installment_id: Number(d.installment_id),
      application_id: Number(d.application_id),
      program_id: Number(d.program_id),
      amount: Number(d.amount),
      method: d.method,
      ref: d.ref,
      paid_at: new Date(d.paid_at).toISOString(),
      reason,
    };
    const prevHash = (await repo.lastLedgerHash(client)) ?? GENESIS;
    const hash = entryHash(prevHash, payload);
    const entry = await repo.appendLedger(client, {
      entryType: 'void', disbursementId, payload, prevHash, hash,
    });

    await notify(client, {
      userId: d.student_id,
      applicationId: d.application_id,
      kind: `disbursement_voided:${disbursementId}`,
      title: `A payment record was voided — ${d.program_title}`,
      body: nextInstallmentStatus === 'scheduled'
        ? `Installment ${d.seq} (৳${d.amount}, ref ${d.ref}) was voided: ${reason}. It is back on the schedule.`
        : `Installment ${d.seq} (৳${d.amount}, ref ${d.ref}) was voided: ${reason}.`,
    });
    await client.query('COMMIT');
    return { voided: true, ledger: { id: entry.id, hash: entry.hash } };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Correct a wrong payment record (amount, method, reference, note) with a reason.
 * The row is updated AND an 'edit' entry is appended to the chain carrying the new
 * values + reason, so the ledger always holds the full history. Never deleted.
 */
export async function editDisbursement(actor, disbursementId, data) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [LEDGER_LOCK]);

    const d = await repo.disbursementContext(disbursementId, client);
    if (!d) throw err('Disbursement not found', 'NOT_FOUND', 404);
    assertProviderOwns(d, actor);
    if (d.voided) throw err('A voided payment cannot be edited', 'ALREADY_VOIDED', 409);
    if (d.receipt_confirmed_at) throw err('The student has confirmed receiving this payment', 'RECEIPT_CONFIRMED', 409);

    const next = {
      amount: data.amount ?? Number(d.amount),
      method: data.method ?? d.method,
      ref: data.ref ?? d.ref,
      note: data.note !== undefined ? (data.note || null) : d.note,
    };
    const changed = ['amount', 'method', 'ref', 'note'].filter((k) => (k === 'amount'
      ? Number(next.amount).toFixed(2) !== Number(d.amount).toFixed(2)
      : (next[k] ?? null) !== (d[k] ?? null)));
    if (!changed.length) throw err('Nothing was changed', 'NO_CHANGES', 400);

    const delta = Number(next.amount) - Number(d.amount);
    const total = Number(d.total_fund);
    if (delta > 0 && total > 0 && Number(d.fund_disbursed) + delta > total) {
      throw err('Programme fund exhausted', 'FUND_EXHAUSTED', 409, { remaining: total - Number(d.fund_disbursed) });
    }

    const materialChange = changed.some((k) => k !== 'note');

    const { rows } = await client.query(
      `UPDATE disbursements
       SET amount = $2, method = $3, ref = $4, note = $5,
           edited_at = now(), edit_count = edit_count + 1
       WHERE id = $1 AND NOT voided AND receipt_confirmed_at IS NULL
       RETURNING *`,
      [disbursementId, next.amount, next.method, next.ref, next.note],
    );
    if (!rows[0]) throw err('This payment was voided or confirmed in the meantime', 'ALREADY_VOIDED', 409);
    if (delta !== 0) {
      await client.query(
        `UPDATE programs SET fund_disbursed = fund_disbursed + $2, updated_at = now() WHERE id = $1`,
        [d.program_id, delta],
      );
    }

    const payload = {
      entry_type: 'edit',
      disbursement_id: Number(disbursementId),
      installment_id: Number(d.installment_id),
      application_id: Number(d.application_id),
      program_id: Number(d.program_id),
      amount: Number(next.amount),
      method: next.method,
      ref: next.ref,
      paid_at: new Date(d.paid_at).toISOString(),
      reason: data.reason,
    };
    const prevHash = (await repo.lastLedgerHash(client)) ?? GENESIS;
    const hash = entryHash(prevHash, payload);
    const entry = await repo.appendLedger(client, {
      entryType: 'edit', disbursementId, payload, prevHash, hash,
    });

    if (materialChange) {
      await notify(client, {
        userId: d.student_id,
        applicationId: d.application_id,
        kind: `disbursement_edited:${disbursementId}:${entry.id}`,
        title: `A payment record was corrected — ${d.program_title}`,
        body: `Installment ${d.seq} now reads ৳${Number(next.amount)} by ${next.method} (ref ${next.ref}). Reason: ${data.reason}.`,
      });
    }
    await client.query('COMMIT');
    return { disbursement: rows[0], changed, ledger: { id: entry.id, hash: entry.hash } };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

// ----------------------------------------------- ledger views + verify (M5.10)

export async function ledger(actor, filters) {
  const providerId = actor.role === 'provider' ? actor.id : null;
  const rows = await repo.ledgerView(filters, providerId);
  const total = rows.length ? Number(rows[0].total_count) : 0;
  return { items: rows.map(({ total_count, ...r }) => r), page: filters.page, limit: filters.limit, total };
}

export async function publicLedger(filters) {
  const rows = await repo.publicLedger(filters);
  const total = rows.length ? Number(rows[0].total_count) : 0;
  return { items: rows.map(({ total_count, ...r }) => r), page: filters.page, limit: filters.limit, total };
}

const PUBLIC_VERIFY_TTL_MS = 60 * 1000;
let publicVerifyCache = { value: null, expiresAt: 0 };
let publicVerifyInFlight = null;

/**
 * Public ledger integrity check (UX-01): runs the real chain walk + crossCheck
 * but exposes only `{ ok, checked_at, records_checked }` — no internal IDs or
 * payment rows. Cached for 60s with in-flight coalescing.
 */
export async function publicVerify({ force = false } = {}) {
  const now = Date.now();
  if (!force && publicVerifyCache.value && now < publicVerifyCache.expiresAt) {
    return publicVerifyCache.value;
  }
  if (!force && publicVerifyInFlight) return publicVerifyInFlight;

  publicVerifyInFlight = (async () => {
    const res = await verify({ role: 'admin' });
    const value = {
      ok: Boolean(res.ok),
      checked_at: res.checked_at || new Date().toISOString(),
      records_checked: Number(res.records_checked ?? res.checked ?? 0),
    };
    publicVerifyCache = { value, expiresAt: Date.now() + PUBLIC_VERIFY_TTL_MS };
    return value;
  })().finally(() => {
    publicVerifyInFlight = null;
  });

  return publicVerifyInFlight;
}

export function __resetPublicVerifyCache() {
  publicVerifyCache = { value: null, expiresAt: 0 };
  publicVerifyInFlight = null;
}

/**
 * "Verify ledger integrity" (FR-M3-01): (1) walk the whole chain recomputing every hash —
 * catches a rewritten or removed ledger entry; (2) compare every payment record with its
 * latest ledger entry — catches a payment changed or inserted directly in the database.
 * Providers see mismatches in their own programmes only (plus a count of the rest).
 */
export async function verify(actor = { role: 'admin' }) {
  const client = await getClient();
  let entries;
  let rows;
  try {
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    entries = await repo.allLedgerEntries(client);
    rows = await repo.allDisbursements(null, client);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  const chain = verifyChain(entries);
  const byId = new Map(rows.map((r) => [Number(r.id), r]));
  const all = crossCheck(entries, rows).map((m) => {
    const r = byId.get(m.disbursement_id);
    return { ...m, application_id: Number(r.application_id), program_title: r.program_title, student_name: r.student_name, provider_id: Number(r.provider_id) };
  });
  const mine = actor.role === 'provider' ? all.filter((m) => m.provider_id === actor.id) : all;
  return {
    ok: chain.ok && all.length === 0,
    checked_at: new Date().toISOString(),
    chain,
    records_checked: rows.length,
    mismatches: mine.map(({ provider_id, ...m }) => m),
    other_mismatches: all.length - mine.length,
  };
}

/** Provider/admin Disbursements page: scholars + programme funds. */
export async function scholarList(actor, filters) {
  const providerId = actor.role === 'provider' ? actor.id : null;
  const [rows, funds] = await Promise.all([repo.scholars(filters, providerId), repo.fundSummary(providerId)]);
  const fundOut = funds.map((f) => {
    const total = Number(f.total_fund);
    return {
      id: Number(f.id), title: f.title, scholars: f.scholars,
      total_fund: total, disbursed: Number(f.fund_disbursed),
      remaining: total > 0 ? total - Number(f.fund_disbursed) : null,
      still_scheduled: Number(f.still_scheduled),
    };
  });
  const scopedFunds = filters.program_id
    ? fundOut.filter((f) => f.id === Number(filters.program_id))
    : fundOut;
  return {
    scholars: rows.map((r) => ({ ...r, amount_paid: Number(r.amount_paid), amount_scheduled: Number(r.amount_scheduled) })),
    funds: fundOut,
    totals: {
      scholars: rows.length,
      without_schedule: rows.filter((r) => r.installments === 0 && !r.terminated).length,
      overdue: rows.reduce((n, r) => n + r.overdue, 0),
      disbursed: scopedFunds.reduce((n, f) => n + f.disbursed, 0),
      unconfirmed: rows.reduce((n, r) => n + r.unconfirmed, 0),
    },
  };
}

// ----------------------------------------------- student side (M5.12)

export async function confirmReceipt(actor, disbursementId) {
  const d = await repo.disbursementContext(disbursementId);
  if (!d) throw err('Disbursement not found', 'NOT_FOUND', 404);
  if (Number(d.student_id) !== actor.id) throw err('Not your payment', 'FORBIDDEN', 403);
  if (d.voided) throw err('This payment was voided', 'INVALID_STATUS', 409);
  const client = await getClient();
  try {
    const res = await client.query(
      `UPDATE disbursements SET receipt_confirmed_at = COALESCE(receipt_confirmed_at, now())
       WHERE id = $1 AND NOT voided`,
      [disbursementId],
    );
    if (res.rowCount !== 1) throw err('This payment was voided', 'INVALID_STATUS', 409);
  } finally {
    client.release();
  }
  return { confirmed: true, id: disbursementId };
}

export async function myPayments(actor) {
  const [rows, scholarships, history] = await Promise.all([
    repo.paymentsForStudent(actor.id),
    repo.scholarshipsForStudent(actor.id),
    repo.historyForStudent(actor.id),
  ]);
  const live = history.filter((h) => !h.voided);
  return {
    items: rows,
    scholarships: scholarships.map((sc) => ({ ...sc, verify_url: sc.award_code ? verifyUrl(sc.award_code) : null })),
    history,
    totals: {
      received: live.reduce((sum, h) => sum + Number(h.amount), 0),
      upcoming: rows.filter((r) => r.status === 'scheduled').length,
      to_confirm: live.filter((h) => !h.receipt_confirmed_at).length,
    },
  };
}

// ----------------------------------------------- award letters (M5.11)

export async function issueAward(actor, applicationId) {
  const ctx = await repo.appContext(applicationId);
  if (!ctx) throw err('Application not found', 'NOT_FOUND', 404);
  assertProviderOwns(ctx, actor);
  if (ctx.status !== 'approved') throw err('Award letters are for approved applications', 'NOT_APPROVED', 409);
  if (ctx.renewal_terminated) throw err('This scholarship was ended at renewal', 'SCHOLARSHIP_TERMINATED', 409);
  const existing = await repo.awardByApplication(applicationId);
  if (existing) return { award: existing, created: false };
  const code = crypto.randomBytes(10).toString('hex');
  const award = await repo.upsertAwardLetter(applicationId, code, actor.id);
  return { award, created: true };
}

/** The QR opens the public verification PAGE on the website (not the JSON API). */
export function verifyUrl(code) {
  return `${primaryClientUrl()}/verify/award/${code}`;
}

// Standard PDF fonts cover Latin-1 only; anything else (e.g. Bangla) would print as garbage.
const latin = (v) => String(v ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
const bdt = (n) => `BDT ${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

export async function awardPdf({ ctx, award, url, installments }) {
  const [{ default: PDFDocument }, { default: QRCode }] = await Promise.all([import('pdfkit'), import('qrcode')]);
  const qr = await QRCode.toBuffer(url, { margin: 1, width: 360, color: { dark: '#1E2A14', light: '#FFFFFF' } });
  const issued = new Date(award.issued_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka' });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: 'Alokdaar award letter', Author: 'Alokdaar' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width;
    const X = 56;
    const inner = W - X * 2;
    const ink = '#1E2A14';
    const muted = '#55604B';

    // header band
    doc.rect(0, 0, W, 96).fill(ink);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(22).text('Alokdaar', X + 56, 30);
    doc.font('Helvetica').fontSize(10).fillColor('#D9E4CF').text('Education aid, made transparent', X + 56, 58);
    drawBrandMark(doc, X, 27, 44);
    doc.roundedRect(W - X - 92, 34, 92, 28, 8).fill('#F2B705');
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(11).text('AWARDED', W - X - 92, 43, { width: 92, align: 'center' });

    let y = 130;
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(20).text('Scholarship Award Letter', X, y);
    y += 34;
    doc.font('Helvetica').fontSize(10).fillColor(muted)
      .text(`Issued ${issued}   |   Reference ${award.code.slice(0, 12).toUpperCase()}`, X, y);
    y += 34;

    doc.font('Helvetica').fontSize(12).fillColor(ink).text('This certifies that', X, y);
    y += 22;
    doc.font('Helvetica-Bold').fontSize(18).text(latin(ctx.student_name), X, y, { width: inner });
    y = doc.y + 10;
    doc.font('Helvetica').fontSize(12).text('has been awarded a scholarship under', X, y);
    y += 22;
    doc.font('Helvetica-Bold').fontSize(15).text(latin(ctx.program_title), X, y, { width: inner });
    y = doc.y + 4;
    doc.font('Helvetica').fontSize(11).fillColor(muted).text(`offered by ${latin(ctx.provider_name)}`, X, y, { width: inner });
    y = doc.y + 22;

    // award summary box
    const scheduled = installments.filter((i) => i.status !== 'void');
    const total = scheduled.reduce((sum, i) => sum + Number(i.amount), 0);
    const rows = [
      ['Amount per installment', bdt(ctx.amount_per_student)],
      ['Installments scheduled', scheduled.length ? `${scheduled.length} (total ${bdt(total)})` : 'To be scheduled by the provider'],
      ['Paid to', 'The student directly (bKash, Nagad, bank or cash)'],
    ];
    const rowHeights = rows.map(([k, v]) => {
      doc.font('Helvetica').fontSize(10);
      const kh = doc.heightOfString(k, { width: 170 });
      doc.font('Helvetica-Bold').fontSize(10);
      const vh = doc.heightOfString(String(v ?? ''), { width: inner - 206 });
      return Math.max(22, Math.ceil(Math.max(kh, vh)) + 8);
    });
    const boxH = 22 + rowHeights.reduce((sum, h) => sum + h, 0);
    doc.roundedRect(X, y, inner, boxH, 10).fill('#F6F3EA');
    let ry = y + 14;
    for (let i = 0; i < rows.length; i += 1) {
      const [k, v] = rows[i];
      doc.fillColor(muted).font('Helvetica').fontSize(10).text(k, X + 16, ry, { width: 170 });
      const leftBottom = doc.y;
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(10).text(v, X + 190, ry, { width: inner - 206 });
      const rightBottom = doc.y;
      ry = Math.max(ry + rowHeights[i], Math.max(leftBottom, rightBottom) + 6);
    }
    y = Math.max(y + boxH, ry + 8) + 22;

    doc.fillColor(ink).font('Helvetica').fontSize(10.5).text(
      'Every payment under this award is recorded on Alokdaar\'s tamper-evident disbursement ledger: '
      + 'each record carries a fingerprint of the one before it, so any change made outside the system is detected. '
      + 'You will be asked to confirm each payment you receive from your dashboard.',
      X, y, { width: inner, lineGap: 2 },
    );
    y = doc.y + 26;

    // QR block
    const qrSize = 130;
    const sealSize = 130;
    const textW = inner - qrSize - sealSize - 36;
    doc.image(qr, X, y, { width: qrSize, height: qrSize });
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(12).text('Check this letter is genuine', X + qrSize + 18, y + 4, { width: textW });
    doc.font('Helvetica').fontSize(10).fillColor(muted)
      .text('Scan the code, or open the link below. The page confirms the award, the programme and how much has been paid so far.',
        X + qrSize + 18, doc.y + 4, { width: textW, lineGap: 1 });
    doc.fillColor('#2F6B3A').fontSize(9).text(url, X + qrSize + 18, doc.y + 6, { width: textW, link: url, underline: true });
    drawSeal(doc, W - X - sealSize, y, sealSize);

    // footer — sits inside the bottom margin, so lift it or PDFKit starts a 2nd page
    doc.page.margins.bottom = 0;
    const fy = doc.page.height - 86;
    doc.moveTo(X, fy).lineTo(W - X, fy).lineWidth(0.6).strokeColor('#D5D9CC').stroke();
    doc.fillColor(muted).font('Helvetica').fontSize(8.5).text(
      'This letter is valid only while its verification page confirms it. Alokdaar and its providers never ask for a fee '
      + 'to issue, verify or release a scholarship. Report anyone who asks.',
      X, fy + 10, { width: inner, lineGap: 1.5 },
    );
    doc.end();
  });
}

/** Award letter: JSON summary, or the PDF (format=pdf). Student: own only. */
export async function awardLetter(actor, applicationId, format) {
  const ctx = await repo.appContext(applicationId);
  if (!ctx) throw err('Application not found', 'NOT_FOUND', 404);
  if (!['student', 'provider', 'admin'].includes(actor.role)) throw err('Forbidden', 'FORBIDDEN', 403);
  if (actor.role === 'student' && Number(ctx.student_id) !== actor.id) {
    throw err('Not your application', 'FORBIDDEN', 403);
  }
  if (actor.role === 'provider') assertProviderOwns(ctx, actor);
  const award = await repo.awardByApplication(applicationId);
  if (!award) throw err('No award letter issued yet', 'NOT_FOUND', 404);

  const url = verifyUrl(award.code);
  if (format !== 'pdf' && format !== 'html') {
    return { award: { ...award, verify_url: url }, program_title: ctx.program_title, student_name: ctx.student_name };
  }
  const [installments, provider] = await Promise.all([repo.installmentsFor(applicationId), repo.providerName(ctx.provider_id)]);
  const pdf = await awardPdf({ ctx: { ...ctx, provider_name: provider }, award, url, installments });
  return { pdf, filename: `alokdaar-award-${applicationId}.pdf` };
}

/** Public authenticity page data — initials only, never full PII (ARCH §8). */
export async function verifyAward(code) {
  const row = await repo.awardByCode(code);
  if (!row) return { valid: false };
  const progress = await repo.awardProgress(code);
  const initials = (row.student_name.match(/\p{L}[\p{L}\p{M}']*/gu) || ['?']).map((w) => w[0].toUpperCase()).join('. ') + '.';
  const terminated = Boolean(row.renewal_terminated);
  return {
    valid: row.application_status === 'approved' && !terminated,
    program_title: row.program_title,
    provider_name: row.provider_name,
    amount_per_student: row.amount_per_student,
    student: initials,
    issued_at: row.issued_at,
    application_status: terminated ? 'terminated' : row.application_status,
    terminated,
    installments: progress?.installments ?? 0,
    paid: progress?.paid ?? 0,
    amount_paid: Number(progress?.amount_paid ?? 0),
  };
}
