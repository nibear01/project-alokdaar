import crypto from 'crypto';

/**
 * Cloudinary wrapper (ARCHITECTURE §8: presigned uploads; secrets in env only).
 * No SDK — signatures are plain SHA-1 over sorted params, so the REST API is enough.
 * Dev fallback: when CLOUDINARY_* env keys are absent, isConfigured() is false and
 * the documents module accepts a direct file_url instead (never in production).
 */






// ============================================================================
// SETTINGS AND SIGNATURE
// ============================================================================
export function isConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET,
  );
}




// Cloudinary accepts an upload only with a signature made from our secret. The browser gets the
// signature but never the secret.
function sign(params) {
  const toSign = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');

  return crypto
    .createHash('sha1')
    .update(toSign + process.env.CLOUDINARY_API_SECRET)
    .digest('hex');
}






// ============================================================================
// LET THE BROWSER UPLOAD A FILE
// CODE SEGMENT 423 - allow another file type or size: change it here, in documents/schemas.js and in client
//          vault/vaultUi.jsx (ACCEPTED and MAX_BYTES).
// ============================================================================
const ALLOWED_FORMATS = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;




/**
 * Parameters for a client-side (presigned) upload straight to Cloudinary.
 * Signs `overwrite=false` (prevents overwriting an already-verified file with the
 * same public_id) and `type=private` (prevents permanent public URL access).
 */
export function signUpload({ folder, publicId, resourceType = 'auto', type = 'private' }) {
  const timestamp = Math.floor(Date.now() / 1000);

  // These values are signed with the secret key, so nobody can change the link.
  const params = {
    folder,
    overwrite: 'false',
    public_id: publicId,
    timestamp,
    type,
  };

  // The answer that is sent back.
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/${resourceType}/upload`,
    fields: {
      ...params,
      api_key: process.env.CLOUDINARY_API_KEY,
      signature: sign(params),
    },
  };
}






// ============================================================================
// LINKS TO PRIVATE FILES
// ============================================================================
/**
 * Short-lived signed URL using Cloudinary's private_download_url endpoint, which
 * genuinely enforces `expires_at` server-side. `attachment=false` renders PDFs and
 * images inline inside the viewer after an ownership or role check.
 */
// Makes a link to a private file that stops working after a while (normally 15 minutes).
export function signedDownloadUrl(publicId, {
  format = 'pdf',
  resourceType = 'image',
  type = 'private',
  expiresInSeconds = 900,
  attachment = false,
} = {}) {
  assertPublicId(publicId);
  const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;

  const params = {
    attachment: attachment ? 'true' : 'false',
    expires_at: expiresAt,
    format,
    public_id: publicId,
    timestamp: Math.floor(Date.now() / 1000),
    type,
  };

  const qs = new URLSearchParams({
    ...params,
    api_key: process.env.CLOUDINARY_API_KEY,
    signature: sign(params),
  });

  return `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/${resourceType}/download?${qs.toString()}`;
}




/** Format extension for a stored document row (used for signed download URLs). */
export function formatFromMimeOrName(mimeType, fileName) {
  const map = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  if (mimeType && map[mimeType]) return map[mimeType];
  const ext = String(fileName || '').split('.').pop()?.toLowerCase();
  return ALLOWED_FORMATS.has(ext) ? (ext === 'jpeg' ? 'jpg' : ext) : 'pdf';
}




/** Whether a stored URL points at a private/authenticated Cloudinary asset. */
export function isPrivateUrl(fileUrl) {
  return typeof fileUrl === 'string' && /\/(?:private|authenticated)\//i.test(fileUrl);
}






// ============================================================================
// CHECK THE UPLOADED FILE
// ============================================================================
/**
 * Verify a newly uploaded asset's actual size and format via Cloudinary's Admin API
 * so the server does not trust client-declared `file_size_bytes` or `mime_type`.
 */
export async function verifyUploadedAsset(publicId, { type = 'private', resourceType = 'image' } = {}) {
  assertPublicId(publicId);
  if (!isConfigured()) return { skipped: true };
  const auth = Buffer.from(`${process.env.CLOUDINARY_API_KEY}:${process.env.CLOUDINARY_API_SECRET}`).toString('base64');
  const url = `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/resources/${resourceType}/${type}/${encodeURI(publicId)}`;

  const res = await fetch(url, {
    headers: { Authorization: `Basic ${auth}` },
    signal: AbortSignal.timeout(10_000),
  });

  // The file is not there.
  if (res.status === 404) {
    const e = new Error('Uploaded file was not found in storage');
    e.status = 400;
    e.code = 'FILE_NOT_FOUND';
    throw e;
  }

  if (!res.ok) return { skipped: true, status: res.status };
  const meta = await res.json();

  // The file is too big.
  if (meta.bytes != null && Number(meta.bytes) > MAX_UPLOAD_BYTES) {
    const e = new Error('Uploaded file exceeds the 5 MB limit');
    e.status = 400;
    e.code = 'FILE_TOO_LARGE';
    throw e;
  }

  const fmt = String(meta.format || '').toLowerCase();

  // The file has the wrong type.
  if (fmt && !ALLOWED_FORMATS.has(fmt)) {
    const e = new Error(`Unsupported file format: ${fmt}`);
    e.status = 400;
    e.code = 'INVALID_FILE_TYPE';
    throw e;
  }

  return { ok: true, bytes: meta.bytes, format: fmt || null, type: meta.type || type };
}






// ============================================================================
// SAFE FILE NAMES
// ============================================================================
/** Strict safety check on Cloudinary public IDs (no traversal or URL metacharacters). */
export function isValidPublicId(publicId) {
  if (typeof publicId !== 'string' || !publicId) return false;
  if (!/^[A-Za-z0-9._/-]+$/.test(publicId)) return false;
  if (publicId.includes('..') || publicId.startsWith('/') || publicId.endsWith('/') || publicId.includes('//')) {
    return false;
  }
  return !publicId.split('/').some((seg) => seg === '.' || seg === '..');
}




function assertPublicId(publicId) {
  if (!isValidPublicId(publicId)) {
    const e = new Error('Invalid Cloudinary public_id');
    e.status = 400;
    e.code = 'INVALID_PUBLIC_ID';
    throw e;
  }
}




/** Delivery URL for a stored asset (new uploads use type='private' + signedDownloadUrl). */
export function urlFor(publicId, { type = 'upload' } = {}) {
  assertPublicId(publicId);
  return `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/${type}/${publicId}`;
}






// ============================================================================
// PICTURES FOR OCR
// ============================================================================
/**
 * Signed delivery URL for a transformed OCR rendition (works for private assets).
 * Uses Cloudinary's SHA-1 delivery signature (`s--...--`) over the transformation + publicId.
 */
function signedTransformPath(transform, publicId) {
  const toSign = `${transform}/${publicId}.jpg${process.env.CLOUDINARY_API_SECRET}`;
  const sig = crypto.createHash('sha1').update(toSign).digest('base64url').slice(0, 8);
  return `s--${sig}--/${transform}/${publicId}.jpg`;
}




/**
 * JPEG rendition for OCR: Google Vision images:annotate can't read a PDF by URL,
 * so ask Cloudinary for page 1 as a JPEG (capped at 2000px, plenty for text).
 * Works for PDFs and images alike, and even when raw PDF delivery is disabled.
 */
export function ocrUrlFor(publicId, page = 1, { privateAsset = false } = {}) {
  assertPublicId(publicId);
  const transform = `pg_${page},w_2000,c_limit`;
  if (privateAsset) {
    return `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/private/${signedTransformPath(transform, publicId)}`;
  }
  return `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/${transform}/${publicId}.jpg`;
}




/** OCR renditions for every page of a PDF (up to `max`); an image has one page. */
export function ocrUrlsFor(publicId, { pdf = false, max = 6, privateAsset = false } = {}) {
  const pages = pdf ? max : 1;
  return Array.from({ length: pages }, (_, i) => ocrUrlFor(publicId, i + 1, { privateAsset }));
}






// ============================================================================
// DELETE A FILE
// ============================================================================
/** Best-effort destroy on replace/delete; never throws (timeout 10s). */
export async function destroy(publicId, { type = 'private' } = {}) {
  if (!isConfigured() || !publicId) return { skipped: true };
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { public_id: publicId, timestamp, type };

  try {
    const body = new URLSearchParams({
      ...params,
      api_key: process.env.CLOUDINARY_API_KEY,
      signature: sign(params),
    });

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/destroy`,
      { method: 'POST', body, signal: AbortSignal.timeout(10_000) },
    );

    return await res.json();
  } catch (err) {
    console.error('[cloudinary] destroy failed (ignored):', err.message);
    return { skipped: true, error: err.message };
  }
}
