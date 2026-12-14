import crypto from 'crypto';

/**
 * Hash-chained ledger primitives (ARCHITECTURE §5.5) — pure and unit-testable.
 * Each entry stores its full payload; the chain hash covers a canonical,
 * key-order-independent serialisation, so any later edit to a stored payload
 * (or to prev_hash) breaks verification from that entry onward.
 */

export const GENESIS = 'GENESIS';

const FIELDS = [
  'entry_type', 'disbursement_id', 'installment_id', 'application_id',
  'program_id', 'amount', 'method', 'ref', 'paid_at', 'reason',
];

/** Canonical pipe-string over a fixed field order; numbers normalised. */
export function canonical(payload) {
  return FIELDS.map((f) => {
    const v = payload[f];
    if (v === undefined || v === null) return '';
    if (f === 'amount') return Number(v).toFixed(2);
    return String(v);
  }).join('|');
}

export function entryHash(prevHash, payload) {
  return crypto.createHash('sha256').update(`${prevHash}||${canonical(payload)}`).digest('hex');
}

/**
 * Walk entries (ordered by id ASC) recomputing the chain.
 * @returns {{ ok: boolean, entries: number, broken_at?: number, reason?: string }}
 */
export function verifyChain(entries) {
  let prev = GENESIS;
  for (const e of entries) {
    if (e.prev_hash !== prev) {
      return { ok: false, entries: entries.length, broken_at: Number(e.id), reason: 'prev_hash mismatch' };
    }
    if (entryHash(e.prev_hash, e.payload) !== e.hash) {
      return { ok: false, entries: entries.length, broken_at: Number(e.id), reason: 'payload hash mismatch' };
    }
    prev = e.hash;
  }
  return { ok: true, entries: entries.length };
}

const money = (v) => Number(v).toFixed(2);
const instant = (v) => (v ? new Date(v).getTime() : null);

/**
 * Compare each payment record with the LATEST ledger entry written for it.
 * The chain check above proves the ledger itself was not rewritten; this proves the
 * live `disbursements` rows still say what the ledger says. A row changed directly in
 * the database (amount, method, reference, date, void flag) or a payment that never
 * went through the ledger is reported here.
 *
 * @param {Array} entries        ledger entries ordered by id ASC (payload included)
 * @param {Array} disbursements  rows: id, installment_id, amount, method, ref, paid_at, voided, void_reason
 * @returns {Array<{disbursement_id:number, problem:string, fields?:string[], ledger_entry?:number}>}
 */
export function crossCheck(entries, disbursements) {
  const latest = new Map();
  for (const e of entries) latest.set(Number(e.disbursement_id), e);

  const issues = [];
  for (const d of disbursements) {
    const id = Number(d.id);
    const e = latest.get(id);
    if (!e) {
      issues.push({ disbursement_id: id, problem: 'missing_from_ledger' });
      continue;
    }
    const p = e.payload || {};
    const isVoid = e.entry_type === 'void';
    const fields = [];
    if (money(p.amount) !== money(d.amount)) fields.push('amount');
    if (String(p.method) !== String(d.method)) fields.push('method');
    if (String(p.ref) !== String(d.ref)) fields.push('ref');
    if (Number(p.installment_id) !== Number(d.installment_id)) fields.push('installment_id');
    if (instant(p.paid_at) !== instant(d.paid_at)) fields.push('paid_at');
    if (Boolean(d.voided) !== isVoid) fields.push('voided');
    else if (isVoid && (d.void_reason ?? null) !== (p.reason ?? null)) fields.push('void_reason');
    if (fields.length) {
      issues.push({ disbursement_id: id, problem: 'record_differs_from_ledger', fields, ledger_entry: Number(e.id) });
    }
  }
  return issues;
}
