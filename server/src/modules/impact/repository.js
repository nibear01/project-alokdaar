import { query } from '../../config/db.js';

// Shared filter params for the map queries:
//   $1 program_id · $2 provider_id (forced to the caller for providers) · $3 from · $4 to
// A student's region is their own district/upazila, falling back to the programme's district.
const SCOPE = `($1::bigint IS NULL OR p.id = $1) AND ($2::bigint IS NULL OR p.provider_id = $2)`;
const inRange = (col) => `($3::timestamptz IS NULL OR ${col} >= $3) AND ($4::timestamptz IS NULL OR ${col} <= $4)`;
const DISTRICT = `COALESCE(NULLIF(btrim(sp.district), ''), p.location_district, 'Unknown')`;
const filterParams = ({ program_id = null, provider_id = null, from = null, to = null }) => [program_id, provider_id, from, to];

/**
 * Per-district aggregates (FR-IM-01):
 *   students_supported  approved applications submitted in range
 *   funds_committed     approved × amount_per_student (awarded, not necessarily paid yet)
 *   funds_disbursed     money actually paid out (non-voided disbursements, paid in range)
 *   unfunded_eligible   applications still waiting (submitted … waitlisted)
 *   funds_raised        confirmed donations to programmes in the district
 */
export async function byDistrict(filters) {
  const { rows } = await query(
    `WITH apps AS (
       SELECT ${DISTRICT} AS district,
              count(*) FILTER (WHERE a.status = 'approved')::int AS students_supported,
              COALESCE(sum(p.amount_per_student) FILTER (WHERE a.status = 'approved'), 0) AS funds_committed,
              count(*) FILTER (WHERE a.status IN
                ('submitted','under_review','shortlisted','waitlisted'))::int AS unfunded_eligible
       FROM applications a
       JOIN programs p ON p.id = a.program_id
       LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
       WHERE ${SCOPE} AND ${inRange('a.submitted_at')}
       GROUP BY 1
     ),
     paid AS (
       SELECT ${DISTRICT} AS district, COALESCE(sum(d.amount), 0) AS funds_disbursed
       FROM disbursements d
       JOIN installments i ON i.id = d.installment_id
       JOIN applications a ON a.id = i.application_id
       JOIN programs p ON p.id = a.program_id
       LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
       WHERE NOT d.voided AND ${SCOPE} AND ${inRange('d.paid_at')}
       GROUP BY 1
     ),
     dons AS (
       SELECT COALESCE(p.location_district, 'Unknown') AS district,
              COALESCE(sum(d.amount), 0) AS funds_raised,
              count(*)::int AS donations
       FROM donations d
       JOIN programs p ON p.id = d.program_id
       WHERE d.status = 'confirmed' AND ${SCOPE} AND ${inRange('d.confirmed_at')}
       GROUP BY 1
     ),
     districts AS (SELECT district FROM apps UNION SELECT district FROM paid UNION SELECT district FROM dons)
     SELECT ds.district,
            COALESCE(a.students_supported, 0) AS students_supported,
            COALESCE(a.funds_committed, 0) AS funds_committed,
            COALESCE(pd.funds_disbursed, 0) AS funds_disbursed,
            COALESCE(a.unfunded_eligible, 0) AS unfunded_eligible,
            COALESCE(dn.funds_raised, 0) AS funds_raised,
            COALESCE(dn.donations, 0) AS donations
     FROM districts ds
     LEFT JOIN apps a ON a.district = ds.district
     LEFT JOIN paid pd ON pd.district = ds.district
     LEFT JOIN dons dn ON dn.district = ds.district
     ORDER BY COALESCE(pd.funds_disbursed, 0) DESC, COALESCE(a.funds_committed, 0) DESC, ds.district`,
    filterParams(filters),
  );
  return rows;
}

/** Upazila breakdown + programmes in one district, with the same filters and scope (FR-IM-03/04). */
export async function districtDetail(district, filters) {
  const params = [...filterParams(filters), district];
  const UPAZILA = `COALESCE(NULLIF(btrim(sp.upazila), ''), 'Unknown')`;
  const { rows: upazilas } = await query(
    `WITH apps AS (
       SELECT ${UPAZILA} AS upazila,
              count(*) FILTER (WHERE a.status = 'approved')::int AS students_supported,
              COALESCE(sum(p.amount_per_student) FILTER (WHERE a.status = 'approved'), 0) AS funds_committed,
              count(*) FILTER (WHERE a.status IN
                ('submitted','under_review','shortlisted','waitlisted'))::int AS unfunded_eligible
       FROM applications a
       JOIN programs p ON p.id = a.program_id
       LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
       WHERE ${SCOPE} AND ${inRange('a.submitted_at')} AND ${DISTRICT} = $5
       GROUP BY 1
     ),
     paid AS (
       SELECT ${UPAZILA} AS upazila, COALESCE(sum(d.amount), 0) AS funds_disbursed
       FROM disbursements d
       JOIN installments i ON i.id = d.installment_id
       JOIN applications a ON a.id = i.application_id
       JOIN programs p ON p.id = a.program_id
       LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
       WHERE NOT d.voided AND ${SCOPE} AND ${inRange('d.paid_at')} AND ${DISTRICT} = $5
       GROUP BY 1
     ),
     ups AS (SELECT upazila FROM apps UNION SELECT upazila FROM paid)
     SELECT u.upazila,
            COALESCE(a.students_supported, 0) AS students_supported,
            COALESCE(a.funds_committed, 0) AS funds_committed,
            COALESCE(pd.funds_disbursed, 0) AS funds_disbursed,
            COALESCE(a.unfunded_eligible, 0) AS unfunded_eligible
     FROM ups u
     LEFT JOIN apps a ON a.upazila = u.upazila
     LEFT JOIN paid pd ON pd.upazila = u.upazila
     ORDER BY COALESCE(pd.funds_disbursed, 0) DESC, COALESCE(a.funds_committed, 0) DESC, u.upazila`,
    params,
  );
  const { rows: programs } = await query(
    `SELECT p.id, p.title, p.status, p.amount_per_student, p.fund_raised, p.total_fund, p.deadline
     FROM programs p
     WHERE p.location_district = $3 AND p.status <> 'draft' AND ${SCOPE}
     ORDER BY (p.status = 'open') DESC, p.deadline ASC NULLS LAST
     LIMIT 20`,
    [filters.program_id ?? null, filters.provider_id ?? null, district],
  );
  return { upazilas, programs };
}

/** Providers with at least one non-draft programme (admin's provider filter). */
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

/** Headline numbers for the public landing section (FR-IM-06). */
export async function publicSummary() {
  const { rows } = await query(
    `SELECT
       (SELECT COALESCE(sum(amount), 0) FROM donations WHERE status = 'confirmed') AS funds_raised,
       (SELECT COALESCE(sum(p.amount_per_student), 0)
          FROM applications a JOIN programs p ON p.id = a.program_id
          WHERE a.status = 'approved') AS funds_committed,
       (SELECT count(*) FROM applications WHERE status = 'approved') AS students_supported,
       (SELECT count(*) FROM applications
          WHERE status IN ('submitted','under_review','shortlisted','waitlisted')) AS unfunded_eligible,
       (SELECT count(DISTINCT COALESCE(sp.district, p.location_district))
          FROM applications a
          JOIN programs p ON p.id = a.program_id
          LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
          WHERE COALESCE(sp.district, p.location_district) IS NOT NULL) AS districts_reached`,
  );
  return rows[0];
}

/** Analytics overview (M6.8 base): status funnel, weekly donations, programme progress. */
export async function overview(providerId) {
  const params = [providerId];
  const { rows: funnel } = await query(
    `SELECT a.status, count(*)::int AS count
     FROM applications a JOIN programs p ON p.id = a.program_id
     WHERE ($1::bigint IS NULL OR p.provider_id = $1)
     GROUP BY a.status`,
    params,
  );
  const { rows: weekly } = await query(
    `SELECT date_trunc('week', d.confirmed_at)::date AS week,
            COALESCE(sum(d.amount), 0) AS raised, count(*)::int AS donations
     FROM donations d
     LEFT JOIN programs p ON p.id = d.program_id
     WHERE d.status = 'confirmed'
       AND d.confirmed_at > now() - interval '8 weeks'
       AND ($1::bigint IS NULL OR p.provider_id = $1)
     GROUP BY 1 ORDER BY 1`,
    params,
  );
  const { rows: programs } = await query(
    `SELECT id, title, status, total_fund, fund_raised, seats, seats_available
     FROM programs
     WHERE ($1::bigint IS NULL OR provider_id = $1)
     ORDER BY (status = 'open') DESC, id DESC
     LIMIT 25`,
    params,
  );
  return { funnel, weekly, programs };
}
