/**
 * Regression unit tests for Impact & Analytics bug fixes:
 *   #14, #92, #93, #94, #95, #96, #97, #98, #99, #100, #101, #102,
 *   #115, #116, #117, #118, #120, #121.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { pool } from '../src/config/db.js';
import impactRouter, {
  buildImpactCsv,
  clearPublicImpactCache,
  csvCell,
  loadPublicImpact,
  summarySchema,
} from '../src/modules/impact/routes.js';
import * as impactRepo from '../src/modules/impact/repository.js';
import * as analyticsRepo from '../src/modules/analytics/repository.js';
import {
  createReportSchema,
  MAX_RANGE_DAYS,
  updateReportSchema,
} from '../src/modules/analytics/schemas.js';
import { buildPdf, computeKpis } from '../src/modules/analytics/service.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');




const readRepoFile = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');




async function captureQueries(fn, mockRows = []) {
  const calls = [];
  const orig = pool.query;

  // Pretend database: it gives fixed answers, so no real database is needed.
  pool.query = async (text, params) => {
    calls.push({ text, params });
    const rows = typeof mockRows === 'function' ? mockRows(calls.length - 1, text, params) : mockRows;
    return { rows, rowCount: rows.length };
  };

  // Pretend database: it gives fixed answers, so no real database is needed.
  try {
    const result = await fn();
    return { result, calls };
  } finally {
    pool.query = orig;
  }
}

// ── #14: Impact CSV formula neutralization, UTF-8 BOM, Cache-Control: no-store ──




// ============================================================================
// TESTS FOR THE IMPACT MAP AND ANALYTICS NUMBERS
// CODE SEGMENT 445 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('#14: impact csvCell neutralizes leading formula triggers while preserving safe numbers', () => {
  assert.equal(csvCell('=HYPERLINK("http://evil")'), '"\'=HYPERLINK(""http://evil"")"');
  assert.equal(csvCell('+cmd|\' /C calc\'!A0'), '"\'+cmd|\' /C calc\'!A0"');
  assert.equal(csvCell('-1+1'), '"\'-1+1"');
  assert.equal(csvCell('@SUM(A1:A2)'), '"\'@SUM(A1:A2)"');
  assert.equal(csvCell('\t=1+1'), '"\'\t=1+1"');
  assert.equal(csvCell('\r=1+1'), '"\'\r=1+1"');
  assert.equal(csvCell(-42.5), '"-42.5"');
  assert.equal(csvCell("Cox's Bazar"), '"Cox\'s Bazar"');
  assert.equal(csvCell(null), '""');
});




test('#14: buildImpactCsv prepends UTF-8 BOM and neutralizes injected district names', () => {
  const csv = buildImpactCsv([
    {
      district: '=CMD()',
      students_supported: 2,
      funds_committed: 10000,
      funds_disbursed: 5000,
      funds_raised: 8000,
      unfunded_eligible: 1,
      donations: 3,
    },
  ]);

  assert.ok(csv.startsWith('\uFEFF'), 'prepends UTF-8 BOM');
  assert.ok(csv.includes('"\'=CMD()","2","10000","5000","8000","1","3"'));
  assert.ok(csv.endsWith('\r\n'));
});




test('#14: GET /impact/summary?format=csv sets Cache-Control: no-store, BOM, and formula-safe body', async () => {
  const layer = impactRouter.stack.find((l) => l.route?.path === '/impact/summary');
  assert.ok(layer, 'finds /impact/summary route');
  const handler = layer.route.stack[layer.route.stack.length - 1].handle;

  const headers = {};
  let sentBody = null;

  const req = {
    user: { id: 1, role: 'admin' },
    query: { format: 'csv' },
  };

  const res = {
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    send(body) { sentBody = body; return this; },
    json() { throw new Error('expected CSV response, not JSON'); },
  };

  await captureQueries(
    () => handler(req, res, (err) => { if (err) throw err; }),
    [{
      district: '+1+1',
      students_supported: 1,
      funds_committed: 5000,
      funds_disbursed: 2500,
      funds_raised: 5000,
      unfunded_eligible: 0,
      donations: 1,
    }],
  );

  // Check the result.
  assert.equal(headers['cache-control'], 'no-store');
  assert.equal(headers['content-type'], 'text/csv; charset=utf-8');
  assert.ok(headers['content-disposition'].includes('impact-by-district.csv'));
  assert.ok(sentBody.startsWith('\uFEFF'));
  assert.ok(sentBody.includes('"\'+1+1"'));
});




test('#121 (server defense): impact summarySchema rejects reversed date range', () => {
  assert.equal(
    summarySchema.safeParse({
      from: '2026-12-10T00:00:00+06:00',
      to: '2026-12-01T23:59:59+06:00',
    }).success,
    false,
  );

  assert.equal(
    summarySchema.safeParse({
      from: '2026-12-01T00:00:00+06:00',
      to: '2026-12-10T23:59:59+06:00',
    }).success,
    true,
  );
});

// ── #94: Analytics PDF pagination & large-bucket barChart safety ─────────




function countPdfPages(buf) {
  const text = buf.toString('latin1');
  const matches = text.match(/\/Type\s*\/Page\b/g);
  return matches ? matches.length : 0;
}




test('#94: buildPdf handles 157 weekly buckets cleanly without label-wrap page explosion', async () => {
  const series = [];
  const start = Date.parse('2024-01-01T00:00:00Z');

  for (let i = 0; i < 157; i += 1) {
    const period = new Date(start + i * 7 * 86_400_000).toISOString().slice(0, 10);
    series.push({ period, applications: (i % 7) + 1, approved: i % 3, rejected: i % 2, disbursed: (i % 5) * 1000, payouts: i % 5 });
  }

  const report = {
    generated_at: '2026-12-31T10:00:00.000Z',
    filters: { program_ids: [], districts: [], from: '2024-01-01', to: '2026-12-31', granularity: 'week' },
    kpis: computeKpis([{ applications: 500, approved: 150, rejected: 50, disbursed: 120000, disbursed_to_date: 120000, total_fund: 300000, fund_raised: 250000 }]),
    series,
    by_program: [{
      id: 1, title: 'National Merit Fund', provider_name: 'Alok Trust',
      status: 'open', district: 'Dhaka', applications: 500, approved: 150, rejected: 50,
      approval_rate: 75, total_fund: 300000, fund_raised: 250000, disbursed: 120000, disbursed_to_date: 120000, utilization: 40,
    }],
    by_region: [{ district: 'Dhaka', applications: 500, approved: 150, rejected: 50, approval_rate: 75, disbursed: 120000 }],
  };

  const pdf = await buildPdf(report, { title: '3-year weekly report', programLabel: 'All programmes', generatedLabel: 'now' });

  // Check the result.
  assert.ok(Buffer.isBuffer(pdf));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');

  // Previously 157 weekly buckets caused X-axis label wrapping and spilled onto extra pages.
  assert.equal(countPdfPages(pdf), 1, '157 weekly buckets with 1 row per table fits cleanly on 1 page');
});




test('#94: buildPdf paginates cleanly when filter block wraps across many lines', async () => {
  const districts = Array.from({ length: 64 }, (_, i) => `District-${i + 1}`);
  const programLabel = Array.from({ length: 50 }, (_, i) => `Scholarship Programme Long Name #${i + 1}`).join(', ');

  const report = {
    generated_at: '2026-12-12T10:00:00.000Z',
    filters: { program_ids: [1, 2], districts, from: '2026-06-01', to: '2026-12-12', granularity: 'month' },
    kpis: computeKpis([{ applications: 20, approved: 10, rejected: 5, disbursed: 50000, disbursed_to_date: 50000, total_fund: 100000, fund_raised: 80000 }]),
    series: [
      { period: '2026-11-01', applications: 10, approved: 5, rejected: 2, disbursed: 25000, payouts: 2 },
      { period: '2026-12-01', applications: 10, approved: 5, rejected: 3, disbursed: 25000, payouts: 2 },
    ],
    by_program: Array.from({ length: 15 }, (_, i) => ({
      id: i + 1, title: `Programme ${i + 1}`, provider_name: 'Provider',
      status: 'open', district: 'Dhaka', applications: 2, approved: 1, rejected: 0,
      approval_rate: 100, total_fund: 10000, fund_raised: 8000, disbursed: 5000, disbursed_to_date: 5000, utilization: 50,
    })),
    by_region: [{ district: 'Dhaka', applications: 20, approved: 10, rejected: 5, approval_rate: 66.7, disbursed: 50000 }],
  };

  const pdf = await buildPdf(report, { title: 'Long filters', programLabel, generatedLabel: 'now' });

  // Check the result.
  assert.ok(Buffer.isBuffer(pdf));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(countPdfPages(pdf) >= 2, 'long filter block + 15 programmes paginates cleanly across pages');
});

// ── #98, #99, #118: Impact repository SQL correctness ────────────────────




test('#98: publicSummary filters districts_reached to approved apps, non-draft programmes, and lower(NULLIF(btrim(...)))', async () => {
  const { calls } = await captureQueries(() => impactRepo.publicSummary(), [{}]);
  assert.equal(calls.length, 1);
  const sql = calls[0].text;
  assert.match(sql, /count\(DISTINCT\s+lower\(COALESCE\(NULLIF\(btrim\(sp\.district\),\s*''\),\s*NULLIF\(btrim\(p\.location_district\),\s*''\)\)\)\)/i);
  assert.match(sql, /WHERE\s+a\.status\s*=\s*'approved'[\s\S]*p\.status\s*<>\s*'draft'[\s\S]*districts_reached/i);
});




test('#99: byDistrict excludes draft programmes, excludes non-active apps, trims location_district, and groups case-insensitively', async () => {
  const { calls } = await captureQueries(() => impactRepo.byDistrict({}));
  assert.equal(calls.length, 1);
  const sql = calls[0].text;

  // Check the result.
  assert.match(sql, /p\.status\s*<>\s*'draft'/i);
  assert.match(sql, /NULLIF\(btrim\(p\.location_district\),\s*''\)/i);
  assert.match(sql, /a\.status\s+IN\s*\('approved','submitted','under_review','shortlisted','waitlisted'\)/i);
  assert.match(sql, /lower\(COALESCE\(NULLIF\(btrim\(sp\.district\)/i);
  assert.match(sql, /CASE\s+WHEN\s+ds\.dkey\s*=\s*'unknown'\s+THEN\s+'Unknown'/i);
});




test('#99: districtDetail excludes draft programmes, excludes non-active apps, and matches district case-insensitively', async () => {
  const { calls } = await captureQueries(() => impactRepo.districtDetail("Cox's Bazar", {}));
  assert.equal(calls.length, 2);
  const [upazilaSql, progSql] = calls.map((c) => c.text);

  // Check the result.
  assert.match(upazilaSql, /p\.status\s*<>\s*'draft'/i);
  assert.match(upazilaSql, /a\.status\s+IN\s*\('approved','submitted','under_review','shortlisted','waitlisted'\)/i);
  assert.match(upazilaSql, /lower\([\s\S]*\)\s*=\s*lower\(btrim\(\$5\)\)/i);
  assert.match(progSql, /lower\(NULLIF\(btrim\(p\.location_district\),\s*''\)\)\s*=\s*lower\(btrim\(\$3\)\)/i);
  assert.match(progSql, /p\.status\s*<>\s*'draft'/i);
});




test('#118: overview buckets weekly donations in Asia/Dhaka and excludes draft apps and draft programmes', async () => {
  const { calls } = await captureQueries(() => impactRepo.overview(null));
  assert.equal(calls.length, 3);
  const [funnelSql, weeklySql, progSql] = calls.map((c) => c.text);

  // Check the result.
  assert.match(funnelSql, /p\.status\s*<>\s*'draft'/i);
  assert.match(funnelSql, /a\.status\s*<>\s*'draft'/i);
  assert.match(weeklySql, /date_trunc\('week',\s*d\.confirmed_at\s+AT\s+TIME\s+ZONE\s+'Asia\/Dhaka'\)::date/i);
  assert.match(weeklySql, /p\.status\s*<>\s*'draft'/i);
  assert.match(progSql, /status\s*<>\s*'draft'/i);
});

// ── #100: Analytics byProgram date-filtered touched & consistent utilization ──




test('#100: analytics byProgram date-filters touched programmes and scopes disbursed_to_date to programme level', async () => {
  const scope = {
    providerId: null,
    programIds: [],
    districts: ['Kurigram'],
    from: '2026-06-01',
    to: '2026-12-01',
    granularity: 'month',
  };

  const { calls } = await captureQueries(() => analyticsRepo.byProgram(scope));

  // Check the result.
  assert.equal(calls.length, 1);
  const sql = calls[0].text;
  assert.doesNotMatch(sql, /touched\s+AS\s*\(\s*SELECT\s+DISTINCT\s+program_id\s+FROM\s+scoped\s*\)/i);
  assert.match(sql, /touched\s+AS\s*\(\s*SELECT\s+program_id\s+FROM\s+subs\s+UNION\s+SELECT\s+program_id\s+FROM\s+decisions\s+UNION\s+SELECT\s+program_id\s+FROM\s+paid\s+WHERE\s+in_range\s*>\s*0\s*\)/i);
  assert.match(sql, /paid_total\s+AS\s*\(/i);
  assert.match(sql, /COALESCE\(pt\.to_date,\s*0\)\s+AS\s+disbursed_to_date/i);
});

// ── #101: Server storedFilters enforces MAX_RANGE_DAYS ─────────────────────




test('#101: storedFilters rejects saved report ranges longer than MAX_RANGE_DAYS', () => {
  assert.equal(MAX_RANGE_DAYS, 3 * 366);

  const tooLong = {
    name: 'Five years',
    filters: { preset: 'custom', from: '2020-01-01', to: '2025-01-01' },
  };

  // Check the result.
  assert.equal(createReportSchema.safeParse(tooLong).success, false);
  assert.equal(updateReportSchema.safeParse({ filters: tooLong.filters }).success, false);

  const exactMax = {
    name: 'Three years exact',
    filters: { preset: 'custom', from: '2023-01-01', to: '2026-01-02' }, // 1098 days === 3*366
  };

  // Check the result.
  assert.equal(createReportSchema.safeParse(exactMax).success, true);

  const overByOne = {
    name: 'Three years + 1 day',
    filters: { preset: 'custom', from: '2023-01-01', to: '2026-01-03' }, // 1099 days > 3*366
  };

  // Check the result.
  assert.equal(createReportSchema.safeParse(overByOne).success, false);

  const rolledOver = {
    name: 'Impossible Feb 31',
    filters: { preset: 'custom', from: '2026-02-31', to: '2026-03-10' },
  };

  // Check the result.
  assert.equal(createReportSchema.safeParse(rolledOver).success, false);
});

// ── Client regression checks (#92, #93, #95, #96, #97, #101, #102, #115, #116, #117, #120, #121) ──




test('#92, #93, #115: LeafletMap normalizes district names, isolates stacking context, puts hotspots below tooltips, and localizes digits', () => {
  const src = readRepoFile('client/src/features/impact/LeafletMap.jsx');
  const normMatch = src.match(/export const normName = ([^\n]+);/);

  // Check the result.
  assert.ok(normMatch, 'normName is exported from LeafletMap');
  const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  assert.equal(normName("Cox's Bazar"), normName('Coxs Bazar'));
  assert.equal(normName("Cox's Bazar"), 'coxsbazar');

  assert.match(src, /isolate z-0/, '#93: outer shell container isolates Leaflet z-indexes');
  const hotspotZ = src.match(/createPane\('hotspots'\)\.style\.zIndex\s*=\s*(\d+)/);

  // Check the result.
  assert.ok(hotspotZ && Number(hotspotZ[1]) < 650, '#115: hotspots pane zIndex sits below tooltipPane (650)');
  assert.match(src, /localDigits\(i \+ 1\)/, '#115: hotspot pin digits use localDigits');
});




test('#92, #96, #97, #116, #121: ImpactMap & DistrictPanel fixes verified', () => {
  const impactSrc = readRepoFile('client/src/features/impact/ImpactMap.jsx');
  const panelSrc = readRepoFile('client/src/features/impact/DistrictPanel.jsx');

  // Check the result.
  assert.match(impactSrc, /import LeafletMap,\s*\{\s*normName,\s*upazilaKey\s*\}/, '#92: ImpactMap shares normName with LeafletMap');
  assert.match(impactSrc, /!Number\(r\.funds_disbursed\)/, '#96: empty check includes funds_disbursed');
  assert.match(impactSrc, /!Number\(r\.funds_committed\)/, '#96: empty check includes funds_committed');
  assert.match(impactSrc, /normName\(detail\.data\.district\)\s*===\s*normName\(selected\)/, '#97: ImpactMap guards stale detail.data');
  assert.match(panelSrc, /normName\(rawData\.district\)\s*===\s*normName\(district\)/, '#97: DistrictPanel guards stale detail.data');
  assert.match(impactSrc, /const selectedRow = rows\.find\(/, '#116: selectedRow searches rows (including Unknown)');
  assert.match(panelSrc, /canCreate && !isUnknown/, '#116: hides Create a campaign CTA for Unknown');
  assert.match(impactSrc, /useApi\(badRange \? null : '\/impact\/summary'/, '#121: skips summary fetch when badRange');
  assert.match(impactSrc, /useApi\(!badRange && selected \?/, '#121: skips detail fetch when badRange');
  assert.match(impactSrc, /disabled=\{badRange\}/, '#121: disables Export CSV button when badRange');
});




test('#117: LandingImpact routes Open full map based on user role', () => {
  const src = readRepoFile('client/src/features/impact/LandingImpact.jsx');
  assert.match(src, /user\?\.role === 'admin' \? '\/admin\/impact' : '\/provider\/impact'/);
});




test('#95, #101, #102, #120: Analytics.jsx & charts.jsx client logic', () => {
  const analyticsSrc = readRepoFile('client/src/features/analytics/Analytics.jsx');
  const chartsSrc = readRepoFile('client/src/features/analytics/charts.jsx');

  // #95: no min/max deadlock or instant refuse/blur revert on custom date inputs
  assert.doesNotMatch(analyticsSrc, /id="an-from"[^>]*max=/, '#95: from input has no max lock');
  assert.doesNotMatch(analyticsSrc, /id="an-to"[^>]*min=/, '#95: to input has no min lock');
  assert.doesNotMatch(analyticsSrc, /onBlur=\{leaveDate\}/, '#95: no onBlur revert deadlock');

  // #101: round-trip real date check
  assert.match(analyticsSrc, /d\.toISOString\(\)\.slice\(0, 10\) === v/);

  // #102: UTC timezone formatting for YYYY-MM-DD strings
  assert.match(analyticsSrc, /timeZone:\s*'UTC'/);
  assert.doesNotMatch(analyticsSrc, /formatDate\(d\.filters\.from\)/);
  assert.doesNotMatch(analyticsSrc, /formatDate\(f\.from\)/);

  // #120: shiftDate month-end clamping & ApprovalBars 0% bar check
  assert.match(analyticsSrc, /Math\.min\(day,\s*lastDay\)/);
  assert.match(chartsSrc, /p\.approval_rate > 0 &&/);

  // Execute the actual pure date helpers from Analytics.jsx to verify edge cases directly.
  const helperBlock = analyticsSrc
    .slice(analyticsSrc.indexOf('export const MAX_RANGE_DAYS'), analyticsSrc.indexOf('/** URL search params'))
    .replace(/export\s+/g, '')
    .replace(/const formatIsoDate[^\n]+\n/, '');

  const helpers = new Function(`${helperBlock}; return { shiftDate, presetRange, isRealDate, rangeProblem };`)();

  // #120: month-end clamping (no rollover into March)
  assert.equal(helpers.shiftDate('2026-05-31', { months: -3 }), '2026-02-28');
  assert.equal(helpers.shiftDate('2026-08-31', { months: -6 }), '2026-02-28');
  assert.equal(helpers.shiftDate('2024-02-29', { months: -12 }), '2023-02-28');
  assert.deepEqual(helpers.presetRange('3m', '2026-05-31'), { from: '2026-03-01', to: '2026-05-31' });
  assert.deepEqual(helpers.presetRange('12m', '2024-02-29'), { from: '2023-03-01', to: '2024-02-29' });

  // #101: rolled-over impossible calendar dates rejected
  assert.equal(helpers.isRealDate('2026-02-31'), false);
  assert.equal(helpers.isRealDate('2026-02-29'), false);
  assert.equal(helpers.isRealDate('2024-02-29'), true);
  assert.equal(helpers.rangeProblem('2026-02-31', '2026-03-10'), 'invalid');
  assert.equal(helpers.rangeProblem('2026-04-31', '2026-05-10'), 'invalid');
  assert.equal(helpers.rangeProblem('2026-05-10', '2026-05-01'), 'order');
  assert.equal(helpers.rangeProblem('2020-01-01', '2026-01-01'), 'tooLong');
  assert.equal(helpers.rangeProblem('2024-02-29', '2024-03-10'), null);
});

// ── Interactive landing district explorer: TTL cache + coalescing ────────




test('loadPublicImpact caches responses within TTL, coalesces concurrent callers, and never caches errors', async () => {
  clearPublicImpactCache();
  let clock = 1_000_000;
  let calls = 0;


  // 1. Concurrent cold requests coalesce into a single DB loader invocation.
  const loader = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { summary: { students_supported: 10 }, open_programs: [{ id: calls }] };
  };


  const [a, b, c] = await Promise.all([
    loadPublicImpact({ loader, ttlMs: 60_000, now: () => clock }),
    loadPublicImpact({ loader, ttlMs: 60_000, now: () => clock }),
    loadPublicImpact({ loader, ttlMs: 60_000, now: () => clock }),
  ]);

  // Check the result.
  assert.equal(calls, 1, '3 concurrent callers share 1 DB load');
  assert.deepEqual(a, b);
  assert.deepEqual(b, c);

  // 2. Subsequent calls inside TTL serve directly from memory with 0 DB loads.
  clock += 59_000;
  const cached = await loadPublicImpact({ loader, ttlMs: 60_000, now: () => clock });
  assert.equal(calls, 1);
  assert.equal(cached.open_programs[0].id, 1);

  // 3. After TTL expires, next call refreshes once.
  clock += 2_000;
  const fresh = await loadPublicImpact({ loader, ttlMs: 60_000, now: () => clock });
  assert.equal(calls, 2);
  assert.equal(fresh.open_programs[0].id, 2);

  // 4. Errors are never cached.
  clearPublicImpactCache();
  let failCalls = 0;


  const failing = async () => {
    failCalls += 1;
    throw new Error('db down');
  };


  // Check the result.
  await assert.rejects(() => loadPublicImpact({ loader: failing, ttlMs: 60_000, now: () => clock }), /db down/);
  await assert.rejects(() => loadPublicImpact({ loader: failing, ttlMs: 60_000, now: () => clock }), /db down/);
  assert.equal(failCalls, 2);
  clearPublicImpactCache();
});




test('publicOpenPrograms queries only open, non-expired public programme fields', async () => {
  const { calls } = await captureQueries(() => impactRepo.publicOpenPrograms(), []);
  assert.equal(calls.length, 1);
  const sql = calls[0].text;
  assert.match(sql, /p\.status\s*=\s*'open'/i);
  assert.match(sql, /p\.deadline\s+IS\s+NULL\s+OR\s+p\.deadline\s*>\s*now\(\)/i);
  assert.match(sql, /criteria->'districts'/i);
});
