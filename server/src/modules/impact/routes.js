import { Router } from 'express';
import { z } from 'zod';
import { authJwt, requireRole } from '../../middleware/auth.js';
import * as repo from './repository.js';

// All the URLs of this module are added to this router. server/src/index.js mounts it under /api.
const router = Router();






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
// FILTERS
// CODE SEGMENT 390 - a from / to date filter where "from" may not be after "to".
// ============================================================================
// LIVE-EDIT new map filter: add it here, pass it on in BOTH routes below (summary and districts/:district), use it in SCOPE
// or filterParams in repository.js, then add the control and the query key in ImpactMap.jsx.
// May be left out: program_id, provider_id, from, to, format.
export const summarySchema = z.object({
  program_id: z.coerce.number().int().positive().optional(),
  provider_id: z.coerce.number().int().positive().optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  format: z.enum(['json', 'csv']).default('json'),
}).refine((f) => !f.from || !f.to || Date.parse(f.from) <= Date.parse(f.to), {
  message: '"from" must be on or before "to"',
  path: ['from'],
});






// ============================================================================
// CSV
// ============================================================================
/** Quote every cell; neutralize leading spreadsheet formula triggers (=, +, -, @, tab, CR). */
export function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}




// The headings and the values must stay in the same order. The \uFEFF at the start makes Excel read Bangla correctly.
// First the header line, then one line per district.
export function buildImpactCsv(rows) {
  const lines = [
    'district,students_supported,funds_committed_bdt,funds_disbursed_bdt,funds_raised_bdt,unfunded_eligible,donations',
    ...rows.map((r) => [
      r.district, r.students_supported, r.funds_committed, r.funds_disbursed,
      r.funds_raised, r.unfunded_eligible, r.donations,
    ].map(csvCell).join(',')),
  ];

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}






// ============================================================================
// KEEP THE PUBLIC NUMBERS FOR A FEW MINUTES
// ============================================================================
const PUBLIC_CACHE_TTL_MS = Math.max(0, Number(process.env.IMPACT_PUBLIC_CACHE_MS || 5 * 60 * 1000));
let publicCache = null; // { data, expiresAt }
let publicInFlight = null;




/**
 * In-memory TTL cache + in-flight request coalescing for GET /api/impact/public.
 * Keeps landing page visits and interactive district browsing at <= 1 DB hit per
 * TTL window regardless of concurrent visitors.
 */
export async function loadPublicImpact({
  loader = async () => {
    const [summary, open_programs] = await Promise.all([
      repo.publicSummary(),
      repo.publicOpenPrograms(),
    ]);
    return { summary, open_programs };
  },
  ttlMs = PUBLIC_CACHE_TTL_MS,
  now = () => Date.now(),
} = {}) {
  const ts = now();

  // Still fresh: use the saved answer and leave the database alone.
  if (ttlMs > 0 && publicCache && ts < publicCache.expiresAt) {
    return publicCache.data;
  }

  // Someone else is already loading it: wait for that answer.
  if (publicInFlight) return publicInFlight;

  publicInFlight = Promise.resolve()
    .then(loader)
    .then((data) => {
      if (ttlMs > 0) publicCache = { data, expiresAt: now() + ttlMs };
      return data;
    })
    .finally(() => {
      publicInFlight = null;
    });

  return publicInFlight;
}




export function clearPublicImpactCache() {
  publicCache = null;
  publicInFlight = null;
}






// ============================================================================
// PUBLIC NUMBERS FOR THE LANDING PAGE
// ============================================================================
/** GET /api/impact/public — landing headline numbers + public open programmes, cached (FR-IM-06) */
router.get('/impact/public', handle(async (_req, res) => {
  const payload = await loadPublicImpact();
  const maxAge = Math.floor(PUBLIC_CACHE_TTL_MS / 1000);
  if (maxAge > 0) {
    res.setHeader('Cache-Control', `public, max-age=${maxAge}, stale-while-revalidate=${maxAge * 2}`);
  }
  res.json(payload);
}));






// ============================================================================
// MAP DATA FOR PROVIDERS AND ADMINS
// ============================================================================
/** GET /api/impact/summary — per-district tile-map data + CSV (FR-IM-01/04) */
router.get(
  '/impact/summary',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const f = validate(summarySchema, req.query);

    // providers see their own slice unless they ask for a programme they own
    const providerId = req.user.role === 'provider' ? req.user.id : f.provider_id ?? null;

    const rows = await repo.byDistrict({
      program_id: f.program_id ?? null,
      provider_id: providerId,
      from: f.from ?? null,
      to: f.to ?? null,
    });

    if (f.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="impact-by-district.csv"');
      res.setHeader('Cache-Control', 'no-store');
      return res.send(buildImpactCsv(rows));
    }

    res.json({ by_district: rows });
  }),
);




/**
 * GET /api/impact/districts/:district — panel + upazila drill-down (FR-IM-03/04).
 * Takes the same filters as the map; providers only ever see their own programmes.
 */
router.get(
  '/impact/districts/:district',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const f = validate(summarySchema, req.query);
    const district = String(req.params.district).slice(0, 100);
    const providerId = req.user.role === 'provider' ? req.user.id : f.provider_id ?? null;

    res.json({
      district,
      ...(await repo.districtDetail(district, {
        program_id: f.program_id ?? null,
        provider_id: providerId,
        from: f.from ?? null,
        to: f.to ?? null,
      })),
    });
  }),
);






// ============================================================================
// FILTER LIST AND OVERVIEW
// ============================================================================
/** GET /api/impact/providers — provider filter for admins */
router.get(
  '/impact/providers',
  authJwt,
  requireRole('admin'),
  handle(async (_req, res) => {
    res.json({ providers: await repo.providers() });
  }),
);




/** GET /api/analytics/overview — funnel, weekly donations, programme progress (M6.8) */
router.get(
  '/analytics/overview',
  authJwt,
  requireRole('provider', 'admin'),
  handle(async (req, res) => {
    const providerId = req.user.role === 'provider' ? req.user.id : null;
    res.json(await repo.overview(providerId));
  }),
);




export default router;
