import { query } from '../../config/db.js';






// ============================================================================
// A PROVIDER ONLY SEES THEIR OWN STUDENTS
// ============================================================================
/** A provider only follows up their own scholars: students approved on one of their programmes. */
const OWN_SCHOLAR = (studentCol, providerParam) => `EXISTS (
  SELECT 1 FROM applications a JOIN programs p ON p.id = a.program_id
  WHERE a.student_id = ${studentCol} AND p.provider_id = ${providerParam} AND a.status = 'approved')`;






// ============================================================================
// READ THE DATA AND SAVE THE SCORE
// ============================================================================
/** Scoring inputs for every student with at least one academic record (optionally scoped). */
// Database: reads latest_household, academic_records.
export async function scoringInputs(arg = {}) {
  const { studentId, providerId } = typeof arg === 'object' && arg !== null ? arg : { studentId: arg };
  const where = [];
  const params = [];

  if (studentId) {
    params.push(studentId);
    where.push(`ar.student_id = $${params.length}`);
  }

  if (providerId) {
    params.push(providerId);
    where.push(OWN_SCHOLAR('ar.student_id', `$${params.length}`));
  }

  const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const { rows } = await query(
    `SELECT ar.student_id,
            jsonb_agg(jsonb_build_object('term', ar.term, 'cgpa', ar.cgpa, 'grade_scale', ar.grade_scale,
                                         'attendance_pct', ar.attendance_pct)
                      ORDER BY academic_term_key(ar.term), ar.created_at) AS academic,
            (SELECT to_jsonb(lh) FROM latest_household lh
              WHERE lh.student_id = ar.student_id) AS household
     FROM academic_records ar
     ${filter}
     GROUP BY ar.student_id`,
    params,
  );

  return rows;
}




// Database: adds rows to dropout_cases.
export async function upsertCase(studentId, { score, level, factors }) {
  const { rows } = await query(
    `INSERT INTO dropout_cases (student_id, level, score, factors)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (student_id) DO UPDATE
       SET level = $2, score = $3, factors = $4, computed_at = now(), updated_at = now()
     RETURNING *`,
    [studentId, level, score, JSON.stringify(factors)],
  );

  return rows[0];
}




export async function isProviderScholar(providerId, studentId) {
  const { rows } = await query(`SELECT ${OWN_SCHOLAR('$2', '$1')} AS ok`, [providerId, studentId]);
  return rows[0].ok;
}






// ============================================================================
// LISTS AND DETAILS
// ============================================================================
/** Unfiltered risk counts by level, scoped to a provider's scholars when providerId is set. */
// Database: reads dropout_cases.
export async function levelCounts(providerId) {
  const params = [];
  const where = [];

  if (providerId) {
    params.push(providerId);
    where.push(OWN_SCHOLAR('c.student_id', `$${params.length}`));
  }

  const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const { rows } = await query(
    `SELECT
       count(*) FILTER (WHERE c.level = 'high')::int AS high,
       count(*) FILTER (WHERE c.level = 'medium')::int AS medium,
       count(*) FILTER (WHERE c.level = 'low')::int AS low
     FROM dropout_cases c
     ${filter}`,
    params,
  );

  return rows[0] || { high: 0, medium: 0, low: 0 };
}




// COPY ME: a list where every filter is optional: push the value and its condition together.
// Database: reads dropout_cases, users, student_profiles.
// NEW COLUMN dropout: c.* in this SELECT already includes every column of dropout_cases. Nothing to add here.
export async function listCases({ level, status, page, limit, providerId }) {
  const where = ['TRUE'];
  const params = [];
  if (providerId) { params.push(providerId); where.push(OWN_SCHOLAR('c.student_id', `$${params.length}`)); }
  if (level) { params.push(level); where.push(`c.level = $${params.length}::dropout_level`); }
  if (status) { params.push(status); where.push(`c.status = $${params.length}::dropout_case_status`); }
  params.push(limit, (page - 1) * limit);

  const { rows } = await query(
    `SELECT c.*, u.name AS student_name, sp.district,
            count(*) OVER() AS total_count
     FROM dropout_cases c
     JOIN users u ON u.id = c.student_id
     LEFT JOIN student_profiles sp ON sp.user_id = c.student_id
     WHERE ${where.join(' AND ')}
     ORDER BY CASE c.level WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
              c.score DESC, c.id
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );

  return rows;
}




// Database: reads academic_records, latest_household, dropout_cases, users, student_profiles.
export async function caseDetail(id) {
  const { rows } = await query(
    `SELECT c.*, u.name AS student_name, u.email AS student_email,
            sp.district, sp.upazila, sp.education_level,
            (SELECT jsonb_agg(jsonb_build_object('term', ar.term, 'cgpa', ar.cgpa, 'grade_scale', ar.grade_scale,
                    'attendance_pct', ar.attendance_pct) ORDER BY academic_term_key(ar.term), ar.created_at)
             FROM academic_records ar WHERE ar.student_id = c.student_id) AS academic_trend,
            (SELECT to_jsonb(lh) FROM latest_household lh WHERE lh.student_id = c.student_id) AS household
     FROM dropout_cases c
     JOIN users u ON u.id = c.student_id
     LEFT JOIN student_profiles sp ON sp.user_id = c.student_id
     WHERE c.id = $1`,
    [id],
  );

  return rows[0] || null;
}






// ============================================================================
// STATUS AND NOTES
// ============================================================================
// COPY ME dropout 2/5 (repository): UPDATE one column. Change the table, the column and the name.
// Database: changes dropout_cases.
export async function setStatus(id, status) {
  const { rows } = await query(
    `UPDATE dropout_cases SET status = $2, updated_at = now() WHERE id = $1 RETURNING *`,
    [id, status],
  );

  return rows[0] || null;
}




// COPY ME: a notes / comments table.
// Database: adds rows to dropout_notes.
export async function addNote(caseId, authorId, body) {
  const { rows } = await query(
    `INSERT INTO dropout_notes (case_id, author_id, body) VALUES ($1, $2, $3) RETURNING *`,
    [caseId, authorId, body],
  );

  return rows[0];
}

// PRACTICE 2 (2 of 6): delete a note, only if this author wrote it.
// export async function deleteNote(caseId, authorId, noteId) {
//   const { rows } = await query(
//     `DELETE FROM dropout_notes WHERE case_id = $1 AND author_id = $2 AND id = $3 RETURNING *`,
//     [caseId, authorId, noteId],
//   );
//
//   return rows[0];
// }




// Database: reads dropout_notes, users.
// PRACTICE 2 (1 of 6): the page must know who wrote the note, so n.author_id is added. Use this notesFor() and delete the one below it.
// export async function notesFor(caseId) {
//   const { rows } = await query(
//     `SELECT n.id, n.author_id, n.body, n.created_at, u.name AS author_name, u.role AS author_role
//      FROM dropout_notes n LEFT JOIN users u ON u.id = n.author_id
//      WHERE n.case_id = $1 ORDER BY n.created_at`,
//     [caseId],
//   );
//
//   return rows;
// }

export async function notesFor(caseId) {
  const { rows } = await query(
    `SELECT n.id, n.body, n.created_at, u.name AS author_name, u.role AS author_role
     FROM dropout_notes n LEFT JOIN users u ON u.id = n.author_id
     WHERE n.case_id = $1 ORDER BY n.created_at`,
    [caseId],
  );

  return rows;
}






// ============================================================================
// SUGGEST PROGRAMMES
// ============================================================================
/** Open programmes a struggling student could still apply to (§5.8 recommend). */
// Database: reads programs, student_profiles, applications.
export async function recommendedPrograms(studentId, limit = 5) {
  const { rows } = await query(
    `SELECT p.id, p.title, p.amount_per_student, p.deadline, p.location_district
     FROM programs p
     LEFT JOIN student_profiles sp ON sp.user_id = $1
     WHERE p.status = 'open'
       AND (p.deadline IS NULL OR p.deadline > now())
       AND (p.location_district IS NULL OR sp.district IS NULL
            OR p.location_district = sp.district)
       AND NOT EXISTS (SELECT 1 FROM applications a
                       WHERE a.program_id = p.id AND a.student_id = $1
                         AND a.status <> 'withdrawn')
     ORDER BY p.deadline ASC NULLS LAST
     LIMIT $2`,
    [studentId, limit],
  );

  return rows;
}
