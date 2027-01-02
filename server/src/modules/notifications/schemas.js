import { z } from 'zod';






// ============================================================================
// FORM RULES
// ============================================================================
/** GET /api/notifications */
// May be left out: unread, category, page, limit.
export const listQuerySchema = z.object({
  unread: z.enum(['true', 'false']).optional(),
  category: z.enum(['applications', 'interviews', 'documents', 'money', 'support', 'other']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});




// COPY ME notifications 1/5 (schema): on/off settings. A new switch also needs a new BOOLEAN column (migration).
/** PUT /api/notifications/preferences — in-app cannot be disabled */
// May be left out: email_enabled, sms_enabled.
// PRACTICE 1 (2 of 6): a weekly summary switch. Add the first line to .object({ }) and use the second line for .refine.
//     weeklysummary_enabled: z.boolean().optional(),
//   .refine((d) => d.email_enabled !== undefined || d.sms_enabled !== undefined || d.weeklysummary_enabled !== undefined, {
export const preferencesSchema = z
  .object({
    email_enabled: z.boolean().optional(),
    sms_enabled: z.boolean().optional(),
  })
  .refine((d) => d.email_enabled !== undefined || d.sms_enabled !== undefined, {
    message: 'Nothing to update',
  });






// ============================================================================
// SMS FROM A PHONE
// ============================================================================
/**
 * POST /api/notifications/sms/inbound — gateway webhook. Field names differ per
 * provider, so accept the common aliases and normalise in the service.
 */
// May be left out: from, sender, msisdn, text, message, body.
export const inboundSmsSchema = z
  .object({
    from: z.string().trim().max(32).optional(),
    sender: z.string().trim().max(32).optional(),
    msisdn: z.string().trim().max(32).optional(),
    text: z.string().trim().max(500).optional(),
    message: z.string().trim().max(500).optional(),
    body: z.string().trim().max(500).optional(),
  })
  .transform((d) => ({
    from: d.from ?? d.sender ?? d.msisdn ?? '',
    text: d.text ?? d.message ?? d.body ?? '',
  }));






// ============================================================================
// RUN A SCHEMA
// ============================================================================
export function validate(schema, data) {
  const result = schema.safeParse(data);

  if (!result.success) {
    const err = new Error('Validation failed');
    err.status = 400;
    err.code = 'VALIDATION_ERROR';
    err.details = result.error.flatten().fieldErrors;
    throw err;
  }

  return result.data;
}






// ============================================================================
// LIVE UPDATES
// ============================================================================
/** GET /api/notifications/poll?after=<id> */
// May be left out: after.
export const pollQuerySchema = z.object({
  after: z.coerce.number().int().min(0).optional(),
});
