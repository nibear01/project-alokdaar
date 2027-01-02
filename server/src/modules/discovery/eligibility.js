/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * DRILL 16
 *   "A student whose attendance is below 60% must not be eligible for a scholarship.
 *   Show the reason. If the student has not given their attendance, do not block
 *   them."
 *   line    149
 *   before  nothing, start here
 *   after   discovery/shared.jsx
 *
 * If I add lines, these numbers move. Then search for the name, like:  DRILL 16 (1
 */

/**
 * Eligibility engine (ARCHITECTURE §5.1, FR-DA-02) — pure and unit-testable.
 * program.criteria (jsonb) × student snapshot → pass/fail per criterion with the
 * exact failure reason (RULES §4: always show exact failure reasons).
 *
 * criteria: { min_cgpa (out of 4), min_gpa (out of 5), max_household_income, districts[], education_levels[] }
 * student:  { cgpa, grade_scale (4|5), monthly_income, district, education_level, verified_kinds[] }
 *
 * Grades: the student's latest result is compared only with the threshold on ITS OWN scale
 * (GPA/5 for SSC/HSC, CGPA/4 for diploma/university — lib/grades.js). The scales are never
 * converted, so a 4.8/5 GPA can't pass a 3.5/4 CGPA rule.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * criteria      the scholarship's rules: min_cgpa, max_household_income, districts ...
 * requiredDocs  the documents it asks for
 * student       the student's facts: cgpa, monthly_income, district ...
 * checks        the results, one for each rule
 * add()         adds one result to checks
 * needed        the lowest grade allowed
 * have          what the student has
 * pass          true = this rule is passed
 * scale         4 or 5: the highest grade possible
 */

import { gradeName, scaleForLevel } from '../../lib/grades.js';










// ============================================================================
// HELPER: COMPARE TEXT SAFELY
// ============================================================================
// Makes text safe to compare: "Dhaka ", "dhaka" and "DHAKA" all become "dhaka".
// (s ?? '') means "use '' if s is null or undefined", so a missing value never crashes here.
const norm = (s) => String(s ?? '').trim().toLowerCase();










// ============================================================================
// ELIGIBILITY CHECK (STUDENT AGAINST PROGRAMME RULES)
// CODE SEGMENT 1 - a new rule (for example "minimum age"): copy the income check below, change the field
//          names and the check name, and make sure repository.js selects the new column.
// ============================================================================
// This is the main function that decides whether ONE student fits ONE programme.
// It takes the programme's rules, the documents it needs and the student's data. It gives back
// eligible (true/false), the list of checks, and which documents are missing.
// Used by discovery/service.js: search, detail, bookmarks, submit and getMine. The result is worked
// out fresh every time, so it can never be out of date.
export function evaluate(criteria = {}, requiredDocs = [], student = {}) {
  const checks = [];



  // Small helper so that every rule below adds its result in the same shape.
  const add = (criterion, required, actual, pass, reason = null, extra = {}) =>
    checks.push({ criterion, required, actual, pass, reason, ...extra });



  // The programme can have two grade rules: one out of 4 (CGPA) and one out of 5 (GPA).
  // null = the provider did not set that rule. 0 = the provider said "no minimum".
  const rawMin = {
    4: criteria.min_cgpa != null ? Number(criteria.min_cgpa) : null,
    5: criteria.min_gpa != null ? Number(criteria.min_gpa) : null,
  };



  // We only enter this block if at least one of the two rules is a real (above 0) minimum.
  if ((rawMin[4] != null && rawMin[4] > 0) || (rawMin[5] != null && rawMin[5] > 0)) {
    const have = student.cgpa != null ? Number(student.cgpa) : null;



    // Scale of the latest record; without a record, the scale the student's level would use.
    const scale = student.grade_scale != null ? Number(student.grade_scale) : scaleForLevel(student.education_level);
    const other = scale === 5 ? 4 : 5;
    const criterionFor = (sc) => (sc === 5 ? 'min_gpa' : 'min_cgpa');
    const needed = rawMin[scale];



    if (needed === 0) {
      // Explicit 0 ("no minimum") on this student's scale → no grade requirement for this group.
    } else if (have == null) {
      // The student has no result yet, so there is nothing to compare: fail and tell them what to add.
      const sc = needed != null && needed > 0 ? scale : other;
      add(criterionFor(sc), rawMin[sc], null, false, 'Add your academic record to check this', { scale: sc });
    } else if (needed != null && needed > 0) {
      // Normal case: the programme has a minimum on the same scale as the student's result.
      const pass = have >= needed;
      add(criterionFor(scale), needed, have, pass,
        pass ? null : `${gradeName(scale)} ${have} < ${needed}`, { scale });
    } else {
      // Only a positive threshold on the other scale exists → this result can't be compared (no conversion).
      add('grade_scale', { name: gradeName(other), scale: other, min: rawMin[other] },
        { name: gradeName(scale), scale, value: have }, false,
        `Needs a ${gradeName(other)} (out of ${other}); your latest result is a ${gradeName(scale)} (out of ${scale})`);
    }
  }



  // Income is the opposite of grade: here the student must be AT OR BELOW the limit.
  // No household record counts as a fail, because we cannot prove the income.
  if (criteria.max_household_income != null) {
    const have = student.monthly_income != null ? Number(student.monthly_income) : null;
    const pass = have != null && have <= Number(criteria.max_household_income);



    add('max_household_income', Number(criteria.max_household_income), have, pass,
      pass ? null : have == null
        ? 'Add your household record to check this'
        : `Income ৳${have} > ৳${criteria.max_household_income}`);
  }


  // DRILL 16 (1 of 3): attendance must be at least 60. No attendance given = not checked. Uncomment the lines below.
  // if (student.attendance_pct != null) {
  //   const have = Number(student.attendance_pct);
  //   const pass = have >= 60;
  //   add('min_attendance', 60, have, pass, pass ? null : `Attendance ${have}% < 60%`);
  // }



  // An empty list means "every district is allowed", so the check is only added when there is a list.
  if (Array.isArray(criteria.districts) && criteria.districts.length) {
    const have = student.district ?? null;
    const pass = have != null && criteria.districts.map(norm).includes(norm(have));



    add('districts', criteria.districts, have, pass,
      pass ? null : have == null
        ? 'Set your district in your profile'
        : `${have} is not an eligible district`);
  }



  // Same idea as districts, but for the education level.
  if (Array.isArray(criteria.education_levels) && criteria.education_levels.length) {
    const have = student.education_level ?? null;
    const pass = have != null && criteria.education_levels.map(norm).includes(norm(have));



    add('education_levels', criteria.education_levels, have, pass,
      pass ? null : have == null
        ? 'Set your education level in your profile'
        : `${have} is not an eligible level`);
  }



  // Documents are reported separately. A missing document does NOT make the student ineligible,
  // it only blocks the final submit (see submit() in service.js).
  const docs = (requiredDocs || []).map((kind) => ({
    kind,
    in_vault: (student.verified_kinds || []).includes(kind),
  }));



  // The answer that is sent back.
  return {
    // every() is true only if ALL checks passed. With no checks at all it is also true (open to everyone).
    eligible: checks.every((c) => c.pass),
    checks,
    required_docs: docs,
    missing_docs: docs.filter((d) => !d.in_vault).map((d) => d.kind),
  };
}
