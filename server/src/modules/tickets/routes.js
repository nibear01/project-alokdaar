import { Router } from 'express';
import { z } from 'zod';
import { authJwt, requireRole } from '../../middleware/auth.js';
import * as assistant from '../assistant/service.js';
import * as service from './service.js';

// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();




// ============================================================================
// COPY MAP TICKETS AND ASSISTANT: which parts to copy for a new feature
// Press Ctrl+Shift+F and search the words inside "quotes". Each search finds the code to copy.
// Work from top to bottom. Copy, paste below the original, then rename.
// The full order of work is in COPY MAP DROPOUT.
//
// A. THE OWNER SAVES SOMETHING ON A TICKET
//   1. "add a column to an existing table"   (migration)
//   2. "COPY ME tickets 1/5", then 2/5, 3/5, 4/5 and 5/5
//   3. Add the column to the lists: "NEW COLUMN tickets". The detail page uses t.*, so it already has it.
//   2/5 works only on resolved or closed tickets. Remove that part of the WHERE if you do not need it.
//
// B. AN ADMIN SAVES SOMETHING ON A TICKET
//   assignSchema and the '/tickets/:id/assign' route in this file, then assign() in service.js and repository.js
//
// C. STAR OR SAVE A TICKET, FOR EACH USER
//   1. "a like / save / follow table"   (migration)   2. "button: PUT turns it on, DELETE turns it off"   (route)
//   3. "NEW COLUMN tickets"   (add "is it saved?" to the list)
//
// D. A NEW FILTER: mineSchema or inboxSchema in this file, then listMine() or inbox() in repository.js,
//    then "Filter buttons: "   (page)
// E. A NEW CATEGORY: "a new ticket category"   F. A READY ANSWER: "a new ready answer for admins"
// G. A NEW FORM: "a form with a category, a title and a message", then "a pop-up form with a drop-down"
// H. ASSISTANT: "a new example question", "a new button in the chat", "teach the assistant a new topic"
// A new route with a fixed name (like '/tickets/mine') must stay above '/tickets/:id'.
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
// Must be sent: message. May be left out: history, locale.
const chatSchema = z.object({
  message: z.string().trim().min(2).max(2000),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().max(4000),
  })).max(20).optional().default([]),
  locale: z.enum(['en', 'bn']).optional().default('en'),
});




// z.string().url() also accepts javascript: and data: links, which would become
// clickable links in the help-desk thread — only real web links are allowed.
// Vault files are sent as { document_id }: their file links expire, so a saved link would die.
export const attachmentSchema = z.union([
  z.object({ document_id: z.coerce.number().int().positive() }),
  z.object({
    name: z.string().max(255),
    url: z.string().trim().url().max(2000).refine((u) => /^https?:\/\//i.test(u), 'Attachments must be http(s) links'),
  }),
]);




// COPY ME: a form with a category, a title and a message.
// Must be sent: category, subject, body. May be left out: priority, application_id, chat_transcript, attachments.
const createSchema = z.object({
  category: z.enum(['documents', 'payments', 'applications', 'account', 'other']),
  subject: z.string().trim().min(5).max(200),
  body: z.string().trim().min(10).max(5000),
  priority: z.enum(['low', 'normal', 'high']).optional(),
  application_id: z.coerce.number().int().positive().optional(),
  chat_transcript: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().max(4000),
  })).max(40).optional(),
  attachments: z.array(attachmentSchema)
    .max(5).optional(),
});




// Must be sent: body. May be left out: internal, attachments.
const replySchema = z.object({
  body: z.string().trim().min(1).max(5000),
  internal: z.boolean().optional().default(false),
  attachments: z.array(attachmentSchema)
    .max(5).optional().default([]),
});




// May be left out: status, page, limit.
const mineSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
const inboxSchema = mineSchema.extend({
  category: z.enum(['documents', 'payments', 'applications', 'account', 'other']).optional(),
  priority: z.enum(['low', 'normal', 'high']).optional(),
  assignee: z.enum(['unassigned', 'me']).optional(),
});
// Must be sent: status.
const statusSchema = z.object({ status: z.enum(['open', 'in_progress', 'resolved', 'closed']) });
// May be left out: assignee_id.
const assignSchema = z.object({ assignee_id: z.coerce.number().int().positive().optional() });
// COPY ME tickets 1/5 (schema): the owner of a record saves something on it (a number and an optional text).
// Must be sent: rating. May be left out: comment.
const rateSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});






// ============================================================================
// ASSISTANT
// ============================================================================
/** POST /api/assistant/chat — retrieval + Gemini/dev answer (FR-AI-01) */
router.post('/assistant/chat', authJwt, handle(async (req, res) => {
  res.json(await assistant.chat(req.user, validate(chatSchema, req.body)));
}));




/** GET /api/applications/:id/ai-summary — reviewer panel (FR-AI-04, H2-7) */
router.get('/applications/:id/ai-summary', authJwt, requireRole('provider', 'admin'),
  handle(async (req, res) => {
    res.json(await assistant.reviewerSummary(req.user, Number(req.params.id),
      { refresh: req.query.refresh === 'true' }));
  }));

// ---- tickets ----






// ============================================================================
// TICKETS
// ============================================================================
/** GET /api/tickets — admin inbox with counts (FR-AI-03); place before /:id */
router.get('/tickets', authJwt, requireRole('admin'), handle(async (req, res) => {
  res.json(await service.inbox(req.user, validate(inboxSchema, req.query)));
}));




/** GET /api/tickets/mine — my tickets by status (H2-3) */
router.get('/tickets/mine', authJwt, handle(async (req, res) => {
  res.json(await service.listMine(req.user, validate(mineSchema, req.query)));
}));




// COPY ME: a "send a request and talk about it" feature: ticket + messages + status.
/** POST /api/tickets — create / escalate from chat (FR-AI-02, H2-2) */
router.post('/tickets', authJwt, handle(async (req, res) => {
  const ticket = await service.create(req.user, validate(createSchema, req.body));
  res.status(201).json({ ticket });
}));




/** GET /api/tickets/:id — thread (owner sees no internal notes) */
router.get('/tickets/:id', authJwt, handle(async (req, res) => {
  res.json(await service.getTicket(req.user, Number(req.params.id)));
}));




/** POST /api/tickets/:id/messages — reply or internal note (H2-4/H2-6) */
router.post('/tickets/:id/messages', authJwt, handle(async (req, res) => {
  res.status(201).json(await service.reply(req.user, Number(req.params.id),
    validate(replySchema, req.body)));
}));




/** POST /api/tickets/:id/status — admin lifecycle (resolve notifies + asks rating) */
router.post('/tickets/:id/status', authJwt, requireRole('admin'), handle(async (req, res) => {
  res.json(await service.setStatus(req.user, Number(req.params.id),
    validate(statusSchema, req.body)));
}));




/** POST /api/tickets/:id/assign — to someone, or to me when body empty */
router.post('/tickets/:id/assign', authJwt, requireRole('admin'), handle(async (req, res) => {
  res.json(await service.assign(req.user, Number(req.params.id),
    validate(assignSchema, req.body ?? {})));
}));




// COPY ME tickets 4/5 (route): any signed-in user. The owner check is in the SQL (2/5).
/** POST /api/tickets/:id/rate — satisfaction rating after resolve (H2-4) */
router.post('/tickets/:id/rate', authJwt, handle(async (req, res) => {
  res.json(await service.rate(req.user, Number(req.params.id), validate(rateSchema, req.body)));
}));

export default router;
