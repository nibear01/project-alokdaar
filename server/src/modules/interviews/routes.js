import { Router } from 'express';
import { authJwt, requireRole } from '../../middleware/auth.js';
import {
  slotCreateSchema,
  slotQuerySchema,
  interviewCreateSchema,
  rescheduleSchema,
  requestSlotSchema,
  interviewStatusSchema,
  bucketQuerySchema,
  validate,
} from './schemas.js';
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

// --- weekly slot templates (FR-RS-06) ---






// ============================================================================
// WEEKLY FREE SLOTS
// ============================================================================
router.get(
  '/programs/:id/slots',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    res.json(await service.getSlots(Number(req.params.id), req.user));
  }),
);




// CODE SEGMENT 392 - add / list / delete for a small sub-list of a programme.
router.post(
  '/programs/:id/slots',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const input = validate(slotCreateSchema, req.body);
    res.status(201).json(await service.addSlot(Number(req.params.id), req.user, input));
  }),
);




// DELETE /api/slots/:id (only for: provider, admin). The work is done in service.removeSlot().
router.delete(
  '/slots/:id',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    res.json(await service.removeSlot(Number(req.params.id), req.user));
  }),
);




// GET /api/programs/:id/slots/available (only for: provider, admin). The work is done in service.availableSlots().
router.get(
  '/programs/:id/slots/available',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const q = validate(slotQuerySchema, req.query);
    res.json(await service.availableSlots(Number(req.params.id), req.user, q));
  }),
);

// --- scheduling (FR-RS-06) ---






// ============================================================================
// SCHEDULE AN INTERVIEW
// ============================================================================
router.post(
  '/applications/:id/interview',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const input = validate(interviewCreateSchema, req.body);
    const result = await service.schedule(Number(req.params.id), req.user, input);
    res.status(201).json(result);
  }),
);




// GET /api/applications/:id/interview.
router.get(
  '/applications/:id/interview',
  authJwt,
  handle(async (req, res) => {
    const { pool } = await import('../../config/db.js');

    const { rows } = await pool.query(
      `SELECT i.*, p.title AS program_title
       FROM interviews i
       JOIN applications a ON a.id = i.application_id
       JOIN programs p ON p.id = i.program_id
       WHERE i.application_id = $1
       ORDER BY i.slot_start DESC`,
      [Number(req.params.id)],
    );

    // Students see their own; providers only applications to their own programmes; admins all.
    if (req.user.role !== 'admin') {
      const { rows: own } = await pool.query(
        `SELECT a.student_id, p.provider_id FROM applications a JOIN programs p ON p.id = a.program_id WHERE a.id = $1`,
        [Number(req.params.id)],
      );

      const owner = req.user.role === 'student' ? own[0]?.student_id : own[0]?.provider_id;

      if (!own[0] || Number(owner) !== req.user.id) {
        const e = new Error('Not your application');
        e.status = 403;
        e.code = 'FORBIDDEN';
        throw e;
      }
    }

    res.json({ interviews: rows });
  }),
);

// --- list (FR-RS-07) ---






// ============================================================================
// INTERVIEW LISTS
// ============================================================================
router.get(
  '/programs/:id/interviews',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const { bucket } = validate(bucketQuerySchema, req.query);
    res.json(await service.listForProgram(Number(req.params.id), req.user, bucket));
  }),
);




// GET /api/interviews/mine (only for: student). The work is done in service.listMine().
router.get(
  '/interviews/mine',
  authJwt,
  requireRole('student'),
  handle(async (req, res) => {
    res.json(await service.listMine(req.user));
  }),
);

// --- reschedule / outcomes (FR-RS-07) ---






// ============================================================================
// RESCHEDULE AND RESULT
// ============================================================================
router.post(
  '/interviews/:id/reschedule',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const input = validate(rescheduleSchema, req.body);
    res.json(await service.reschedule(Number(req.params.id), req.user, input));
  }),
);




// POST /api/interviews/:id/status (only for: provider, admin). The work is done in service.setStatus().
router.post(
  '/interviews/:id/status',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const input = validate(interviewStatusSchema, req.body);
    res.json(await service.setStatus(Number(req.params.id), req.user, input));
  }),
);

// --- student slot request (FR-RS-09) ---






// ============================================================================
// STUDENT ASKS FOR ANOTHER TIME
// CODE SEGMENT 393 - a "student sends a request to the provider" feature.
// ============================================================================
router.post(
  '/interviews/:id/request-slot',
  authJwt,
  requireRole('student'),
  handle(async (req, res) => {
    const input = validate(requestSlotSchema, req.body);
    res.json(await service.requestSlot(Number(req.params.id), req.user, input));
  }),
);




export default router;
