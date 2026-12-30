// OWNER: Naved Abrar Nibir (22201025) — FR-M3-04 Analytics Dashboard & Report Export
import { z } from 'zod';






// ============================================================================
// HELPERS
// ============================================================================
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// LIVE-EDIT longest date range: change it here AND in client Analytics.jsx, plus the "3 years" text here, in service.js and the locales.
export const MAX_RANGE_DAYS = 3 * 366;
export const MAX_PROGRAMS = 50;
export const MAX_DISTRICTS = 64;




/** "1,2,3" | ["1","2"] | 4 → [1,2,3] ; blank → [] */
// A URL can send ids as "1,2,3" or as a list. This always gives back a list.
function toList(v) {
  if (v === undefined || v === null || v === '') return [];
  const parts = Array.isArray(v) ? v : String(v).split(',');
  return parts.map((s) => String(s).trim()).filter(Boolean);
}




// Catches dates like 2026-02-31, which look right but do not exist.
const isRealDate = (s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};




const dateStr = z.string().regex(DATE, 'Use YYYY-MM-DD').refine(isRealDate, 'Not a real date');






// ============================================================================
// FILTERS
// ============================================================================
// LIVE-EDIT new report filter: add it here and in storedFilters below (saved reports), then in service.js scopeFor and dashboard,
// in repository.js params() and the WHERE parts, and in Analytics.jsx (readFilters, toParams, toStored, fromStored, query, FilterBar).
// Every query in repository.js uses the same six $ parameters, so a seventh must be used in all of them.
/**
 * Report filters. Shared by the dashboard, the CSV/PDF export and saved
 * report configurations, so a saved report always regenerates the same way.
 */
// Must be sent: program_ids, districts. May be left out: from, to, granularity.
export const filtersSchema = z
  .object({
    program_ids: z.preprocess(
      (v) => toList(v).map(Number),
      z.array(z.number().int().positive()).max(MAX_PROGRAMS),
    ),
    districts: z.preprocess(
      (v) => [...new Set(toList(v).map((s) => s.slice(0, 100)))],
      z.array(z.string().min(1)).max(MAX_DISTRICTS),
    ),
    from: dateStr.optional(),
    to: dateStr.optional(),
    granularity: z.enum(['auto', 'week', 'month']).default('auto'),
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to, {
    message: '"from" must be on or before "to"',
    path: ['from'],
  });




// May be left out: format.
export const exportSchema = z.object({ format: z.enum(['csv', 'pdf']).default('csv') });






// ============================================================================
// SAVED REPORTS
// ============================================================================
const reportName = z.string().trim().min(1, 'Name is required').max(80);




const daysBetween = (a, b) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);




const withinMaxRange = (f) => !f.from || !f.to || f.from > f.to || daysBetween(f.from, f.to) + 1 <= MAX_RANGE_DAYS;




/** Stored filters: same rules, but dates stay optional (a preset like "last 6 months" stays relative). */
// May be left out: program_ids, districts, from, to, preset, granularity.
const storedFilters = z.object({
  program_ids: z.array(z.coerce.number().int().positive()).max(MAX_PROGRAMS).default([]),
  districts: z.array(z.string().trim().min(1).max(100)).max(MAX_DISTRICTS).default([]),
  from: dateStr.optional(),
  to: dateStr.optional(),
  preset: z.enum(['30d', '3m', '6m', '12m', 'custom']).optional(),
  granularity: z.enum(['auto', 'week', 'month']).default('auto'),
}).refine((f) => !f.from || !f.to || f.from <= f.to, {
  message: '"from" must be on or before "to"',
  path: ['from'],
}).refine(withinMaxRange, {
  message: 'Date range can be at most 3 years',
  path: ['from'],
});




// Must be sent: name, filters.
export const createReportSchema = z.object({ name: reportName, filters: storedFilters });
// May be left out: name, filters.
export const updateReportSchema = z
  .object({ name: reportName.optional(), filters: storedFilters.optional() })
  .refine((v) => v.name !== undefined || v.filters !== undefined, 'Nothing to update');
