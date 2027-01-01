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






// ============================================================================
// FORM RULES
// ============================================================================
const LEVELS = [...SCHOOL_LEVELS, ...TERTIARY_LEVELS];




// Wraps every route. Express 4 does not catch errors thrown inside async functions by itself,
// so without this a failed request would hang. next(err) sends the error to middleware/error.js.
function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };
}




// A text field that may also be emptied: "" and null are both allowed.
const clearableText = (max) =>
  z.union([z.string().trim().min(2).max(max), z.literal('')]).nullable().optional();




// Must be sent: district, upazila, education_level, institution.
export const profileSchema = z
  .object({
    district: clearableText(100),
    upazila: clearableText(100),
    education_level: clearableText(50),
    institution: clearableText(200),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'Nothing to update' });






// ============================================================================
// WHAT CAN BE SAVED NOW AND WHAT NEEDS APPROVAL
// ============================================================================
/**
 * Parse and split a PUT /api/me/profile request without silently stripping null/""
 * so clearing populated fields properly triggers 409 NEEDS_APPROVAL (#106).
 */
export function planProfileUpdate(current, rawBody) {
  // 1. Check the form.
  const result = profileSchema.safeParse(rawBody);

  if (!result.success) {
    const err = new Error('Validation failed');
    err.status = 400;
    err.code = 'VALIDATION_ERROR';
    err.details = result.error.flatten().fieldErrors;
    throw err;
  }

  const d = { ...result.data };

  // 2. Only known education levels are allowed.
  if (typeof d.education_level === 'string' && d.education_level.trim() !== '') {
    d.education_level = d.education_level.trim().toLowerCase();

    if (!LEVELS.includes(d.education_level)) {
      const err = new Error('Unknown education level');
      err.status = 400;
      err.code = 'VALIDATION_ERROR';
      err.details = { education_level: [`Use one of: ${LEVELS.join(', ')}`] };
      throw err;
    }
  }

  // 3. Empty fields may be filled in directly. Changing something that is already there needs the admin.
  const wanted = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined));
  const { direct, review } = splitChanges(current, wanted);

  if (Object.keys(review).length) {
    const err = new Error('Changing information already on file needs admin approval. Send a change request from My profile.');
    err.status = 409;
    err.code = 'NEEDS_APPROVAL';
    err.details = { fields: Object.keys(review) };
    throw err;
  }

  return { direct, review };
}






// ============================================================================
// MY PROFILE: READ AND SAVE
// CODE SEGMENT 408 - a page that shows and saves one record per user (GET + PUT).
// ============================================================================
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
              -- locked: the latest term was sent for renewal and can no longer be changed (records route)
              (SELECT to_jsonb(la) || jsonb_build_object('locked', EXISTS (
                        SELECT 1 FROM renewals r JOIN academic_records ar ON ar.id = r.academic_record_id
                        WHERE ar.student_id = la.student_id AND ar.term = la.term))
               FROM latest_academic la WHERE la.student_id = u.id) AS academic,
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
    const current = await currentProfile({ query }, req.user.id);
    const { direct } = planProfileUpdate(current, req.body);
    if (Object.keys(direct).length) await applyFields({ query }, req.user.id, direct);
    const { rows } = await query('SELECT * FROM student_profiles WHERE user_id = $1', [req.user.id]);
    res.json({ profile: rows[0] });
  }),
);




export default router;
