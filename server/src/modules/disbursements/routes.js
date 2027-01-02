/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * DRILL 3
 *   "When a provider corrects or voids a payment, 5 characters is too short for the
 *   reason. Make it at least 15."
 *   lines   188, 213
 *   before  nothing, start here
 *   after   disbursements/shared.jsx
 *
 * If I add lines, these numbers move. Then search for the name, like:  DRILL 3 (1
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * req.user               the logged-in user. The service calls it actor
 * req.params.id          the id in the address
 * req.body               what the page sent. After validate() the service calls it data
 * bdt                    the rule for any amount of money
 * day                    the rule for any date
 * scheduleSchema         creating the payment plan
 * addInstallmentSchema   adding one installment
 * editInstallmentSchema  editing a planned installment
 * disburseSchema         paying
 * editPaymentSchema      correcting a payment (with a reason)
 * voidSchema             voiding a payment (the reason)
 * mgmt                   the guard: logged in AND a provider or admin
 */

import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { authJwt, requireRole } from '../../middleware/auth.js';
import * as service from './service.js';



// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();










// Checking the whole ledger is heavy work and this route needs no login,
// so one address can only call it 20 times per minute.
const publicVerifyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification checks, please wait a moment', code: 'RATE_LIMITED' },
});










// ============================================================================
// HELPERS EVERY ROUTE FILE NEEDS
// ============================================================================
// Passes errors from async routes to the central error handler (Express 4 does not do it by itself).
function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };
}










// Checks the data with zod. Wrong data gives 400 VALIDATION_ERROR, before any service code runs.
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










// Money: above 0, at most 1 crore, and at most 2 decimal places (paisa).
// We compare with 1e-6 and not with === 0, because computers store decimals slightly wrong
// (for example 1.1 * 100 = 110.00000000000001).
const bdt = z.number().positive().max(10_000_000).refine(
  (v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6,
  { message: 'Amount may have at most 2 decimal places' },
);
const day = z.string().refine(service.isValidCalendarDate, {
  message: 'Invalid calendar date (expected YYYY-MM-DD)',
});










// There are two ways to make a schedule: "months" (same amount every month) or "custom" (own list).
// May be left out: months, amount, start_date, custom.
const scheduleSchema = z
  .object({
    months: z.number().int().min(1).max(36).optional(),
    amount: bdt.optional(),
    start_date: day.optional(),
    custom: z.array(z.object({
      amount: bdt,
      due_date: day,
    })).min(1).max(36).optional(),
  })
  .refine((d) => d.months || d.custom?.length, { message: 'months or custom[] required' });










// Must be sent: method, ref. May be left out: amount, note.
const disburseSchema = z.object({
  // The allowed payment methods. To add a new one, the same list in editPaymentSchema, METHODS in the
  // client (disbursements/shared.jsx) and the database type all have to match.
  method: z.enum(['bkash', 'nagad', 'bank', 'cash']),
  ref: z.string().trim().min(3).max(100),
  amount: bdt.optional(),
  note: z.string().trim().max(500).optional(),
});










// A reason is always required, because it is written in the ledger forever.
// Must be sent: reason.



// DRILL 3 (1 of 6): the reason must have at least 15 characters, when voiding. Swap with the line below.
// const voidSchema = z.object({ reason: z.string().trim().min(15).max(1000) });
const voidSchema = z.object({ reason: z.string().trim().min(5).max(1000) });










// Must be sent: reason. May be left out: amount, method, ref, note.
// ME: Editing a payment is append-only: the old amount, method, ref and note remain in the ledger,
// and a new ledger entry is added with the new values. The reason explains why it was changed.
// The reason is always required, because it is written in the ledger forever.
const editPaymentSchema = z.object({
  amount: bdt.optional(),
  method: z.enum(['bkash', 'nagad', 'bank', 'cash']).optional(),
  ref: z.string().trim().min(3).max(100).optional(),
  note: z.string().trim().max(500).optional(),



  // DRILL 3 (2 of 6): the same rule when correcting a payment. Swap with the line below.
  // reason: z.string().trim().min(15).max(1000),
  reason: z.string().trim().min(5).max(1000),



});










// May be left out: amount, due_date.
const editInstallmentSchema = z.object({ amount: bdt.optional(), due_date: day.optional() })
  .refine((d) => d.amount !== undefined || d.due_date, { message: 'amount or due_date required' });
// Must be sent: amount, due_date.
const addInstallmentSchema = z.object({ amount: bdt, due_date: day });
// May be left out: program_id, q.
const scholarsSchema = z.object({
  program_id: z.coerce.number().int().positive().optional(),
  q: z.string().trim().max(100).optional(),
});
// May be left out: program_id, page, limit.
const pageSchema = z.object({
  program_id: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});



// Guards for the money routes: logged in AND a provider or admin.
// Whether it is the provider's OWN programme is checked later, in the service.
const mgmt = [authJwt, requireRole('provider', 'admin')];










// ============================================================================
// INSTALLMENT SCHEDULE: CREATE, READ, EDIT
// ============================================================================
/** POST /api/applications/:id/installments — schedule (approved apps; FR-M3-01) */
router.post('/applications/:id/installments', ...mgmt, handle(async (req, res) => {
  res.status(201).json(await service.createSchedule(req.user, Number(req.params.id),
    validate(scheduleSchema, req.body)));
}));










/** GET /api/applications/:id/installments — schedule + totals (student sees own) */
router.get('/applications/:id/installments', authJwt, handle(async (req, res) => {
  res.json(await service.schedule(req.user, Number(req.params.id)));
}));










/** POST /api/applications/:id/installments/add — one more installment on an existing schedule */
router.post('/applications/:id/installments/add', ...mgmt, handle(async (req, res) => {
  res.status(201).json(await service.addInstallment(req.user, Number(req.params.id),
    validate(addInstallmentSchema, req.body)));
}));










/** PATCH /api/installments/:id — fix an UNPAID installment's amount / due date */
router.patch('/installments/:id', ...mgmt, handle(async (req, res) => {
  res.json(await service.editInstallment(req.user, Number(req.params.id),
    validate(editInstallmentSchema, req.body)));
}));










/** GET /api/disbursements/scholars — approved scholars + schedule progress + programme funds */
router.get('/disbursements/scholars', ...mgmt, handle(async (req, res) => {
  res.json(await service.scholarList(req.user, validate(scholarsSchema, req.query)));
}));










/** PATCH /api/disbursements/:id — correct a payment with a reason (appends an 'edit' ledger entry) */
router.patch('/disbursements/:id', ...mgmt, handle(async (req, res) => {
  res.json(await service.editDisbursement(req.user, Number(req.params.id),
    validate(editPaymentSchema, req.body)));
}));










// ============================================================================
// PAYMENTS: PAY, VOID, CONFIRM RECEIPT
// CODE SEGMENT 66 - a new payment method (for example "rocket"): add it to both zod enums above, to the
//          payout_method enum in a new migration, to METHODS in client disbursements/shared.jsx,
//          and to method.* in the disbursements locale files.
// ============================================================================
/** POST /api/installments/:id/disburse — record payment + chain entry (M5.9/10) */
router.post('/installments/:id/disburse', ...mgmt, handle(async (req, res) => {
  res.status(201).json(await service.disburse(req.user, Number(req.params.id),
    validate(disburseSchema, req.body)));
}));










/** POST /api/disbursements/:id/void — reason required; append-only (RULES §2) */
router.post('/disbursements/:id/void', ...mgmt, handle(async (req, res) => {
  res.json(await service.voidDisbursement(req.user, Number(req.params.id),
    validate(voidSchema, req.body)));
}));










/** POST /api/disbursements/:id/confirm-receipt — student (M5.12) */
router.post('/disbursements/:id/confirm-receipt', authJwt, requireRole('student'),
  handle(async (req, res) => {
    res.json(await service.confirmReceipt(req.user, Number(req.params.id)));
  }));










// ============================================================================
// STUDENT PAYMENTS AND THE LEDGER
// ============================================================================
/** GET /api/me/payments — student payment history (M5.12) */
router.get('/me/payments', authJwt, requireRole('student'), handle(async (req, res) => {
  res.json(await service.myPayments(req.user));
}));










/** GET /api/ledger — provider/admin view; /verify walks the chain (M5.10) */
router.get('/ledger', ...mgmt, handle(async (req, res) => {
  res.json(await service.ledger(req.user, validate(pageSchema, req.query)));
}));










// GET /api/ledger/verify. The work is done in service.verify().
router.get('/ledger/verify', ...mgmt, handle(async (req, res) => {
  res.json(await service.verify(req.user));
}));










// CODE SEGMENT 67 - a public page: leave out authJwt and return only data that anyone may see.
/** GET /api/ledger/public — anonymised, no auth (trust & transparency band) */
router.get('/ledger/public', handle(async (req, res) => {
  res.json(await service.publicLedger(validate(pageSchema, req.query)));
}));










/** GET /api/ledger/public/verify — cached public integrity verdict (no PII or internal IDs) */
router.get('/ledger/public/verify', publicVerifyLimiter, handle(async (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(await service.publicVerify());
}));










// ============================================================================
// AWARD LETTER AND PUBLIC VERIFICATION
// ============================================================================
/** POST /api/applications/:id/award-letter — issue (idempotent) (M5.11) */
router.post('/applications/:id/award-letter', ...mgmt, handle(async (req, res) => {
  const result = await service.issueAward(req.user, Number(req.params.id));
  res.status(result.created ? 201 : 200).json(result);
}));










// CODE SEGMENT 68 - a PDF download: set Content-Type and Content-Disposition, then send the buffer.
/** GET /api/applications/:id/award-letter[?format=pdf] — summary, or the PDF with its QR */
router.get('/applications/:id/award-letter', authJwt, handle(async (req, res) => {
  const result = await service.awardLetter(req.user, Number(req.params.id), req.query.format);



  if (result.pdf) {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    return res.send(result.pdf);
  }



  res.json(result);
}));










/** GET /api/verify/award/:code — public authenticity page (initials only) */
router.get('/verify/award/:code', handle(async (req, res) => {
  res.json(await service.verifyAward(String(req.params.code).slice(0, 64)));
}));



export default router;
