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

const router = Router();
router.use(authJwt, requireRole('provider', 'admin'));

function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };
}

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

const idParam = z.object({ id: z.coerce.number().int().positive() });

/** GET /api/analytics/options — programmes and districts for the filter bar */
router.get('/options', handle(async (req, res) => {
  res.json(await service.options(req.user));
}));

/** GET /api/analytics/dashboard?program_ids=&districts=&from=&to=&granularity= */
router.get('/dashboard', handle(async (req, res) => {
  const filters = validate(filtersSchema, req.query);
  res.json(await service.dashboard(req.user, filters));
}));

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

/** Saved report configurations (owner only) */
router.get('/reports', handle(async (req, res) => {
  res.json({ reports: await service.listReports(req.user) });
}));

router.post('/reports', handle(async (req, res) => {
  const body = validate(createReportSchema, req.body);
  res.status(201).json({ report: await service.createReport(req.user, body) });
}));

router.patch('/reports/:id', handle(async (req, res) => {
  const { id } = validate(idParam, req.params);
  const body = validate(updateReportSchema, req.body);
  res.json({ report: await service.updateReport(req.user, id, body) });
}));

router.delete('/reports/:id', handle(async (req, res) => {
  const { id } = validate(idParam, req.params);
  await service.deleteReport(req.user, id);
  res.status(204).end();
}));

export default router;
