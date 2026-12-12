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
import { Router } from 'express';
import { z } from 'zod';
import { authJwt, requireRole } from '../../middleware/auth.js';
import * as service from './service.js';

const router = Router();
const handle = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };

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

const listSchema = z.object({
  status: z.enum(['pending', 'on_hold', 'renewed', 'terminated']).optional(),
  program_id: z.coerce.number().int().positive().optional(),
});
const decisionSchema = z.object({
  decision: z.enum(['renew', 'hold', 'terminate']),
  note: z.string().trim().max(500).optional(),
});
const idParam = (v) => {
  const id = Number(v);
  if (!Number.isInteger(id) || id <= 0) throw Object.assign(new Error('Invalid id'), { status: 400, code: 'INVALID_INPUT' });
  return id;
};

const ngo = [authJwt, requireRole('provider')];

router.get('/renewals', ...ngo, handle(async (req, res) => {
  res.json(await service.listForProvider(req.user, validate(listSchema, req.query)));
}));

router.post('/renewals/:id/decision', ...ngo, handle(async (req, res) => {
  res.json(await service.decide(req.user, idParam(req.params.id), validate(decisionSchema, req.body)));
}));

router.get('/me/renewals', authJwt, requireRole('student'), handle(async (req, res) => {
  res.json(await service.listMine(req.user));
}));

export default router;
