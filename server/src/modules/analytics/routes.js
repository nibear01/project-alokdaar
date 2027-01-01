// OWNER: Naved Abrar Nibir (22201025) — FR-M3-04 Analytics Dashboard & Report Export
//
// Mounted at /api/analytics. Providers see only their own programmes; admins
// see everything. Saved report configurations belong to the user who made them.
// (GET /api/analytics/overview is Hemel's older summary in modules/impact.)
import { Router } from 'express';
import { z } from 'zod';
import { authJwt, requireRole } from '../../middleware/auth.js';
import * as service from './service.js';
import {
  createReportSchema,
  exportSchema,
  filtersSchema,
  updateReportSchema,
} from './schemas.js';






// ============================================================================
// HELPERS
// ============================================================================
// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();
// Every route in this file needs a login as provider or admin.
router.use(authJwt, requireRole('provider', 'admin'));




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




// Must be sent: id.
const idParam = z.object({ id: z.coerce.number().int().positive() });






// ============================================================================
// DASHBOARD AND EXPORT
// ============================================================================
/** GET /api/analytics/options — programmes and districts for the filter bar */
router.get('/options', handle(async (req, res) => {
  res.json(await service.options(req.user));
}));




/** GET /api/analytics/dashboard?program_ids=&districts=&from=&to=&granularity= */
router.get('/dashboard', handle(async (req, res) => {
  const filters = validate(filtersSchema, req.query);
  res.json(await service.dashboard(req.user, filters));
}));




// CODE SEGMENT 360 - download the same data as CSV or PDF.
/** GET /api/analytics/export?format=csv|pdf&…same filters */
router.get('/export', handle(async (req, res) => {
  const { format } = validate(exportSchema, { format: req.query.format });
  const filters = validate(filtersSchema, req.query);
  const report = await service.dashboard(req.user, filters);
  const meta = await service.exportMeta(req.user, report);
  const name = `alokdaar-analytics-${report.filters.from}-to-${report.filters.to}`;
  res.setHeader('Cache-Control', 'no-store');

  if (format === 'pdf') {
    const pdf = await service.buildPdf(report, meta);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${name}.pdf"`);
    return res.send(pdf);
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}.csv"`);
  return res.send(service.buildCsv(report, meta));
}));






// ============================================================================
// SAVED REPORTS
// ============================================================================
/** Saved report configurations (owner only) */
router.get('/reports', handle(async (req, res) => {
  res.json({ reports: await service.listReports(req.user) });
}));




// POST /api/analytics/reports. The work is done in service.createReport().
router.post('/reports', handle(async (req, res) => {
  const body = validate(createReportSchema, req.body);
  res.status(201).json({ report: await service.createReport(req.user, body) });
}));




// PATCH /api/analytics/reports/:id. The work is done in service.updateReport().
router.patch('/reports/:id', handle(async (req, res) => {
  const { id } = validate(idParam, req.params);
  const body = validate(updateReportSchema, req.body);
  res.json({ report: await service.updateReport(req.user, id, body) });
}));




// DELETE /api/analytics/reports/:id. The work is done in service.deleteReport().
router.delete('/reports/:id', handle(async (req, res) => {
  const { id } = validate(idParam, req.params);
  await service.deleteReport(req.user, id);
  res.status(204).end();
}));

export default router;
