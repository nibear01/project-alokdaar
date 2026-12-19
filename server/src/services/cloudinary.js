import crypto from 'crypto';

/**
 * Cloudinary wrapper (ARCHITECTURE §8: presigned uploads; secrets in env only).
 * No SDK — signatures are plain SHA-1 over sorted params, so the REST API is enough.
 * Dev fallback: when CLOUDINARY_* env keys are absent, isConfigured() is false and
 * the documents module accepts a direct file_url instead (never in production).
 */

export function isConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET,
  );
}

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

/**
 * Parameters for a client-side (presigned) upload straight to Cloudinary.
 * The browser POSTs the file to uploadUrl with these fields; the API secret never leaves the server.
 */
export function signUpload({ folder, publicId }) {
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { folder, public_id: publicId, timestamp };
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/auto/upload`,
    fields: {
      ...params,
      api_key: process.env.CLOUDINARY_API_KEY,
      signature: sign(params),
    },
  };
}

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

/** Delivery URL for a stored asset (documents live in a non-public folder). */
export function urlFor(publicId) {
  assertPublicId(publicId);
  return `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/${publicId}`;
}

/**
 * JPEG rendition for OCR: Google Vision images:annotate can't read a PDF by URL,
 * so ask Cloudinary for page 1 as a JPEG (capped at 2000px, plenty for text).
 * Works for PDFs and images alike, and even when raw PDF delivery is disabled.
 */
export function ocrUrlFor(publicId, page = 1) {
  assertPublicId(publicId);
  return `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/pg_${page},w_2000,c_limit/${publicId}.jpg`;
}

/** OCR renditions for every page of a PDF (up to `max`); an image has one page. */
export function ocrUrlsFor(publicId, { pdf = false, max = 6 } = {}) {
  const pages = pdf ? max : 1;
  return Array.from({ length: pages }, (_, i) => ocrUrlFor(publicId, i + 1));
}

/** Best-effort destroy on replace/delete; never throws (timeout 10s). */
export async function destroy(publicId) {
  if (!isConfigured() || !publicId) return { skipped: true };
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { public_id: publicId, timestamp };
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
