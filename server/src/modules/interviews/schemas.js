import { z } from 'zod';

/**
 * Weekly slot template — FR-RS-06 weekly slot picker. One slot = one interview:
 * day + start (Dhaka wall-clock time) + length. The end is computed by the service;
 * an end_time sent by older clients is ignored.
 */
// LIVE-EDIT add a length (e.g. 90): change this list AND SLOT_LENGTHS in client Interviews.jsx. The database allows 5–480.
/** Interview lengths a provider can pick for a slot (the form offers exactly these). */
export const SLOT_LENGTHS = [15, 20, 30, 45, 60];

export const slotCreateSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'HH:MM'),
  duration_minutes: z.number().int().default(30)
    .refine((n) => SLOT_LENGTHS.includes(n), `Pick one of ${SLOT_LENGTHS.join(', ')} minutes`),
});

export const slotQuerySchema = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  exclude_id: z.coerce.number().int().positive().optional(),
  excludeId: z.coerce.number().int().positive().optional(),
  student_id: z.coerce.number().int().positive().optional(),
  studentId: z.coerce.number().int().positive().optional(),
  application_id: z.coerce.number().int().positive().optional(),
});

// LIVE-EDIT new interview mode: add it to "mode" here and in rescheduleSchema, to the CHECK on interviews.mode (new migration),
// to the picker in ScheduleInterviewDialog.jsx, and to review:interviews.modes.* in the locales.
/** New interview form — direct datetime (picked from expanded weekly slots) */
export const interviewCreateSchema = z.object({
  slot_start: z.string().datetime({ offset: true }),
  duration_minutes: z.number().int().min(5).max(480).optional(),
  mode: z.enum(['online', 'in_person', 'phone']).default('online'),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const rescheduleSchema = z.object({
  slot_start: z.string().datetime({ offset: true }),
  duration_minutes: z.number().int().min(5).max(480).optional(),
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
