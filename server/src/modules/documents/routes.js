import { Router } from 'express';
import { authJwt, requireRole } from '../../middleware/auth.js';
import {
  uploadSignSchema,
  registerSchema,
  confirmSchema,
  rejectSchema,
  queueQuerySchema,
  validate,
} from './schemas.js';
import * as service from './service.js';

// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();




// ============================================================================
// COPY MAP DOCUMENTS: which parts to copy for a new feature
// Press Ctrl+Shift+F and search the words inside "quotes". Each search finds the code to copy.
// Work from top to bottom. Copy, paste below the original, then rename.
// The full order of work is in COPY MAP DROPOUT.
//
// A. SAVE ONE NEW VALUE ON A DOCUMENT (for example a date or a note)
//   1. "add a column to an existing table"   (migration)
//   2. "COPY ME documents 1/5", then 2/5, 3/5, 4/5 and 5/5   (schema, repository, service, route, page)
//   3. Add the column to the lists: "NEW COLUMN documents". These SELECTs name every column.
//   Who may save it? The 4/5 route is for admins. For students use requireRole('student') and check the owner:
//   see removeDocument() in service.js.
//
// B. COMMENTS ON A DOCUMENT (new table)
//   1. "a notes / comments table for another feature"   (migration)   2. "a notes / comments table."   (repository)
//   3. "add a note to something"   (route)   4. "a comment thread: list of messages plus a reply box"   (page)
//   Check that the student owns the document before you read or save a comment.
//
// C. A NEW FILTER IN THE ADMIN QUEUE
//   1. queueQuerySchema in schemas.js   2. "an admin list with filters, sorting and pages"   (repository)
//   3. "an admin table with filters, sorting, search and pages"   (page)
//
// D. A NUMBER CARD: "the numbers for cards on top of a page", then "Number cards: "
// E. A NEW DOCUMENT KIND: "a new document kind"   F. A NEW REJECT REASON: "a new ready reason for rejecting"
// G. A REMINDER: "a new reminder"   H. UPLOAD A FILE: "a file upload with drag and drop"
// A new route with a fixed name (like '/queue') must stay above '/:id'.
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

// ---- admin queue (before /:id) ----






// ============================================================================
// ADMIN: VERIFICATION QUEUE
// ============================================================================
/** GET /api/documents/queue — verification queue + counts (FR-DV-05) */
// '/queue' must stay above '/:id'. Otherwise Express would read "queue" as an id.
router.get(
  '/queue',
  authJwt,
  requireRole('admin'),
  handle(async (req, res) => {
    const filters = validate(queueQuerySchema, req.query);
    res.json(await service.adminQueue(filters));
  }),
);

// ---- student vault ----






// ============================================================================
// STUDENT: MY DOCUMENTS
// ============================================================================
/** GET /api/documents — my vault + progress (FR-DV-04) */
router.get(
  '/',
  authJwt,
  requireRole('student'),
  handle(async (req, res) => {
    res.json(await service.listMine(req.user));
  }),
);




/** POST /api/documents/upload-sign — presigned Cloudinary params (FR-DV-01) */
router.post(
  '/upload-sign',
  authJwt,
  requireRole('student'),
  handle(async (req, res) => {
    const data = validate(uploadSignSchema, req.body);
    res.json(service.requestUploadSign(req.user, data));
  }),
);




// COPY ME: save an uploaded file.
/** POST /api/documents — register upload, kick OCR (FR-DV-01/02) */
router.post(
  '/',
  authJwt,
  requireRole('student'),
  handle(async (req, res) => {
    const data = validate(registerSchema, req.body);
    const document = await service.registerUpload(req.user, data);
    res.status(201).json({ document });
  }),
);




/** GET /api/documents/:id — detail + verification history (student own / admin) */
router.get(
  '/:id',
  authJwt,
  requireRole('student', 'admin'),
  handle(async (req, res) => {
    res.json(await service.getDocument(req.user, Number(req.params.id)));
  }),
);




/** POST /api/documents/:id/confirm — resolve OCR mismatches → pending (FR-DV-02) */
router.post(
  '/:id/confirm',
  authJwt,
  requireRole('student'),
  handle(async (req, res) => {
    const data = validate(confirmSchema, req.body);
    const document = await service.confirmMismatch(req.user, Number(req.params.id), data);
    res.json({ document });
  }),
);




/** DELETE /api/documents/:id — soft delete own document (FR-DV-01) */
router.delete(
  '/:id',
  authJwt,
  requireRole('student'),
  handle(async (req, res) => {
    res.json(await service.removeDocument(req.user, Number(req.params.id)));
  }),
);

// ---- admin decisions ----






// ============================================================================
// ADMIN: VERIFY OR REJECT
// ============================================================================
/** POST /api/documents/:id/verify (FR-DV-05) */
router.post(
  '/:id/verify',
  authJwt,
  requireRole('admin'),
  handle(async (req, res) => {
    const document = await service.verifyDocument(req.user, Number(req.params.id));
    res.json({ document });
  }),
);




// COPY ME: a reject action that needs a reason.
// COPY ME documents 4/5 (route): admins only.
/** POST /api/documents/:id/reject — reason required (FR-DV-05, RULES §2) */
router.post(
  '/:id/reject',
  authJwt,
  requireRole('admin'),
  handle(async (req, res) => {
    const data = validate(rejectSchema, req.body);
    const document = await service.rejectDocument(req.user, Number(req.params.id), data);
    res.json({ document });
  }),
);




export default router;
