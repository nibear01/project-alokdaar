import { getClient } from '../../config/db.js';
import { notify } from '../../lib/notify.js';
import * as repo from './repository.js';
import { scoreStudent } from './scoring.js';






// ============================================================================
// HELPER
// ============================================================================
// Builds an error with an HTTP status and a short code. The service throws it, the error handler
// turns it into the JSON reply, and the client can translate the code into a message.
function err(message, code, status = 400, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}






// ============================================================================
// CALCULATE THE RISK
// ============================================================================
/** Re-score every student (or one) — provider/admin button + future cron hook. */
export async function recompute(user, { student_id } = {}) {
  const providerId = user?.role === 'provider' ? user.id : null;

  if (providerId && student_id) {
    // Checks. The function stops here with an error if one fails: FORBIDDEN.
    if (!(await repo.isProviderScholar(providerId, student_id))) {
      throw err('Student is not one of your scholars', 'FORBIDDEN', 403);
    }
  }

  const inputs = await repo.scoringInputs({ studentId: student_id, providerId });
  const summary = { scored: 0, high: 0, medium: 0, low: 0 };

  // Do this for every row in `inputs`.
  for (const row of inputs) {
    const result = scoreStudent(row.academic, row.household);
    await repo.upsertCase(row.student_id, result);
    summary.scored += 1;
    summary[result.level] += 1;
  }

  return summary;
}






// ============================================================================
// LISTS AND DETAILS
// ============================================================================
/**
 * Load a case the caller may see. Admins see every case; a provider only sees
 * students approved on one of their own programmes (404, not 403, so case ids
 * of other students are not confirmed to exist).
 */
async function loadCase(user, id) {
  const c = await repo.caseDetail(id);

  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!c) throw err('Case not found', 'NOT_FOUND', 404);
  if (user.role === 'provider' && !(await repo.isProviderScholar(user.id, c.student_id))) {
    throw err('Case not found', 'NOT_FOUND', 404);
  }
  return c;
}




export async function listCases(user, filters) {
  const providerId = user.role === 'provider' ? user.id : null;

  // Do these at the same time, because waiting for one after the other is slower.
  const [rows, counts] = await Promise.all([
    repo.listCases({ ...filters, providerId }),
    repo.levelCounts(providerId),
  ]);

  const total = rows.length ? Number(rows[0].total_count) : 0;

  // The answer that is sent back.
  return {
    items: rows.map(({ total_count, ...c }) => c),
    counts,
    page: filters.page,
    limit: filters.limit,
    total,
  };
}




/** Case detail: factors, trend, household, notes, programme recommendations. */
export async function getCase(user, id) {
  const c = await loadCase(user, id);

  return {
    case: c,
    notes: await repo.notesFor(id),
    recommended_programs: await repo.recommendedPrograms(c.student_id),
  };
}






// ============================================================================
// NOTES AND STATUS
// ============================================================================
export async function addNote(user, id, { body }) {
  await loadCase(user, id);
  return { note: await repo.addNote(id, user.id, body) };
}

// PRACTICE 2 (3 of 6): no row came back = not your note, so send 404.
// export async function deleteNote(user, id, noteId) {
//   await loadCase(user, id);
//   const row = await repo.deleteNote(id, user.id, noteId);
//
//   // No row: the note does not exist, or someone else wrote it.
//   if (!row) throw err('Note not found', 'NOT_FOUND', 404);
//   return { message: 'Note deleted' };
// }




// COPY ME dropout 3/5 (service): loadCase checks that this user may open the case. Keep a check like this.
export async function setStatus(user, id, { status }) {
  await loadCase(user, id);
  const row = await repo.setStatus(id, status);

  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!row) throw err('Case not found', 'NOT_FOUND', 404);
  return { case: row };
}






// ============================================================================
// SEND SUGGESTIONS TO THE STUDENT
// ============================================================================
/** Send the student their top open-programme matches (in-app/email/SMS). */
export async function recommend(user, id) {
  const c = await loadCase(user, id);
  const programs = await repo.recommendedPrograms(c.student_id);
  if (!programs.length) return { notified: false, reason: 'no open matching programmes' };

  const client = await getClient();
  let result;

  try {
    result = await notify(client, {
      userId: c.student_id,
      kind: `dropout_recommendation:${c.id}`,
      title: 'Scholarships you can still apply to',
      body: programs
        .map((p) => `${p.title} — ৳${p.amount_per_student}${p.deadline ? `, closes ${new Date(p.deadline).toDateString()}` : ''}`)
        .join('; '),
      dedupHours: 72,
    });
  } finally {
    client.release();
  }

  // notify() skips a repeat inside 72 h — say so instead of claiming it was sent again.
  if (result?.deduped) return { notified: false, reason: 'already sent in the last 72 hours', programs };
  return { notified: true, programs };
}
