import { z } from 'zod';






// ============================================================================
// REVIEW QUEUE FILTERS
// ============================================================================
// Filters accepted by the review queue. LIVE-EDIT new filter or sort: add it here, then in repository.js queueForProgram,
// then send it from ReviewQueue.jsx.
// May be left out: status, search, duplicate, sort, page, limit.
export const queueQuerySchema = z.object({
  status: z
    .enum(['submitted', 'under_review', 'shortlisted', 'approved', 'waitlisted', 'rejected', 'withdrawn'])
    .optional(),
  search: z.string().trim().max(120).optional(),
  duplicate: z.enum(['true', 'false']).optional(),
  sort: z.enum(['rank', 'score', 'submitted_at']).default('rank'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});






// ============================================================================
// DECISIONS
// CODE SEGMENT 366 - a form where one field is required only for some choices: use refine() / superRefine().
// ============================================================================
// LIVE-EDIT change the remarks length: edit min/max here, in bulkDecideSchema, and the "< 3" checks in DecisionDialogs.jsx.
// superRefine is for rules that depend on two fields (reject needs remarks).
/** FR-RS-05 decision modals */
// Must be sent: decision. May be left out: remarks, message, force_reason, position, committed_amount.
export const decideSchema = z
  .object({
    decision: z.enum(['shortlist', 'approve', 'reject', 'waitlist']),
    remarks: z.string().trim().min(3).max(1000).optional(),
    message: z.string().trim().max(1000).optional(),
    force_reason: z.string().trim().min(3).max(1000).optional(),
    position: z.number().int().min(1).optional(),
    committed_amount: z.number().nonnegative().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.decision === 'reject' && !val.remarks) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['remarks'],
        message: 'Remarks are required to reject',
      });
    }

    if (val.decision === 'waitlist' && !val.remarks && !val.position) {
      // position optional (auto next); remarks optional — nothing required
    }
  });




/** FR-RS-01 bulk shortlist/reject */
// Must be sent: application_ids, decision. May be left out: remarks.
export const bulkDecideSchema = z.object({
  application_ids: z.array(z.number().int().positive()).min(1).max(100),
  decision: z.enum(['shortlist', 'reject']),
  remarks: z.string().trim().min(3).max(1000).optional(),
}).superRefine((val, ctx) => {
  if (val.decision === 'reject' && !val.remarks) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['remarks'],
      message: 'Remarks are required to reject',
    });
  }
});






// ============================================================================
// WITHDRAW AND WAITLIST
// ============================================================================
/** FR-DA-05 withdraw (before deadline for pre-decision states) */
// May be left out: reason.
export const withdrawSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
});

/** FR-RS-08 waitlist reorder — exact current set, new order */
// Must be sent: application_ids.
export const reorderSchema = z.object({
  application_ids: z.array(z.number().int().positive()).min(1).max(500),
});




/** FR-RS-08 manual promote — approve options only, decision is implied */
// May be left out: remarks, message, force_reason, committed_amount.
export const promoteSchema = z.object({
  remarks: z.string().trim().min(3).max(1000).optional(),
  message: z.string().trim().max(1000).optional(),
  force_reason: z.string().trim().min(3).max(1000).optional(),
  committed_amount: z.number().nonnegative().optional(),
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
    throw e;
  }

  return result.data;
}
