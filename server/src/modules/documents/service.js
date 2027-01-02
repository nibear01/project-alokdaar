import { getClient } from '../../config/db.js';
import { notify, notifyAfterCommit } from '../../lib/notify.js';
import * as cloudinary from '../../services/cloudinary.js';
import * as ocr from '../../services/ocr.js';
import * as repo from './repository.js';
import { DOCUMENT_KINDS } from './schemas.js';






// ============================================================================
// HELPERS AND OWNERSHIP CHECKS
// ============================================================================
// Builds an error with an HTTP status and a short code. The service throws it, the error handler
// turns it into the JSON reply, and the client can translate the code into a message.
function err(message, code, status = 400, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}




const KIND_LABELS = {
  birth_certificate: 'Birth Certificate / NID',
  transcript: 'Transcript',
  income_certificate: 'Income Certificate',
  institution_id: 'Institution ID',
};




/** The Cloudinary folder a student's uploads are signed into. */
export const ownFolder = (studentId) => `alokdaar/documents/${studentId}`;




/** Strict ownership & path-safety check for Cloudinary public IDs. */
export function isValidOwnPublicId(studentId, publicId) {
  if (typeof publicId !== 'string') return false;
  const re = new RegExp(`^alokdaar/documents/${studentId}/[A-Za-z0-9._-]+$`);
  if (!re.test(publicId) || publicId.includes('..')) return false;
  const leaf = publicId.slice(publicId.lastIndexOf('/') + 1);
  return leaf !== '.' && leaf !== '..';
}




// Answers "not found" for another person's document, so nobody learns that it exists.
function assertOwnDocument(doc, user) {
  if (!doc || doc.deleted_at) throw err('Document not found', 'NOT_FOUND', 404);

  // Checks. The function stops here with an error if one fails: FORBIDDEN.
  if (user.role === 'student' && Number(doc.student_id) !== user.id) {
    throw err('Not your document', 'FORBIDDEN', 403);
  }
}

// ---------------------------------------------------------------- student side






// ============================================================================
// UPLOAD A DOCUMENT
// ============================================================================
/** Presigned Cloudinary params (FR-DV-01). Dev fallback: register with file_url. */
export function requestUploadSign(user, data) {
  if (!cloudinary.isConfigured()) {
    // A hosted server without storage keys can't take files at all — say so plainly
    // instead of letting the client fall back to the dev-only file_url path.
    if (process.env.NODE_ENV === 'production') {
      throw err('Document uploads are not set up on this server yet. Please try again later.', 'STORAGE_NOT_CONFIGURED', 503);
    }

    return {
      dev: true,
      message:
        'Cloudinary is not configured — POST /api/documents with a file_url instead (dev only)',
    };
  }

  const publicId = `doc_${user.id}_${data.kind}_${Date.now()}`;

  return {
    dev: false,
    ...cloudinary.signUpload({ folder: ownFolder(user.id), publicId }),
  };
}




/**
 * Register an uploaded file → status 'processing', then run OCR + profile compare
 * (ARCHITECTURE §5.4). Replaces any active document of the same kind when
 * `replace: true` (re-upload after reject, or Replace in the preview modal).
 */
export async function registerUpload(user, data) {
  if (data.file_url) {
    // Checks. The function stops here with an error if one fails: CLOUDINARY_REQUIRED, VALIDATION_ERROR.
    if (process.env.NODE_ENV === 'production' || cloudinary.isConfigured()) {
      throw err('Direct file_url uploads are dev-only', 'CLOUDINARY_REQUIRED', 400);
    }
    if (!ocr.isSafeHttpUrl(data.file_url)) {
      throw err('Invalid file_url', 'VALIDATION_ERROR', 400);
    }
  }

  // Checks. The function stops here with an error if one fails: CLOUDINARY_REQUIRED, FOREIGN_FILE.
  if (!data.cloudinary_public_id && !data.file_url) {
    throw err('cloudinary_public_id is required', 'CLOUDINARY_REQUIRED', 400);
  }

  // Only files signed into this student's own folder (see requestUploadSign) can be
  // registered; strict regex + no traversal prevents reading or deleting another student's file.
  if (data.cloudinary_public_id && !isValidOwnPublicId(user.id, data.cloudinary_public_id)) {
    throw err('That file was not uploaded to your vault', 'FOREIGN_FILE', 403);
  }

  if (data.cloudinary_public_id && cloudinary.isConfigured()) {
    await cloudinary.verifyUploadedAsset(data.cloudinary_public_id, { type: 'private' });
  }

  const fileUrl = data.cloudinary_public_id
    ? cloudinary.urlFor(data.cloudinary_public_id, { type: 'private' })
    : data.file_url;

  const client = await getClient();
  let doc;
  let existing;

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    existing = await repo.findActive(user.id, data.kind, client, { forUpdate: true });

    if (existing && !data.replace) {
      throw err(
        `You already have a ${KIND_LABELS[data.kind]} — pass replace: true to supersede it`,
        'DOCUMENT_EXISTS',
        409,
        { existing_id: existing.id, existing_status: existing.status },
      );
    }

    if (existing) {
      // Ask the database: supersede (repo.supersede, in repository.js).
      await repo.supersede(client, existing.id);

      await repo.insertEvent(client, {
        documentId: existing.id,
        from: existing.status,
        to: existing.status,
        actorId: user.id,
        note: 'superseded_by_replacement',
      });
    }

    doc = await repo.insertDocument(client, {
      student_id: user.id,
      kind: data.kind,
      cloudinary_public_id: data.cloudinary_public_id,
      file_url: fileUrl,
      file_name: data.file_name,
      mime_type: data.mime_type,
      file_size_bytes: data.file_size_bytes,
      supersedes_id: existing?.id ?? null,
    });

    // Ask the database: insert event (repo.insertEvent, in repository.js).
    await repo.insertEvent(client, {
      documentId: doc.id,
      from: null,
      to: 'processing',
      actorId: user.id,
      note: existing ? 'reuploaded' : 'uploaded',
    });

    // Everything worked: save it.
    await client.query('COMMIT');
  } catch (e) {
    // Something failed: undo every change since BEGIN.
    await client.query('ROLLBACK');

    if (e.code === '23505' && (e.constraint === 'uniq_documents_active' || String(e.message || '').includes('uniq_documents_active'))) {
      throw err(
        `You already have a ${KIND_LABELS[data.kind]} — pass replace: true to supersede it`,
        'DOCUMENT_EXISTS',
        409,
      );
    }

    throw e;
  } finally {
    client.release();
  }

  // fire-and-forget: OCR must never block the upload response
  runOcr(doc.id).catch((e) => console.error(`[documents] OCR for #${doc.id} failed:`, e));

  if (existing?.cloudinary_public_id && existing.cloudinary_public_id !== data.cloudinary_public_id) {
    cloudinary.destroy(existing.cloudinary_public_id, {
      type: cloudinary.isPrivateUrl(existing.file_url) ? 'private' : 'upload',
    });
  }

  return withSignedUrl(doc);
}






// ============================================================================
// READ THE DOCUMENT (OCR) AND COMPARE IT
// ============================================================================
/** OCR + compare job: processing → action_required (mismatch) | pending. */
export async function runOcr(documentId) {
  const doc = await repo.findById(documentId);
  if (!doc || doc.status !== 'processing') return null;

  const profile = await repo.studentProfile(doc.student_id);
  let provider = 'none';
  let fields = {};
  let mismatch = [];
  let note = null;

  try {
    const result = await ocr.extract({
      kind: doc.kind,
      fileUrls: doc.cloudinary_public_id && cloudinary.isConfigured()
        ? cloudinary.ocrUrlsFor(doc.cloudinary_public_id, {
          pdf: doc.mime_type === 'application/pdf' || /\.pdf$/i.test(doc.file_name || ''),
          privateAsset: cloudinary.isPrivateUrl(doc.file_url),
        })
        : [doc.file_url],
      fileName: doc.file_name,
      profile,
    });

    provider = result.provider;
    fields = result.fields;
    mismatch = ocr.compareToProfile(doc.kind, fields, profile);
  } catch (e) {
    // OCR down ≠ pipeline stuck: hand to admin for manual review
    note = `ocr_failed: ${e.message}`;
  }

  const status = mismatch.length > 0 ? 'action_required' : 'pending';
  const updated = await repo.saveOcrResult(documentId, { provider, fields, mismatch, status });
  if (!updated) return null; // raced with a replace/delete

  await repo.insertEvent(null, {
    documentId,
    from: 'processing',
    to: status,
    actorId: null,
    note: note ?? (mismatch.length ? `ocr_mismatch: ${mismatch.map((m) => m.field).join(', ')}` : 'ocr_clean'),
  });

  if (status === 'pending') {
    // Tell the user, but only after the data is really saved.
    notifyAfterCommit({
      toAdmins: true, kind: `document_review:${documentId}`, dedupHours: 24,
      title: `Document to verify — ${KIND_LABELS[doc.kind]}`,
      body: `A student's ${KIND_LABELS[doc.kind]} is waiting for verification.`,
    });
  }

  if (status === 'action_required') {
    const client = await getClient();

    try {
      // Tell the user with a notification.
      await notify(client, {
        userId: doc.student_id,
        kind: 'document_action_required',
        title: `${KIND_LABELS[doc.kind]}: check what we read`,
        body: `Some fields on your ${KIND_LABELS[doc.kind]} do not match your profile. Confirm which value is correct so it can be verified.`,
      });
    } finally {
      client.release();
    }
  }

  return updated;
}






// ============================================================================
// PRIVATE FILE LINKS
// ============================================================================
/**
 * Replace permanent Cloudinary URLs on private assets with short-lived (15-min)
 * signed download URLs AFTER ownership/role checks have passed. Legacy `upload`
 * assets keep working unchanged until migrated.
 */
function withSignedUrl(doc) {
  if (!doc || !doc.cloudinary_public_id || !cloudinary.isConfigured()) return doc;
  if (!cloudinary.isPrivateUrl(doc.file_url)) return doc;
  const format = cloudinary.formatFromMimeOrName(doc.mime_type, doc.file_name);

  // The answer that is sent back.
  return {
    ...doc,
    file_url: cloudinary.signedDownloadUrl(doc.cloudinary_public_id, {
      format,
      type: 'private',
      expiresInSeconds: 900,
      attachment: false,
    }),
  };
}






// ============================================================================
// REPAIR DOCUMENTS THAT GOT STUCK
// ============================================================================
/**
 * Recover documents stuck in 'processing' after an API restart or crashed OCR job.
 * Retries OCR once; if the doc has been stuck longer than `forceManualMinutes`,
 * moves it directly to 'pending' so it appears in the admin verification queue.
 */
export async function sweepStuckProcessing({ minutes = 15, forceManualMinutes = 60, limit = 50 } = {}) {
  const stuck = await repo.findStuckProcessing(minutes, limit);
  let recovered = 0;

  for (const row of stuck) {
    const ageMin = (Date.now() - new Date(row.updated_at).getTime()) / 60_000;

    try {
      if (ageMin >= forceManualMinutes) {
        const updated = await repo.saveOcrResult(row.id, {
          provider: 'none', fields: {}, mismatch: [], status: 'pending',
        });

        if (updated) {
          // Ask the database: insert event (repo.insertEvent, in repository.js).
          await repo.insertEvent(null, {
            documentId: row.id, from: 'processing', to: 'pending', actorId: null, note: 'ocr_timeout_manual_review',
          });
          recovered += 1;
        }
      } else {
        const updated = await runOcr(row.id);
        if (updated) recovered += 1;
      }
    } catch (e) {
      console.error(`[documents] stuck sweep for #${row.id} failed:`, e.message);
    }
  }

  return { checked: stuck.length, recovered };
}






// ============================================================================
// STUDENT: LIST AND OPEN
// ============================================================================
/** Vault list + "3 of 4 verified" progress (Figma H1-1). */
export async function listMine(user) {
  const documents = (await repo.listForStudent(user.id)).map(withSignedUrl);
  const byKind = Object.fromEntries(documents.map((d) => [d.kind, d]));

  return {
    documents,
    missing_kinds: DOCUMENT_KINDS.filter((k) => !byKind[k]),
    progress: {
      verified: documents.filter((d) => d.status === 'verified').length,
      total: DOCUMENT_KINDS.length,
    },
  };
}




/** Document detail + verification history (student: own only; admin: any). */
export async function getDocument(user, id) {
  const doc = await repo.findById(id);
  assertOwnDocument(doc, user);
  const signed = withSignedUrl(doc);
  const events = await repo.eventsFor(id);

  if (user.role === 'student') {
    const { student_name, student_email, ...own } = signed;
    return { document: own, events };
  }

  // Ask the database: student profile (repo.studentProfile, in repository.js).
  const profile = await repo.studentProfile(doc.student_id);
  return { document: signed, events, profile };
}






// ============================================================================
// STUDENT: FIX DIFFERENCES
// ============================================================================
/** Student resolves OCR mismatches (H1-4) → pending. Profile is never silently
 *  rewritten; the chosen value is recorded for the admin to see (RULES §2). */
export async function confirmMismatch(user, id, { resolutions }) {
  if (user.role !== 'student') throw err('Only the student can confirm', 'FORBIDDEN', 403);

  const client = await getClient();

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    const doc = await repo.findById(id, client, { forUpdate: true });
    assertOwnDocument(doc, user);

    // Checks. The function stops here with an error if one fails: NOT_FOUND, INVALID_STATUS, UNRESOLVED_FIELDS.
    if (doc.superseded_at) throw err('Document not found', 'NOT_FOUND', 404);
    if (doc.status !== 'action_required') {
      throw err(`Cannot confirm a ${doc.status} document`, 'INVALID_STATUS', 409);
    }

    const mismatch = doc.mismatch.map((m) => ({ ...m, resolution: resolutions[m.field] ?? m.resolution }));
    const unresolved = mismatch.filter((m) => !m.resolution).map((m) => m.field);

    if (unresolved.length) {
      throw err('Every mismatched field needs a resolution', 'UNRESOLVED_FIELDS', 400, {
        fields: unresolved,
      });
    }

    // Ask the database: save mismatch resolution (repo.saveMismatchResolution, in repository.js).
    const updated = await repo.saveMismatchResolution(client, id, mismatch);
    if (!updated) throw err('Document status changed', 'INVALID_STATUS', 409);

    await repo.insertEvent(client, {
      documentId: id,
      from: 'action_required',
      to: 'pending',
      actorId: user.id,
      note: `student_confirmed: ${mismatch.map((m) => `${m.field}=${m.resolution}`).join(', ')}`,
    });

    // Everything worked: save it.
    await client.query('COMMIT');
    return updated;
  } catch (e) {
    // Something failed: undo every change since BEGIN.
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}




/**
 * After first-login setup the profile may now agree with the NID / birth
 * certificate (the student copied the name off it). If every mismatch on that
 * document is gone, take it out of "check what we read" and on to the admin.
 */
export async function recheckIdentityDocument(studentId) {
  const doc = await repo.findActive(studentId, 'birth_certificate');
  if (!doc || doc.status !== 'action_required') return null;
  const profile = await repo.studentProfile(studentId);
  if (ocr.compareToProfile(doc.kind, doc.ocr_fields || {}, profile).length) return null;

  const client = await getClient();

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    const resolved = (doc.mismatch || []).map((m) => ({ ...m, resolution: 'document' }));
    const updated = await repo.saveMismatchResolution(client, doc.id, resolved);

    if (!updated) {
      // Something failed: undo every change since BEGIN.
      await client.query('ROLLBACK');
      return null;
    }

    await repo.insertEvent(client, {
      documentId: doc.id, from: 'action_required', to: 'pending', actorId: studentId,
      note: 'resolved_in_onboarding',
    });

    // Everything worked: save it.
    await client.query('COMMIT');

    notifyAfterCommit({
      toAdmins: true, kind: `document_review:${doc.id}`, dedupHours: 24,
      title: `Document to verify — ${KIND_LABELS[doc.kind]}`,
      body: `A student's ${KIND_LABELS[doc.kind]} is waiting for verification.`,
    });

    return updated;
  } catch (e) {
    // Something failed: undo every change since BEGIN.
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}






// ============================================================================
// STUDENT: DELETE
// ============================================================================
/** Soft delete own document (preview modal → Delete). History rows remain. */
export async function removeDocument(user, id) {
  const doc = await repo.findById(id);
  assertOwnDocument(doc, user);

  // Checks. The function stops here with an error if one fails: FORBIDDEN.
  if (user.role !== 'student') throw err('Only the owner can delete', 'FORBIDDEN', 403);
  await repo.softDelete(id);

  await repo.insertEvent(null, {
    documentId: id,
    from: doc.status,
    to: doc.status,
    actorId: user.id,
    note: 'deleted_by_student',
  });

  if (doc.cloudinary_public_id) {
    cloudinary.destroy(doc.cloudinary_public_id, {
      type: cloudinary.isPrivateUrl(doc.file_url) ? 'private' : 'upload',
    });
  }

  return { deleted: true, id: doc.id };
}

// ---------------------------------------------------------------- admin side






// ============================================================================
// ADMIN: QUEUE, VERIFY, REJECT
// ============================================================================
/** Verification queue + stat-card counts (FR-DV-05, Figma H1-8). */
export async function adminQueue(filters) {
  const rows = await repo.queue(filters);
  const total = rows.length ? Number(rows[0].total_count) : 0;

  const items = rows.map(({ total_count, student_id, student_name, student_email, ...d }) => ({
    ...d,
    mismatch_count: d.mismatch.length,
    student: { id: student_id, name: student_name, email: student_email },
  }));

  // The answer that is sent back.
  return {
    items,
    counts: await repo.queueCounts(),
    page: filters.page,
    limit: filters.limit,
    total,
  };
}




// COPY ME: approve / reject by an admin: one shared function, and two small ones that call it.
async function adminDecide(admin, id, { status, reason, noteForEvent }) {
  const client = await getClient();

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    const doc = await repo.findById(id, client, { forUpdate: true });
    if (!doc || doc.deleted_at || doc.superseded_at) throw err('Document not found', 'NOT_FOUND', 404);

    // Checks. The function stops here with an error if one fails: INVALID_STATUS.
    if (!['pending', 'action_required'].includes(doc.status)) {
      throw err(`Document is already ${doc.status}`, 'INVALID_STATUS', 409);
    }

    const updated = await repo.decide(client, id, {
      status,
      reviewerId: admin.id,
      rejectReason: reason,
    });

    if (!updated) throw err('Document status changed', 'INVALID_STATUS', 409);

    // Ask the database: insert event (repo.insertEvent, in repository.js).
    await repo.insertEvent(client, {
      documentId: id,
      from: doc.status,
      to: status,
      actorId: admin.id,
      note: noteForEvent,
    });

    // Tell the user with a notification.
    await notify(client, {
      userId: doc.student_id,
      kind: `document_${status}`,
      title: `${KIND_LABELS[doc.kind]} ${status}`,
      body:
        status === 'verified'
          ? `Your ${KIND_LABELS[doc.kind]} has been verified. It will be reused in every application automatically.`
          : `Your ${KIND_LABELS[doc.kind]} was rejected: ${reason} You can re-upload it from your Document Vault.`,
    });

    // Everything worked: save it.
    await client.query('COMMIT');
    return updated;
  } catch (e) {
    // Something failed: undo every change since BEGIN.
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}




export function verifyDocument(admin, id) {
  return adminDecide(admin, id, { status: 'verified', reason: null, noteForEvent: 'admin_verified' });
}




// COPY ME documents 3/5 (service): the real work is in adminDecide() above: transaction, history and notification.
export function rejectDocument(admin, id, { reason }) {
  return adminDecide(admin, id, { status: 'rejected', reason, noteForEvent: 'admin_rejected' });
}
