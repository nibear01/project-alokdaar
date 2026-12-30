/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Bangladesh grade scales, mirrored from server/src/lib/grades.js (the server is
 *          the authority — this only drives labels, input limits and early messages).
 *   SSC / HSC                          → GPA  out of 5.00
 *   Diploma / undergraduate / postgrad → CGPA out of 4.00
 */
import { localDigits } from './format.js';






// ============================================================================
// EDUCATION LEVELS AND THEIR GRADE SCALE
// ============================================================================
export const SCHOOL_LEVELS = ['ssc', 'hsc'];




const norm = (s) => String(s ?? '').trim().toLowerCase();




export const isSchoolLevel = (level) => SCHOOL_LEVELS.includes(norm(level));




/** 5 for SSC/HSC, otherwise 4 (also while the level is unknown). */
export const scaleForLevel = (level) => (isSchoolLevel(level) ? 5 : 4);






// ============================================================================
// NAMES AND TEXT
// ============================================================================
/** 'GPA' or 'CGPA' for a scale. */
// The server has the same rules in server/src/lib/grades.js. Change both files together.
export const gradeName = (scale) => (Number(scale) === 5 ? 'GPA' : 'CGPA');




/** Which groups a programme admits from its eligible levels (empty list = everyone). */
export function admittedGroups(levels) {
  const list = (levels || []).map(norm).filter(Boolean);
  if (!list.length) return { school: true, tertiary: true };
  return { school: list.some((l) => SCHOOL_LEVELS.includes(l)), tertiary: list.some((l) => !SCHOOL_LEVELS.includes(l)) };
}




/** "3.85" or "4.80/5" — GPAs always show their scale so they're never read as a CGPA. */
export const formatGrade = (value, scale) => (value == null || value === '' ? '—' : localDigits(Number(scale) === 5 ? `${value}/5` : `${value}`));
