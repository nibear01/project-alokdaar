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

const KEYS = {
  4: ['renewal_min_cgpa', 'min_cgpa'],
  5: ['renewal_min_gpa', 'min_gpa'],
};

/** The renewal threshold for a result on `scale` (4 or 5), or null if the programme sets none (or 0 = no minimum). */
export function renewalThreshold(criteria = {}, scale = 4) {
  for (const key of KEYS[Number(scale) === 5 ? 5 : 4]) {
    const v = criteria?.[key];
    if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))) {
      const n = Number(v);
      return n > 0 ? { threshold: n, source: key } : { threshold: null, source: null };
    }
  }
  return { threshold: null, source: null };
}

/**
 * Outcome of one semester result against a programme.
 * below → the renewal starts 'on_hold' (next installment held, provider notified);
 * otherwise 'pending' (waiting for the provider to renew). A missing grade with a
 * positive threshold counts as below — the scholar must report a grade to keep the money flowing.
 */
export function evaluateRenewal({ grade, scale = 4, criteria = {} }) {
  const { threshold, source } = renewalThreshold(criteria, scale);
  if (threshold == null || threshold <= 0) return { threshold: null, source: null, below: false, status: 'pending' };
  const below = grade == null || Number(grade) < threshold;
  return { threshold, source, below, status: below ? 'on_hold' : 'pending' };
}

/** Allowed NGO decisions from each renewal status. */
export const DECISIONS = {
  renew: ['pending', 'on_hold'],
  hold: ['pending', 'renewed'],
  terminate: ['pending', 'on_hold', 'renewed'],
};

/** Provider decision validation (reason rules). Returns an error message or null. */
export function decisionError(renewal, decision, note) {
  const from = DECISIONS[decision];
  if (!from) return 'Unknown decision';
  if (!from.includes(renewal.status)) return `Cannot ${decision} a renewal that is ${renewal.status.replace('_', ' ')}`;
  const hasNote = typeof note === 'string' && note.trim().length >= 5;
  if (decision === 'terminate' && !hasNote) return 'Give a reason (at least 5 characters) to end the scholarship';
  if (decision === 'hold' && !hasNote) return 'Give a reason (at least 5 characters) to put the installment on hold';
  if (decision === 'renew' && renewal.below_threshold && !hasNote) {
    return 'This result is below the renewal threshold — give a reason (at least 5 characters) to renew anyway';
  }
  return null;
}
