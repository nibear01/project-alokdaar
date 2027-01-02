/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * DRILL 6
 *   "If a family has a monthly income, at least one member must be earning. Otherwise,
 *   show an error."
 *   line    271
 *   before  nothing, start here
 *   after   nothing, this is the last file
 *
 * DRILL 8
 *   "In household information, let the student also save how many children in the
 *   family go to school. It's optional, and it can't be negative."
 *   lines   246, 513, 768, 817
 *   before  026_household_school_children.sql.txt
 *   after   records/MyRecords.jsx
 *
 * MOCK 3 (drill 11 in my notes)
 *   "If the monthly household income is more than ৳100,000, the student must write
 *   where it comes from. Otherwise, the source stays optional."
 *   lines   258, 265
 *   before  nothing, start here
 *   after   records/MyRecords.jsx
 *
 * If I add lines, these numbers move. Then search for the name, like:  DRILL 6 (1
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * req.user.id      the logged-in student's id
 * id               the record's id, from the address
 * d                what the page sent, already checked: d.cgpa, d.earners, d.monthly_income ...
 * academicSchema   the rules for a semester result
 * householdSchema  the rules for household information
 * prev             the result that was already saved for this term (only when adding a result)
 * scale            4 or 5: the highest grade possible
 * record           the saved row
 * out              the answer that goes back to the page
 * client           the database connection of one transaction
 * tx()             runs BEGIN, your code, COMMIT (or ROLLBACK if it fails)
 * student          the guard: logged in AND a student
 */

import { Router } from 'express';
import { z } from 'zod';
import { getClient, query } from '../../config/db.js';
import { notifyAfterCommit } from '../../lib/notify.js';
import { authJwt, requireRole } from '../../middleware/auth.js';
import { gradeName, scaleForLevel } from '../../lib/grades.js';
import { lockedMessage, openForNewTerm, recordLock, termLabel } from '../renewals/service.js';
import { rerankProgram } from '../ranking/service.js';
import { recompute as recomputeDropout } from '../dropout/service.js';



/**
 * OWNER: Rafi Uddin Auntik (22201075) — FR-M1-03 Academic & Household Records (+ renewal)
 *
 * Student-only CRUD (admins and providers get 403 — they only ever read these
 * records through eligibility, ranking, dropout and the applicant trend chart):
 *   GET    /api/me/records            academic terms + household snapshots + change history
 *   POST   /api/me/academic           add a term (same term again = edit, if not locked)
 *   PUT    /api/me/academic/:id       edit a term
 *   DELETE /api/me/academic/:id       delete a term
 *   POST   /api/me/household          add a snapshot (history kept)
 *   PUT    /api/me/household/:id      edit a snapshot
 *   DELETE /api/me/household/:id      delete a snapshot
 *
 * Full history: every create / update / delete writes a before/after row to
 * record_history, so nothing a student changes is ever lost.
 * Renewal: adding the newest semester while holding an approved scholarship opens a
 * renewal (modules/renewals) — below the programme's renewal threshold the next
 * installment is put on hold and the provider is notified. A result used for a
 * renewal is locked: it cannot be edited or deleted afterwards (anti-fraud).
 */
const router = Router();










// ============================================================================
// SMALL HELPERS
// ============================================================================
// Passes errors from async routes to the central error handler (Express 4 does not do it by itself).
const handle = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };










// Same as err() in the other files: an error with an HTTP status and a code.
function fail(message, code, status = 400, details) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  if (details) e.details = details;
  return e;
}










// Checks the request data against a zod schema before the service sees it.
// Wrong data gives 400 VALIDATION_ERROR with the exact fields that are wrong.
function validate(schema, data) {
  const result = schema.safeParse(data);



  // Checks. The function stops here with an error if one fails: VALIDATION_ERROR.
  if (!result.success) throw fail('Validation failed', 'VALIDATION_ERROR', 400, result.error.flatten().fieldErrors);
  return result.data;
}










// Turns the :id in the URL (text) into a number and refuses anything that is not a positive whole number.
const idParam = (v) => {
  const id = Number(v);



  // Checks. The function stops here with an error if one fails: INVALID_INPUT.
  if (!Number.isInteger(id) || id <= 0) throw fail('Invalid id', 'INVALID_INPUT');
  return id;
};










// ============================================================================
// TERM NAMES AND FORM RULES (ZOD)
// ============================================================================
/**
 * Terms are "YYYY-spring|summer|fall" (the client's year + season picker). Stray
 * spaces/case are normalised ("2028- Spring" → "2028-spring"); anything else, or a
 * term that has not started yet, is rejected so ordering and renewals stay sane.
 */
const SEASON_ORDER = { spring: 1, summer: 2, fall: 3 };










// Makes one number out of year + season, for example 2026 summer = 20262.
// Then "is this term in the future?" is just a > between two numbers.
export function currentTermKey(now = new Date()) {
  const m = now.getMonth(); // Jan–Apr spring, May–Aug summer, Sep–Dec fall
  return now.getFullYear() * 10 + (m < 4 ? 1 : m < 8 ? 2 : 3);
}










// CODE SEGMENT 39 - a new input field: add it to the schema here, to the INSERT/UPDATE below, to a new migration
//          and to the form in client/src/features/discovery/records/MyRecords.jsx.
export const termField = z
  .string()
  .trim()
  // Cleans the text first (" 2026 - Spring" becomes "2026-spring"), then superRefine checks it.
  .transform((s) => s.toLowerCase().replace(/\s*-\s*/, '-').replace(/\s+/g, ''))
  .superRefine((s, ctx) => {
    const m = s.match(/^(\d{4})-(spring|summer|fall)$/);
    const issue = (message) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    if (!m) return issue('Term must look like 2026-spring, 2026-summer or 2026-fall');
    if (Number(m[1]) < 1990) return issue('Term year is too old');
    if (Number(m[1]) * 10 + SEASON_ORDER[m[2]] > currentTermKey()) issue('Term cannot be in the future');
  });










// Must be sent: term. May be left out: cgpa, attendance_pct, institution.
const academicSchema = z.object({
  term: termField,
  // upper bound depends on the student's scale (4 or 5) — checked below
  cgpa: z.number().min(0).max(5).nullable().optional(),
  attendance_pct: z.number().min(0).max(100).nullable().optional(),
  institution: z.string().trim().min(2).max(200).nullable().optional(),
});










// Must be sent: family_size, earners, monthly_income. May be left out: source.
const householdSchema = z.object({
  family_size: z.number().int().min(1).max(30),
  earners: z.number().int().min(0).max(30),



  // DRILL 8 (2 of 10): the rule for the new field. Uncomment the line below.
  // school_children: z.number().int().min(0).max(30).nullable().optional(),



  monthly_income: z.number().min(0).max(10_000_000),
  source: z.string().trim().max(200).nullable().optional(),
// refine checks two fields together: more earners than family members is impossible.
}).refine((d) => d.earners <= d.family_size, { message: 'Earning members cannot exceed family size', path: ['earners'] });



// MOCK 3 (1 of 3): income above 100,000 needs a source. Works for adding and editing.
// To use it: remove the ; at the end of the line above, then uncomment the next line.
// .refine((d) => d.source || d.monthly_income <= 100000, { message: 'The source is not optional for values over 100000', path: ['source'] });
// (If drill 6 is also on, keep the ; only on the last .refine.)



// MOCK 3 (2 of 3): in client discovery/locales/en.json and bn.json, add this under earnersTooMany:
//   "incomeSourceRequired": "The source is required for incomes over 100,000",
//   "incomeSourceRequired": "১০০,০০০-এর বেশি আয়ের জন্য উৎস অবশ্যই দিতে হবে",



// DRILL 6: if there is income, at least one family member must be earning.
// To use it: remove the ; at the end of the line above, then uncomment the next line.
// .refine((d) => d.monthly_income === 0 || d.earners > 0, { message: 'you can not have zero earners with a non-zero income', path: ['earners'] });
// ME: the redefine is setting separate conditions to function paths like parameters and messages for the validation errors.
// It is used to ensure that the data being validated meets certain criteria, and if it does not,
// it provides specific feedback about what is wrong.
// In this case, it checks that the number of earners does not exceed the family size and
// that if there is a non-zero monthly income, there must be at least one earner in the household.










// Every route here needs a logged-in student.
const student = [authJwt, requireRole('student')];










// ============================================================================
// WORK THAT FOLLOWS EVERY SAVE
// ============================================================================
/**
 * Records feed stored scores: re-rank the student's open applications (merit + need
 * score) and refresh their dropout-risk case after every change. Runs after the
 * response, best effort — a scoring hiccup never fails the student's save.
 */
// Notice there is no await where this is called. The student gets the reply at once and the scores
// are updated in the background. The .catch only logs, so an error here cannot break the save.
function refreshDerived(studentId) {
  (async () => {
    const { rows } = await query(
      `SELECT DISTINCT program_id FROM applications
       WHERE student_id = $1 AND status IN ('submitted', 'under_review', 'shortlisted', 'waitlisted')`,
      [studentId],
    );



    for (const { program_id: programId } of rows) await rerankProgram(programId);
    await recomputeDropout(null, { student_id: studentId });
  })().catch((e) => console.error('[records] refresh scores failed', studentId, e.message));
}










// ============================================================================
// CHANGE HISTORY
// ============================================================================
// Keep only the fields that matter for the history (no ids or dates).
// "r && (...)" returns r itself when it is empty, so it does not crash on a missing record.
const academicSnap = (r) => r && ({ term: r.term, cgpa: r.cgpa, grade_scale: r.grade_scale, attendance_pct: r.attendance_pct, institution: r.institution });










const householdSnap = (r) => r && ({ family_size: r.family_size, earners: r.earners, monthly_income: r.monthly_income, source: r.source });










// CODE SEGMENT 40 - keep a before/after copy of any edited record.
// Writes who changed what, with the values before and after. Runs in the same transaction as the change.
// $1 is used twice in the query: the student is both the owner and the one who made the change.
async function logHistory(client, { studentId, type, recordId, action, before, after }) {
  await client.query(
    `INSERT INTO record_history (student_id, record_type, record_id, action, before, after, actor_id)
     VALUES ($1, $2, $3, $4, $5, $6, $1)`,
    [studentId, type, recordId, action, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null],
  );
}










// ============================================================================
// TRANSACTION HELPER
// CODE SEGMENT 41 - any action that writes to more than one table: tx(async (client) => { ... }) commits or rolls back.
// ============================================================================
/** Run fn inside a transaction; returns its result. */
// BEGIN, run the work, COMMIT. If anything throws: ROLLBACK, so no half-saved data is left.
async function tx(fn) {
  const client = await getClient();



  try {
    // Start a transaction: everything until COMMIT is saved together, or not at all.
    await client.query('BEGIN');
    const out = await fn(client);



    // Everything worked: save it.
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}










// ============================================================================
// CHECKS USED BY SEVERAL ROUTES
// ============================================================================
/** The scale is decided by the server, never the client (SSC/HSC → GPA/5, otherwise CGPA/4). */
function assertGrade(cgpa, scale) {
  if (cgpa != null && cgpa > scale) {
    const msg = `${gradeName(scale)} can be at most ${scale.toFixed(2)}${scale === 5 ? ' (SSC/HSC GPA)' : ' (diploma/university CGPA)'}`;
    throw fail(msg, 'GRADE_OUT_OF_RANGE', 400, { cgpa: [msg], max: scale });
  }
}










// Refuses to touch a result that was already used for a renewal. This stops a student from
// sending a good grade, getting renewed, and then changing it.
async function assertUnlocked(client, record) {
  const lock = await recordLock(client, record.id);



  // Checks. The function stops here with an error if one fails: RECORD_LOCKED.
  if (lock) {
    throw fail(lockedMessage(record.term, lock), 'RECORD_LOCKED', 409, { renewal_id: lock.id });
  }
}










// CODE SEGMENT 42 - "is this row mine?" check: 404 when it belongs to somebody else.
// Finds the record, locks it, and checks that it belongs to this student.
// Someone else's record gives 404 and not 403, so nobody can find out which ids exist.
async function ownAcademic(client, id, studentId) {
  const { rows } = await client.query('SELECT * FROM academic_records WHERE id = $1 FOR UPDATE', [id]);



  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!rows[0] || Number(rows[0].student_id) !== Number(studentId)) throw fail('Record not found', 'NOT_FOUND', 404);
  return rows[0];
}










// Database: reads household_records.
async function ownHousehold(client, id, studentId) {
  const { rows } = await client.query('SELECT * FROM household_records WHERE id = $1 FOR UPDATE', [id]);
  if (!rows[0] || Number(rows[0].student_id) !== Number(studentId)) throw fail('Record not found', 'NOT_FOUND', 404);
  return rows[0];
}










// ============================================================================
// READ ALL MY RECORDS
// ============================================================================
/** GET /api/me/records — full academic history + household snapshots + change log */
router.get('/records', ...student, handle(async (req, res) => {
  const [academic, household, history] = await Promise.all([
    query(`SELECT ar.id, ar.term, ar.cgpa, ar.attendance_pct, ar.institution, ar.grade_scale, ar.created_at, ar.updated_at,
                  EXISTS (SELECT 1 FROM renewals r WHERE r.academic_record_id = ar.id) AS locked,
                  ARRAY(SELECT DISTINCT r.status FROM renewals r WHERE r.academic_record_id = ar.id) AS renewal_statuses
           FROM academic_records ar WHERE ar.student_id = $1 ORDER BY academic_term_key(ar.term), ar.created_at`, [req.user.id]),



    // DRILL 8 (3 of 10): read the field. Swap with the SELECT line below.
    // query(`SELECT id, family_size, earners, monthly_income, school_children, source, created_at, updated_at
    query(`SELECT id, family_size, earners, monthly_income, source, created_at, updated_at
           FROM household_records WHERE student_id = $1 ORDER BY created_at DESC, id DESC`, [req.user.id]),



    query(`SELECT id, record_type, record_id, action, before, after, created_at
           FROM record_history WHERE student_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100`, [req.user.id]),
  ]);



  res.json({ academic: academic.rows, household: household.rows, history: history.rows });
}));










// ============================================================================
// ACADEMIC RESULTS: ADD, EDIT, DELETE
// ============================================================================
// The database has a unique rule on (student, term). This changes its technical error into a clear message.
export function mapDuplicateTermError(err, term) {
  if (err?.code === '23505') {
    return fail(`You already have a record for ${termLabel(term)}`, 'DUPLICATE_TERM', 409);
  }
  return err;
}










// CODE SEGMENT 43 - a full add / edit / delete set: copy these three routes, the schema and ownAcademic().
/** POST /api/me/academic — add a term (semester result upload; same term = edit if unlocked) */
router.post('/academic', ...student, handle(async (req, res) => {
  const d = validate(academicSchema, req.body);
  let out;



  try {
    out = await tx(async (client) => {
      const [{ rows: existing }, { rows: profile }] = await Promise.all([
        client.query('SELECT * FROM academic_records WHERE student_id = $1 AND term = $2 FOR UPDATE', [req.user.id, d.term]),
        client.query('SELECT education_level FROM student_profiles WHERE user_id = $1', [req.user.id]),
      ]);



      // prev exists = the student already has this term, so this is an edit and not a new record.
      const prev = existing[0];



      // an existing term keeps the scale it was entered on; a new term follows the education level
      const scale = Number(prev?.grade_scale ?? scaleForLevel(profile[0]?.education_level));
      assertGrade(d.cgpa, scale);



      if (prev) {
        await assertUnlocked(client, prev);



        // COALESCE($4, institution) = use the new institution, or keep the old one if none was sent.
        const { rows } = await client.query(
          `UPDATE academic_records SET cgpa = $2, attendance_pct = $3, institution = COALESCE($4, institution), updated_at = now()
           WHERE id = $1 RETURNING *`,
          [prev.id, d.cgpa ?? null, d.attendance_pct ?? null, d.institution ?? null],
        );



        const record = rows[0];
        await logHistory(client, { studentId: req.user.id, type: 'academic', recordId: prev.id, action: 'update', before: academicSnap(prev), after: academicSnap(record) });
        const { renewals, notices } = await openForNewTerm(client, { student: req.user, record });
        return { record, created: false, renewals, notices };
      }



      // Database: adds rows to academic_records.
      const { rows } = await client.query(
        `INSERT INTO academic_records (student_id, term, cgpa, attendance_pct, institution, grade_scale)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [req.user.id, d.term, d.cgpa ?? null, d.attendance_pct ?? null, d.institution ?? null, scale],
      );



      const record = rows[0];
      await logHistory(client, { studentId: req.user.id, type: 'academic', recordId: record.id, action: 'create', after: academicSnap(record) });
      const { renewals, notices } = await openForNewTerm(client, { student: req.user, record });
      return { record, created: true, renewals, notices };
    });
  } catch (e) {
    throw mapDuplicateTermError(e, d.term);
  }



  // Only now, after the transaction is saved: send the notifications and refresh the scores.
  notifyAfterCommit(out.notices);
  refreshDerived(req.user.id);



  // 201 = a new record was created, 200 = an existing one was changed.
  res.status(out.created ? 201 : 200).json({
    record: { ...out.record, locked: out.renewals.length > 0 },
    renewals: out.renewals.map((r) => ({ id: r.id, application_id: r.application_id, status: r.status, threshold: r.threshold, below_threshold: r.below_threshold })),
    providers_notified: out.renewals.length,
  });
}));










/** PUT /api/me/academic/:id — edit a term (term name, grade, attendance, institution) */
router.put('/academic/:id', ...student, handle(async (req, res) => {
  const id = idParam(req.params.id);
  const d = validate(academicSchema, req.body);
  let out;



  try {
    out = await tx(async (client) => {
      const prev = await ownAcademic(client, id, req.user.id);
      await assertUnlocked(client, prev);
      assertGrade(d.cgpa, Number(prev.grade_scale));



      // Only when the term itself is changed we have to check that the new term is not already used.
      if (d.term !== prev.term) {
        const { rows: clash } = await client.query('SELECT 1 FROM academic_records WHERE student_id = $1 AND term = $2 AND id <> $3', [req.user.id, d.term, id]);



        // Checks. The function stops here with an error if one fails: DUPLICATE_TERM.
        if (clash.length) throw fail(`You already have a record for ${termLabel(d.term)}`, 'DUPLICATE_TERM', 409);
      }



      const { rows } = await client.query(
        `UPDATE academic_records SET term = $2, cgpa = $3, attendance_pct = $4, institution = $5, updated_at = now()
         WHERE id = $1 RETURNING *`,
        [id, d.term, d.cgpa ?? null, d.attendance_pct ?? null, d.institution ?? null],
      );



      const record = rows[0];
      await logHistory(client, { studentId: req.user.id, type: 'academic', recordId: id, action: 'update', before: academicSnap(prev), after: academicSnap(record) });



      // Re-run renewal evaluation so renaming/updating an older term to the newest term cannot bypass holds/locking.
      const { renewals, notices } = await openForNewTerm(client, { student: req.user, record });
      return { record, renewals, notices };
    });
  } catch (e) {
    throw mapDuplicateTermError(e, d.term);
  }



  // Tell the user, but only after the data is really saved.
  notifyAfterCommit(out.notices);
  refreshDerived(req.user.id);



  res.json({
    record: { ...out.record, locked: out.renewals.length > 0 },
    renewals: out.renewals.map((r) => ({ id: r.id, application_id: r.application_id, status: r.status, threshold: r.threshold, below_threshold: r.below_threshold })),
    providers_notified: out.renewals.length,
  });
}));










/** DELETE /api/me/academic/:id */
router.delete('/academic/:id', ...student, handle(async (req, res) => {
  const id = idParam(req.params.id);



  await tx(async (client) => {
    const prev = await ownAcademic(client, id, req.user.id);
    await assertUnlocked(client, prev);
    await client.query('DELETE FROM academic_records WHERE id = $1', [id]);
    await logHistory(client, { studentId: req.user.id, type: 'academic', recordId: id, action: 'delete', before: academicSnap(prev) });
  });



  refreshDerived(req.user.id);
  res.json({ deleted: id });
}));










// ============================================================================
// HOUSEHOLD INFORMATION: ADD, EDIT, DELETE
// CODE SEGMENT 44 - the simplest add / edit / delete set in the project. Start from this one in the exam.
// ============================================================================
/** POST /api/me/household — append a new snapshot (history kept) */
// Always adds a new row. The newest one is "current" and the older ones stay as history.
router.post('/household', ...student, handle(async (req, res) => {
  const d = validate(householdSchema, req.body);



  const record = await tx(async (client) => {
    const { rows } = await client.query(



      // DRILL 8 (4 of 10): add the field when saving. Swap these 3 lines with the 3 lines below.
      // `INSERT INTO household_records (student_id, family_size, earners, school_children, monthly_income, source)
      //  VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      // [req.user.id, d.family_size, d.earners, d.school_children, d.monthly_income, d.source ?? null],
      `INSERT INTO household_records (student_id, family_size, earners, monthly_income, source)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [req.user.id, d.family_size, d.earners, d.monthly_income, d.source ?? null],



    );



    await logHistory(client, { studentId: req.user.id, type: 'household', recordId: rows[0].id, action: 'create', after: householdSnap(rows[0]) });
    return rows[0];
  });



  refreshDerived(req.user.id);
  res.status(201).json({ record });
}));










/** PUT /api/me/household/:id — correct a snapshot */
router.put('/household/:id', ...student, handle(async (req, res) => {
  const id = idParam(req.params.id);
  const d = validate(householdSchema, req.body);



  const record = await tx(async (client) => {
    const prev = await ownHousehold(client, id, req.user.id);



    const { rows } = await client.query(



      // DRILL 8 (5 of 10): the same when editing. Swap these 3 lines with the 3 lines below.
      // `UPDATE household_records SET family_size = $2, earners = $3, school_children = $4, monthly_income = $5, source = $6, updated_at = now()
      //  WHERE id = $1 RETURNING *`,
      // [id, d.family_size, d.earners, d.school_children, d.monthly_income, d.source ?? null],
      `UPDATE household_records SET family_size = $2, earners = $3, monthly_income = $4, source = $5, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, d.family_size, d.earners, d.monthly_income, d.source ?? null],



    );



    await logHistory(client, { studentId: req.user.id, type: 'household', recordId: id, action: 'update', before: householdSnap(prev), after: householdSnap(rows[0]) });
    return rows[0];
  });



  refreshDerived(req.user.id);
  res.json({ record });
}));










/** DELETE /api/me/household/:id */
router.delete('/household/:id', ...student, handle(async (req, res) => {
  const id = idParam(req.params.id);



  await tx(async (client) => {
    const prev = await ownHousehold(client, id, req.user.id);
    await client.query('DELETE FROM household_records WHERE id = $1', [id]);
    await logHistory(client, { studentId: req.user.id, type: 'household', recordId: id, action: 'delete', before: householdSnap(prev) });
  });



  refreshDerived(req.user.id);
  res.json({ deleted: id });
}));










export default router;
