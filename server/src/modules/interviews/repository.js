import { query } from '../../config/db.js';

// --- weekly slot templates ---






// ============================================================================
// WEEKLY FREE SLOTS
// ============================================================================
// Database: adds rows to interview_slots.
export async function createSlot(programId, { weekday, start_time, end_time, duration_minutes }) {
  const { rows } = await query(
    `INSERT INTO interview_slots (program_id, weekday, start_time, end_time, duration_minutes)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [programId, weekday, start_time, end_time, duration_minutes],
  );

  return rows[0];
}




// Database: reads interview_slots.
export async function listSlots(programId) {
  const { rows } = await query(
    `SELECT * FROM interview_slots WHERE program_id = $1 ORDER BY weekday, start_time`,
    [programId],
  );

  return rows;
}




// Database: deletes from interview_slots.
export async function deleteSlot(id) {
  const { rowCount } = await query(`DELETE FROM interview_slots WHERE id = $1`, [id]);
  return rowCount > 0;
}

// --- conflict detection (provider OR student overlap) ---






// ============================================================================
// IS THIS TIME ALREADY TAKEN?
// CODE SEGMENT 391 - overlap check for any booking: A starts before B ends AND A ends after B starts.
// ============================================================================
// Database: reads interviews, applications, programs.
export async function findConflicts({ slotStart, durationMinutes, providerId, studentId, excludeId, client = null }) {
  const exec = client ? client.query.bind(client) : query;

  const { rows } = await exec(
    `SELECT i.id, i.slot_start, i.duration_minutes, i.status, i.application_id
     FROM interviews i
     JOIN applications a ON a.id = i.application_id
     JOIN programs p ON p.id = i.program_id
     WHERE i.status IN ('scheduled', 'reschedule_requested')
       AND i.slot_start < $1::timestamptz + ($2 || ' minutes')::interval
       AND i.slot_start + (i.duration_minutes || ' minutes')::interval > $1::timestamptz
       AND (p.provider_id = $3 OR a.student_id = $4)
       AND ($5::bigint IS NULL OR i.id <> $5)`,
    [slotStart, String(durationMinutes), providerId, studentId, excludeId ?? null],
  );

  return rows;
}




/** Every live interview of the provider or student between two instants (for listing free times). */
// Same overlap rule, but for a whole range of days: one query instead of one for every time.
// Database: reads interviews, applications, programs.
export async function findBusy({ from, to, providerId, studentId, excludeId }) {
  const { rows } = await query(
    `SELECT i.id, i.slot_start, i.duration_minutes
     FROM interviews i
     JOIN applications a ON a.id = i.application_id
     JOIN programs p ON p.id = i.program_id
     WHERE i.status IN ('scheduled', 'reschedule_requested')
       AND i.slot_start < $2::timestamptz
       AND i.slot_start + (i.duration_minutes || ' minutes')::interval > $1::timestamptz
       AND (p.provider_id = $3 OR a.student_id = $4)
       AND ($5::bigint IS NULL OR i.id <> $5)`,
    [from, to, providerId, studentId, excludeId ?? null],
  );

  return rows;
}




/** Serialize concurrent bookings for the same provider or student inside a transaction (fixed namespace order). */
export async function lockParticipants(client, providerId, studentId) {
  await client.query(
    `SELECT pg_advisory_xact_lock(101, hashtext($1::text)),
            pg_advisory_xact_lock(102, hashtext($2::text))`,
    [String(providerId), String(studentId)],
  );
}

// --- application context for scheduling ---






// ============================================================================
// APPLICATION DATA NEEDED FOR AN INTERVIEW
// ============================================================================
// Database: reads applications, programs, users.
export async function findContext(applicationId) {
  const { rows } = await query(
    `SELECT a.id AS application_id, a.program_id, a.student_id, a.status,
            p.provider_id, p.title AS program_title,
            su.email AS student_email, su.name AS student_name,
            pu.email AS provider_email, pu.name AS provider_name
     FROM applications a
     JOIN programs p ON p.id = a.program_id
     JOIN users su ON su.id = a.student_id
     JOIN users pu ON pu.id = p.provider_id
     WHERE a.id = $1`,
    [applicationId],
  );

  return rows[0] || null;
}




// Database: reads applications, programs, users.
export async function findContextForUpdate(client, applicationId) {
  const { rows } = await client.query(
    `SELECT a.id AS application_id, a.program_id, a.student_id, a.status,
            p.provider_id, p.title AS program_title,
            su.email AS student_email, su.name AS student_name,
            pu.email AS provider_email, pu.name AS provider_name
     FROM applications a
     JOIN programs p ON p.id = a.program_id
     JOIN users su ON su.id = a.student_id
     JOIN users pu ON pu.id = p.provider_id
     WHERE a.id = $1
     FOR UPDATE OF a`,
    [applicationId],
  );

  return rows[0] || null;
}

// --- interviews ---






// ============================================================================
// INTERVIEWS
// ============================================================================
// Database: adds rows to interviews.
export async function createInterview(client, {
  programId, applicationId, slotStart, durationMinutes, mode, meetLink, notes, createdBy, calendarEventId,
}) {
  const { rows } = await client.query(
    `INSERT INTO interviews
       (program_id, application_id, slot_start, duration_minutes, mode, meet_link, notes, created_by, calendar_event_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [programId, applicationId, slotStart, durationMinutes, mode, meetLink, notes ?? null, createdBy, calendarEventId ?? null],
  );

  return rows[0];
}




// Database: reads interviews, applications, programs, users.
export async function findById(id) {
  const { rows } = await query(
    `SELECT i.*, a.student_id, a.status AS application_status, p.provider_id, p.title AS program_title,
            su.email AS student_email, su.name AS student_name,
            pu.email AS provider_email, pu.name AS provider_name
     FROM interviews i
     JOIN applications a ON a.id = i.application_id
     JOIN programs p ON p.id = i.program_id
     JOIN users su ON su.id = a.student_id
     JOIN users pu ON pu.id = p.provider_id
     WHERE i.id = $1`,
    [id],
  );

  return rows[0] || null;
}




// Database: reads interviews, applications, programs, users.
export async function findByIdForUpdate(client, id) {
  const { rows } = await client.query(
    `SELECT i.*, a.student_id, a.status AS application_status, p.provider_id, p.title AS program_title,
            su.email AS student_email, su.name AS student_name,
            pu.email AS provider_email, pu.name AS provider_name
     FROM interviews i
     JOIN applications a ON a.id = i.application_id
     JOIN programs p ON p.id = i.program_id
     JOIN users su ON su.id = a.student_id
     JOIN users pu ON pu.id = p.provider_id
     WHERE i.id = $1
     FOR UPDATE OF i, a`,
    [id],
  );

  return rows[0] || null;
}




// Database: changes interviews.
export async function updateInterview(client, id, fields) {
  const sets = [];
  const vals = [];
  let i = 1;

  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) {
      sets.push(`${k} = $${i++}`);
      vals.push(v);
    }
  }

  vals.push(id);

  // Database: changes interviews.
  const { rows } = await client.query(
    `UPDATE interviews SET ${sets.join(', ')}, updated_at = now() WHERE id = $${i} RETURNING *`,
    vals,
  );

  return rows[0];
}






// ============================================================================
// INTERVIEW LISTS
// ============================================================================
// An interview stays in "upcoming" until it ends, so Join Meet is still there while it runs.
// Database: reads interviews, applications, users.
export async function listByProgram(programId, bucket) {
  const { rows } = await query(
    `SELECT i.*, a.student_id, s.name AS student_name, s.email AS student_email
     FROM interviews i
     JOIN applications a ON a.id = i.application_id
     JOIN users s ON s.id = a.student_id
     WHERE i.program_id = $1
       AND (
         CASE $2
           WHEN 'upcoming' THEN i.status = 'scheduled' AND i.slot_start + (i.duration_minutes || ' minutes')::interval > now()
           WHEN 'past' THEN (
             i.status IN ('completed', 'cancelled')
             OR (i.status = 'scheduled' AND i.slot_start + (i.duration_minutes || ' minutes')::interval <= now())
           )
           WHEN 'no_show' THEN i.status = 'no_show'
           WHEN 'reschedule_requested' THEN i.status = 'reschedule_requested'
         END
       )
     ORDER BY i.slot_start ASC`,
    [programId, bucket],
  );

  return rows;
}




/** The application's live interview (scheduled or awaiting a reschedule), if any. */
// Database: reads interviews.
export async function findActiveForApplication(applicationId, client = null) {
  const exec = client ? client.query.bind(client) : query;

  const { rows } = await exec(
    `SELECT id, slot_start, status FROM interviews
     WHERE application_id = $1 AND status IN ('scheduled', 'reschedule_requested')
     ORDER BY slot_start DESC LIMIT 1`,
    [applicationId],
  );

  return rows[0] || null;
}




/**
 * The student's interviews — one per application: the live one (latest if there are
 * several), else the most recent. An application rebooked before double-booking was
 * blocked would otherwise show its stale first slot next to the real one.
 */
// Database: reads interviews, applications, programs.
export async function listForStudent(studentId) {
  const { rows } = await query(
    `SELECT * FROM (
       SELECT DISTINCT ON (i.application_id) i.*, p.title AS program_title
       FROM interviews i
       JOIN applications a ON a.id = i.application_id
       JOIN programs p ON p.id = i.program_id
       WHERE a.student_id = $1 AND i.status <> 'cancelled'
       ORDER BY i.application_id,
                (i.status IN ('scheduled', 'reschedule_requested')) DESC, i.slot_start DESC
     ) current
     ORDER BY slot_start ASC`,
    [studentId],
  );

  return rows;
}
