// OWNER: Naved Abrar Nibir (22201025) — FR-M3-04 Analytics Dashboard & Report Export
//
// Every query takes the same scope object and the same positional params:
//   $1 provider_id (NULL for admin → all providers)
//   $2 program_ids bigint[] (empty → all programmes in scope)
//   $3 districts text[]     (empty → all regions)
//   $4 from date, $5 to date (Dhaka calendar days, inclusive)
//   $6 granularity 'week' | 'month'
// Draft programmes are never counted. A row's region is the student's district,
// falling back to the programme's district.
import { query } from '../../config/db.js';
import { APP_TIME_ZONE } from '../../lib/time.js';






// ============================================================================
// SHARED FILTERS
// ============================================================================
const TZ = APP_TIME_ZONE.replace(/'/g, '');

const PROGRAM_SCOPE = `
  p.status <> 'draft'
  AND ($1::bigint IS NULL OR p.provider_id = $1)
  AND (cardinality($2::bigint[]) = 0 OR p.id = ANY($2::bigint[]))`;

const REGION = `COALESCE(NULLIF(btrim(sp.district), ''), NULLIF(btrim(p.location_district), ''), 'Unknown')`;
const REGION_SCOPE = `(cardinality($3::text[]) = 0 OR ${REGION} = ANY($3::text[]))`;




const inRange = (col) => `${col} >= ($4::date::timestamp AT TIME ZONE '${TZ}')
  AND ${col} < (($5::date + 1)::timestamp AT TIME ZONE '${TZ}')`;




const bucket = (col) => `date_trunc($6::text, ${col} AT TIME ZONE '${TZ}')`;




/** Applications in scope (not drafts), with their region. */
// A piece of SQL that several queries below reuse.
const APPS = `
  SELECT a.id, a.program_id, a.status, a.submitted_at, ${REGION} AS region
  FROM applications a
  JOIN programs p ON p.id = a.program_id
  LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
  WHERE ${PROGRAM_SCOPE} AND ${REGION_SCOPE} AND a.status <> 'draft'`;




// Always the same six values in the same order ($1 to $6), so all queries can share the filters.
const params = (s) => [s.providerId, s.programIds, s.districts, s.from, s.to, s.granularity];






// ============================================================================
// NUMBERS OVER TIME
// CODE SEGMENT 358 - a chart over time: generate_series makes every week/month, so empty ones show 0.
// ============================================================================
// generate_series makes every week/month in the range, so a period with no activity shows as 0 instead of being missing.
// LIVE-EDIT new line on the time charts: add a WITH block grouped by bucket(…), LEFT JOIN it to buckets, and COALESCE it to 0.
/** Counts per period: submitted applications, approvals, rejections, payouts. */
// Database: reads application_events, disbursements, installments.
export async function series(s) {
  const { rows } = await query(
    `WITH scoped AS (${APPS}),
     buckets AS (
       SELECT generate_series(date_trunc($6::text, $4::date::timestamp),
                              date_trunc($6::text, $5::date::timestamp),
                              ('1 ' || $6::text)::interval) AS b
     ),
     subs AS (
       SELECT ${bucket('submitted_at')} AS b, count(*)::int AS n
       FROM scoped WHERE submitted_at IS NOT NULL AND ${inRange('submitted_at')}
       GROUP BY 1
     ),
     decisions AS (
       SELECT ${bucket('e.created_at')} AS b,
              count(DISTINCT e.application_id) FILTER (WHERE e.to_status = 'approved')::int AS approved,
              count(DISTINCT e.application_id) FILTER (WHERE e.to_status = 'rejected')::int AS rejected
       FROM application_events e JOIN scoped sc ON sc.id = e.application_id
       WHERE e.to_status IN ('approved', 'rejected') AND ${inRange('e.created_at')}
       GROUP BY 1
     ),
     payouts AS (
       SELECT ${bucket('d.paid_at')} AS b, sum(d.amount)::float8 AS amount, count(*)::int AS n
       FROM disbursements d
       JOIN installments i ON i.id = d.installment_id
       JOIN scoped sc ON sc.id = i.application_id
       WHERE NOT d.voided AND ${inRange('d.paid_at')}
       GROUP BY 1
     )
     SELECT to_char(bk.b, 'YYYY-MM-DD') AS period,
            COALESCE(subs.n, 0) AS applications,
            COALESCE(dc.approved, 0) AS approved,
            COALESCE(dc.rejected, 0) AS rejected,
            COALESCE(pay.amount, 0) AS disbursed,
            COALESCE(pay.n, 0) AS payouts
     FROM buckets bk
     LEFT JOIN subs ON subs.b = bk.b
     LEFT JOIN decisions dc ON dc.b = bk.b
     LEFT JOIN payouts pay ON pay.b = bk.b
     ORDER BY bk.b`,
    params(s),
  );

  return rows;
}






// ============================================================================
// NUMBERS FOR EACH PROGRAMME AND REGION
// ============================================================================
/**
 * One row per programme in scope:
 *   - applications, approved, rejected, disbursed: scoped to provider, programmes, region, AND date range.
 *   - total_fund, fund_raised, disbursed_to_date: programme-level fund position to date (all regions),
 *     so utilization = disbursed_to_date / total_fund stays consistent even when a region filter is active.
 *   - Under a region filter, only programmes located in the region OR with in-range activity there are returned.
 */
// Database: reads application_events, disbursements, installments, applications, programs, users.
export async function byProgram(s) {
  const { rows } = await query(
    `WITH scoped AS (${APPS}),
     subs AS (
       SELECT program_id, count(*)::int AS n FROM scoped
       WHERE submitted_at IS NOT NULL AND ${inRange('submitted_at')} GROUP BY 1
     ),
     decisions AS (
       SELECT sc.program_id,
              count(DISTINCT e.application_id) FILTER (WHERE e.to_status = 'approved')::int AS approved,
              count(DISTINCT e.application_id) FILTER (WHERE e.to_status = 'rejected')::int AS rejected
       FROM application_events e JOIN scoped sc ON sc.id = e.application_id
       WHERE e.to_status IN ('approved', 'rejected') AND ${inRange('e.created_at')}
       GROUP BY 1
     ),
     paid AS (
       SELECT sc.program_id,
              sum(d.amount) FILTER (WHERE ${inRange('d.paid_at')})::float8 AS in_range
       FROM disbursements d
       JOIN installments i ON i.id = d.installment_id
       JOIN scoped sc ON sc.id = i.application_id
       WHERE NOT d.voided AND ${inRange('d.paid_at')}
       GROUP BY 1
     ),
     paid_total AS (
       SELECT a.program_id,
              sum(d.amount)::float8 AS to_date
       FROM disbursements d
       JOIN installments i ON i.id = d.installment_id
       JOIN applications a ON a.id = i.application_id
       JOIN programs p ON p.id = a.program_id
       WHERE NOT d.voided AND ${PROGRAM_SCOPE} AND a.status <> 'draft'
       GROUP BY 1
     ),
     touched AS (
       SELECT program_id FROM subs
       UNION
       SELECT program_id FROM decisions
       UNION
       SELECT program_id FROM paid WHERE in_range > 0
     )
     SELECT p.id, p.title, p.status::text AS status, p.location_district AS district,
            u.name AS provider_name,
            COALESCE(p.total_fund, 0)::float8 AS total_fund,
            COALESCE(p.fund_raised, 0)::float8 AS fund_raised,
            COALESCE(subs.n, 0) AS applications,
            COALESCE(dc.approved, 0) AS approved,
            COALESCE(dc.rejected, 0) AS rejected,
            COALESCE(paid.in_range, 0) AS disbursed,
            COALESCE(pt.to_date, 0) AS disbursed_to_date
     FROM programs p
     JOIN users u ON u.id = p.provider_id
     LEFT JOIN subs ON subs.program_id = p.id
     LEFT JOIN decisions dc ON dc.program_id = p.id
     LEFT JOIN paid ON paid.program_id = p.id
     LEFT JOIN paid_total pt ON pt.program_id = p.id
     WHERE ${PROGRAM_SCOPE}
       AND (cardinality($3::text[]) = 0
            OR NULLIF(btrim(p.location_district), '') = ANY($3::text[])
            OR p.id IN (SELECT program_id FROM touched))
       AND $6::text IS NOT NULL -- every query binds the same six params
     ORDER BY COALESCE(subs.n, 0) DESC, p.created_at DESC`,
    params(s),
  );

  return rows;
}




/** One row per region (student district): activity in range. */
// Database: reads application_events, disbursements, installments.
export async function byRegion(s) {
  const { rows } = await query(
    `WITH scoped AS (${APPS}),
     subs AS (
       SELECT region, count(*)::int AS n FROM scoped
       WHERE submitted_at IS NOT NULL AND ${inRange('submitted_at')} GROUP BY 1
     ),
     decisions AS (
       SELECT sc.region,
              count(DISTINCT e.application_id) FILTER (WHERE e.to_status = 'approved')::int AS approved,
              count(DISTINCT e.application_id) FILTER (WHERE e.to_status = 'rejected')::int AS rejected
       FROM application_events e JOIN scoped sc ON sc.id = e.application_id
       WHERE e.to_status IN ('approved', 'rejected') AND ${inRange('e.created_at')}
       GROUP BY 1
     ),
     paid AS (
       SELECT sc.region, sum(d.amount)::float8 AS amount
       FROM disbursements d
       JOIN installments i ON i.id = d.installment_id
       JOIN scoped sc ON sc.id = i.application_id
       WHERE NOT d.voided AND ${inRange('d.paid_at')}
       GROUP BY 1
     ),
     regions AS (SELECT region FROM subs UNION SELECT region FROM decisions UNION SELECT region FROM paid)
     SELECT r.region AS district,
            COALESCE(subs.n, 0) AS applications,
            COALESCE(dc.approved, 0) AS approved,
            COALESCE(dc.rejected, 0) AS rejected,
            COALESCE(paid.amount, 0) AS disbursed
     FROM regions r
     LEFT JOIN subs ON subs.region = r.region
     LEFT JOIN decisions dc ON dc.region = r.region
     LEFT JOIN paid ON paid.region = r.region
     WHERE $6::text IS NOT NULL -- every query binds the same six params
     ORDER BY COALESCE(subs.n, 0) DESC, r.region`,
    params(s),
  );

  return rows;
}






// ============================================================================
// FILTER CHOICES AND PERMISSION CHECK
// ============================================================================
/** Filter choices: programmes and regions the caller can see. */
// Database: reads programs, applications, student_profiles.
export async function options(providerId) {
  const [programs, districts] = await Promise.all([
    query(
      `SELECT p.id, p.title, p.status::text AS status
       FROM programs p
       WHERE p.status <> 'draft' AND ($1::bigint IS NULL OR p.provider_id = $1)
       ORDER BY p.created_at DESC`,
      [providerId],
    ),
    query(
      `SELECT DISTINCT d FROM (
         SELECT ${REGION} AS d
         FROM applications a
         JOIN programs p ON p.id = a.program_id
         LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
         WHERE p.status <> 'draft' AND ($1::bigint IS NULL OR p.provider_id = $1) AND a.status <> 'draft'
         UNION
         SELECT p.location_district FROM programs p
         WHERE p.status <> 'draft' AND ($1::bigint IS NULL OR p.provider_id = $1)
           AND p.location_district IS NOT NULL
       ) x WHERE d IS NOT NULL ORDER BY d`,
      [providerId],
    ),
  ]);

  return { programs: programs.rows, districts: districts.rows.map((r) => r.d) };
}




/** Programme ids among `ids` that the provider does NOT own (admins: none). */
// Database: reads programs.
export async function foreignProgramIds(providerId, ids) {
  if (!providerId || ids.length === 0) return [];

  const { rows } = await query(
    `SELECT x AS id FROM unnest($2::bigint[]) x
     WHERE NOT EXISTS (SELECT 1 FROM programs p WHERE p.id = x AND p.provider_id = $1)`,
    [providerId, ids],
  );

  return rows.map((r) => Number(r.id));
}

// ── Saved report configurations ──────────────────────────────────────────






// ============================================================================
// SAVED REPORTS
// ============================================================================
const REPORT_COLS = 'id, name, filters, created_at, updated_at';




// Database: reads report_configs.
export async function listReports(ownerId) {
  const { rows } = await query(
    `SELECT ${REPORT_COLS} FROM report_configs WHERE owner_id = $1 ORDER BY updated_at DESC`,
    [ownerId],
  );

  return rows;
}




// Database: reads report_configs.
export async function getReport(ownerId, id) {
  const { rows } = await query(
    `SELECT ${REPORT_COLS} FROM report_configs WHERE id = $1 AND owner_id = $2`,
    [id, ownerId],
  );

  return rows[0] || null;
}




// CODE SEGMENT 359 - save something for one user only: owner_id is in every WHERE.
// Database: adds rows to report_configs.
export async function createReport(ownerId, name, filters) {
  const { rows } = await query(
    `INSERT INTO report_configs (owner_id, name, filters) VALUES ($1, $2, $3)
     RETURNING ${REPORT_COLS}`,
    [ownerId, name, JSON.stringify(filters)],
  );

  return rows[0];
}




// Database: changes report_configs.
export async function updateReport(ownerId, id, { name, filters }) {
  const { rows } = await query(
    `UPDATE report_configs
     SET name = COALESCE($3, name),
         filters = COALESCE($4::jsonb, filters),
         updated_at = now()
     WHERE id = $1 AND owner_id = $2
     RETURNING ${REPORT_COLS}`,
    [id, ownerId, name ?? null, filters ? JSON.stringify(filters) : null],
  );

  return rows[0] || null;
}




// Database: deletes from report_configs.
export async function deleteReport(ownerId, id) {
  const { rowCount } = await query(
    'DELETE FROM report_configs WHERE id = $1 AND owner_id = $2',
    [id, ownerId],
  );

  return rowCount > 0;
}
