/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * TASK 1
 *   "Add a button that removes all my saved scholarships."
 *   line    353
 *   before  nothing, start here
 *   after   discovery/service.js
 *
 * TASK 2
 *   "Let the student write a private note on each saved scholarship."
 *   lines   341, 375
 *   before  027_bookmark_note.sql.txt
 *   after   discovery/service.js
 *
 * TASK 4 (the final task in my notes)
 *   "Let a student pin a saved scholarship. Pinned scholarships must show a 'Pinned'
 *   label and come first in the list. Clicking the button again removes the pin. It
 *   must still be pinned after a refresh."
 *   lines   325, 377
 *   before  028_bookmark_pinned.sql.txt
 *   after   discovery/service.js
 *
 * DRILL 13
 *   "On the Find scholarships page, show the student how many scholarships they have
 *   saved. The number must come from a new API."
 *   line    403
 *   before  nothing, start here
 *   after   discovery/service.js
 *
 * If I add lines, these numbers move. Then search for the name, like:  TASK 1 (1
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * studentId, programId, applicationId  the ids used to find rows
 * client                               the connection of the running transaction. Use it, not query, inside one
 * rows                                 the list the database gives back. rows[0] = the first one
 * $1, $2                               the 1st and 2nd value in the list after the SQL
 * a, p, u, i                           short table names: applications, programs, users, interviews
 */

import { query } from '../../config/db.js';










// ============================================================================
// READ THE STUDENT'S DATA FOR THE ELIGIBILITY CHECK
// ============================================================================
/** Everything eligibility needs about one student, in one query. */
// client is given only when the caller is inside a transaction. If it is missing we use the normal pool.
// bind(client) is needed because the function would lose its "this" when stored in a variable.
// latest_academic and latest_household give only the newest record of each student.
// Note: "pending" documents also count as being in the vault, so a student does not wait for verification.
// Database: reads documents, users, latest_academic, latest_household, student_profiles.
export async function studentSnapshot(studentId, client) {
  const run = client ? client.query.bind(client) : query;



  const { rows } = await run(
    `SELECT u.id, u.name,
            la.cgpa, la.grade_scale, la.attendance_pct, la.institution AS record_institution,
            lh.monthly_income, lh.family_size,
            sp.district, sp.upazila, sp.education_level,
            COALESCE((SELECT array_agg(d.kind::text) FROM documents d
                      WHERE d.student_id = u.id AND d.superseded_at IS NULL
                        AND d.deleted_at IS NULL
                        AND d.status IN ('pending', 'verified')), '{}') AS verified_kinds
     FROM users u
     LEFT JOIN latest_academic la ON la.student_id = u.id
     LEFT JOIN latest_household lh ON lh.student_id = u.id
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     WHERE u.id = $1`,
    [studentId],
  );



  return rows[0] || null;
}










// ============================================================================
// FIND SCHOLARSHIPS: SEARCH QUERY
// ============================================================================
/** Providers with at least one open, unexpired programme (for the provider filter). */
// Database: reads programs, users.
export async function openProviders() {
  const { rows } = await query(
    `SELECT u.id, u.name, count(*)::int AS open_programs
     FROM programs p JOIN users u ON u.id = p.provider_id
     WHERE p.status = 'open' AND (p.deadline IS NULL OR p.deadline > now())
     GROUP BY u.id, u.name ORDER BY u.name`,
  );



  return rows;
}










// CODE SEGMENT 2 - a new filter: copy one "if (f.something)" block, push the value to params and use
//          the $ number it gives back. Never join user text into the SQL string.
/** Build the SQL + params for openPrograms (exported for unit testing). */
// The WHERE part is built piece by piece, and only the filters that were used are added.
// User input NEVER goes inside the SQL text. It goes into params and the SQL only has $1, $2...
// This is what stops SQL injection.
// Database: reads programs, users, bookmarks, applications.
export function buildOpenProgramsQuery(studentId, f = {}) {
  const where = [`p.status = 'open'`, `(p.deadline IS NULL OR p.deadline > now())`];
  const params = [studentId];



  // ILIKE = LIKE without caring about capital letters. % on both sides = "contains this text".
  if (f.search) {
    params.push(`%${f.search}%`);
    where.push(`(p.title ILIKE $${params.length} OR p.description ILIKE $${params.length}
                 OR u.name ILIKE $${params.length})`);
  }



  // A programme matches a district if it is located there, OR lists it in its rules, OR has no district at all.
  if (f.district) {
    params.push(f.district);
    const n = params.length;



    where.push(`(
      LOWER(TRIM(COALESCE(p.location_district, ''))) = LOWER(TRIM($${n}))
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(p.criteria->'districts') = 'array' THEN p.criteria->'districts' ELSE '[]'::jsonb END
        ) AS d(val)
        WHERE LOWER(TRIM(d.val)) = LOWER(TRIM($${n}))
      )
      OR (
        (p.location_district IS NULL OR TRIM(p.location_district) = '')
        AND COALESCE(
          CASE WHEN jsonb_typeof(p.criteria->'districts') = 'array' THEN jsonb_array_length(p.criteria->'districts') ELSE 0 END,
          0
        ) = 0
      )
    )`);
  }



  if (f.provider_id) { params.push(f.provider_id); where.push(`p.provider_id = $${params.length}`); }



  // Level filter uses the eligible-levels list (criteria.education_levels), not the single
  // headline level: a diploma + undergraduate programme shows up for either. Programmes with
  // no level restriction admit everyone, so they match any level.
  if (f.education_level) {
    params.push(f.education_level);
    where.push(`(COALESCE(jsonb_array_length(p.criteria->'education_levels'), 0) = 0
                 OR p.criteria->'education_levels' ? $${params.length})`);
  }



  if (f.min_amount) { params.push(f.min_amount); where.push(`p.amount_per_student >= $${params.length}`); }



  if (f.deadline_within_days) {
    params.push(f.deadline_within_days);
    where.push(`p.deadline IS NOT NULL AND p.deadline > now() AND p.deadline <= now() + ($${params.length} || ' days')::interval`);
  }



  // The sort comes from this fixed list, because a column name cannot be sent as a $ parameter.
  // Putting the user's text there directly would be unsafe.
  const order = {
    deadline: 'p.deadline ASC NULLS LAST',
    amount: 'p.amount_per_student DESC',
    newest: 'p.id DESC',
  }[f.sort] || 'p.deadline ASC NULLS LAST';



  const sql = `SELECT p.id, p.title, p.description, p.criteria, p.required_docs,
            p.amount_per_student, p.total_fund, p.fund_raised, p.seats, p.seats_available,
            p.deadline, p.location_district, p.education_level,
            u.name AS provider_name,
            (b.student_id IS NOT NULL) AS bookmarked,
            a.id AS application_id, a.status AS application_status
     FROM programs p
     JOIN users u ON u.id = p.provider_id
     LEFT JOIN bookmarks b ON b.program_id = p.id AND b.student_id = $1
     LEFT JOIN applications a ON a.program_id = p.id AND a.student_id = $1
            AND a.status <> 'withdrawn'
     WHERE ${where.join(' AND ')}
     ORDER BY ${order}, p.id
     LIMIT 200`;



  return { sql, params };
}










/** Open programmes matching the base filters (eligibility is computed in JS). */
export async function openPrograms(studentId, f) {
  const { sql, params } = buildOpenProgramsQuery(studentId, f);
  const { rows } = await query(sql, params);
  return rows;
}










// One programme with this student's bookmark and application (if any).
// Drafts of the provider are hidden, unless the student already has an application there.
// Database: reads programs, users, bookmarks, applications.
export async function programForStudent(studentId, programId) {
  const { rows } = await query(
    `SELECT p.id, p.provider_id, p.title, p.description, p.criteria,
            p.total_fund, p.fund_raised, p.fund_disbursed, p.amount_per_student,
            p.seats, p.seats_available, p.required_docs, p.deadline, p.status,
            p.location_district, p.education_level, p.created_at, p.updated_at,
            u.name AS provider_name,
            (b.student_id IS NOT NULL) AS bookmarked,
            a.id AS application_id, a.status AS application_status
     FROM programs p
     JOIN users u ON u.id = p.provider_id
     LEFT JOIN bookmarks b ON b.program_id = p.id AND b.student_id = $1
     LEFT JOIN applications a ON a.program_id = p.id AND a.student_id = $1
            AND a.status <> 'withdrawn'
     WHERE p.id = $2 AND (p.status <> 'draft' OR a.id IS NOT NULL)`,
    [studentId, programId],
  );



  return rows[0] || null;
}



// ---- bookmarks (FR-DA-03) ----

// ============================================================================
// BOOKMARKS
// CODE SEGMENT 3 - a simple on/off table: ON CONFLICT DO NOTHING makes a second click harmless.
// ============================================================================
// ON CONFLICT DO NOTHING: saving the same programme twice is not an error, it just stays saved.
// Database: adds rows to bookmarks.
export async function addBookmark(studentId, programId) {
  await query(
    `INSERT INTO bookmarks (student_id, program_id) VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [studentId, programId],
  );
}










// Database: deletes from bookmarks.
export async function removeBookmark(studentId, programId) {
  const { rowCount } = await query(
    `DELETE FROM bookmarks WHERE student_id = $1 AND program_id = $2`,
    [studentId, programId],
  );



  return rowCount;
}




// TASK 4 (2 of 8): save if a scholarship is pinned. Uncomment the code lines.
// export async function saveBookmarkPin(studentId, programId, pinned) {
//   const { rowCount } = await query(
//     `UPDATE bookmarks SET pinned = $3 WHERE student_id = $1 AND program_id = $2`,
//     [studentId, programId, pinned],
//   );
//   return rowCount;
// }








// TASK 2 (2 of 7): save the note of one saved scholarship. Uncomment the code lines.
// export async function saveBookmarkNote(studentId, programId,note) {
//   const { rowCount } = await query(
//     `UPDATE bookmarks SET note = $3 WHERE student_id = $1 AND program_id = $2`,
//     [studentId, programId,note],
//   );
// return rowCount;
// }




// TASK 1 (1 of 5): remove ALL saved scholarships of one student. Uncomment the code lines.
// takes only one input studentId because we are deleting all the bookmarks
// irrespective of their bookmarkId
// export async function removeAllBookmarks(studentId){
//    const { rowCount } = await query(
//     `DELETE FROM bookmarks WHERE student_id = $1`,
//     [studentId],
//   );
//   return rowCount;
// }










// Closed programmes stay in this list too. The student saved them, so they should not vanish.
// Database: reads bookmarks, programs, users, applications.
// TASK 2 (3 of 7): in the SELECT below, after "bookmarked_at," add:  b.note,
// Without it the note is saved but never shown.
// TASK 4 (3 of 8): two changes in the SELECT below:
//   after "bookmarked_at," add:  b.pinned,
//   change the last line to:  ORDER BY b.pinned DESC, b.created_at DESC
export async function listBookmarks(studentId) {
  const { rows } = await query(
    `SELECT p.id, p.title, p.criteria, p.required_docs, p.amount_per_student,
            p.deadline, p.status, p.location_district, p.seats, p.seats_available,
            u.name AS provider_name, b.created_at AS bookmarked_at,
            a.id AS application_id, a.status AS application_status
     FROM bookmarks b
     JOIN programs p ON p.id = b.program_id
     JOIN users u ON u.id = p.provider_id
     LEFT JOIN applications a ON a.program_id = p.id AND a.student_id = $1
            AND a.status <> 'withdrawn'
     WHERE b.student_id = $1
     ORDER BY b.created_at DESC`,
    [studentId],
  );



  return rows;
}



// DRILL 13 (1 of 5): count the saved scholarships of one student. ::int makes the answer a number.
// Uncomment the 7 lines below.
// export async function countBookmarks(studentId) {
//   const { rows } = await query(
//     `SELECT count(*)::int AS total FROM bookmarks WHERE student_id = $1`,
//     [studentId],
//   );
//   return rows[0].total;
// }





// ---- applications, student side (FR-DA-04..06) ----

// ============================================================================
// APPLICATIONS: CREATE, READ, SAVE, SUBMIT, DELETE
// ============================================================================
// submitted_at is NULL here because a draft has not been sent yet.
// Database: adds rows to applications.
export async function insertDraft(client, { programId, studentId }) {
  const { rows } = await client.query(
    `INSERT INTO applications (program_id, student_id, status, statement, submitted_at)
     VALUES ($1, $2, 'draft', '', NULL)
     RETURNING *`,
    [programId, studentId],
  );



  return rows[0];
}










// a.student_id = $2 in the WHERE is the ownership check: someone else's id simply finds nothing (404).
// LEFT JOIN LATERAL ... LIMIT 1 picks only ONE interview, a live one first, otherwise the latest.
// Database: reads applications, programs, users, interviews.
export async function findOwn(studentId, applicationId) {
  const { rows } = await query(
    `SELECT a.*, p.title AS program_title, p.deadline, p.status AS program_status,
            p.required_docs, p.criteria, p.amount_per_student,
            u.name AS provider_name, p.provider_id,
            i.slot_start AS interview_at, i.slot_end AS interview_end,
            i.meet_link, i.status AS interview_status
     FROM applications a
     JOIN programs p ON p.id = a.program_id
     JOIN users u ON u.id = p.provider_id
     LEFT JOIN LATERAL (
       SELECT slot_start,
              (slot_start + make_interval(mins => duration_minutes)) AS slot_end,
              meet_link, status
       FROM interviews
       WHERE application_id = a.id AND status <> 'cancelled'
       ORDER BY (status IN ('scheduled', 'reschedule_requested')) DESC, slot_start DESC
       LIMIT 1
     ) i ON TRUE
     WHERE a.id = $1 AND a.student_id = $2`,
    [applicationId, studentId],
  );



  return rows[0] || null;
}










// Same as findOwn but with FOR UPDATE, which locks the application row until the transaction ends.
// "OF a" locks only the application and not the programme and user rows joined to it.
// Database: reads applications, programs, users.
export async function findOwnForUpdate(client, studentId, applicationId) {
  const { rows } = await client.query(
    `SELECT a.*, p.title AS program_title, p.deadline, p.status AS program_status,
            p.required_docs, p.criteria, p.amount_per_student,
            u.name AS provider_name, p.provider_id
     FROM applications a
     JOIN programs p ON p.id = a.program_id
     JOIN users u ON u.id = p.provider_id
     WHERE a.id = $1 AND a.student_id = $2
     FOR UPDATE OF a`,
    [applicationId, studentId],
  );



  return rows[0] || null;
}










// If the text really changed, the old AI summary is set to NULL because it describes the old text.
// IS DISTINCT FROM is like <> but it also works correctly when one side is NULL.
// Database: changes applications.
export async function saveStatement(applicationId, statement, client) {
  const run = client ? client.query.bind(client) : query;



  const { rows } = await run(
    `UPDATE applications
     SET statement = $2,
         ai_summary = CASE WHEN statement IS DISTINCT FROM $2 THEN NULL ELSE ai_summary END,
         updated_at = now()
     WHERE id = $1
     RETURNING id, statement, status, (ai_summary IS NULL) AS summary_cleared`,
    [applicationId, statement],
  );



  return rows[0];
}










// AND status = 'draft' makes this safe: a second submit updates 0 rows and returns null.
// Database: changes applications.
export async function submit(client, applicationId) {
  const { rows } = await client.query(
    `UPDATE applications
     SET status = 'submitted', submitted_at = now()
     WHERE id = $1 AND status = 'draft'
     RETURNING *`,
    [applicationId],
  );



  return rows[0] || null;
}










// Only a draft can be deleted. Submitted applications are withdrawn, so their history is kept.
// Database: deletes from applications.
export async function deleteDraft(studentId, applicationId) {
  const { rowCount } = await query(
    `DELETE FROM applications WHERE id = $1 AND student_id = $2 AND status = 'draft'`,
    [applicationId, studentId],
  );



  return rowCount;
}










// ============================================================================
// APPLICATION LIST AND HISTORY
// CODE SEGMENT 4 - a list with pages: LIMIT/OFFSET give one page, total_count gives the number of all rows.
// ============================================================================
// Pushes limit and offset last, so their numbers are params.length - 1 and params.length.
// Database: reads applications, programs, users, interviews.
export async function listOwn(studentId, { status, page, limit }) {
  const where = ['a.student_id = $1'];
  const params = [studentId];
  if (status) { params.push(status); where.push(`a.status = $${params.length}::application_status`); }
  params.push(limit, (page - 1) * limit);



  const { rows } = await query(
    `SELECT a.id, a.status, a.submitted_at, a.decided_at, a.rank,
            p.id AS program_id, p.title AS program_title, p.deadline,
            p.amount_per_student, u.name AS provider_name,
            i.slot_start AS interview_at, i.meet_link,
            count(*) OVER() AS total_count
     FROM applications a
     JOIN programs p ON p.id = a.program_id
     JOIN users u ON u.id = p.provider_id
     -- The application's current interview only: a live one first (latest if there are
     -- several), else the most recent past one. A plain join returned one row per interview,
     -- and the student's screens showed whichever came first.
     LEFT JOIN LATERAL (
       SELECT slot_start, meet_link FROM interviews
       WHERE application_id = a.id AND status <> 'cancelled'
       ORDER BY (status IN ('scheduled', 'reschedule_requested')) DESC, slot_start DESC
       LIMIT 1
     ) i ON TRUE
     WHERE ${where.join(' AND ')}
     ORDER BY COALESCE(a.submitted_at, now()) DESC, a.id DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );



  return rows;
}










// The timeline on the application page: every status change, oldest first.
// Database: reads application_events.
export async function eventsFor(applicationId) {
  const { rows } = await query(
    `SELECT e.from_status, e.to_status, e.note, e.created_at, e.actor_role
     FROM application_events e
     WHERE e.application_id = $1
     ORDER BY e.created_at`,
    [applicationId],
  );



  return rows;
}










// CODE SEGMENT 5 - a history (timeline) row for any status change.
// Adds one line to that timeline. "from ?? null" turns undefined into NULL.
// Database: adds rows to application_events.
export async function insertEvent(client, { applicationId, from, to, actorId, actorRole, note }) {
  const run = client ? client.query.bind(client) : query;



  await run(
    `INSERT INTO application_events
       (application_id, from_status, to_status, actor_id, actor_role, note)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [applicationId, from ?? null, to, actorId ?? null, actorRole ?? null, note ?? null],
  );
}
