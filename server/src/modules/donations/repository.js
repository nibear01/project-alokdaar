/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * id, programId, donorId  the ids used to find rows
 * rows                    the list the database gives back. rows[0] = the first one
 * d                       short name for the donations table
 * x                       the donations table again, to count all payments of one monthly gift
 * p, u, r                 short table names: programs, users, receipts
 * recurring               true = this is the first donation of a monthly gift
 * renewal_of              the id of that first donation (filled = a later month)
 * recurring_state         active, paused or cancelled
 * tran_id                 our order number for the payment
 */

import { query } from '../../config/db.js';










// ============================================================================
// CAMPAIGN PAGES
// CODE SEGMENT 100 - a public list with pages.
// ============================================================================
/** Public campaign cards: open programs + funding progress (FR-DN-01). */
// fund_raised comes from the programme row. donor_count counts each person once: 'u:' + user id for
// accounts and 'g:' + donation id for guests, because guests have no id of their own.
// Database: reads donations, programs, users.
export async function listCampaigns({ closing_soon, page, limit }) {
  const where = [`p.status = 'open'`];
  if (closing_soon === 'true') {
    where.push(`p.deadline IS NOT NULL AND p.deadline < now() + interval '14 days'`);
  }
  const params = [limit, (page - 1) * limit];



  const { rows } = await query(
    `SELECT p.id, p.title, p.description, p.location_district, p.deadline,
            p.total_fund, p.fund_raised, p.amount_per_student, p.seats, p.seats_available,
            u.name AS provider_name,
            (SELECT count(DISTINCT COALESCE('u:' || d.donor_id::text, 'g:' || d.id::text)) FROM donations d
              WHERE d.program_id = p.id AND d.status = 'confirmed') AS donor_count,
            count(*) OVER() AS total_count
     FROM programs p
     JOIN users u ON u.id = p.provider_id
     WHERE ${where.join(' AND ')}
     ORDER BY p.deadline ASC NULLS LAST, p.id
     LIMIT $1 OFFSET $2`,
    params,
  );



  return rows;
}










// Draft programmes are not public, so they are "not found" here.
// Database: reads programs, users.
export async function campaignDetail(programId) {
  const { rows } = await query(
    `SELECT p.id, p.title, p.description, p.location_district, p.deadline, p.status,
            p.total_fund, p.fund_raised, p.amount_per_student, p.seats, p.seats_available,
            u.name AS provider_name, p.provider_id
     FROM programs p JOIN users u ON u.id = p.provider_id
     WHERE p.id = $1 AND p.status <> 'draft'`,
    [programId],
  );



  return rows[0] || null;
}










/** Anonymise a donor display name: "First L." for multi-word names, "First" for single-word. */
export function formatDonorLabel(rawName) {
  const parts = String(rawName || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0];
  const initial = Array.from(parts[parts.length - 1])[0];
  return `${parts[0]} ${initial}.`;
}










/** Recent donations for a campaign page — anonymised (FR-DN-02, PII rule §8). */
// Database: reads donations, users.
export async function recentDonations(programId, limit = 8) {
  const { rows } = await query(
    `SELECT d.amount, (d.recurring OR d.renewal_of IS NOT NULL) AS recurring,
            d.renewal_of, d.confirmed_at, d.anonymous,
            COALESCE(u.name, d.donor_name) AS raw_name
     FROM donations d
     LEFT JOIN users u ON u.id = d.donor_id
     WHERE d.program_id = $1 AND d.status = 'confirmed'
     ORDER BY d.confirmed_at DESC
     LIMIT $2`,
    [programId, limit],
  );



  return rows.map(({ anonymous, raw_name, ...r }) => ({
    ...r,
    donor_label: anonymous ? null : formatDonorLabel(raw_name),
  }));
}










// Donations without a programme (program_id IS NULL) belong to the general fund.
// Database: reads donations.
export async function generalFundStats() {
  const { rows } = await query(
    `SELECT COALESCE(sum(amount), 0) AS raised,
            count(*) AS donations
     FROM donations WHERE program_id IS NULL AND status = 'confirmed'`,
  );



  return rows[0];
}










// Database: reads users.
export async function findUserContact(userId) {
  const { rows } = await query(`SELECT name, email, phone FROM users WHERE id = $1`, [userId]);
  return rows[0] || null;
}










// ============================================================================
// DONATION RECORD: CREATE, FIND, CONFIRM
// CODE SEGMENT 101 - a plain INSERT ... RETURNING *.
// ============================================================================
// Saved as "pending" by the database default. No money is counted yet, only confirm() does that.
// Database: adds rows to donations.
export async function insert(data) {
  const { rows } = await query(
    `INSERT INTO donations
       (donor_id, program_id, amount, tip_amount, recurring, recurring_state,
        anonymous, donor_name, donor_email, donor_phone, tran_id, renewal_of)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     RETURNING *`,
    [
      data.donor_id, data.program_id, data.amount, data.tip_amount,
      data.recurring, null,
      data.anonymous, data.donor_name, data.donor_email, data.donor_phone, data.tran_id,
      data.renewal_of ?? null,
    ],
  );



  return rows[0];
}










/** Store the gateway's reference (e.g. ShurjoPay sp_order_id) on a pending order. */
// Database: changes donations.
export async function setGatewayPayload(id, payload) {
  await query(
    `UPDATE donations SET gateway_payload = $2, updated_at = now() WHERE id = $1 AND status = 'pending'`,
    [id, JSON.stringify(payload)],
  );
}










// tran_id is our own order number. The gateway sends it back so we can find the donation again.
// Database: reads donations.
export async function findByTranId(tranId, client) {
  const run = client ? client.query.bind(client) : query;
  const { rows } = await run(`SELECT * FROM donations WHERE tran_id = $1`, [tranId]);
  return rows[0] || null;
}










// ->> reads one value as text out of the JSON column.
// Database: reads donations.
export async function findBySpOrderId(spOrderId) {
  const { rows } = await query(
    `SELECT * FROM donations WHERE gateway_payload->>'sp_order_id' = $1 ORDER BY id DESC LIMIT 1`,
    [spOrderId],
  );



  return rows[0] || null;
}










// One donation with its receipt, programme and account name. Permission is checked in the service.
// Database: reads users, donations, receipts, programs.
export async function findById(id) {
  const { rows } = await query(
    `SELECT d.*, r.receipt_no, r.issued_at AS receipt_issued_at, p.title AS program_title,
            (SELECT name FROM users WHERE id = d.donor_id) AS account_name,
            (SELECT email FROM users WHERE id = d.donor_id) AS account_email,
            p.status AS program_status
     FROM donations d
     LEFT JOIN receipts r ON r.donation_id = d.id
     LEFT JOIN programs p ON p.id = d.program_id
     WHERE d.id = $1`,
    [id],
  );



  return rows[0] || null;
}










// CODE SEGMENT 102 - add money exactly once: the status check in WHERE makes a repeated gateway message harmless.
/** Confirm inside a tx: donation row (idempotent), fund increment, receipt. */
// This is the only place where a donation becomes real money in the system.
// The WHERE accepts only pending/failed rows. If the gateway calls twice, the second call
// changes 0 rows, returns null, and the fund does not go up again.
// Database: adds rows to receipts; changes donations, programs.
export async function confirm(client, donation, { valId, payload }) {
  const { rows } = await client.query(
    `UPDATE donations
     SET status = 'confirmed', val_id = $2, gateway_payload = $3,
         recurring_state = CASE
           WHEN recurring AND renewal_of IS NULL THEN COALESCE(recurring_state, 'active')
           ELSE recurring_state
         END,
         confirmed_at = now(), updated_at = now()
     WHERE id = $1 AND status IN ('pending', 'failed') -- a validated payment always wins over an earlier failure
     RETURNING *`,
    [donation.id, valId ?? null, payload ? JSON.stringify(payload) : null],
  );



  if (!rows[0]) return null; // raced — already processed



  // Only the donation is added to the fund. The tip is for Alokdaar and is not included.
  if (donation.program_id) {
    await client.query(
      `UPDATE programs SET fund_raised = fund_raised + $2, updated_at = now() WHERE id = $1`,
      [donation.program_id, donation.amount],
    );
  }



  // The id is filled with zeros to 6 digits, for example RCP-2026-000042.
  const receiptNo = `RCP-${new Date().getFullYear()}-${String(donation.id).padStart(6, '0')}`;



  await client.query(
    `INSERT INTO receipts (donation_id, receipt_no) VALUES ($1, $2)
     ON CONFLICT (donation_id) DO NOTHING`,
    [donation.id, receiptNo],
  );



  return { ...rows[0], receipt_no: receiptNo };
}










// Only a pending donation can fail. A confirmed one can never be turned back by a late message.
// Database: changes donations.
export async function markFailed(tranId, payload) {
  const { rows } = await query(
    `UPDATE donations
     SET status = 'failed', gateway_payload = $2, updated_at = now()
     WHERE tran_id = $1 AND status = 'pending'
     RETURNING id`,
    [tranId, payload ? JSON.stringify(payload) : null],
  );



  return rows[0] || null;
}










// ============================================================================
// DONOR PAGES
// ============================================================================
// A monthly gift is one "first" donation, and later months point to it with renewal_of.
// So its last payment = the newest among itself and everything that points to it.
// Database: reads donations, programs, receipts.
export async function listMine(donorId, { page, limit }) {
  const { rows } = await query(
    `SELECT d.id, d.program_id, p.title AS program_title, d.amount, d.tip_amount,
            d.recurring, d.recurring_state, d.status, d.tran_id, d.confirmed_at,
            d.created_at, r.receipt_no, d.renewal_of,
            CASE WHEN d.recurring AND d.renewal_of IS NULL AND d.status = 'confirmed' THEN
              (SELECT max(x.confirmed_at) FROM donations x
                WHERE (x.id = d.id OR x.renewal_of = d.id) AND x.status = 'confirmed') + interval '1 month'
            END AS next_due_at,
            CASE WHEN d.recurring AND d.renewal_of IS NULL THEN
              (SELECT count(*) FROM donations x WHERE (x.id = d.id OR x.renewal_of = d.id) AND x.status = 'confirmed')
            END AS months_paid,
            count(*) OVER() AS total_count
     FROM donations d
     LEFT JOIN programs p ON p.id = d.program_id
     LEFT JOIN receipts r ON r.donation_id = d.id
     WHERE d.donor_id = $1
     ORDER BY d.created_at DESC
     LIMIT $2 OFFSET $3`,
    [donorId, limit, (page - 1) * limit],
  );



  return rows;
}










// Monthly gifts that are still active or paused, for the top of the My donations page.
// Database: reads donations, programs, receipts.
export async function listMineRecurring(donorId) {
  const { rows } = await query(
    `SELECT d.id, d.program_id, p.title AS program_title, d.amount, d.tip_amount,
            d.recurring, d.recurring_state, d.status, d.tran_id, d.confirmed_at,
            d.created_at, r.receipt_no, d.renewal_of,
            (SELECT max(x.confirmed_at) FROM donations x
              WHERE (x.id = d.id OR x.renewal_of = d.id) AND x.status = 'confirmed') + interval '1 month' AS next_due_at,
            (SELECT count(*) FROM donations x
              WHERE (x.id = d.id OR x.renewal_of = d.id) AND x.status = 'confirmed') AS months_paid
     FROM donations d
     LEFT JOIN programs p ON p.id = d.program_id
     LEFT JOIN receipts r ON r.donation_id = d.id
     WHERE d.donor_id = $1 AND d.status = 'confirmed' AND d.recurring = TRUE AND d.renewal_of IS NULL
       AND d.recurring_state IN ('active', 'paused')
     ORDER BY d.created_at DESC`,
    [donorId],
  );



  return rows;
}










// Totals over ALL confirmed donations, not only the page that is shown.
// -1 stands for the general fund, because DISTINCT count would skip NULL.
// Database: reads donations.
export async function listMineSummary(donorId) {
  const { rows } = await query(
    `SELECT COALESCE(sum(amount), 0) AS total_given,
            count(*)::int AS confirmed_count,
            count(DISTINCT COALESCE(program_id, -1))::int AS programmes_count
     FROM donations
     WHERE donor_id = $1 AND status = 'confirmed'`,
    [donorId],
  );



  return rows[0] || { total_given: 0, confirmed_count: 0, programmes_count: 0 };
}










// ============================================================================
// MONTHLY GIVING AND IMPACT
// ============================================================================
// donor_id in the WHERE = only your own. A cancelled gift cannot be started again.
// Database: changes donations.
export async function setRecurringState(donorId, id, state) {
  const { rows } = await query(
    `UPDATE donations
     SET recurring_state = $3, updated_at = now()
     WHERE id = $1 AND donor_id = $2 AND status = 'confirmed' AND recurring = TRUE AND renewal_of IS NULL
       AND recurring_state IS DISTINCT FROM 'cancelled'
     RETURNING id, recurring_state`,
    [id, donorId, state],
  );



  return rows[0] || null;
}










/** Donor "My impact" (FR-DN-07): anonymised outcomes in programs I funded. */
// WITH makes named temporary results: first my programmes, then the approved students in them.
// The average grade is shown only for 3 or more students. With fewer, a donor could guess
// whose grade it is. GPA out of 5 is scaled to 4 here, only so that an average is possible.
// Database: reads donations, applications, programs, academic_records.
export async function donorImpact(donorId) {
  const { rows } = await query(
    `WITH my_programs AS (
       SELECT DISTINCT program_id FROM donations
       WHERE donor_id = $1 AND status = 'confirmed' AND program_id IS NOT NULL
     ),
     scholars AS (
       SELECT DISTINCT a.student_id FROM applications a
       WHERE a.status = 'approved' AND a.program_id IN (SELECT program_id FROM my_programs)
     )
     SELECT
       (SELECT COALESCE(sum(amount), 0) FROM donations
         WHERE donor_id = $1 AND status = 'confirmed') AS total_given,
       (SELECT count(*) FROM scholars) AS students_supported,
       (SELECT count(DISTINCT p.location_district) FROM my_programs mp
         JOIN programs p ON p.id = mp.program_id
         WHERE p.location_district IS NOT NULL) AS districts_reached,
       (SELECT CASE WHEN count(first_cgpa) >= 3 THEN round(avg(first_cgpa)::numeric, 2) ELSE NULL END FROM (
          SELECT (SELECT ar.cgpa * 4.0 / ar.grade_scale FROM academic_records ar
                  WHERE ar.student_id = s.student_id AND ar.cgpa IS NOT NULL
                  ORDER BY academic_term_key(ar.term) ASC, ar.created_at ASC LIMIT 1) AS first_cgpa
          FROM scholars s) t WHERE first_cgpa IS NOT NULL) AS avg_cgpa_first_term,
       (SELECT CASE WHEN count(last_cgpa) >= 3 THEN round(avg(last_cgpa)::numeric, 2) ELSE NULL END FROM (
          SELECT (SELECT ar.cgpa * 4.0 / ar.grade_scale FROM academic_records ar
                  WHERE ar.student_id = s.student_id AND ar.cgpa IS NOT NULL
                  ORDER BY academic_term_key(ar.term) DESC, ar.created_at DESC LIMIT 1) AS last_cgpa
          FROM scholars s) t WHERE last_cgpa IS NOT NULL) AS avg_cgpa_latest_term`,
    [donorId],
  );



  return rows[0];
}










// ============================================================================
// PROVIDER: DONATIONS RECEIVED
// ============================================================================
/**
 * Provider dashboard: totals + rows for the received-donations table (FR-DN-08).
 * providerId null = platform-wide (admin).
 */
// Anonymous donors: the name and email are removed in SQL already, so they never leave the database.
// Database: reads users, donations, programs, receipts.
export async function providerDonations(providerId, f) {
  const where = [`d.status = 'confirmed'`];
  const params = [];
  if (providerId) { params.push(providerId); where.push(`p.provider_id = $${params.length}`); }
  if (f.program_id) { params.push(f.program_id); where.push(`d.program_id = $${params.length}`); }
  if (f.from) { params.push(f.from); where.push(`d.confirmed_at >= $${params.length}`); }
  if (f.to) { params.push(f.to); where.push(`d.confirmed_at <= $${params.length}`); }
  let pagination = '';



  // A CSV export must contain everything, so it gets no LIMIT.
  if (f.format !== 'csv') {
    params.push(f.limit, (f.page - 1) * f.limit);
    pagination = `LIMIT $${params.length - 1} OFFSET $${params.length}`;
  }



  const { rows } = await query(
    `SELECT d.id, d.confirmed_at, d.amount, d.recurring, r.receipt_no,
            p.id AS program_id, p.title AS program_title,
            CASE WHEN d.anonymous THEN NULL
                 ELSE COALESCE((SELECT name FROM users WHERE id = d.donor_id), d.donor_name) END AS donor_name,
            CASE WHEN d.anonymous THEN NULL
                 ELSE COALESCE((SELECT email FROM users WHERE id = d.donor_id), d.donor_email) END AS donor_email,
            count(*) OVER() AS total_count,
            sum(d.amount) OVER() AS sum_amount,
            sum(d.amount) FILTER (WHERE d.recurring OR d.renewal_of IS NOT NULL) OVER() AS sum_recurring,
            count(*) FILTER (WHERE d.recurring OR d.renewal_of IS NOT NULL) OVER() AS count_recurring,
            (d.recurring OR d.renewal_of IS NOT NULL) AS monthly
     FROM donations d
     LEFT JOIN programs p ON p.id = d.program_id
     LEFT JOIN receipts r ON r.donation_id = d.id
     WHERE ${where.join(' AND ')}
     ORDER BY d.confirmed_at DESC
     ${pagination}`,
    params,
  );



  return rows;
}










// ============================================================================
// USED BY THE TIMED JOBS
// ============================================================================
/**
 * Pending ShurjoPay orders older than 2 minutes for background reconciliation.
 * Abandoned checkouts stay pending forever, so orders take turns: the last day's
 * first, then whichever was checked longest ago (markReconcileChecked).
 */
// Database: reads donations.
export async function pendingShurjopayOrders(limit = 50) {
  const { rows } = await query(
    `SELECT id, tran_id, gateway_payload->>'sp_order_id' AS sp_order_id
     FROM donations
     WHERE status = 'pending'
       AND gateway_payload->>'sp_order_id' IS NOT NULL
       AND created_at <= now() - interval '2 minutes'
     ORDER BY (created_at > now() - interval '1 day') DESC, updated_at ASC, id ASC
     LIMIT $1`,
    [limit],
  );



  return rows;
}










/** Send an order to the back of the reconciliation queue. */
// Database: changes donations.
export async function markReconcileChecked(id) {
  await query(`UPDATE donations SET updated_at = now() WHERE id = $1 AND status = 'pending'`, [id]);
}










/**
 * Monthly series due for a reminder (FR-DN-06): active, first payment confirmed,
 * last confirmed payment in the series at least a month ago, and no reminder
 * sent since that payment fell due.
 */
// Database: reads donations, users, programs.
export async function dueRecurringSeries(limit = 200) {
  const { rows } = await query(
    `WITH series AS (
       SELECT root.*,
              (SELECT max(x.confirmed_at) FROM donations x
                WHERE (x.id = root.id OR x.renewal_of = root.id) AND x.status = 'confirmed') AS last_paid_at
       FROM donations root
       WHERE root.recurring AND root.renewal_of IS NULL
         AND root.recurring_state = 'active' AND root.status = 'confirmed'
     )
     SELECT s.id, s.donor_id, s.program_id, s.amount, s.tip_amount, s.tran_id,
            s.last_paid_at, s.last_paid_at + interval '1 month' AS due_at,
            COALESCE(u.email, s.donor_email) AS email,
            COALESCE(u.name, s.donor_name) AS name,
            p.title AS program_title, p.status AS program_status
     FROM series s
     LEFT JOIN users u ON u.id = s.donor_id
     LEFT JOIN programs p ON p.id = s.program_id
     WHERE s.last_paid_at + interval '1 month' <= now()
       AND (s.last_reminded_at IS NULL OR GREATEST(s.last_paid_at, s.last_reminded_at) + interval '1 month' <= now())
     ORDER BY s.last_paid_at
     LIMIT $1`,
    [limit],
  );



  return rows;
}










// Remembers that the reminder was sent, so the donor does not get it again the next day.
// Database: changes donations.
export async function markReminded(id) {
  await query(`UPDATE donations SET last_reminded_at = now(), updated_at = now() WHERE id = $1`, [id]);
}










/** A monthly series' root plus when the next payment is due. */
// Database: reads donations, programs.
export async function seriesRoot(id) {
  const { rows } = await query(
    `SELECT d.*, p.title AS program_title, p.status AS program_status,
            (SELECT max(x.confirmed_at) FROM donations x
              WHERE (x.id = d.id OR x.renewal_of = d.id) AND x.status = 'confirmed') AS last_paid_at,
            (SELECT count(*) FROM donations x
              WHERE (x.id = d.id OR x.renewal_of = d.id) AND x.status = 'confirmed')::int AS months_paid
     FROM donations d
     LEFT JOIN programs p ON p.id = d.program_id
     WHERE d.id = $1 AND d.status = 'confirmed' AND d.recurring AND d.renewal_of IS NULL`,
    [id],
  );



  return rows[0] || null;
}
