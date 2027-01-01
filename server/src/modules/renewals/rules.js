/**
 * OWNER: Rafi Uddin Auntik (22201075) — FR-M1-03 renewal CGPA hold
 * Pure renewal rules (no DB) so they can be unit-tested.
 *
 * A programme's renewal minimum lives in its criteria:
 *   renewal_min_cgpa — CGPA out of 4 (diploma / undergraduate / postgraduate)
 *   renewal_min_gpa  — GPA out of 5 (SSC / HSC)
 * When a renewal minimum is not set, the eligibility minimum (min_cgpa / min_gpa)
 * is used, so a scholar must keep meeting the bar they were selected on.
 * Grades are never converted between scales: a GPA is only compared with a GPA minimum.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * criteria        the scholarship's rules
 * grade           the student's new result
 * scale           4 or 5: the highest grade possible
 * threshold       the lowest grade needed to keep the scholarship
 * below           true = the grade is under it
 * decision, note  what the provider chose, and the reason
 * hasNote         true = the reason has at least 5 characters
 */











// ============================================================================
// WHICH GRADE IS NEEDED TO RENEW
// ============================================================================
// Which criteria to read for each scale, in order: the renewal minimum first, then the normal minimum.
const KEYS = {
  4: ['renewal_min_cgpa', 'min_cgpa'],
  5: ['renewal_min_gpa', 'min_gpa'],
};










/** The renewal threshold for a result on `scale` (4 or 5), or null if the programme sets none (or 0 = no minimum). */
// Goes through the two keys above and returns the first one that is set.
// source says which key was used. If nothing is set, threshold is null and nobody can fail.
export function renewalThreshold(criteria = {}, scale = 4) {
  for (const key of KEYS[Number(scale) === 5 ? 5 : 4]) {
    const v = criteria?.[key];



    // Skips missing or non-number values. 0 is NOT skipped, because 0 means "no minimum" on purpose.
    if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))) {
      const n = Number(v);
      return n > 0 ? { threshold: n, source: key } : { threshold: null, source: null };
    }
  }



  return { threshold: null, source: null };
}










// ============================================================================
// PASS OR FAIL THE RENEWAL CHECK
// ============================================================================
/**
 * Outcome of one semester result against a programme.
 * below → the renewal starts 'on_hold' (next installment held, provider notified);
 * otherwise 'pending' (waiting for the provider to renew). A missing grade with a
 * positive threshold counts as below — the scholar must report a grade to keep the money flowing.
 */
// This is where a renewal becomes "on_hold" or "pending". No database is used here, only numbers,
// so it is easy to test. Called by openForNewTerm() in renewals/service.js for each scholarship.
export function evaluateRenewal({ grade, scale = 4, criteria = {} }) {
  const { threshold, source } = renewalThreshold(criteria, scale);
  if (threshold == null || threshold <= 0) return { threshold: null, source: null, below: false, status: 'pending' };
  const below = grade == null || Number(grade) < threshold;
  return { threshold, source, below, status: below ? 'on_hold' : 'pending' };
}










// ============================================================================
// WHAT THE PROVIDER MAY DECIDE
// CODE SEGMENT 56 - a new decision (for example "pause"): add one entry here, then the zod enum in routes.js,
//          the handling in decide() in service.js, and the button text in the locale files.
// ============================================================================
/** Allowed NGO decisions from each renewal status. */
export const DECISIONS = {
  renew: ['pending', 'on_hold'],
  hold: ['pending', 'renewed'],
  terminate: ['pending', 'on_hold', 'renewed'],
};










/** Provider decision validation (reason rules). Returns an error message or null. */
// Called by decide() in service.js before anything is saved.
// null means "no problem". The text is returned and not thrown, because decide() picks the status code.
export function decisionError(renewal, decision, note) {
  const from = DECISIONS[decision];
  if (!from) return 'Unknown decision';
  if (!from.includes(renewal.status)) return `Cannot ${decision} a renewal that is ${renewal.status.replace('_', ' ')}`;



  // A reason must be real text of at least 5 characters. Spaces alone do not count because of trim().
  const hasNote = typeof note === 'string' && note.trim().length >= 5;
  if (decision === 'terminate' && !hasNote) return 'Give a reason (at least 5 characters) to end the scholarship';
  if (decision === 'hold' && !hasNote) return 'Give a reason (at least 5 characters) to put the installment on hold';
  if (decision === 'renew' && renewal.below_threshold && !hasNote) {
    return 'This result is below the renewal threshold — give a reason (at least 5 characters) to renew anyway';
  }
  return null;
}
