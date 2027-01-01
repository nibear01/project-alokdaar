import { Router } from 'express';
import { authJwt, requireRole } from '../../middleware/auth.js';
import {
  createProgramSchema,
  updateProgramSchema,
  listProgramsQuerySchema,
  validate,
} from './schemas.js';
import * as service from './service.js';
import * as rankingService from '../ranking/service.js';
import { weightsPutSchema, validate as validateRanking } from '../ranking/schemas.js';
import * as applicationService from '../applications/service.js';
import {
  queueQuerySchema,
  bulkDecideSchema,
  promoteSchema,
  reorderSchema,
  validate as validateQueue,
} from '../applications/schemas.js';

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
// PROGRAMMES: CREATE, LIST, OPEN, EDIT
// CODE SEGMENT 410 - a normal create / list / open / edit set of routes.
// ============================================================================
/** POST /api/programs — provider creates a draft (FR-M1-02) */
router.post(
  '/',
  authJwt,
  requireRole('provider'),
  handle(async (req, res) => {
    const data = validate(createProgramSchema, req.body);
    const program = await service.createProgram(req.user.id, data);
    res.status(201).json({ program });
  }),
);




/** GET /api/programs — list (provider: own; admin: all; mine= query) */
router.get(
  '/',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const query = validate(listProgramsQuerySchema, req.query);
    const result = await service.listPrograms(req.user, query);
    res.json(result);
  }),
);




/** GET /api/programs/:id */
router.get(
  '/:id',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const program = await service.getOwnedProgram(Number(req.params.id), req.user);
    res.json({ program });
  }),
);




// FLOW of every request here: authJwt (401) → requireRole (403) → validate with zod (400) → service (rules) → repository (SQL).
// handle() passes any thrown error to the error middleware, which sends { error, code, details }.
// NOTE: the API also edits open/paused programmes, within the limits in service.js assertEditable().
/** PATCH /api/programs/:id — draft only */
router.patch(
  '/:id',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const data = validate(updateProgramSchema, req.body);
    const program = await service.updateProgram(Number(req.params.id), req.user, data);
    res.json({ program });
  }),
);






// ============================================================================
// PUBLISH, PAUSE, RESUME, CLOSE
// CODE SEGMENT 411 - several actions with the same code: add the word to this list and to TRANSITIONS in service.js.
// ============================================================================
// One loop makes four POST routes. The rules for each action are in service.js TRANSITIONS.
// LIVE-EDIT new action: add its name here AND in TRANSITIONS, then in ACTIONS (Programmes.jsx) and the locale files.
/** POST /api/programs/:id/publish | pause | resume | close */
for (const action of ['publish', 'pause', 'resume', 'close']) {
  router.post(
    `/:id/${action}`,
    authJwt,
    requireRole('provider', 'admin'),
    handle(async (req, res) => {
      const program = await service.transition(Number(req.params.id), req.user, action);
      res.json({ program, transitioned: action });
    }),
  );
}






// ============================================================================
// WAITLIST
// ============================================================================
/** GET /api/programs/:id/waitlist — ordered waitlist (FR-RS-08) */
router.get(
  '/:id/waitlist',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    res.json(await applicationService.listWaitlist(Number(req.params.id), req.user));
  }),
);




/** PUT /api/programs/:id/waitlist/reorder — full new order (FR-RS-08) */
router.put(
  '/:id/waitlist/reorder',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const { application_ids } = validateQueue(reorderSchema, req.body);
    res.json(await applicationService.reorderWaitlist(Number(req.params.id), req.user, application_ids));
  }),
);




/** POST /api/programs/:id/waitlist/:applicationId/promote — manual promote (FR-RS-08) */
router.post(
  '/:id/waitlist/:applicationId/promote',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const input = validateQueue(promoteSchema, req.body ?? {});

    const result = await applicationService.promoteFromWaitlist(
      Number(req.params.id),
      Number(req.params.applicationId),
      req.user,
      input,
    );

    res.json(result);
  }),
);






// ============================================================================
// REVIEW QUEUE
// ============================================================================
/** POST /api/programs/:id/bulk-decide — bulk shortlist/reject (FR-RS-01) */
router.post(
  '/:id/bulk-decide',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const input = validateQueue(bulkDecideSchema, req.body);
    const result = await applicationService.bulkDecide(Number(req.params.id), req.user, input);
    res.json(result);
  }),
);




/** GET /api/programs/:id/applications — review queue (FR-RS-01) */
router.get(
  '/:id/applications',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const filters = validateQueue(queueQuerySchema, req.query);
    const result = await applicationService.getQueue(Number(req.params.id), req.user, filters);
    res.json(result);
  }),
);






// ============================================================================
// RANKING WEIGHTS
// ============================================================================
/** GET /api/programs/:id/weights — weights + scoring config — FR-RS-02 */
router.get(
  '/:id/weights',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    await service.getOwnedProgram(Number(req.params.id), req.user);
    const result = await rankingService.getProgramWeights(Number(req.params.id));
    res.json(result);
  }),
);




/** PUT /api/programs/:id/weights — Σ=100, optional scoring config, re-ranks — FR-RS-02 */
router.put(
  '/:id/weights',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const { scoring, ...weights } = validateRanking(weightsPutSchema, req.body);

    const result = await rankingService.saveWeightsAndRerank(Number(req.params.id), req.user, {
      weights,
      scoring,
    });

    res.json(result);
  }),
);




export default router;
