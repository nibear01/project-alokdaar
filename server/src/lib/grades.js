// ============================================================================
// EDUCATION LEVELS
// ============================================================================
/**
 * Grade scales in Bangladesh (FR-M1-03 records · FR-DA-02 eligibility · FR-RS-02 ranking).
 *
 *   SSC / HSC                          → GPA  out of 5.00   (grade_scale = 5)
 *   Diploma / undergraduate / postgrad → CGPA out of 4.00   (grade_scale = 4)
 *
 * The scale of a record is decided on the server from the student's education level —
 * never sent by the client — and the two scales are never converted into each other
 * when checking eligibility, so a 4.8/5 GPA can't satisfy a 3.5/4 CGPA rule (or the reverse).
 */
export const SCHOOL_LEVELS = ['ssc', 'hsc'];
export const TERTIARY_LEVELS = ['diploma', 'undergraduate', 'postgraduate'];




const norm = (s) => String(s ?? '').trim().toLowerCase();




export const isSchoolLevel = (level) => SCHOOL_LEVELS.includes(norm(level));




export const isTertiaryLevel = (level) => TERTIARY_LEVELS.includes(norm(level));






// ============================================================================
// WHICH SCALE (4 OR 5) BELONGS TO A LEVEL
// ============================================================================
/** 5 for SSC/HSC, otherwise 4 (also when the level is not set yet — the stricter cap). */
export function scaleForLevel(level) {
  return isSchoolLevel(level) ? 5 : 4;
}




export function gradeName(scale) {
  return Number(scale) === 5 ? 'GPA' : 'CGPA';
}






// ============================================================================
// CHECK THE GRADE RULES OF A PROGRAMME
// ============================================================================
/** Which groups of students a programme admits, from criteria.education_levels (empty = all). */
export function admittedGroups(levels) {
  const list = Array.isArray(levels) ? levels.map(norm).filter(Boolean) : [];
  if (!list.length) return { school: true, tertiary: true };

  return {
    school: list.some((l) => SCHOOL_LEVELS.includes(l)),
    // anything that isn't SSC/HSC is treated as tertiary (incl. unknown legacy values)
    tertiary: list.some((l) => !SCHOOL_LEVELS.includes(l)),
  };
}




// CODE SEGMENT 349 - a rule that depends on two fields: return a message when wrong and null when fine.
/**
 * Validate a programme's grade thresholds against the levels it admits.
 * Returns an error message, or null when the criteria are consistent.
 */
export function gradeCriteriaError(criteria = {}) {
  const { school, tertiary } = admittedGroups(criteria.education_levels);
  const set = (k) => criteria[k] !== undefined && criteria[k] !== null;
  const hasCgpa = set('min_cgpa');
  const hasGpa = set('min_gpa');
  const hasRenewalCgpa = set('renewal_min_cgpa');
  const hasRenewalGpa = set('renewal_min_gpa');

  // renewal thresholds follow the same scale rules as the eligibility minimums
  if (hasRenewalCgpa && !tertiary) return 'This programme is only for SSC/HSC students — set a renewal GPA (out of 5), not a CGPA.';
  if (hasRenewalGpa && !school) return 'This programme is only for diploma/university students — set a renewal CGPA (out of 4), not a GPA.';
  if (hasCgpa && !tertiary) return 'This programme is only for SSC/HSC students — set a minimum GPA (out of 5), not a CGPA.';
  if (hasGpa && !school) return 'This programme is only for diploma/university students — set a minimum CGPA (out of 4), not a GPA.';

  // Admits both groups: one threshold alone would let the other group in with no grade check.
  if (school && tertiary && hasCgpa !== hasGpa) {
    return hasCgpa
      ? 'This programme also admits SSC/HSC students — set their minimum GPA (out of 5) too (0 = no minimum).'
      : 'This programme also admits diploma/university students — set their minimum CGPA (out of 4) too (0 = no minimum).';
  }

  if (school && tertiary && hasRenewalCgpa !== hasRenewalGpa) {
    return hasRenewalCgpa
      ? 'This programme also admits SSC/HSC students — set their renewal GPA (out of 5) too (0 = no minimum).'
      : 'This programme also admits diploma/university students — set their renewal CGPA (out of 4) too (0 = no minimum).';
  }

  return null;
}
