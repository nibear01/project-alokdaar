/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑤ Document Vault with OCR Verification
 * FR: FR-DV-01..06
 * FIGMA: H1-1..H1-9 (shared pieces)
 * API: POST /api/documents/upload-sign · POST /api/documents · GET /api/documents/:id
 * PURPOSE: Helpers shared by the vault screens: document kinds, the status pill
 *          (vault statuses are not in the common status set), client-side file
 *          checks, and the upload → register flow (Cloudinary or dev fallback).
 */
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { Pill } from '../../common/components/ui.jsx';
import { formatNumber } from '../../common/lib/format.js';






// ============================================================================
// ALLOWED DOCUMENTS AND FILES
// CODE SEGMENT 321 - a new document kind: add it here, in server documents/schemas.js and services/ocr.js, in the
//          document_kind enum (new migration) and in kind.* of the vault locale files.
// ============================================================================
export const KINDS = ['birth_certificate', 'transcript', 'income_certificate', 'institution_id'];

export const MAX_BYTES = 5 * 1024 * 1024;
export const ACCEPTED = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];




const TONES = {
  processing: 'info',
  action_required: 'bad',
  pending: 'warn',
  verified: 'good',
  rejected: 'bad',
};






// ============================================================================
// SMALL HELPERS
// ============================================================================
export function DocStatusPill({ status, className }) {
  const { t } = useTranslation();

  return (
    <Pill tone={TONES[status] || 'neutral'} dot className={className}>
      {t(`vault:status.${status}`, { defaultValue: status })}
    </Pill>
  );
}




export function formatBytes(n) {
  const v = Number(n || 0);
  if (v >= 1024 * 1024) return `${formatNumber(v / (1024 * 1024), 1)} MB`;
  return `${formatNumber(Math.max(1, Math.round(v / 1024)))} KB`;
}




// CODE SEGMENT 322 - check type and size of a file before sending it.
/** Client-side checks (Figma H1-5): returns an i18n key or null. */
export function checkFile(file) {
  if (!file) return 'vault:upload.errors.noFile';
  if (!ACCEPTED.includes(file.type)) return 'vault:upload.errors.wrongType';
  if (file.size > MAX_BYTES) return 'vault:upload.errors.tooLarge';
  return null;
}






// ============================================================================
// UPLOAD STEPS
// ============================================================================
/**
 * Upload one file for a kind. With Cloudinary configured the browser posts the
 * file straight to Cloudinary using the presigned fields, then registers the
 * returned public_id. Without it (dev), the server answers { dev: true } and the
 * document is registered with a placeholder URL — the dev OCR reads the student's
 * own profile, so the whole flow still runs.
 * Throws ApiError (e.g. 409 DOCUMENT_EXISTS when replace is false).
 */
// 1. ask our server for a signature  2. send the file to Cloudinary  3. save it on our server.
export async function uploadDocument({ file, kind, replace = false, onStage, ref: uploadedRef = null }) {
  const meta = { kind, file_name: file.name, mime_type: file.type, file_size_bytes: file.size };

  // `uploadedRef`: the file already went to storage on a first attempt that hit
  // DOCUMENT_EXISTS — reuse it on "Replace" instead of uploading a second copy.
  let ref = uploadedRef;
  let signed = null;

  if (!ref) {
    onStage?.('signing');
    signed = await api('/documents/upload-sign', { method: 'POST', body: meta });
  }

  if (ref) {
    // already in storage — go straight to registering
  } else if (signed.dev) {
    ref = { file_url: `https://dev.alokdaar.local/vault/${encodeURIComponent(file.name)}` };
  } else {
    onStage?.('uploading');
    const form = new FormData();
    Object.entries(signed.fields).forEach(([k, v]) => form.append(k, v));
    form.append('file', file);
    const res = await fetch(signed.uploadUrl, { method: 'POST', body: form });
    const body = await res.json().catch(() => null);

    if (!res.ok || !body?.public_id) {
      const err = new Error(body?.error?.message || 'Upload to storage failed');
      err.code = 'UPLOAD_FAILED';
      throw err;
    }

    ref = { cloudinary_public_id: body.public_id };
  }

  onStage?.('registering');

  try {
    const { document } = await api('/documents', { method: 'POST', body: { ...meta, ...ref, replace } });
    return document;
  } catch (err) {
    err.uploadedRef = ref; // lets the caller retry (e.g. Replace) without re-uploading
    throw err;
  }
}




// CODE SEGMENT 323 - ask the server again and again until a slow job is finished.
/** Poll a document until OCR leaves `processing` (≤ ~30 s). */
export async function waitForOcr(id, { intervalMs = 1500, tries = 20 } = {}) {
  for (let i = 0; i < tries; i += 1) {
    const { document } = await api(`/documents/${id}`);
    if (document.status !== 'processing') return document;
    await new Promise((r) => setTimeout(r, intervalMs));
  }

  const err = new Error('Processing is taking longer than usual');
  err.code = 'OCR_TIMEOUT';
  throw err;
}






// ============================================================================
// SHOW A VALUE
// ============================================================================
/** Readable label for an extracted / profile field value. */
export function fieldValue(field, value) {
  if (value === null || value === undefined || value === '') return '—';
  if (field === 'monthly_income') return `৳${formatNumber(value)}`;
  if (field === 'cgpa') return formatNumber(value, 2);
  return String(value);
}
