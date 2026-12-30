import { z } from 'zod';



// ============================================================================
// WEEKLY FREE SLOTS
// COPY ME: a whole number with a smallest and largest value, reused in several forms below.
// ============================================================================
/**
 * Weekly slot template — FR-RS-06 weekly slot picker. One slot = one interview:
 * day + start (Dhaka wall-clock time) + length. The end is computed by the service;
 * an end_time sent by older clients is ignored.
 */
// LIVE-EDIT change the limits: here, MIN_MINUTES / MAX_MINUTES in client review/InterviewTime.jsx, and the CHECK in the database (new migration).
/** An interview can be any whole number of minutes from 5 to 480 (8 hours). */
const minutes = () => z.number().int().min(5).max(480);

export const slotCreateSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'HH:MM'),
  duration_minutes: minutes().default(30),
});

export const slotQuerySchema = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  duration_minutes: z.coerce.number().int().min(5).max(480).optional(),
  exclude_id: z.coerce.number().int().positive().optional(),
  excludeId: z.coerce.number().int().positive().optional(),
  student_id: z.coerce.number().int().positive().optional(),
  studentId: z.coerce.number().int().positive().optional(),
  application_id: z.coerce.number().int().positive().optional(),
});



// ============================================================================
// INTERVIEW FORMS
// ============================================================================
// LIVE-EDIT new interview mode: add it to "mode" here and in rescheduleSchema, to the CHECK on interviews.mode (new migration),
// to the picker in ScheduleInterviewDialog.jsx, and to review:interviews.modes.* in the locales.
/** New interview form — direct datetime (picked from the free times, or typed in) */
export const interviewCreateSchema = z.object({
  slot_start: z.string().datetime({ offset: true }),
  duration_minutes: minutes().optional(),
  mode: z.enum(['online', 'in_person', 'phone']).default('online'),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const rescheduleSchema = z.object({
  slot_start: z.string().datetime({ offset: true }),
  duration_minutes: minutes().optional(),
  mode: z.enum(['online', 'in_person', 'phone']).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

/** FR-RS-09 student asks for another slot */
export const requestSlotSchema = z.object({
  proposed_slot_start: z.string().datetime({ offset: true }),
  note: z.string().trim().max(1000).optional(),
});

export const interviewStatusSchema = z.object({
  status: z.enum(['completed', 'no_show', 'cancelled']),
  notes: z.string().trim().max(2000).optional(),
});

export const bucketQuerySchema = z.object({
  bucket: z.enum(['upcoming', 'past', 'no_show', 'reschedule_requested']).default('upcoming'),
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
