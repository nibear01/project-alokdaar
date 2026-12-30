import crypto from 'crypto';

/**
 * Hash-chained ledger primitives (ARCHITECTURE §5.5) — pure and unit-testable.
 * Each entry stores its full payload; the chain hash covers a canonical,
 * key-order-independent serialisation, so any later edit to a stored payload
 * (or to prev_hash) breaks verification from that entry onward.
 */






// ============================================================================
// WHICH FIELDS ARE HASHED (DO NOT CHANGE THE ORDER)
// ============================================================================
// The "previous hash" of the very first entry, because nothing comes before it.
export const GENESIS = 'GENESIS';

// Which fields are part of the hash, and in which order. Do NOT change this list or the order:
// all old entries would then give a different hash and look broken.
const FIELDS = [
  'entry_type', 'disbursement_id', 'installment_id', 'application_id',
  'program_id', 'amount', 'method', 'ref', 'paid_at', 'reason',
];






// ============================================================================
// MAKE ONE HASH
// ============================================================================
/**
 * Canonical field serialisation over a fixed field order; numbers normalised.
 * Payloads without '|' keep the legacy pipe-joined format (preserving all
 * existing chain hashes); payloads containing '|' use a disjoint JSON encoding
 * with '|' escaped so no field can forge a delimiter boundary.
 */
export function canonical(payload) {
  const values = FIELDS.map((f) => {
    // 500, 500.0 and "500.00" must give the same hash, so an amount is always written with 2 decimals.
    const v = payload[f];
    if (v === undefined || v === null) return '';
    if (f === 'amount') return Number(v).toFixed(2);
    return String(v);
  });

  if (values.some((v) => v.includes('|'))) {
    return `v2:${JSON.stringify(values).replace(/\|/g, '\\u007c')}`;
  }
  return values.join('|');
}




// hash = SHA-256 of (previous hash + this entry). Because the previous hash is inside,
// changing one old entry changes every hash after it. This is the "chain".
// SHA-256 works one way only: easy to calculate, practically impossible to go back.
export function entryHash(prevHash, payload) {
  return crypto.createHash('sha256').update(`${prevHash}||${canonical(payload)}`).digest('hex');
}






// ============================================================================
// CHECK THE WHOLE CHAIN
// ============================================================================
/**
 * Walk entries (ordered by id ASC) recomputing the chain.
 * @returns {{ ok: boolean, entries: number, broken_at?: number, reason?: string }}
 */
// Calculates every hash again from the start and stops at the first one that does not match.
// broken_at is the id of that entry. Used by verify() in disbursements/service.js.
export function verifyChain(entries) {
  let prev = GENESIS;

  for (const e of entries) {
    // Someone removed an entry, or changed the order.
    if (e.prev_hash !== prev) {
      return { ok: false, entries: entries.length, broken_at: Number(e.id), reason: 'prev_hash mismatch' };
    }
    if (!e.payload || typeof e.payload !== 'object') {
      return { ok: false, entries: entries.length, broken_at: Number(e.id), reason: 'missing payload' };
    }
    if (e.entry_type !== undefined && e.entry_type !== e.payload.entry_type) {
      return { ok: false, entries: entries.length, broken_at: Number(e.id), reason: 'entry_type column mismatch' };
    }

    if (
      e.disbursement_id !== undefined
      && (e.disbursement_id === null || e.payload.disbursement_id == null || Number(e.disbursement_id) !== Number(e.payload.disbursement_id))
    ) {
      return { ok: false, entries: entries.length, broken_at: Number(e.id), reason: 'disbursement_id column mismatch' };
    }

    // Someone changed the content of this entry.
    if (entryHash(e.prev_hash, e.payload) !== e.hash) {
      return { ok: false, entries: entries.length, broken_at: Number(e.id), reason: 'payload hash mismatch' };
    }
    prev = e.hash;
  }

  return { ok: true, entries: entries.length };
}






// ============================================================================
// COMPARE THE LEDGER WITH THE PAYMENT TABLE
// ============================================================================
// Bring both sides to the same form before comparing: money with 2 decimals, dates as milliseconds.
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
  // A later entry overwrites the earlier one, so only the latest entry of each payment is left.
  const latest = new Map();

  for (const e of entries) {
    const colId = e.disbursement_id !== undefined ? Number(e.disbursement_id) : Number(e.payload?.disbursement_id);
    if (Number.isFinite(colId)) latest.set(colId, e);
  }

  const issues = [];

  // Do this for every d in `disbursements`.
  for (const d of disbursements) {
    const id = Number(d.id);
    const e = latest.get(id);

    // A payment without any ledger entry was put directly into the database.
    if (!e) {
      issues.push({ disbursement_id: id, problem: 'missing_from_ledger' });
      continue;
    }

    const p = e.payload || {};
    const isVoid = (e.entry_type ?? p.entry_type) === 'void';
    const fields = [];
    if (e.entry_type !== undefined && e.entry_type !== p.entry_type) fields.push('entry_type');
    if (e.disbursement_id !== undefined && Number(e.disbursement_id) !== Number(p.disbursement_id)) {
      fields.push('disbursement_id');
    }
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
