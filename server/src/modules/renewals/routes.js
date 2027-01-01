/**
 * OWNER: Rafi Uddin Auntik (22201075) — FR-M1-03 scholarship renewal
 *
 *   GET  /api/renewals                 provider (NGO) only — renewals of my programmes
 *   POST /api/renewals/:id/decision    provider (NGO) only — renew | hold | terminate
 *   GET  /api/me/renewals              student only — my active scholarships + renewal status
 *
 * Admins are deliberately excluded (403): renewing a scholarship is the NGO's call.
 * Semester results themselves are uploaded through POST /api/me/academic (student only).
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * req.user        the logged-in user
 * listSchema      the filters of the renewal list: status, program_id
 * decisionSchema  the provider's decision: decision, note
 * idParam()       checks the id in the address
 * ngo             the guard: logged in AND a provider
 */

import { Router } from 'express';
import { z } from 'zod';
import { authJwt, requireRole } from '../../middleware/auth.js';
import * as service from './service.js';



// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();










// ============================================================================
// HELPERS EVERY ROUTE FILE NEEDS
// ============================================================================
// Passes errors from async routes to the central error handler (Express 4 does not do it by itself).
const handle = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };










// Checks the data with zod first. Wrong data gives 400 before any service code runs.
function validate(schema, data) {
  const result = schema.safeParse(data);



  if (!result.success) {
    const e = new Error('Validation failed');
    e.status = 400;
    e.code = 'VALIDATION_ERROR';
    e.details = result.error.flatten().fieldErrors;
    throw e;
  }



  return result.data;
}










// May be left out: status, program_id.
const listSchema = z.object({
  status: z.enum(['pending', 'on_hold', 'renewed', 'terminated']).optional(),
  program_id: z.coerce.number().int().positive().optional(),
});
// Must be sent: decision. May be left out: note.
const decisionSchema = z.object({
  decision: z.enum(['renew', 'hold', 'terminate']),
  note: z.string().trim().max(500).optional(),
});










// Turns the :id in the URL (text) into a number and refuses things like "abc", 0 or -5.
const idParam = (v) => {
  const id = Number(v);



  // Checks. The function stops here with an error if one fails: INVALID_INPUT.
  if (!Number.isInteger(id) || id <= 0) throw Object.assign(new Error('Invalid id'), { status: 400, code: 'INVALID_INPUT' });
  return id;
};










// Guards: logged in AND a provider. An admin gets 403 here on purpose (see the top of the file).
const ngo = [authJwt, requireRole('provider')];










// ============================================================================
// PROVIDER: RENEWAL QUEUE AND DECISION
// CODE SEGMENT 55 - a "review queue" feature: one GET for the list and one POST /:id/decision for the answer.
// ============================================================================
router.get('/renewals', ...ngo, handle(async (req, res) => {
  res.json(await service.listForProvider(req.user, validate(listSchema, req.query)));
}));










// POST /api/renewals/:id/decision. The work is done in service.decide().
router.post('/renewals/:id/decision', ...ngo, handle(async (req, res) => {
  res.json(await service.decide(req.user, idParam(req.params.id), validate(decisionSchema, req.body)));
}));










// ============================================================================
// STUDENT: MY RENEWALS
// ============================================================================
router.get('/me/renewals', authJwt, requireRole('student'), handle(async (req, res) => {
  res.json(await service.listMine(req.user));
}));



export default router;
