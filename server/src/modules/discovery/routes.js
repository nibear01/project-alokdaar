/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * TASK 1
 *   "Add a button that removes all my saved scholarships."
 *   line    264
 *   before  discovery/service.js
 *   after   discovery/Bookmarks.jsx
 *
 * TASK 2
 *   "Let the student write a private note on each saved scholarship."
 *   line    272
 *   before  discovery/service.js
 *   after   discovery/Bookmarks.jsx
 *
 * TASK 4 (the final task in my notes)
 *   "Let a student pin a saved scholarship. Pinned scholarships must show a 'Pinned'
 *   label and come first in the list. Clicking the button again removes the pin. It
 *   must still be pinned after a refresh."
 *   line    239
 *   before  discovery/service.js
 *   after   discovery/Bookmarks.jsx
 *
 * DRILL 13
 *   "On the Find scholarships page, show the student how many scholarships they have
 *   saved. The number must come from a new API."
 *   line    297
 *   before  discovery/service.js
 *   after   discovery/FindScholarships.jsx
 *
 * If I add lines, these numbers move. Then search for the name, like:  TASK 1 (1
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * req.user           the logged-in user. req.user.id, req.user.role
 * req.params         values in the address, like :id
 * req.query          values after the ? in the address (filters)
 * req.body           what the page sent
 * searchSchema       the allowed filters of Find scholarships
 * createDraftSchema  starting an application: program_id
 * statementSchema    saving the statement
 * mineSchema         the filters of My applications
 * student            the guard: logged in AND a student
 */

import { Router } from 'express';
import { z } from 'zod';
import { authJwt, requireRole } from '../../middleware/auth.js';
import * as service from './service.js';



// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();










// ============================================================================
// HELPERS EVERY ROUTE FILE NEEDS
// CODE SEGMENT 6 - a new module: copy handle() and validate() unchanged into its routes.js.
// ============================================================================
// Wraps every route. Express 4 does not catch errors thrown inside async functions by itself,
// so without this a failed request would hang. next(err) passes the error to the central error handler.
function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };
}










// Checks the request data against a zod schema before the service sees it.
// Wrong data gives 400 VALIDATION_ERROR with the exact fields that are wrong.
function validate(schema, data) {
  const result = schema.safeParse(data);



  if (!result.success) {
    const err = new Error('Validation failed');
    err.status = 400;
    err.code = 'VALIDATION_ERROR';
    err.details = result.error.flatten().fieldErrors;
    throw err;
  }



  return result.data;
}










// Allowed filters on the Find scholarships page. z.coerce.number() is needed because
// everything in a URL (?page=2) arrives as text, so "2" has to be turned into 2.
// May be left out: search, district, provider_id, education_level, min_amount, deadline_within_days, eligible,
// sort, ….
const searchSchema = z.object({
  search: z.string().trim().max(200).optional(),
  district: z.string().trim().max(100).optional(),
  provider_id: z.coerce.number().int().positive().optional(),
  education_level: z.string().trim().max(50).optional(),
  min_amount: z.coerce.number().positive().optional(),
  deadline_within_days: z.coerce.number().int().min(1).max(365).optional(),
  eligible: z.enum(['true', 'false']).optional(),
  sort: z.enum(['deadline', 'amount', 'newest']).default('deadline'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});










// Must be sent: program_id.
const createDraftSchema = z.object({ program_id: z.coerce.number().int().positive() });
// Only the maximum size is checked here. The 50-500 word rule is in the service, because a
// draft is allowed to be short while the student is still typing.
// Must be sent: statement.
const statementSchema = z.object({ statement: z.string().max(10_000) });










// May be left out: status, page, limit.
const mineSchema = z.object({
  status: z.enum(['draft', 'submitted', 'under_review', 'shortlisted',
    'approved', 'waitlisted', 'rejected', 'withdrawn']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});










// The two guards for every route in this file: first "are you logged in?" (401 if not),
// then "are you a student?" (403 if not). ...student spreads both into the route.
const student = [authJwt, requireRole('student')];










// ============================================================================
// FIND SCHOLARSHIPS: SEARCH AND DETAILS
// CODE SEGMENT 7 - a new list page with filters: copy this route, its zod query schema above,
//          search() in service.js and buildOpenProgramsQuery() in repository.js.
// ============================================================================
/** GET /api/discovery/programs — find scholarships (FR-DA-01/02) */
router.get('/programs', ...student, handle(async (req, res) => {
  res.json(await service.search(req.user, validate(searchSchema, req.query)));
}));










/** GET /api/discovery/programs/:id — detail + checklist + can_apply (FR-DA-05) */
router.get('/programs/:id', ...student, handle(async (req, res) => {
  res.json(await service.detail(req.user, Number(req.params.id)));
}));










// ============================================================================
// BOOKMARKS: SAVE, REMOVE, LIST
// CODE SEGMENT 8 - any "save / like / follow" button: PUT turns it on, DELETE turns it off.
// ============================================================================
/** PUT/DELETE /api/discovery/bookmarks/:programId (FR-DA-03) */
router.put('/bookmarks/:programId', ...student, handle(async (req, res) => {
  res.json(await service.bookmark(req.user, Number(req.params.programId), true));
}));





// TASK 4 (5 of 8): PATCH /api/discovery/bookmarks/:programId/pin. Uncomment the code lines.
// const pinSchema = z.object({ pinned: z.boolean() });
//
// router.patch('/bookmarks/:programId/pin', ...student, handle(async (req, res) => {
//   const { pinned } = validate(pinSchema, req.body);
//   res.json(await service.bookmarkPin(req.user, Number(req.params.programId), pinned));
// }));










// DELETE /api/discovery/bookmarks/:programId. The work is done in service.bookmark().
router.delete('/bookmarks/:programId', ...student, handle(async (req, res) => {
  res.json(await service.bookmark(req.user, Number(req.params.programId), false));
}));




// TASK 1 (3 of 5): DELETE /api/discovery/bookmarks. Uncomment the 3 lines below.
// router.delete('/bookmarks', ...student, handle(async (req, res) => {
//   res.json(await service.clearBookmarks(req.user));
// }));




// TASK 2 (5 of 7): PATCH /api/discovery/bookmarks/:programId/note. Uncomment the code lines.
// const noteSchema = z.object({note: z.string().trim().max(200)});
//
// router.patch('/bookmarks/:programId/note',...student,handle(async (req,res) =>{
//   const { note } =validate(noteSchema, req.body);
//   res.json(await service.bookmarkNote(req.user, Number(req.params.programId),note));
// }));











/** GET /api/discovery/bookmarks — saved list with live eligibility */
router.get('/bookmarks', ...student, handle(async (req, res) => {
  res.json(await service.bookmarks(req.user));
}));



// DRILL 13 (3 of 5): GET /api/discovery/bookmarks/count. Uncomment the 3 lines below.
// router.get('/bookmarks/count', ...student, handle(async (req, res) => {
//   res.json(await service.bookmarkCount(req.user));
// }));








// ============================================================================
// APPLICATIONS: DRAFT, EDIT, SUBMIT, DISCARD
// CODE SEGMENT 9 - a new "create something" form: POST makes it, PATCH edits it, DELETE removes it.
// ============================================================================
/** POST /api/discovery/applications — start the 4-step wizard (FR-DA-04) */
router.post('/applications', ...student, handle(async (req, res) => {
  const draft = await service.createDraft(req.user, validate(createDraftSchema, req.body));
  res.status(201).json({ application: draft });
}));










/** GET /api/discovery/applications — My Applications tabs (FR-DA-06) */
router.get('/applications', ...student, handle(async (req, res) => {
  res.json(await service.listMine(req.user, validate(mineSchema, req.query)));
}));










/** GET /api/discovery/applications/:id — own detail + timeline */
router.get('/applications/:id', ...student, handle(async (req, res) => {
  res.json(await service.getMine(req.user, Number(req.params.id)));
}));










/** PATCH /api/discovery/applications/:id — statement autosave / pre-deadline edit */
router.patch('/applications/:id', ...student, handle(async (req, res) => {
  res.json(await service.saveStatement(req.user, Number(req.params.id),
    validate(statementSchema, req.body)));
}));










/** POST /api/discovery/applications/:id/submit — step 4 confirm (FR-DA-04) */
router.post('/applications/:id/submit', ...student, handle(async (req, res) => {
  res.json({ application: await service.submit(req.user, Number(req.params.id)) });
}));










/** DELETE /api/discovery/applications/:id — discard a draft */
router.delete('/applications/:id', ...student, handle(async (req, res) => {
  res.json(await service.discardDraft(req.user, Number(req.params.id)));
}));



export default router;
