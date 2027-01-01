import { Router } from 'express';
import { z } from 'zod';
import { authJwt, requireRole } from '../../middleware/auth.js';
import * as service from './service.js';

// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();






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




// CODE SEGMENT 387 - add a note to something.
/** POST /api/dropout/cases/:id/notes — follow-up note */
router.post('/cases/:id/notes', ...guard, handle(async (req, res) => {
  res.status(201).json(await service.addNote(req.user, Number(req.params.id), validate(noteSchema, req.body)));
}));




/** POST /api/dropout/cases/:id/status — open | monitoring | resolved */
router.post('/cases/:id/status', ...guard, handle(async (req, res) => {
  res.json(await service.setStatus(req.user, Number(req.params.id), validate(statusSchema, req.body)));
}));




/** POST /api/dropout/cases/:id/recommend — send the student open matches */
router.post('/cases/:id/recommend', ...guard, handle(async (req, res) => {
  res.json(await service.recommend(req.user, Number(req.params.id)));
}));

export default router;
