import { Router } from 'express';
import { z } from 'zod';
import { authJwt, requireRole } from '../../middleware/auth.js';
import * as service from './service.js';

// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();




// ============================================================================
// COPY MAP DROPOUT (start here, the shortest example): which parts to copy for a new feature
// Press Ctrl+Shift+F and search the words inside "quotes". Each search finds the code to copy.
// Work from top to bottom. Copy, paste below the original, then rename.
//
// ORDER FOR EVERY NEW FEATURE
//   migration -> schema -> repository -> service -> route -> page -> en.json and bn.json
//   - Migration: a new file in server/src/db/migrations with the next free number. Never edit an old one.
//   - npm run db:migrate changes the database named in server/.env. Check that it is the right one first.
//   - Use the same field name everywhere: column, schema, api() body and page.
//
// A. SAVE ONE NEW VALUE ON A CASE (drop-down or buttons)
//   1. "add a column to an existing table"   (migration)
//   2. "COPY ME dropout 1/5", then 2/5, 3/5, 4/5 and 5/5   (schema, repository, service, route, page)
//   3. Show it in the list: RiskCases.jsx. The SQL uses c.*, so the new column is already in the answer.
//
// B. A SECOND LIST OF NOTES OR COMMENTS (new table)
//   1. "a notes / comments table for another feature"   (migration)
//   2. noteSchema in this file   (schema)
//   3. "a notes / comments table."   (repository: addNote, and notesFor below it reads the list)
//   4. addNote() in service.js, and add the new list to the answer of getCase()
//   5. "add a note to something"   (route)
//   6. "One list item for every item in `data.notes`"   (page: the list; the text box is below it)
//
// C. A NEW FILTER ABOVE THE LIST
//   1. listSchema in this file   2. "a list where every filter is optional"   (repository)
//   3. "the cleanest list page to copy", then "Filter buttons: "   (page: useState, useApi and the buttons)
//
// D. DELETE SOMETHING
//   1. "save something for one user only"   (SQL with the owner in every WHERE)
//   2. "router.delete('/:id'"   (route)   3. "Delete this document?"   (page: the question before deleting)
//   In the service: no row came back = send 404.
//
// E. A COMPLETELY NEW PAGE
//   1. "a simple content table"   (migration)   2. "the shortest full add / edit / delete module"   (server files)
//   3. "a new module: import its router"   (server/src/index.js)   4. "the shortest routes file"   (client)
//   5. "a new feature folder"   (client/src/app/router.jsx)   6. "a new page in the menu"   (AppShell.jsx)
//
// F. TELL THE STUDENT: "the easiest way in a new feature"   G. NEW RISK REASON: "a new risk sign"
// ============================================================================






// ============================================================================
// HELPERS EVERY ROUTE FILE NEEDS
// ============================================================================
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






// ============================================================================
// FORM RULES
// ============================================================================
// May be left out: student_id.
const recomputeSchema = z.object({ student_id: z.coerce.number().int().positive().optional() });




// May be left out: level, status, page, limit.
const listSchema = z.object({
  level: z.enum(['low', 'medium', 'high']).optional(),
  status: z.enum(['open', 'monitoring', 'resolved']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});




// Must be sent: body.
const noteSchema = z.object({ body: z.string().trim().min(2).max(2000) });
// COPY ME dropout 1/5 (schema): change one field. Needs a new column? First copy migration 005_scoring_config.sql.
// Must be sent: status.
const statusSchema = z.object({ status: z.enum(['open', 'monitoring', 'resolved']) });






// ============================================================================
// ROUTES
// ============================================================================
// The same two checks for all routes here. ...guard puts both of them into the route.
const guard = [authJwt, requireRole('provider', 'admin')];




/** POST /api/dropout/recompute — re-score all (or one) students (FR-M3-05) */
router.post('/recompute', ...guard, handle(async (req, res) => {
  res.json(await service.recompute(req.user, validate(recomputeSchema, req.body ?? {})));
}));




/** GET /api/dropout/cases — worst first */
router.get('/cases', ...guard, handle(async (req, res) => {
  res.json(await service.listCases(req.user, validate(listSchema, req.query)));
}));




/** GET /api/dropout/cases/:id — factors + trend + notes + recommendations */
router.get('/cases/:id', ...guard, handle(async (req, res) => {
  res.json(await service.getCase(req.user, Number(req.params.id)));
}));




// COPY ME: add a note to something.
/** POST /api/dropout/cases/:id/notes — follow-up note */
router.post('/cases/:id/notes', ...guard, handle(async (req, res) => {
  res.status(201).json(await service.addNote(req.user, Number(req.params.id), validate(noteSchema, req.body)));
}));

// PRACTICE 2 (4 of 6): DELETE /api/dropout/cases/:id/notes/:noteId
// router.delete('/cases/:id/notes/:noteId', ...guard, handle(async (req, res) => {
//   res.json(await service.deleteNote(req.user, Number(req.params.id), Number(req.params.noteId)));
// }));



// COPY ME dropout 4/5 (route): "guard" = signed in + provider or admin. Change it if another role should use it.
/** POST /api/dropout/cases/:id/status — open | monitoring | resolved */
router.post('/cases/:id/status', ...guard, handle(async (req, res) => {
  res.json(await service.setStatus(req.user, Number(req.params.id), validate(statusSchema, req.body)));
}));




/** POST /api/dropout/cases/:id/recommend — send the student open matches */
router.post('/cases/:id/recommend', ...guard, handle(async (req, res) => {
  res.json(await service.recommend(req.user, Number(req.params.id)));
}));

export default router;
