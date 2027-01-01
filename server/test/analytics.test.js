/**
 * OWNER: Naved Abrar Nibir (22201025) — FR-M3-04 Analytics Dashboard & Report Export
 * PURPOSE: Pure logic of the analytics module: filter parsing, date range and
 *          bucket choice, KPI maths, CSV safety and the PDF builder.
 *          No DB or network needed (the pg pool is created lazily and never used).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createReportSchema,
  filtersSchema,
  updateReportSchema,
} from '../src/modules/analytics/schemas.js';
import {
  buildCsv,
  buildPdf,
  computeKpis,
  csvCell,
  resolveRange,
} from '../src/modules/analytics/service.js';




// ============================================================================
// TESTS FOR FILTERS, DATE RANGES, TOTALS AND EXPORT OF THE ANALYTICS PAGE
// CODE SEGMENT 434 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('filters: comma lists become typed arrays, blanks become empty', () => {
  const f = filtersSchema.parse({ program_ids: '3, 7,3', districts: 'Dhaka,Kurigram,Dhaka' });
  assert.deepEqual(f.program_ids, [3, 7, 3]);
  assert.deepEqual(f.districts, ['Dhaka', 'Kurigram']);
  assert.equal(f.granularity, 'auto');

  const empty = filtersSchema.parse({ program_ids: '', districts: undefined });

  // Check the result.
  assert.deepEqual(empty.program_ids, []);
  assert.deepEqual(empty.districts, []);
});




test('filters: rejects bad ids, impossible dates and reversed ranges', () => {
  assert.equal(filtersSchema.safeParse({ program_ids: 'abc' }).success, false);
  assert.equal(filtersSchema.safeParse({ program_ids: '-2' }).success, false);
  assert.equal(filtersSchema.safeParse({ from: '2026-02-30' }).success, false);
  assert.equal(filtersSchema.safeParse({ from: '12/01/2026' }).success, false);
  assert.equal(filtersSchema.safeParse({ from: '2026-12-10', to: '2026-12-01' }).success, false);
  assert.equal(filtersSchema.safeParse({ granularity: 'day' }).success, false);
});




test('range: defaults to the last ~6 months, monthly buckets', () => {
  const r = resolveRange({ granularity: 'auto' }, '2026-12-12');
  assert.equal(r.to, '2026-12-12');
  assert.equal(r.from, '2026-06-13');
  assert.equal(r.granularity, 'month');
});




test('range: short ranges use weekly buckets, explicit choice wins', () => {
  assert.equal(resolveRange({ from: '2026-11-01', to: '2026-12-12', granularity: 'auto' }).granularity, 'week');
  assert.equal(resolveRange({ from: '2026-11-01', to: '2026-12-12', granularity: 'month' }).granularity, 'month');
  assert.equal(resolveRange({ from: '2026-01-01', to: '2026-12-31', granularity: 'week' }).granularity, 'week');
});




test('range: more than 3 years is refused', () => {
  assert.throws(
    () => resolveRange({ from: '2020-01-01', to: '2026-12-12', granularity: 'auto' }),
    (e) => e.status === 400 && e.code === 'VALIDATION_ERROR',
  );
});




test('kpis: approval rate uses decisions only; utilisation uses payouts to date', () => {
  const k = computeKpis([
    { applications: 10, approved: 3, rejected: 1, disbursed: 500, disbursed_to_date: 1000, total_fund: 10000, fund_raised: 4000 },
    { applications: 5, approved: 0, rejected: 0, disbursed: 0, disbursed_to_date: 0, total_fund: 0, fund_raised: 0 },
  ]);

  assert.equal(k.programs, 2);
  assert.equal(k.applications, 15);
  assert.equal(k.approval_rate, 75);
  assert.equal(k.utilization, 10);
  assert.equal(k.disbursed, 500);

  const none = computeKpis([]);

  // Check the result.
  assert.equal(none.approval_rate, null);
  assert.equal(none.utilization, null);
});




test('csv: quotes cells and neutralises spreadsheet formulas', () => {
  assert.equal(csvCell('a "b"'), '"a ""b"""');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('@SUM(A1)'), '"\'@SUM(A1)"');
  assert.equal(csvCell(-12.5), '"-12.5"');
  assert.equal(csvCell(null), '""');
});




const sample = {
  generated_at: '2026-12-12T10:00:00.000Z',
  filters: { program_ids: [], districts: ['Kurigram'], from: '2026-11-01', to: '2026-12-12', granularity: 'week' },
  kpis: computeKpis([{ applications: 4, approved: 2, rejected: 1, disbursed: 3000, disbursed_to_date: 3000, total_fund: 9000, fund_raised: 6000 }]),
  series: [
    { period: '2026-10-26', applications: 1, approved: 0, rejected: 0, disbursed: 0, payouts: 0 },
    { period: '2026-11-02', applications: 3, approved: 2, rejected: 1, disbursed: 3000, payouts: 1 },
  ],
  by_program: [{
    id: 1, title: 'A very long programme title that will certainly not fit in a single PDF table cell', provider_name: 'NGO',
    status: 'open', district: 'Kurigram', applications: 4, approved: 2, rejected: 1, approval_rate: 66.7,
    total_fund: 9000, fund_raised: 6000, disbursed: 3000, disbursed_to_date: 3000, utilization: 33.3,
  }],
  by_region: [{ district: 'Kurigram', applications: 4, approved: 2, rejected: 1, approval_rate: 66.7, disbursed: 3000 }],
};




test('csv: one file with summary, trend, programme and region sections', () => {
  const csv = buildCsv(sample, { programLabel: 'All programmes' });
  assert.ok(csv.startsWith('﻿'), 'starts with a UTF-8 BOM for Excel');
  for (const section of ['"Summary"', '"Trend (weekly, week starting)"', '"By programme"', '"By region (student district)"']) {
    assert.ok(csv.includes(section), `has ${section}`);
  }
  assert.ok(csv.includes('"approval_rate_pct","66.7"'));
  assert.ok(csv.includes('"2026-11-02","3","2","1","3000","1"'));
  assert.ok(csv.includes('"Regions","Kurigram"'));
});




test('pdf: renders a valid document', async () => {
  const pdf = await buildPdf(sample, { title: 'Test', programLabel: 'All programmes', generatedLabel: 'now' });
  assert.ok(Buffer.isBuffer(pdf));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 1500);
});




test('saved reports: name and filters are validated', () => {
  assert.equal(createReportSchema.safeParse({ name: '  ', filters: {} }).success, false);
  assert.equal(createReportSchema.safeParse({ name: 'x'.repeat(81), filters: {} }).success, false);

  // Run the real code: createReportSchema.parse().
  const ok = createReportSchema.parse({ name: ' Q4 Kurigram ', filters: { program_ids: ['4'], preset: '3m' } });
  assert.equal(ok.name, 'Q4 Kurigram');
  assert.deepEqual(ok.filters.program_ids, [4]);
  assert.equal(ok.filters.granularity, 'auto');
  assert.equal(updateReportSchema.safeParse({}).success, false);
  assert.equal(updateReportSchema.safeParse({ name: 'Renamed' }).success, true);
});
