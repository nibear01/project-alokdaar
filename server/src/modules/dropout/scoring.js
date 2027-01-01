/**
 * Dropout risk scoring (ARCHITECTURE §5.8, FR-M3-05) — pure and unit-testable.
 * Signals: CGPA trend across terms, latest attendance, household income per
 * member, absolute CGPA level. Score 0–100 → low | medium | high.
 */






// ============================================================================
// RISK LEVELS
// ============================================================================
export const LEVELS = { HIGH: 60, MEDIUM: 30 };






// ============================================================================
// POINTS FOR EACH RISK SIGN
// CODE SEGMENT 388 - a new risk sign: add one if-block that calls add(name, value, points).
// ============================================================================
/**
 * @param academic  oldest-first [{ term, cgpa, attendance_pct }]
 * @param household { monthly_income, family_size } | null
 */
export function scoreStudent(academic, household) {
  const factors = [];
  const add = (factor, value, points) => factors.push({ factor, value, points });

  // Thresholds below are on the 4-point CGPA basis. SSC/HSC GPAs (out of 5) are measured on that
  // basis (× 4/5) so a GPA can't look like a "drop" or a "low CGPA" just because of its scale;
  // the explanation keeps the original value with its scale.
  const on4 = (r) => (Number(r.grade_scale) === 5 ? (Number(r.cgpa) * 4) / 5 : Number(r.cgpa));
  const shown = (r) => (Number(r.grade_scale) === 5 ? `${r.cgpa}/5` : `${r.cgpa}`);

  const terms = (academic || []).filter((r) => r.cgpa != null);
  const last = terms[terms.length - 1];
  const prev = terms[terms.length - 2];

  // A "drop" only means something between two results on the same scale. HSC (GPA out of 5)
  // followed by a first university CGPA (out of 4) is a change of level, not a decline:
  // HSC 5.00 → CGPA 3.40 must not flag a strong student.
  const sameScale = (a, b) => Number(a.grade_scale || 4) === Number(b.grade_scale || 4);

  // The result went down since last term: 35 or 20 points.
  if (last && prev && sameScale(prev, last)) {
    const drop = on4(prev) - on4(last);
    if (drop >= 0.3) add('cgpa_drop', `${shown(prev)} → ${shown(last)}`, 35);
    else if (drop >= 0.15) add('cgpa_drop', `${shown(prev)} → ${shown(last)}`, 20);
  }

  // The result itself is low.
  if (last?.cgpa != null && on4(last) < 2.5) {
    add('low_cgpa', Number(last.grade_scale) === 5 ? `${Number(last.cgpa)}/5` : Number(last.cgpa), 15);
  }

  const att = (academic || []).filter((r) => r.attendance_pct != null).pop();

  // Low attendance: 25 points, a little low: 10 points.
  if (att) {
    const a = Number(att.attendance_pct);
    if (a < 75) add('low_attendance', a, 25);
    else if (a < 85) add('slipping_attendance', a, 10);
  }

  // Little income for every person in the family: 25 or 15 points.
  if (household?.monthly_income != null) {
    const perMember = Number(household.monthly_income) / Math.max(1, Number(household.family_size || 1));
    const rounded = Math.round(perMember);
    if (perMember < 1500) add('income_per_member', rounded, 25);
    else if (perMember < 3000) add('income_per_member', rounded, 15);
  }

  // Add the points (at most 100) and turn them into low, medium or high.
  const score = Math.min(100, factors.reduce((s, f) => s + f.points, 0));
  const level = score >= LEVELS.HIGH ? 'high' : score >= LEVELS.MEDIUM ? 'medium' : 'low';
  return { score, level, factors };
}
