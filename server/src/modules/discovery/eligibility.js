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
import { gradeName, scaleForLevel } from '../../lib/grades.js';

const norm = (s) => String(s ?? '').trim().toLowerCase();

export function evaluate(criteria = {}, requiredDocs = [], student = {}) {
  const checks = [];
  const add = (criterion, required, actual, pass, reason = null, extra = {}) =>
    checks.push({ criterion, required, actual, pass, reason, ...extra });

  const rawMin = {
    4: criteria.min_cgpa != null ? Number(criteria.min_cgpa) : null,
    5: criteria.min_gpa != null ? Number(criteria.min_gpa) : null,
  };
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
      const sc = needed != null && needed > 0 ? scale : other;
      add(criterionFor(sc), rawMin[sc], null, false, 'Add your academic record to check this', { scale: sc });
    } else if (needed != null && needed > 0) {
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

  if (criteria.max_household_income != null) {
    const have = student.monthly_income != null ? Number(student.monthly_income) : null;
    const pass = have != null && have <= Number(criteria.max_household_income);
    add('max_household_income', Number(criteria.max_household_income), have, pass,
      pass ? null : have == null
        ? 'Add your household record to check this'
        : `Income ৳${have} > ৳${criteria.max_household_income}`);
  }

  if (Array.isArray(criteria.districts) && criteria.districts.length) {
    const have = student.district ?? null;
    const pass = have != null && criteria.districts.map(norm).includes(norm(have));
    add('districts', criteria.districts, have, pass,
      pass ? null : have == null
        ? 'Set your district in your profile'
        : `${have} is not an eligible district`);
  }

  if (Array.isArray(criteria.education_levels) && criteria.education_levels.length) {
    const have = student.education_level ?? null;
    const pass = have != null && criteria.education_levels.map(norm).includes(norm(have));
    add('education_levels', criteria.education_levels, have, pass,
      pass ? null : have == null
        ? 'Set your education level in your profile'
        : `${have} is not an eligible level`);
  }

  const docs = (requiredDocs || []).map((kind) => ({
    kind,
    in_vault: (student.verified_kinds || []).includes(kind),
  }));

  return {
    eligible: checks.every((c) => c.pass),
    checks,
    required_docs: docs,
    missing_docs: docs.filter((d) => !d.in_vault).map((d) => d.kind),
  };
}
