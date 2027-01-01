import { query } from '../../config/db.js';
import { APP_TIME_ZONE } from '../../lib/time.js';






// ============================================================================
// SHARED FILTERS
// ============================================================================
const TZ = APP_TIME_ZONE.replace(/'/g, '');

// Shared filter params for the map queries:
//   $1 program_id · $2 provider_id (forced to the caller for providers) · $3 from · $4 to
// A student's region is their own district/upazila, falling back to the programme's district.
// Draft programmes and non-active (draft/rejected/withdrawn) applications are excluded.
const SCOPE = `p.status <> 'draft' AND ($1::bigint IS NULL OR p.id = $1) AND ($2::bigint IS NULL OR p.provider_id = $2)`;
const ACTIVE_APP_STATUSES = `('approved','submitted','under_review','shortlisted','waitlisted')`;




const inRange = (col) => `($3::timestamptz IS NULL OR ${col} >= $3) AND ($4::timestamptz IS NULL OR ${col} <= $4)`;




const DISTRICT = `COALESCE(NULLIF(btrim(sp.district), ''), NULLIF(btrim(p.location_district), ''), 'Unknown')`;
const PROG_DISTRICT = `COALESCE(NULLIF(btrim(p.location_district), ''), 'Unknown')`;




const filterParams = ({ program_id = null, provider_id = null, from = null, to = null }) => [program_id, provider_id, from, to];






// ============================================================================
// NUMBERS FOR EACH DISTRICT
// CODE SEGMENT 389 - a report grouped by something: count(*) FILTER (...) for each number, then GROUP BY.
// ============================================================================
// Three separate totals (apps, paid, dons) are joined at the end; joining the tables directly would count money twice.
// LIVE-EDIT new measure on the map:
// 1. compute it in one of the WITH blocks and add it to the final SELECT (and to districtDetail for the panel)
// 2. impact/routes.js buildImpactCsv: heading and value
// 3. client ImpactMap.jsx METRICS (and MONEY if it is taka), DistrictPanel.jsx MEASURES
// 4. locales: impact:metric.* and impact:panel.m.*
/**
 * Per-district aggregates (FR-IM-01):
 *   students_supported  approved applications submitted in range
 *   funds_committed     approved × amount_per_student (awarded, not necessarily paid yet)
 *   funds_disbursed     money actually paid out (non-voided disbursements, paid in range)
 *   unfunded_eligible   applications still waiting (submitted … waitlisted)
 *   funds_raised        confirmed donations to programmes in the district
 */
// Database: reads applications, programs, student_profiles, disbursements, installments, donations.
export async function byDistrict(filters) {
  const { rows } = await query(
    `WITH apps AS (
       SELECT lower(${DISTRICT}) AS dkey,
              min(${DISTRICT}) AS label,
              count(*) FILTER (WHERE a.status = 'approved')::int AS students_supported,
              COALESCE(sum(p.amount_per_student) FILTER (WHERE a.status = 'approved'), 0) AS funds_committed,
              count(*) FILTER (WHERE a.status IN
                ('submitted','under_review','shortlisted','waitlisted'))::int AS unfunded_eligible
       FROM applications a
       JOIN programs p ON p.id = a.program_id
       LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
       WHERE ${SCOPE}
         AND a.status IN ${ACTIVE_APP_STATUSES}
         AND ${inRange('a.submitted_at')}
       GROUP BY 1
     ),
     paid AS (
       SELECT lower(${DISTRICT}) AS dkey,
              min(${DISTRICT}) AS label,
              COALESCE(sum(d.amount), 0) AS funds_disbursed
       FROM disbursements d
       JOIN installments i ON i.id = d.installment_id
       JOIN applications a ON a.id = i.application_id
       JOIN programs p ON p.id = a.program_id
       LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
       WHERE NOT d.voided AND ${SCOPE} AND ${inRange('d.paid_at')}
       GROUP BY 1
     ),
     dons AS (
       SELECT lower(${PROG_DISTRICT}) AS dkey,
              min(${PROG_DISTRICT}) AS label,
              COALESCE(sum(d.amount), 0) AS funds_raised,
              count(*)::int AS donations
       FROM donations d
       JOIN programs p ON p.id = d.program_id
       WHERE d.status = 'confirmed' AND ${SCOPE} AND ${inRange('d.confirmed_at')}
       GROUP BY 1
     ),
     districts AS (SELECT dkey FROM apps UNION SELECT dkey FROM paid UNION SELECT dkey FROM dons)
     SELECT CASE WHEN ds.dkey = 'unknown' THEN 'Unknown'
                 ELSE COALESCE(dn.label, pd.label, a.label) END AS district,
            COALESCE(a.students_supported, 0) AS students_supported,
            COALESCE(a.funds_committed, 0) AS funds_committed,
            COALESCE(pd.funds_disbursed, 0) AS funds_disbursed,
            COALESCE(a.unfunded_eligible, 0) AS unfunded_eligible,
            COALESCE(dn.funds_raised, 0) AS funds_raised,
            COALESCE(dn.donations, 0) AS donations
     FROM districts ds
     LEFT JOIN apps a ON a.dkey = ds.dkey
     LEFT JOIN paid pd ON pd.dkey = ds.dkey
     LEFT JOIN dons dn ON dn.dkey = ds.dkey
     ORDER BY COALESCE(pd.funds_disbursed, 0) DESC, COALESCE(a.funds_committed, 0) DESC, district`,
    filterParams(filters),
  );

  return rows;
}






// ============================================================================
// ONE DISTRICT
// ============================================================================
/** Upazila breakdown + programmes in one district, with the same filters and scope (FR-IM-03/04). */
// Database: reads applications, programs, student_profiles, disbursements, installments.
export async function districtDetail(district, filters) {
  const params = [...filterParams(filters), district];
  const UPAZILA = `COALESCE(NULLIF(btrim(sp.upazila), ''), 'Unknown')`;

  const { rows: upazilas } = await query(
    `WITH apps AS (
       SELECT lower(${UPAZILA}) AS ukey,
              min(${UPAZILA}) AS label,
              count(*) FILTER (WHERE a.status = 'approved')::int AS students_supported,
              COALESCE(sum(p.amount_per_student) FILTER (WHERE a.status = 'approved'), 0) AS funds_committed,
              count(*) FILTER (WHERE a.status IN
                ('submitted','under_review','shortlisted','waitlisted'))::int AS unfunded_eligible
       FROM applications a
       JOIN programs p ON p.id = a.program_id
       LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
       WHERE ${SCOPE}
         AND a.status IN ${ACTIVE_APP_STATUSES}
         AND ${inRange('a.submitted_at')}
         AND lower(${DISTRICT}) = lower(btrim($5))
       GROUP BY 1
     ),
     paid AS (
       SELECT lower(${UPAZILA}) AS ukey,
              min(${UPAZILA}) AS label,
              COALESCE(sum(d.amount), 0) AS funds_disbursed
       FROM disbursements d
       JOIN installments i ON i.id = d.installment_id
       JOIN applications a ON a.id = i.application_id
       JOIN programs p ON p.id = a.program_id
       LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
       WHERE NOT d.voided AND ${SCOPE} AND ${inRange('d.paid_at')} AND lower(${DISTRICT}) = lower(btrim($5))
       GROUP BY 1
     ),
     ups AS (SELECT ukey FROM apps UNION SELECT ukey FROM paid)
     SELECT CASE WHEN u.ukey = 'unknown' THEN 'Unknown'
                 ELSE COALESCE(pd.label, a.label) END AS upazila,
            COALESCE(a.students_supported, 0) AS students_supported,
            COALESCE(a.funds_committed, 0) AS funds_committed,
            COALESCE(pd.funds_disbursed, 0) AS funds_disbursed,
            COALESCE(a.unfunded_eligible, 0) AS unfunded_eligible
     FROM ups u
     LEFT JOIN apps a ON a.ukey = u.ukey
     LEFT JOIN paid pd ON pd.ukey = u.ukey
     ORDER BY COALESCE(pd.funds_disbursed, 0) DESC, COALESCE(a.funds_committed, 0) DESC, upazila`,
    params,
  );

  const { rows: programs } = await query(
    `SELECT p.id, p.title, p.status, p.amount_per_student, p.fund_raised, p.total_fund, p.deadline
     FROM programs p
     WHERE lower(NULLIF(btrim(p.location_district), '')) = lower(btrim($3)) AND ${SCOPE}
     ORDER BY (p.status = 'open') DESC, p.deadline ASC NULLS LAST
     LIMIT 20`,
    [filters.program_id ?? null, filters.provider_id ?? null, district],
  );

  return { upazilas, programs };
}






// ============================================================================
// FILTER LIST
// ============================================================================
/** Providers with at least one non-draft programme (admin's provider filter). */
// Database: reads users, programs.
export async function providers() {
  const { rows } = await query(
    `SELECT u.id, u.name, count(p.id)::int AS programs
     FROM users u JOIN programs p ON p.provider_id = u.id AND p.status <> 'draft'
     WHERE u.role = 'provider'
     GROUP BY u.id, u.name
     ORDER BY u.name`,
  );

  return rows;
}






// ============================================================================
// PUBLIC NUMBERS
// ============================================================================
/** Headline numbers for the public landing section (FR-IM-06). */
// Database: reads donations, applications, programs, student_profiles.
export async function publicSummary() {
  const { rows } = await query(
    `SELECT
       (SELECT COALESCE(sum(amount), 0) FROM donations WHERE status = 'confirmed') AS funds_raised,
       (SELECT COALESCE(sum(p.amount_per_student), 0)
          FROM applications a JOIN programs p ON p.id = a.program_id
          WHERE a.status = 'approved' AND p.status <> 'draft') AS funds_committed,
       (SELECT count(*)
          FROM applications a JOIN programs p ON p.id = a.program_id
          WHERE a.status = 'approved' AND p.status <> 'draft') AS students_supported,
       (SELECT count(*)
          FROM applications a JOIN programs p ON p.id = a.program_id
          WHERE a.status IN ('submitted','under_review','shortlisted','waitlisted')
            AND p.status <> 'draft') AS unfunded_eligible,
       (SELECT count(DISTINCT lower(COALESCE(NULLIF(btrim(sp.district), ''), NULLIF(btrim(p.location_district), ''))))
          FROM applications a
          JOIN programs p ON p.id = a.program_id
          LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
          WHERE a.status = 'approved'
            AND p.status <> 'draft'
            AND COALESCE(NULLIF(btrim(sp.district), ''), NULLIF(btrim(p.location_district), '')) IS NOT NULL) AS districts_reached`,
  );

  return rows[0];
}




/**
 * Lightweight list of currently open programmes for the interactive landing
 * district explorer (FR-IM-06). Contains only public programme metadata (no
 * applicant or per-student analytics), fetched once and cached in memory.
 */
// Database: reads programs, users.
export async function publicOpenPrograms() {
  const { rows } = await query(
    `SELECT p.id, p.title, NULLIF(btrim(p.location_district), '') AS location_district,
            COALESCE(p.criteria->'districts', '[]'::jsonb) AS eligible_districts,
            p.amount_per_student, p.fund_raised, p.total_fund, p.deadline,
            u.name AS provider_name
     FROM programs p
     JOIN users u ON u.id = p.provider_id
     WHERE p.status = 'open'
       AND (p.deadline IS NULL OR p.deadline > now())
     ORDER BY p.deadline ASC NULLS LAST, p.id
     LIMIT 100`,
  );

  return rows;
}






// ============================================================================
// OVERVIEW FOR THE DASHBOARD
// ============================================================================
/** Analytics overview (M6.8 base): status funnel, weekly donations, programme progress. */
// Database: reads applications, programs, donations.
export async function overview(providerId) {
  const params = [providerId];

  const { rows: funnel } = await query(
    `SELECT a.status, count(*)::int AS count
     FROM applications a JOIN programs p ON p.id = a.program_id
     WHERE p.status <> 'draft' AND a.status <> 'draft'
       AND ($1::bigint IS NULL OR p.provider_id = $1)
     GROUP BY a.status`,
    params,
  );

  const { rows: weekly } = await query(
    `SELECT date_trunc('week', d.confirmed_at AT TIME ZONE '${TZ}')::date AS week,
            COALESCE(sum(d.amount), 0) AS raised, count(*)::int AS donations
     FROM donations d
     LEFT JOIN programs p ON p.id = d.program_id
     WHERE d.status = 'confirmed'
       AND (d.program_id IS NULL OR p.status <> 'draft')
       AND d.confirmed_at > now() - interval '8 weeks'
       AND ($1::bigint IS NULL OR p.provider_id = $1)
     GROUP BY 1 ORDER BY 1`,
    params,
  );

  const { rows: programs } = await query(
    `SELECT id, title, status, total_fund, fund_raised, seats, seats_available
     FROM programs
     WHERE status <> 'draft'
       AND ($1::bigint IS NULL OR provider_id = $1)
     ORDER BY (status = 'open') DESC, id DESC
     LIMIT 25`,
    params,
  );

  return { funnel, weekly, programs };
}
