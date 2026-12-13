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

const LEVELS = [...SCHOOL_LEVELS, ...TERTIARY_LEVELS];
const text = (min, max) => z.string().trim().min(min).max(max);

export const onboardingSchema = z.object({
  name: text(2, 120),
  ...identitySchema,
  district: text(2, 100).nullable().optional(),
  upazila: text(2, 100).nullable().optional(),
  education_level: z.string().trim().toLowerCase()
    .refine((v) => LEVELS.includes(v), `Use one of: ${LEVELS.join(', ')}`).nullable().optional(),
  institution: text(2, 200).nullable().optional(),
});

function fail(status, code, message, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}

const router = Router();

router.post('/onboarding', authJwt, requireRole('student'), async (req, res, next) => {
  const parsed = onboardingSchema.safeParse(req.body);
  if (!parsed.success) {
    return next(fail(400, 'VALIDATION_ERROR', 'Validation failed', parsed.error.flatten().fieldErrors));
  }
  const wanted = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v != null && v !== ''));
  const userId = req.user.id;

  const client = await getClient();
  let request = null;
  try {
    await client.query('BEGIN');
    const { rows: done } = await client.query(
      'SELECT onboarded_at FROM student_profiles WHERE user_id = $1 FOR UPDATE', [userId],
    );
    if (done[0]?.onboarded_at) throw fail(409, 'ALREADY_ONBOARDED', 'Setup is already finished. Change details from My profile.');

    const current = await currentProfile(client, userId);
    const { direct, review, previous } = splitChanges(current, wanted);
    const { rows: apps } = await client.query('SELECT 1 FROM applications WHERE student_id = $1 LIMIT 1', [userId]);
    const fresh = apps.length === 0;
    const now = fresh ? { ...direct, ...review } : direct;

    if (Object.keys(now).length) await applyFields(client, userId, now);
    if (!fresh && Object.keys(review).length) {
      const { rows: open } = await client.query(
        `SELECT id FROM profile_change_requests WHERE student_id = $1 AND status = 'pending'`, [userId],
      );
      if (!open.length) {
        const { rows } = await client.query(
          `INSERT INTO profile_change_requests (student_id, changes, previous, reason)
           VALUES ($1, $2, $3, 'Corrected during profile setup') RETURNING *`,
          [userId, review, previous],
        );
        request = rows[0];
      }
    }
    await client.query(
      `INSERT INTO student_profiles (user_id, onboarded_at) VALUES ($1, now())
       ON CONFLICT (user_id) DO UPDATE SET onboarded_at = now(), updated_at = now()`,
      [userId],
    );
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
    return next(e);
  }
  client.release();

  if (request) {
    notifyAfterCommit({
      toAdmins: true,
      kind: `profile_change_requested:${request.id}`,
      title: `Profile change request from ${wanted.name}`,
      body: `Wants to change: ${Object.keys(request.changes).join(', ').replace(/_/g, ' ')}.`,
    });
  }
  // The name may now match the uploaded ID — let that document go on to review.
  await recheckIdentityDocument(userId).catch((e) => console.warn('[onboarding] recheck failed:', e.message));

  return res.json({ onboarded: true, request });
});

export default router;
