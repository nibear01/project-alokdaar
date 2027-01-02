import { z } from 'zod';
import { isSafeHttpUrl } from '../../services/ocr.js';






// ============================================================================
// ALLOWED DOCUMENTS AND FILES
// ============================================================================
export const DOCUMENT_KINDS = [
  'birth_certificate',
  'transcript',
  'income_certificate',
  'institution_id',
];




const kind = z.enum(DOCUMENT_KINDS);

// Figma H1-2: "PDF, JPG or PNG · max 5 MB"
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const mime = z.enum(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const fileName = z.string().trim().min(1).max(255);
const fileSize = z.number().int().positive().max(MAX_FILE_BYTES);






// ============================================================================
// RULES FOR EVERY REQUEST
// ============================================================================
/** POST /api/documents/upload-sign */
// Must be sent: kind, file_name, mime_type, file_size_bytes.
export const uploadSignSchema = z.object({
  kind,
  file_name: fileName,
  mime_type: mime,
  file_size_bytes: fileSize,
});




/** POST /api/documents — register after the client-side Cloudinary upload */
// Must be sent: kind, file_name, mime_type, file_size_bytes. May be left out: cloudinary_public_id, file_url,
// replace.
export const registerSchema = z
  .object({
    kind,
    file_name: fileName,
    mime_type: mime,
    file_size_bytes: fileSize,
    cloudinary_public_id: z.string().trim().min(1).max(255).optional(),
    // dev fallback only (Cloudinary unconfigured) — service enforces it
    file_url: z
      .string()
      .trim()
      .url()
      .max(2000)
      .refine(isSafeHttpUrl, 'Must be a valid public http(s) URL')
      .optional(),
    replace: z.boolean().optional().default(false),
  })
  .refine((d) => d.cloudinary_public_id || d.file_url, {
    message: 'cloudinary_public_id (or file_url in dev) is required',
    path: ['cloudinary_public_id'],
  });




/** POST /api/documents/:id/confirm — resolve OCR mismatches (H1-4) */
// Must be sent: resolutions.
export const confirmSchema = z.object({
  resolutions: z
    // zod 4: z.record(enum, …) demands EVERY key; a student resolves only the fields that
    // actually mismatched, so the keys must be optional → partialRecord.
    .partialRecord(
      z.enum(['full_name', 'date_of_birth', 'cgpa', 'institution', 'monthly_income']),
      z.enum(['document', 'profile']),
    )
    .refine((r) => Object.keys(r).length > 0, { message: 'At least one resolution required' }),
});




// COPY ME: a required reason text with a minimum length.
// COPY ME documents 1/5 (schema): admin decision with a reason. Set the shortest and longest text here.
/** POST /api/documents/:id/reject — remarks required (RULES §2 Documents) */
// Must be sent: reason.
export const rejectSchema = z.object({
  reason: z.string().trim().min(5).max(1000),
});




/** GET /api/documents/queue — admin verification queue (FR-DV-05) */
// May be left out: status, kind, mismatch, search, sort, page, limit.
export const queueQuerySchema = z.object({
  status: z.enum(['processing', 'action_required', 'pending', 'verified', 'rejected']).optional(),
  kind: kind.optional(),
  mismatch: z.enum(['true', 'false']).optional(),
  search: z.string().trim().max(200).optional(),
  sort: z.enum(['oldest', 'newest']).default('oldest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});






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
