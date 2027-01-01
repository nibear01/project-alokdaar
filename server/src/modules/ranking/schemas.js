import { z } from 'zod';






// ============================================================================
// WEIGHTS MUST ADD UP TO 100
// CODE SEGMENT 416 - a new weight (for example "activities"): add it here and in sumHundred, in DEFAULT_WEIGHTS and the
//          queries in repository.js, in computeScore(), in a migration and in client RankingWeights.jsx.
// ============================================================================
// Must be sent: merit, need, attendance.
const weightsBase = z.object({
  merit: z.number().int().min(0).max(100),
  need: z.number().int().min(0).max(100),
  attendance: z.number().int().min(0).max(100),
});




// "Total must be 100" is enforced four times: the disabled Save button (RankingWeights.jsx), here,
// service.js saveWeightsAndRerank, and the database CHECK weights_sum_100.
const sumHundred = (w) => w.merit + w.need + w.attendance === 100;




export const weightsSchema = weightsBase.refine(sumHundred, {
  message: 'Weights must sum to 100%',
  path: ['sum'],
});






// ============================================================================
// EXTRA SCORING SETTINGS
// ============================================================================
/** Optional per-program normalization params — all optional, positive numbers. */
// May be left out: max_cgpa, need_reference_income, attendance_max, dependency_max, need_income_share.
export const scoringSchema = z
  .object({
    max_cgpa: z.number().positive().max(10).optional(),
    need_reference_income: z.number().positive().max(10000000).optional(),
    attendance_max: z.number().positive().max(1000).optional(),
    dependency_max: z.number().min(2).max(30).optional(),
    need_income_share: z.number().min(0).max(1).optional(),
  })
  .strict();




/** PUT body: weights required (Σ=100), scoring optional. */
export const weightsPutSchema = weightsBase
  .extend({ scoring: scoringSchema.optional() })
  .refine(sumHundred, {
    message: 'Weights must sum to 100%',
    path: ['sum'],
  });






// ============================================================================
// RUN A SCHEMA
// ============================================================================
export function validate(schema, data) {
  const result = schema.safeParse(data);

  if (!result.success) {
    const e = new Error('Validation failed');
    e.status = 400;
    e.code = 'VALIDATION_ERROR';
    e.details = result.error.flatten().fieldErrors;

    if (e.details.sum) {
      e.code = 'WEIGHTS_SUM';
      e.message = 'Weights must sum to 100%';
      e.details = undefined;
    }

    throw e;
  }

  return result.data;
}
