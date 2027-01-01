/**
 * OWNER: Common (My profile)
 * ROUTES (student, under /api/me):
 *   GET    /profile/requests            — my recent change requests
 *   POST   /profile/requests            — ask for changes (empty fields are filled at once)
 *   DELETE /profile/requests/:id        — cancel my pending request
 * ROUTES (admin, under /api/admin/profile-requests):
 *   GET    /?status=pending|approved|rejected|cancelled
 *   POST   /:id/decide { decision: 'approve'|'reject', note? }
 * RULE: name, phone and the eligibility fields only change after an admin
 *       approves. A field that is still empty is filled directly so a new
 *       student is never blocked waiting for review.
 */
import { Router } from 'express';
import { z } from 'zod';
import { getClient, query } from '../../config/db.js';
import { authJwt, requireRole } from '../../middleware/auth.js';
import { notify, notifyAfterCommit } from '../../lib/notify.js';
import { SCHOOL_LEVELS, TERTIARY_LEVELS } from '../../lib/grades.js';






// ============================================================================
// FIELDS AND FORM RULES
// ============================================================================
export const FIELDS = [
  'name', 'phone', 'district', 'upazila', 'education_level', 'institution',
  // identity, set during first-login setup (onboarding.js)
  'date_of_birth', 'father_name', 'mother_name', 'id_kind', 'id_number',
];
const USER_FIELDS = ['name', 'phone'];
const LEVELS = [...SCHOOL_LEVELS, ...TERTIARY_LEVELS];




const opt = (max) => z.string().trim().max(max).nullable().optional();




/** Reject calendar-invalid YYYY-MM-DD strings like 2020-02-31 that V8 silently rolls over (#36). */
export function isValidCalendarDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}




/** Identity fields, shared with the onboarding endpoint. */
export const identitySchema = {
  date_of_birth: z.union([
    z.literal(''),
    z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
      .refine((v) => isValidCalendarDate(v) && new Date(`${v}T00:00:00Z`) < new Date(), 'Not a valid date of birth'),
  ]).nullable().optional(),
  father_name: opt(120),
  mother_name: opt(120),
  id_kind: z.union([z.enum(['nid', 'birth_certificate']), z.literal('').transform(() => null)]).nullable().optional(),
  id_number: z.union([
    z.literal(''),
    z.string()
      .transform((v) => v.replace(/\s+/g, ''))
      .refine((v) => v === '' || /^\d{10,17}$/.test(v), 'Digits only, 10 to 17 of them'),
  ]).nullable().optional(),
};




// Must be sent: district, upazila, education_level, institution. May be left out: name, phone, reason.
export const requestSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().regex(/^\+?[0-9\s\-()]{7,20}$/, 'Invalid phone number').nullable().optional().or(z.literal('')),
  district: opt(100),
  upazila: opt(100),
  education_level: opt(50),
  institution: opt(200),
  ...identitySchema,
  reason: z.string().trim().max(500).optional(),
});




// Must be sent: decision. May be left out: note.
const decideSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  note: z.string().trim().max(500).optional(),
});






// ============================================================================
// HELPERS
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




// Wraps every route. Express 4 does not catch errors thrown inside async functions by itself,
// so without this a failed request would hang. next(err) sends the error to middleware/error.js.
const handle = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };




// Checks the request data against a zod schema before the service sees it.
// Wrong data gives 400 VALIDATION_ERROR with the exact fields that are wrong.
const parse = (schema, body) => {
  const r = schema.safeParse(body);

  // Checks. The function stops here with an error if one fails: VALIDATION_ERROR.
  if (!r.success) throw fail(400, 'VALIDATION_ERROR', 'Validation failed', r.error.flatten().fieldErrors);
  return r.data;
};




const norm = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());






// ============================================================================
// READ AND WRITE THE PROFILE
// ============================================================================
export async function currentProfile(db, userId) {
  const { rows } = await db.query(
    `SELECT u.name, u.phone, sp.district, sp.upazila, sp.education_level, sp.institution,
            to_char(sp.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
            sp.father_name, sp.mother_name, sp.id_kind, sp.id_number
     FROM users u LEFT JOIN student_profiles sp ON sp.user_id = u.id WHERE u.id = $1`,
    [userId],
  );

  return rows[0];
}




/** Write `values` ({field: value}) to users / student_profiles. */
// The column names come only from our own fixed list (FIELDS), never from the user, so this is safe.
export async function applyFields(db, userId, values) {
  const userKeys = Object.keys(values).filter((k) => USER_FIELDS.includes(k));

  if (userKeys.length) {
    await db.query(
      `UPDATE users SET ${userKeys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1`,
      [userId, ...userKeys.map((k) => values[k])],
    );
  }

  const spKeys = Object.keys(values).filter((k) => !USER_FIELDS.includes(k));

  if (spKeys.length) {
    // Database: adds rows to student_profiles.
    await db.query(
      `INSERT INTO student_profiles (user_id, ${spKeys.join(', ')}) VALUES ($1, ${spKeys.map((_, i) => `$${i + 2}`).join(', ')})
       ON CONFLICT (user_id) DO UPDATE SET ${spKeys.map((k) => `${k} = EXCLUDED.${k}`).join(', ')}, updated_at = now()`,
      [userId, ...spKeys.map((k) => values[k])],
    );
  }
}




// CODE SEGMENT 405 - "some changes are direct, some need approval" logic.
/**
 * Split requested values into ones that can be applied now (field empty today)
 * and ones that need approval (changing or clearing a value already on file).
 */
export function splitChanges(current, wanted) {
  const direct = {};
  const review = {};
  const previous = {};

  // Do this for every f in `FIELDS`.
  for (const f of FIELDS) {
    if (!(f in wanted)) continue;
    let next = norm(wanted[f]);
    if (f === 'education_level' && next) next = next.toLowerCase();
    const now = norm(current?.[f]);
    if (next === now) continue;
    if (now == null) direct[f] = next;
    else { review[f] = next; previous[f] = now; }
  }

  return { direct, review, previous };
}

/* ── Student ─────────────────────────────────────────────────────────── */






// ============================================================================
// STUDENT: ASK, SEE AND CANCEL REQUESTS
// ============================================================================
export const studentRouter = Router();
const student = [authJwt, requireRole('student')];




studentRouter.get('/profile/requests', ...student, handle(async (req, res) => {
  const { rows } = await query(
    `SELECT id, changes, previous, reason, status, review_note, created_at, decided_at
     FROM profile_change_requests WHERE student_id = $1 ORDER BY created_at DESC LIMIT 10`,
    [req.user.id],
  );

  res.json({ requests: rows, pending: rows.find((r) => r.status === 'pending') || null });
}));




studentRouter.post('/profile/requests', ...student, handle(async (req, res) => {
  const d = parse(requestSchema, req.body);

  // Checks. The function stops here with an error if one fails: VALIDATION_ERROR.
  if (d.education_level && !LEVELS.includes(d.education_level.toLowerCase())) {
    throw fail(400, 'VALIDATION_ERROR', 'Unknown education level', { education_level: [`Use one of: ${LEVELS.join(', ')}`] });
  }
  const client = await getClient();

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    const current = await currentProfile(client, req.user.id);
    const { direct, review, previous } = splitChanges(current, d);

    // Checks. The function stops here with an error if one fails: NO_CHANGES.
    if (!Object.keys(direct).length && !Object.keys(review).length) throw fail(400, 'NO_CHANGES', 'Nothing changed');

    let request = null;

    if (Object.keys(review).length) {
      const { rows: open } = await client.query(
        `SELECT id FROM profile_change_requests WHERE student_id = $1 AND status = 'pending'`, [req.user.id],
      );

      // Checks. The function stops here with an error if one fails: REQUEST_PENDING.
      if (open.length) throw fail(409, 'REQUEST_PENDING', 'You already have a change waiting for review. Cancel it first to send a new one.');

      const { rows } = await client.query(
        `INSERT INTO profile_change_requests (student_id, changes, previous, reason)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [req.user.id, review, previous, d.reason || null],
      );

      request = rows[0];
    }

    if (Object.keys(direct).length) await applyFields(client, req.user.id, direct);

    // Everything worked: save it.
    await client.query('COMMIT');

    if (request) {
      // Tell the user, but only after the data is really saved.
      notifyAfterCommit({
        toAdmins: true,
        kind: `profile_change_requested:${request.id}`,
        title: `Profile change request from ${current.name}`,
        body: `Wants to change: ${Object.keys(review).join(', ').replace(/_/g, ' ')}.`,
      });
    }

    res.status(request ? 201 : 200).json({ applied: Object.keys(direct), request });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));




studentRouter.delete('/profile/requests/:id', ...student, handle(async (req, res) => {
  const { rows } = await query(
    `UPDATE profile_change_requests SET status = 'cancelled', decided_at = now()
     WHERE id = $1 AND student_id = $2 AND status = 'pending' RETURNING id`,
    [req.params.id, req.user.id],
  );

  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!rows.length) throw fail(404, 'NOT_FOUND', 'No pending request to cancel');
  res.json({ cancelled: rows[0].id });
}));

/* ── Admin ───────────────────────────────────────────────────────────── */






// ============================================================================
// ADMIN: LIST AND DECIDE
// ============================================================================
export const adminRouter = Router();
const admin = [authJwt, requireRole('admin')];




// CODE SEGMENT 406 - a complete request + approval feature: this file has the student side and the admin side together.
//          Copy the file, change FIELDS and the table name, and mount both routers in server/src/index.js.
adminRouter.get('/', ...admin, handle(async (req, res) => {
  const status = ['pending', 'approved', 'rejected', 'cancelled'].includes(req.query.status) ? req.query.status : 'pending';

  const { rows } = await query(
    `SELECT r.id, r.student_id, r.changes, r.previous, r.reason, r.status, r.review_note,
            r.created_at, r.decided_at,
            u.name AS student_name, u.email AS student_email,
            rv.name AS reviewer_name
     FROM profile_change_requests r
     JOIN users u ON u.id = r.student_id
     LEFT JOIN users rv ON rv.id = r.reviewer_id
     WHERE r.status = $1
     ORDER BY CASE WHEN $1 = 'pending' THEN r.created_at END ASC, r.decided_at DESC NULLS LAST
     LIMIT 100`,
    [status],
  );

  const { rows: counts } = await query(
    `SELECT count(*)::int AS pending FROM profile_change_requests WHERE status = 'pending'`,
  );
  res.json({ requests: rows, pending: counts[0].pending });
}));




adminRouter.post('/:id/decide', ...admin, handle(async (req, res) => {
  const d = parse(decideSchema, req.body);

  // Checks. The function stops here with an error if one fails: VALIDATION_ERROR.
  if (d.decision === 'reject' && !d.note) throw fail(400, 'VALIDATION_ERROR', 'Tell the student why', { note: ['Required when rejecting'] });
  const client = await getClient();

  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT * FROM profile_change_requests WHERE id = $1 FOR UPDATE`, [req.params.id],
    );
    const r = rows[0];

    // Checks. The function stops here with an error if one fails: NOT_FOUND, ALREADY_DECIDED.
    if (!r) throw fail(404, 'NOT_FOUND', 'Request not found');
    if (r.status !== 'pending') throw fail(409, 'ALREADY_DECIDED', `This request was already ${r.status}`);

    const status = d.decision === 'approve' ? 'approved' : 'rejected';
    if (status === 'approved') await applyFields(client, r.student_id, r.changes);

    const { rows: updated } = await client.query(
      `UPDATE profile_change_requests
       SET status = $2, reviewer_id = $3, review_note = $4, decided_at = now()
       WHERE id = $1 RETURNING *`,
      [r.id, status, req.user.id, d.note || null],
    );

    const fields = Object.keys(r.changes).join(', ').replace(/_/g, ' ');

    // Tell the user with a notification.
    await notify(client, {
      userId: r.student_id,
      kind: `profile_change_${status}:${r.id}`,
      title: status === 'approved' ? 'Profile change approved' : 'Profile change not approved',
      body: status === 'approved'
        ? `Your ${fields} ${Object.keys(r.changes).length > 1 ? 'have' : 'has'} been updated.`
        : `Your request to change ${fields} was not approved: ${d.note}`,
    });

    // Everything worked: save it.
    await client.query('COMMIT');
    res.json({ request: updated[0] });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));
