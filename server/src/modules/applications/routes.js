import { Router } from 'express';
import { authJwt, requireRole } from '../../middleware/auth.js';
import { queueQuerySchema, decideSchema, withdrawSchema, validate } from './schemas.js';
import * as service from './service.js';

// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();






// ============================================================================
// HELPER EVERY ROUTE FILE NEEDS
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






// ============================================================================
// DECIDE ON AN APPLICATION
// CODE SEGMENT 365 - an action on one item: POST /:id/action-name.
// ============================================================================
/**
 * POST /api/applications/:id/pre-approve-check — FR-RS-04
 * Duplicate-aid conflict lookup before approval (Sequence 1, steps 8–11).
 */
router.post(
  '/:id/pre-approve-check',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const result = await service.preApproveCheck(Number(req.params.id), req.user);
    res.json(result);
  }),
);




/**
 * POST /api/applications/:id/decide — FR-RS-05
 * Body: { decision: shortlist|approve|reject|waitlist, remarks?, message?, force_reason?, position? }
 */
router.post(
  '/:id/decide',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const input = validate(decideSchema, req.body);
    const result = await service.decide(Number(req.params.id), req.user, input);
    res.json(result);
  }),
);






// ============================================================================
// STUDENT WITHDRAWS
// ============================================================================
/** POST /api/applications/:id/withdraw — FR-DA-05 + auto-promote FR-RS-08 */
router.post(
  '/:id/withdraw',
  authJwt,
  requireRole('student'),
  handle(async (req, res) => {
    const input = validate(withdrawSchema, req.body ?? {});
    const result = await service.withdraw(Number(req.params.id), req.user, input);
    res.json(result);
  }),
);






// ============================================================================
// APPLICANT DETAILS
// ============================================================================
/** GET /api/applications/:id — applicant detail + breakdown + trend (FR-RS-03) */
router.get(
  '/:id',
  authJwt,
  handle(async (req, res) => {
    const result = await service.getDetail(Number(req.params.id), req.user);
    res.json(result);
  }),
);




export default router;
