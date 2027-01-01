/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * installmentId   the id of a PLANNED payment
 * disbursementId  the id of a payment ALREADY MADE
 * applicationId   the id of the scholar's application
 * providerId      the provider's id (null = admin, who sees everything)
 * client          the connection of the running transaction. Use it, not query, inside one
 * forUpdate       true = lock the row until the transaction ends
 * rows            the list the database gives back. rows[0] = the first one
 * i, d, a, p, u   short table names: installments, disbursements, applications, programs, users
 */

import { query } from '../../config/db.js';










// ============================================================================
// INSTALLMENTS
// CODE SEGMENT 63 - load a row together with its owner, so the service can check permission first.
// ============================================================================
/** Application + programme + student context for installment/award operations. */
// forUpdate adds FOR UPDATE, which locks the row until the transaction ends.
// It is used when we are going to change something based on what we read here.
// Database: reads renewals, applications, programs, users.
export async function appContext(applicationId, client, { forUpdate = false } = {}) {
  const run = client ? client.query.bind(client) : query;



  const { rows } = await run(
    `SELECT a.id, a.student_id, a.status, a.program_id,
            p.title AS program_title, p.provider_id, p.amount_per_student,
            p.total_fund, p.fund_disbursed, p.location_district,
            u.name AS student_name,
            EXISTS (SELECT 1 FROM renewals r WHERE r.application_id = a.id AND r.status = 'terminated') AS renewal_terminated
     FROM applications a
     JOIN programs p ON p.id = a.program_id
     JOIN users u ON u.id = a.student_id
     WHERE a.id = $1${forUpdate ? ' FOR UPDATE OF a' : ''}`,
    [applicationId],
  );



  return rows[0] || null;
}










// "AND NOT d.voided" is inside the JOIN and not in the WHERE. In the WHERE it would remove
// installments that have no payment yet. Here they stay in the list with empty payment columns.
// Database: reads installments, disbursements.
export async function installmentsFor(applicationId) {
  const { rows } = await query(
    `SELECT i.*, d.id AS disbursement_id, d.amount AS paid_amount, d.method, d.ref, d.paid_at,
            d.receipt_confirmed_at, d.voided
     FROM installments i
     LEFT JOIN disbursements d ON d.installment_id = i.id AND NOT d.voided
     WHERE i.application_id = $1
     ORDER BY i.seq`,
    [applicationId],
  );



  return rows;
}










// Saves the installments one by one, inside the caller's transaction.
// Database: adds rows to installments.
export async function insertInstallments(client, applicationId, items) {
  const out = [];



  for (const it of items) {
    const { rows } = await client.query(
      `INSERT INTO installments (application_id, seq, amount, due_date)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [applicationId, it.seq, it.amount, it.due_date],
    );



    out.push(rows[0]);
  }



  return out;
}










// One installment with its application and programme, everything disburse() needs for its checks.
// Database: reads installments, applications, programs.
export async function installmentContext(installmentId, client, { forUpdate = false } = {}) {
  const run = client ? client.query.bind(client) : query;



  const { rows } = await run(
    `SELECT i.*, a.student_id, a.program_id, a.status AS application_status,
            p.provider_id, p.title AS program_title, p.total_fund, p.fund_disbursed,
            p.location_district
     FROM installments i
     JOIN applications a ON a.id = i.application_id
     JOIN programs p ON p.id = a.program_id
     WHERE i.id = $1${forUpdate ? ' FOR UPDATE OF i' : ''}`,
    [installmentId],
  );



  return rows[0] || null;
}










// ============================================================================
// DISBURSEMENTS
// ============================================================================
// Same idea, but starting from a payment. Used by void, edit and confirm receipt.
// Database: reads renewals, disbursements, installments, applications, programs.
export async function disbursementContext(disbursementId, client) {
  const run = client ? client.query.bind(client) : query;



  const { rows } = await run(
    `SELECT d.*, i.application_id, i.seq, i.amount AS installment_amount,
            a.student_id, a.program_id, a.status AS application_status,
            EXISTS (SELECT 1 FROM renewals r WHERE r.application_id = a.id AND r.status = 'terminated') AS renewal_terminated,
            p.provider_id, p.title AS program_title,
            p.total_fund, p.fund_disbursed
     FROM disbursements d
     JOIN installments i ON i.id = d.installment_id
     JOIN applications a ON a.id = i.application_id
     JOIN programs p ON p.id = a.program_id
     WHERE d.id = $1`,
    [disbursementId],
  );



  return rows[0] || null;
}










// ============================================================================
// LEDGER (HASH CHAIN)
// ============================================================================
/** Append one entry to the chain. Caller holds the advisory lock. */
// Database: adds rows to ledger_entries.
export async function appendLedger(client, { entryType, disbursementId, payload, prevHash, hash }) {
  const { rows } = await client.query(
    `INSERT INTO ledger_entries (entry_type, disbursement_id, payload, prev_hash, hash)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, hash`,
    [entryType, disbursementId, JSON.stringify(payload), prevHash, hash],
  );



  return rows[0];
}










// The hash of the newest entry. The next entry has to continue from it.
// null = the ledger is still empty, and then GENESIS is used.
// Database: reads ledger_entries.
export async function lastLedgerHash(client) {
  const { rows } = await client.query(
    `SELECT hash FROM ledger_entries ORDER BY id DESC LIMIT 1`,
  );
  return rows[0]?.hash ?? null;
}










// The whole ledger, oldest first. The order matters, because each entry depends on the one before.
// Database: reads ledger_entries.
export async function allLedgerEntries(client) {
  const run = client ? client.query.bind(client) : query;



  const { rows } = await run(
    `SELECT id, entry_type, disbursement_id, payload, prev_hash, hash, created_at
     FROM ledger_entries ORDER BY id ASC`,
  );



  return rows;
}










/** Provider/admin ledger view with business context. */
// Provider: only own programmes. Admin: providerId is null, so that filter is not added.
// Database: reads ledger_entries, disbursements, installments, applications, programs, users.
export async function ledgerView({ program_id, page, limit }, providerId) {
  const where = ['TRUE'];
  const params = [];
  if (program_id) { params.push(program_id); where.push(`a.program_id = $${params.length}`); }
  if (providerId) { params.push(providerId); where.push(`p.provider_id = $${params.length}`); }
  params.push(limit, (page - 1) * limit);



  const { rows } = await query(
    `SELECT le.id, le.entry_type, le.payload, le.prev_hash, le.hash, le.created_at,
            p.title AS program_title, u.name AS student_name,
            count(*) OVER() AS total_count
     FROM ledger_entries le
     JOIN disbursements d ON d.id = le.disbursement_id
     JOIN installments i ON i.id = d.installment_id
     JOIN applications a ON a.id = i.application_id
     JOIN programs p ON p.id = a.program_id
     JOIN users u ON u.id = a.student_id
     WHERE ${where.join(' AND ')}
     ORDER BY le.id DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );



  return rows;
}










/** Public ledger: confirmation only, no student PII (ARCHITECTURE §8). */
// Anyone can see this, so there are no names here: only the month, programme, district and amount.
// Database: reads ledger_entries, disbursements, installments, applications, programs.
export async function publicLedger({ program_id, page, limit }) {
  const where = ['TRUE'];
  const params = [];



  if (program_id) {
    params.push(program_id);
    where.push(`a.program_id = $${params.length}`);
  }



  params.push(limit, (page - 1) * limit);



  const { rows } = await query(
    `SELECT le.id, le.entry_type,
            left(le.hash, 12) AS hash_prefix,
            (le.payload->>'amount')::numeric AS amount,
            to_char(le.created_at, 'YYYY-MM') AS month,
            p.title AS program_title, p.location_district AS district,
            count(*) OVER() AS total_count
     FROM ledger_entries le
     JOIN disbursements d ON d.id = le.disbursement_id
     JOIN installments i ON i.id = d.installment_id
     JOIN applications a ON a.id = i.application_id
     JOIN programs p ON p.id = a.program_id
     WHERE ${where.join(' AND ')}
     ORDER BY le.id DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );



  return rows;
}










// ============================================================================
// STUDENT PAYMENTS
// ============================================================================
/** Student payment history across all their applications (M5.12). */
// Database: reads installments, applications, programs, disbursements.
export async function paymentsForStudent(studentId) {
  const { rows } = await query(
    `SELECT i.id AS installment_id, i.seq, i.amount, i.due_date, i.status,
            a.id AS application_id, p.title AS program_title,
            d.id AS disbursement_id, d.amount AS paid_amount, d.method, d.ref, d.paid_at, d.receipt_confirmed_at
     FROM installments i
     JOIN applications a ON a.id = i.application_id
     JOIN programs p ON p.id = a.program_id
     LEFT JOIN disbursements d ON d.installment_id = i.id AND NOT d.voided
     WHERE a.student_id = $1
     ORDER BY i.due_date, i.seq`,
    [studentId],
  );



  return rows;
}










// ============================================================================
// AWARD LETTERS
// ============================================================================
// An application can have only one letter. If two requests come together, the second one gets the
// existing letter back. DO UPDATE changes nothing here, it is needed because RETURNING gives
// no row with DO NOTHING.
// Database: adds rows to award_letters.
export async function upsertAwardLetter(applicationId, code, issuedBy) {
  const { rows } = await query(
    `INSERT INTO award_letters (application_id, code, issued_by)
     VALUES ($1, $2, $3)
     ON CONFLICT (application_id) DO UPDATE SET application_id = EXCLUDED.application_id
     RETURNING *`,
    [applicationId, code, issuedBy],
  );



  return rows[0];
}










// Database: reads award_letters.
export async function awardByApplication(applicationId) {
  const { rows } = await query(
    `SELECT * FROM award_letters WHERE application_id = $1`, [applicationId],
  );
  return rows[0] || null;
}










// Finds an award from the code in the QR. Also tells if the scholarship was ended later.
// Database: reads renewals, award_letters, applications, programs, users.
export async function awardByCode(code) {
  const { rows } = await query(
    `SELECT al.code, al.issued_at, a.status AS application_status,
            EXISTS (SELECT 1 FROM renewals r WHERE r.application_id = a.id AND r.status = 'terminated') AS renewal_terminated,
            p.title AS program_title, p.amount_per_student,
            u.name AS student_name, pu.name AS provider_name
     FROM award_letters al
     JOIN applications a ON a.id = al.application_id
     JOIN programs p ON p.id = a.program_id
     JOIN users u ON u.id = a.student_id
     JOIN users pu ON pu.id = p.provider_id
     WHERE al.code = $1`,
    [code],
  );



  return rows[0] || null;
}



// ----------------------------------------------- FR-M3-01 completion (edits, verify, screens)

// ============================================================================
// DATA FOR THE PAYMENT SCREENS
// ============================================================================
/** Every payment row, for the integrity cross-check (optionally one provider's only). */
// "$1::bigint IS NULL OR ..." = if no provider is given, take everything.
// Database: reads disbursements, installments, applications, programs, users.
export async function allDisbursements(providerId = null, client = null) {
  const run = client ? client.query.bind(client) : query;



  const { rows } = await run(
    `SELECT d.id, d.installment_id, d.amount, d.method, d.ref, d.paid_at, d.voided, d.void_reason,
            p.provider_id, p.title AS program_title, u.name AS student_name, a.id AS application_id
     FROM disbursements d
     JOIN installments i ON i.id = d.installment_id
     JOIN applications a ON a.id = i.application_id
     JOIN programs p ON p.id = a.program_id
     JOIN users u ON u.id = a.student_id
     WHERE ($1::bigint IS NULL OR p.provider_id = $1)
     ORDER BY d.id`,
    [providerId],
  );



  return rows;
}










/** All payment records of one application — live, voided and edited — newest first. */
// Database: reads disbursements, installments, users.
export async function paymentsForApplication(applicationId) {
  const { rows } = await query(
    `SELECT d.id, d.installment_id, i.seq, d.amount, d.method, d.ref, d.note, d.paid_at,
            d.voided, d.void_reason, d.voided_at, d.edited_at, d.edit_count,
            d.receipt_confirmed_at, cu.name AS recorded_by, vu.name AS voided_by_name
     FROM disbursements d
     JOIN installments i ON i.id = d.installment_id
     LEFT JOIN users cu ON cu.id = d.created_by
     LEFT JOIN users vu ON vu.id = d.voided_by
     WHERE i.application_id = $1
     ORDER BY d.paid_at DESC, d.id DESC`,
    [applicationId],
  );



  return rows;
}










/** The ledger trail (payments, edits, voids) of one application, oldest first. */
// Database: reads ledger_entries, disbursements, installments.
export async function ledgerForApplication(applicationId) {
  const { rows } = await query(
    `SELECT le.id, le.entry_type, le.disbursement_id, le.payload, le.hash, le.created_at
     FROM ledger_entries le
     JOIN disbursements d ON d.id = le.disbursement_id
     JOIN installments i ON i.id = d.installment_id
     WHERE i.application_id = $1
     ORDER BY le.id`,
    [applicationId],
  );



  return rows;
}










// CODE SEGMENT 64 - a search list: q is matched with ILIKE, and providerId limits it to the caller's own rows.
/** Approved scholars with their schedule progress (provider: own programmes). */
// FILTER (WHERE ...) counts only the matching rows, so one query gives paid, overdue, on hold together.
// Overdue uses the Dhaka date, because the server may be running in another time zone.
// Scholars without a schedule come first, as they are the ones that still need work.
// Database: reads renewals, disbursements, installments, applications, programs, users, award_letters.
export async function scholars({ program_id, q }, providerId) {
  const { rows } = await query(
    `SELECT a.id AS application_id, a.decided_at, u.name AS student_name,
            p.id AS program_id, p.title AS program_title, p.amount_per_student,
            al.code AS award_code,
            EXISTS (SELECT 1 FROM renewals r WHERE r.application_id = a.id AND r.status = 'terminated') AS terminated,
            count(i.id) FILTER (WHERE i.status <> 'void')::int           AS installments,
            count(i.id) FILTER (WHERE i.status = 'paid')::int            AS paid,
            count(i.id) FILTER (WHERE i.status = 'scheduled' AND NOT i.on_hold AND i.due_date < (now() AT TIME ZONE 'Asia/Dhaka')::date)::int AS overdue,
            count(i.id) FILTER (WHERE i.status = 'scheduled' AND i.on_hold)::int AS on_hold,
            COALESCE(sum(i.amount) FILTER (WHERE i.status <> 'void'), 0) AS amount_scheduled,
            COALESCE((SELECT sum(d.amount) FROM disbursements d JOIN installments i2 ON i2.id = d.installment_id
                      WHERE i2.application_id = a.id AND NOT d.voided), 0) AS amount_paid,
            (SELECT count(*) FROM disbursements d JOIN installments i2 ON i2.id = d.installment_id
             WHERE i2.application_id = a.id AND NOT d.voided AND d.receipt_confirmed_at IS NULL)::int AS unconfirmed,
            min(i.due_date) FILTER (WHERE i.status = 'scheduled')        AS next_due
     FROM applications a
     JOIN programs p ON p.id = a.program_id
     JOIN users u ON u.id = a.student_id
     LEFT JOIN award_letters al ON al.application_id = a.id
     LEFT JOIN installments i ON i.application_id = a.id
     WHERE a.status = 'approved'
       AND ($1::bigint IS NULL OR p.provider_id = $1)
       AND ($2::bigint IS NULL OR p.id = $2)
       AND ($3::text IS NULL OR u.name ILIKE '%' || $3 || '%' OR p.title ILIKE '%' || $3 || '%')
     GROUP BY a.id, u.id, p.id, al.code
     ORDER BY (count(i.id) FILTER (WHERE i.status <> 'void') = 0) DESC,
              min(i.due_date) FILTER (WHERE i.status = 'scheduled') NULLS LAST, u.name`,
    [providerId, program_id ?? null, q || null],
  );



  return rows;
}










// CODE SEGMENT 65 - a totals query for summary cards (sum / count with FILTER).
/** Programme funds: budget, disbursed so far, what the approved schedules still need. */
// Database: reads installments, applications, programs.
export async function fundSummary(providerId) {
  const { rows } = await query(
    `SELECT p.id, p.title, p.total_fund, p.fund_disbursed,
            COALESCE((SELECT sum(i.amount) FROM installments i JOIN applications a ON a.id = i.application_id
                      WHERE a.program_id = p.id AND a.status = 'approved' AND i.status = 'scheduled'), 0) AS still_scheduled,
            (SELECT count(*) FROM applications a WHERE a.program_id = p.id AND a.status = 'approved')::int AS scholars
     FROM programs p
     WHERE p.status <> 'draft' AND ($1::bigint IS NULL OR p.provider_id = $1)
       AND EXISTS (SELECT 1 FROM applications a WHERE a.program_id = p.id AND a.status = 'approved')
     ORDER BY p.title`,
    [providerId],
  );



  return rows;
}










/** A student's scholarships (approved, or with any payment history) + award codes. */
// Database: reads applications, programs, users, award_letters, installments.
export async function scholarshipsForStudent(studentId) {
  const { rows } = await query(
    `SELECT a.id AS application_id, a.status, a.decided_at, p.id AS program_id, p.title AS program_title,
            p.amount_per_student, pu.name AS provider_name, al.code AS award_code, al.issued_at
     FROM applications a
     JOIN programs p ON p.id = a.program_id
     JOIN users pu ON pu.id = p.provider_id
     LEFT JOIN award_letters al ON al.application_id = a.id
     WHERE a.student_id = $1
       AND (a.status = 'approved' OR EXISTS (SELECT 1 FROM installments i WHERE i.application_id = a.id))
     ORDER BY a.decided_at DESC NULLS LAST, a.id DESC`,
    [studentId],
  );



  return rows;
}










/** Every payment record a student ever had, voided ones included (with reasons). */
// Database: reads disbursements, installments, applications, programs.
export async function historyForStudent(studentId) {
  const { rows } = await query(
    `SELECT d.id, i.application_id, i.seq, d.amount, d.method, d.ref, d.paid_at, d.voided,
            d.void_reason, d.voided_at, d.edited_at, d.edit_count, d.receipt_confirmed_at,
            p.title AS program_title
     FROM disbursements d
     JOIN installments i ON i.id = d.installment_id
     JOIN applications a ON a.id = i.application_id
     JOIN programs p ON p.id = a.program_id
     WHERE a.student_id = $1
     ORDER BY d.paid_at DESC, d.id DESC`,
    [studentId],
  );



  return rows;
}










/** Public verify page: payout progress for one award (amounts only, no PII). */
// Database: reads disbursements, installments, award_letters.
export async function awardProgress(code) {
  const { rows } = await query(
    `SELECT count(i.id) FILTER (WHERE i.status <> 'void')::int AS installments,
            count(i.id) FILTER (WHERE i.status = 'paid')::int AS paid,
            COALESCE((SELECT sum(d.amount) FROM disbursements d JOIN installments i2 ON i2.id = d.installment_id
                      WHERE i2.application_id = al.application_id AND NOT d.voided), 0) AS amount_paid
     FROM award_letters al
     LEFT JOIN installments i ON i.application_id = al.application_id
     WHERE al.code = $1
     GROUP BY al.application_id`,
    [code],
  );



  return rows[0] || null;
}










// Database: reads users.
export async function providerName(providerId) {
  const { rows } = await query(
    `SELECT name FROM users WHERE id = $1`,
    [providerId],
  );



  return rows[0]?.name || 'Alokdaar provider';
}
