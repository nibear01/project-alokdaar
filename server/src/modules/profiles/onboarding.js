/**
 * OWNER: Common (My profile) — first-login setup
 * ROUTES (student, under /api/me):
 *   POST /onboarding   — save the details checked in the setup wizard and mark setup done
 * FLOW: the wizard uploads an NID / birth certificate through the vault, OCR
 *       pre-fills the form, the student edits it and sends it here.
 * RULE: before a student has applied anywhere, setup may correct anything,
 *       including the name typed at sign-up. After that, a value already on
 *       file only changes through an admin-approved change request, the same
 *       as on My profile.
 */
import { Router } from 'express';
import { z } from 'zod';
import { getClient } from '../../config/db.js';
import { authJwt, requireRole } from '../../middleware/auth.js';
import { notifyAfterCommit } from '../../lib/notify.js';
import { SCHOOL_LEVELS, TERTIARY_LEVELS } from '../../lib/grades.js';
import { recheckIdentityDocument } from '../documents/service.js';
import { applyFields, currentProfile, identitySchema, splitChanges } from './changeRequests.js';






// ============================================================================
// FORM RULES
// ============================================================================
const LEVELS = [...SCHOOL_LEVELS, ...TERTIARY_LEVELS];




const text = (min, max) => z.string().trim().min(min).max(max);




// Must be sent: name. May be left out: district, upazila, education_level, institution.
export const onboardingSchema = z.object({
  name: text(2, 120),
  ...identitySchema,
  district: text(2, 100).nullable().optional(),
  upazila: text(2, 100).nullable().optional(),
  education_level: z.string().trim().toLowerCase()
    .refine((v) => LEVELS.includes(v), `Use one of: ${LEVELS.join(', ')}`).nullable().optional(),
  institution: text(2, 200).nullable().optional(),
});






// ============================================================================
// SAVE THE SETUP FORM
// ============================================================================
// Builds an error with an HTTP status and a short code. The service throws it, the error handler
// turns it into the JSON reply, and the client can translate the code into a message.
function fail(status, code, message, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}




// Database: adds rows to profile_change_requests, student_profiles; reads users, student_profiles, applications,
// profile_change_requests.
export async function runOnboarding(userId, rawBody, deps = {}) {
  const parsed = onboardingSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw fail(400, 'VALIDATION_ERROR', 'Validation failed', parsed.error.flatten().fieldErrors);
  }
  const wanted = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v != null && v !== ''));

  const acquireClient = deps.getClient || getClient;
  const loadProfile = deps.currentProfile || currentProfile;
  const writeFields = deps.applyFields || applyFields;
  const notifyAdmins = deps.notifyAfterCommit || notifyAfterCommit;
  const recheckDoc = deps.recheckIdentityDocument || recheckIdentityDocument;

  const client = await acquireClient();
  let request = null;

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');

    // Lock the user row first so first-time onboarding (when student_profiles
    // does not exist yet) is still serialized against concurrent requests (#37).
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const { rows: done } = await client.query(
      'SELECT onboarded_at FROM student_profiles WHERE user_id = $1 FOR UPDATE', [userId],
    );

    // Checks. The function stops here with an error if one fails: ALREADY_ONBOARDED.
    if (done[0]?.onboarded_at) throw fail(409, 'ALREADY_ONBOARDED', 'Setup is already finished. Change details from My profile.');

    const current = await loadProfile(client, userId);
    const { direct, review, previous } = splitChanges(current, wanted);
    const { rows: apps } = await client.query('SELECT 1 FROM applications WHERE student_id = $1 LIMIT 1', [userId]);
    const fresh = apps.length === 0;
    const now = fresh ? { ...direct, ...review } : direct;

    if (!fresh && Object.keys(review).length) {
      // Database: reads profile_change_requests.
      const { rows: open } = await client.query(
        `SELECT id FROM profile_change_requests WHERE student_id = $1 AND status = 'pending' FOR UPDATE`, [userId],
      );

      // Checks. The function stops here with an error if one fails: REQUEST_PENDING.
      if (open.length) {
        // Do not silently drop edits or lock onboarded_at when a pending request blocks them (#37).
        throw fail(
          409,
          'REQUEST_PENDING',
          'You already have a pending profile change request. Cancel it from My profile or wait for review before changing existing details during setup.',
        );
      }

      const { rows } = await client.query(
        `INSERT INTO profile_change_requests (student_id, changes, previous, reason)
         VALUES ($1, $2, $3, 'Corrected during profile setup') RETURNING *`,
        [userId, review, previous],
      );

      request = rows[0];
    }

    if (Object.keys(now).length) await writeFields(client, userId, now);

    // Database: adds rows to student_profiles.
    await client.query(
      `INSERT INTO student_profiles (user_id, onboarded_at) VALUES ($1, now())
       ON CONFLICT (user_id) DO UPDATE SET onboarded_at = now(), updated_at = now()`,
      [userId],
    );

    // Everything worked: save it.
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }

  if (request) {
    notifyAdmins({
      toAdmins: true,
      kind: `profile_change_requested:${request.id}`,
      title: `Profile change request from ${wanted.name}`,
      body: `Wants to change: ${Object.keys(request.changes).join(', ').replace(/_/g, ' ')}.`,
    });
  }

  // The name may now match the uploaded ID — let that document go on to review.
  await recheckDoc(userId).catch((e) => console.warn('[onboarding] recheck failed:', e.message));

  return { onboarded: true, request };
}






// ============================================================================
// ROUTE
// ============================================================================
// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();




// POST /api/me/onboarding (only for: student).
router.post('/onboarding', authJwt, requireRole('student'), async (req, res, next) => {
  try {
    const result = await runOnboarding(req.user.id, req.body);
    return res.json(result);
  } catch (e) {
    return next(e);
  }
});




export default router;
