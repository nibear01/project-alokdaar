import { Router } from 'express';
import { authJwt } from '../../middleware/auth.js';
import {
  listQuerySchema,
  pollQuerySchema,
  preferencesSchema,
  inboundSmsSchema,
  validate,
} from './schemas.js';
import * as service from './service.js';

// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();




// ============================================================================
// COPY MAP NOTIFICATIONS: which parts to copy for a new feature
// Press Ctrl+Shift+F and search the words inside "quotes". Each search finds the code to copy.
// Work from top to bottom. Copy, paste below the original, then rename.
// The full order of work is in COPY MAP DROPOUT.
//
// A. A NEW ON/OFF SETTING
//   1. "add a column to an existing table"   (migration: BOOLEAN NOT NULL DEFAULT TRUE)
//   2. "COPY ME notifications 1/5", then 2/5, 3/5, 4/5 and 5/5
//   Easy to forget: .refine() in the schema, getPreferences(), and the INSERT, SET and RETURNING lines.
//   The switch only saves the choice. Code that sends messages must also read it: server/src/lib/notify.js.
//
// B. MARK ONE NOTIFICATION (pin, star, archive)
//   1. "add a column to an existing table"   (migration)
//   2. markRead and markUnread: copy them in repository.js, service.js and this file   (one turns on, one turns off)
//   3. "NEW COLUMN notifications"   (the list SELECT; to show pinned first, change ORDER BY there)
//   4. setRead() in NotificationCenter.jsx   (page)
//   Keep user_id in the WHERE, so nobody can change another person's notification.
//
// C. A NEW FILTER: listQuerySchema in schemas.js, then listForUser() in repository.js, then the page
// D. A NEW KIND OF NOTIFICATION: "the easiest way in a new feature", then "a new notification type"
// E. A REMINDER ON A SCHEDULE: "a new reminder"   F. A NEW SMS COMMAND: "a new SMS command"
// G. DELETE ONE: "router.delete('/:id'"   (route) and "save something for one user only"   (SQL)
// ============================================================================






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
// LIST AND LIVE UPDATES
// ============================================================================
/** GET /api/notifications — my center + unread badge (FR-M2-03) */
router.get(
  '/',
  authJwt,
  handle(async (req, res) => {
    const filters = validate(listQuerySchema, req.query);
    res.json(await service.listMine(req.user, filters));
  }),
);




/** GET /api/notifications/poll?after=<id> — unread badge + new items for live pop-ups */
router.get(
  '/poll',
  authJwt,
  handle(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await service.poll(req.user, validate(pollQuerySchema, req.query)));
  }),
);




/** GET /api/notifications/preferences */
router.get(



  // ==========================================================================
  // EMAIL AND SMS SETTINGS
  // COPY ME: on/off settings of a user: GET reads them, PUT saves them.
  // ==========================================================================
  '/preferences',
  authJwt,
  handle(async (req, res) => {
    res.json({ preferences: await service.getPreferences(req.user) });
  }),
);




// COPY ME notifications 4/5 (route): any signed-in user. Add requireRole(...) to limit it.
/** PUT /api/notifications/preferences — email/SMS toggles (in-app always on) */
router.put(
  '/preferences',
  authJwt,
  handle(async (req, res) => {
    const data = validate(preferencesSchema, req.body);
    res.json(await service.updatePreferences(req.user, data));
  }),
);






// ============================================================================
// READ AND UNREAD
// ============================================================================
/** POST /api/notifications/read-all */
router.post(
  '/read-all',
  authJwt,
  handle(async (req, res) => {
    res.json(await service.markAllRead(req.user));
  }),
);




/** POST /api/notifications/:id/unread — put it back in the unread list */
router.post(
  '/:id/unread',
  authJwt,
  handle(async (req, res) => {
    res.json(await service.markUnread(req.user, Number(req.params.id)));
  }),
);




/** POST /api/notifications/:id/read */
router.post(
  '/:id/read',
  authJwt,
  handle(async (req, res) => {
    res.json(await service.markRead(req.user, Number(req.params.id)));
  }),
);






// ============================================================================
// SMS FROM A PHONE
// ============================================================================
/**
 * POST /api/notifications/sms/inbound — SMS gateway webhook (no JWT; shared
 * secret via SMS_WEBHOOK_SECRET in header/body, required in production).
 * "STATUS <application_id>" → SMS reply.
 */
router.post(
  '/sms/inbound',
  handle(async (req, res) => {
    service.assertWebhookSecret(req);
    const data = validate(inboundSmsSchema, req.body ?? {});
    res.json(await service.handleInboundSms(data));
  }),
);




export default router;
