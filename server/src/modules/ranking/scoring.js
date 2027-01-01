/**
 * Config-driven scoring for Application Review & Smart Selection (FR-RS-02).
 *
 * score = (w_m·merit + w_n·need + w_a·attendance) / 100     [0..100]
 *
 * need (0..100) combines the household's three facts (FR-RS-01 / Module 2):
 *   income part     = 100 · (1 − income per member / need_reference_income)        → poorer per head = higher
 *   dependency part = 100 · (members per earner − 1) / (dependency_max − 1)          → more people per earner = higher
 *                     (no earning member at all = 100)
 *   need = need_income_share · income part + (1 − need_income_share) · dependency part
 * If the number of earners is unknown, need falls back to the income part alone.
 *
 * All normalization parameters come from the program's scoring_config —
 * no per-program magic numbers in code. Missing keys fall back to defaults.
 */






// ============================================================================
// DEFAULT SETTINGS
// ============================================================================
// LIVE-EDIT change how merit / need / attendance is normalised: change the default here. A programme's own saved
// scoring_config wins over these. Limits are in ranking/schemas.js scoringSchema.
// Scores already saved change only at the next re-rank (saving weights, or a new submission).
export const DEFAULT_SCORING = {
  // CGPA scale maximum (3.0, 3.3, 4.0 …)
  max_cgpa: 4,
  // ৳ income per member/month where need score hits 0 (linear falloff → 0..ref)
  need_reference_income: 10000,
  // attendance scale maximum (100 = percentage, 10 = 10-point scale …)
  attendance_max: 100,
  // family members per earning member at which the dependency part reaches 100
  dependency_max: 6,
  // share of the need score that comes from income per member (rest: dependency)
  need_income_share: 0.7,
};




/** Merge stored config with defaults — unknown keys ignored, numbers coerced. */
export function resolveScoringConfig(stored) {
  const cfg = { ...DEFAULT_SCORING };

  if (stored && typeof stored === 'object') {
    for (const key of Object.keys(DEFAULT_SCORING)) {
      if (stored[key] === null || stored[key] === undefined || stored[key] === '') continue;
      const v = Number(stored[key]);
      if (!Number.isFinite(v)) continue;

      if (key === 'need_income_share') {
        if (v >= 0 && v <= 1) cfg[key] = v;
      } else if (v > 0) {
        cfg[key] = v;
      }
    }
  }

  cfg.need_income_share = Math.min(1, Math.max(0, cfg.need_income_share));
  cfg.dependency_max = Math.max(2, cfg.dependency_max);
  return cfg;
}






// ============================================================================
// SCORE PARTS, EACH FROM 0 TO 100
// ============================================================================
// Keeps a number between 0 and 100, so one very high value cannot break the ranking.
function clamp(n, min = 0, max = 100) {
  return Math.min(max, Math.max(min, n));
}




/**
 * Merit 0..100 from the latest result on ITS OWN scale: SSC/HSC GPA out of 5,
 * diploma/university CGPA out of config.max_cgpa (4). A 4.8/5 GPA is 96, never 120 → 100.
 */
export function meritScore(cgpa, config, gradeScale = 4) {
  if (cgpa === null || cgpa === undefined) return 0;
  const max = Number(gradeScale) === 5 ? 5 : config.max_cgpa;
  return clamp((Number(cgpa) / max) * 100);
}




/**
 * The parts of the financial need score — income per member, members per earner —
 * kept separate so "Why this rank?" can show exactly where the number came from.
 */
export function needParts(household, config) {
  if (!household) return null;
  const size = Math.max(1, Number(household.family_size) || 1);
  const income = Number(household.monthly_income) || 0;
  const incomePerMember = income / size;
  const incomeNeed = clamp(100 * (1 - incomePerMember / config.need_reference_income));

  const rawEarners = household.earners;
  const earners = rawEarners === null || rawEarners === undefined || rawEarners === '' ? null : Number(rawEarners);
  if (earners === null || !Number.isFinite(earners)) {
    return { size, earners: null, incomePerMember, membersPerEarner: null, incomeNeed, dependencyNeed: null, need: incomeNeed };
  }
  const membersPerEarner = earners > 0 ? size / earners : null;
  const dependencyNeed = earners <= 0
    ? 100
    : clamp((100 * (membersPerEarner - 1)) / (config.dependency_max - 1));
  const share = config.need_income_share;

  return {
    size, earners, incomePerMember, membersPerEarner, incomeNeed, dependencyNeed,
    need: share * incomeNeed + (1 - share) * dependencyNeed,
  };
}




// Returns 0 when there is no household record.
export function needScore(household, config) {
  return needParts(household, config)?.need ?? 0;
}




// CODE SEGMENT 417 - a simple new score part: turn the value into 0-100 and use clamp().
export function attendanceScore(attendancePct, config) {
  if (attendancePct === null || attendancePct === undefined) return 0;
  return clamp((Number(attendancePct) / config.attendance_max) * 100);
}






// ============================================================================
// FINAL SCORE
// ============================================================================
// Example with weights 40/40/20: merit 90, need 50, attendance 80 → (40*90 + 40*50 + 20*80) / 100 = 72.
// LIVE-EDIT add a fourth ranking factor:
// 1. migration: column in program_weights AND its CHECK weights_sum_100 (001_init.sql)
// 2. ranking/schemas.js weightsBase + sumHundred; the same sum check in service.js
// 3. ranking/repository.js DEFAULT_WEIGHTS, getWeights, upsertWeights, and the input in getApplicationsWithInputs
// 4. here: a score function, the formula, and an entry in breakdown
// 5. client shared.jsx PART_KEYS / PART_COLORS, RankingWeights.jsx DEFAULTS, and the locales
/**
 * @param {{cgpa?: number|null, attendance_pct?: number|null, household?: object|null}} inputs
 * @param {{merit: number, need: number, attendance: number}} weights — sums to 100
 * @param {object} [storedConfig] — program scoring_config (raw, from DB)
 * @returns {{score: number, breakdown: object}}
 */
// Each part is multiplied by its weight and added. The breakdown is kept to show "Why this rank?".
export function computeScore(inputs, weights, storedConfig) {
  const config = resolveScoringConfig(storedConfig);
  const merit = meritScore(inputs.cgpa, config, inputs.grade_scale);
  const np = needParts(inputs.household, config);
  const need = np?.need ?? 0;
  const attendance = attendanceScore(inputs.attendance_pct, config);

  const score =
    (weights.merit * merit + weights.need * need + weights.attendance * attendance) / 100;

  // The answer that is sent back.
  return {
    score: Math.round(score * 10000) / 10000, // NUMERIC(8,4)
    breakdown: {
      config, // what normalization was applied — surfaced in "Why this rank?"
      // How each part of the score was made. The review page shows this to the provider.
      merit: {
        cgpa: inputs.cgpa ?? null,
        grade_scale: Number(inputs.grade_scale) === 5 ? 5 : 4,
        normalized: Math.round(merit * 100) / 100,
        weight: weights.merit,
        points: Math.round(weights.merit * merit) / 100,
      },
      need: {
        family_size: inputs.household?.family_size ?? null,
        earners: np?.earners ?? null,
        monthly_income: inputs.household?.monthly_income ?? null,
        income_per_member: np ? Math.round(np.incomePerMember * 100) / 100 : null,
        members_per_earner: np?.membersPerEarner != null ? Math.round(np.membersPerEarner * 100) / 100 : null,
        income_component: np ? Math.round(np.incomeNeed * 100) / 100 : null,
        dependency_component: np?.dependencyNeed != null ? Math.round(np.dependencyNeed * 100) / 100 : null,
        income_share: config.need_income_share,
        normalized: Math.round(need * 100) / 100,
        weight: weights.need,
        points: Math.round(weights.need * need) / 100,
      },
      attendance: {
        attendance_pct: inputs.attendance_pct ?? null,
        normalized: Math.round(attendance * 100) / 100,
        weight: weights.attendance,
        points: Math.round(weights.attendance * attendance) / 100,
      },
      total: Math.round(score * 100) / 100,
    },
  };
}
