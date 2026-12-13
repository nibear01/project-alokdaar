import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../config/db.js';
import { authJwt, requireRole } from '../../middleware/auth.js';
import { SCHOOL_LEVELS, TERTIARY_LEVELS } from '../../lib/grades.js';
import { applyFields, currentProfile, splitChanges } from './changeRequests.js';

/**
 * Student profile (district/upazila/level/institution) — the impact map and
 * dropout recommendations aggregate on this. Carved out here to unblock M6.1;
 * Rafi's M2.9 academic/household CRUD extends the same table.
 */
const router = Router();

function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };
}

const profileSchema = z
  .object({
    district: z.string().trim().min(2).max(100).nullable().optional(),
    upazila: z.string().trim().min(2).max(100).nullable().optional(),
    education_level: z.string().trim().min(2).max(50).nullable().optional(),
    institution: z.string().trim().min(2).max(200).nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Nothing to update' });

/** GET /api/me/profile — profile + latest academic/household snapshot */
router.get(
  '/profile',
  authJwt,
  requireRole('student'),
  handle(async (req, res) => {
    const { rows } = await query(
      `SELECT u.id, u.name, u.email, u.phone, u.locale,
              sp.district, sp.upazila, sp.education_level, sp.institution,
              to_char(sp.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
              sp.father_name, sp.mother_name, sp.id_kind, sp.id_number, sp.onboarded_at,
              (SELECT to_jsonb(la) FROM latest_academic la WHERE la.student_id = u.id) AS academic,
              (SELECT to_jsonb(lh) FROM latest_household lh WHERE lh.student_id = u.id) AS household
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.id = $1`,
      [req.user.id],
    );
    res.json({ profile: rows[0] });
  }),
);

/** PUT /api/me/profile — upsert district/upazila/level/institution */
router.put(
  '/profile',
  authJwt,
  requireRole('student'),
  handle(async (req, res) => {
    const result = profileSchema.safeParse(req.body);
    if (!result.success) {
      const err = new Error('Validation failed');
      err.status = 400;
      err.code = 'VALIDATION_ERROR';
      err.details = result.error.flatten().fieldErrors;
      throw err;
    }
    const d = result.data;

    // Filling an empty field is allowed here (first-time setup). Changing or
    // clearing a value already on file goes through an admin-approved request
    // (POST /api/me/profile/requests, changeRequests.js).
    if (d.education_level != null) {
      d.education_level = d.education_level.trim().toLowerCase();
      if (![...SCHOOL_LEVELS, ...TERTIARY_LEVELS].includes(d.education_level)) {
        const err = new Error('Unknown education level');
        err.status = 400;
        err.code = 'VALIDATION_ERROR';
        err.details = { education_level: [`Use one of: ${[...SCHOOL_LEVELS, ...TERTIARY_LEVELS].join(', ')}`] };
        throw err;
      }
    }
    const wanted = Object.fromEntries(Object.entries(d).filter(([, v]) => v != null && v !== ''));
    const current = await currentProfile({ query }, req.user.id);
    const { direct, review } = splitChanges(current, wanted);
    if (Object.keys(review).length) {
      const err = new Error('Changing information already on file needs admin approval. Send a change request from My profile.');
      err.status = 409;
      err.code = 'NEEDS_APPROVAL';
      err.details = { fields: Object.keys(review) };
      throw err;
    }
    if (Object.keys(direct).length) await applyFields({ query }, req.user.id, direct);
    const { rows } = await query('SELECT * FROM student_profiles WHERE user_id = $1', [req.user.id]);
    res.json({ profile: rows[0] });
  }),
);

export default router;
