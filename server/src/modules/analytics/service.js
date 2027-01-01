// OWNER: Naved Abrar Nibir (22201025) — FR-M3-04 Analytics Dashboard & Report Export
import PDFDocument from 'pdfkit';
import { addDays, zonedDate } from '../../lib/time.js';
import * as repo from './repository.js';
import { MAX_RANGE_DAYS } from './schemas.js';






// ============================================================================
// HELPERS
// ============================================================================
// Builds an error with an HTTP status and a short code. The service throws it, the error handler
// turns it into the JSON reply, and the client can translate the code into a message.
function httpError(status, code, message, details) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  if (details) err.details = details;
  return err;
}




const daysBetween = (a, b) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);






// ============================================================================
// DATE RANGE
// ============================================================================
// LIVE-EDIT default period when no dates are sent: -182. Weekly or monthly bars: the 92-day limit below.
/**
 * Fill in the date range (default: the last 6 months, Dhaka time) and pick
 * weekly buckets for ranges up to ~3 months, monthly beyond that.
 */
export function resolveRange(f, today = zonedDate(Date.now())) {
  const to = f.to ?? today;
  const from = f.from ?? addDays(to, -182);

  // Checks. The function stops here with an error if one fails: VALIDATION_ERROR.
  if (from > to) throw httpError(400, 'VALIDATION_ERROR', 'The start date must be on or before the end date', { from: ['"from" must be on or before "to"'] });
  const days = daysBetween(from, to) + 1;
  if (days > MAX_RANGE_DAYS) {
    throw httpError(400, 'VALIDATION_ERROR', 'Date range can be at most 3 years', { from: ['Date range can be at most 3 years'] });
  }
  const granularity = f.granularity && f.granularity !== 'auto' ? f.granularity : days <= 92 ? 'week' : 'month';
  return { from, to, days, granularity };
}






// ============================================================================
// TOTALS AND PERCENTAGES
// ============================================================================
// Gives null instead of dividing by zero.
const rate = (num, den) => (den > 0 ? Math.round((num / den) * 1000) / 10 : null);




// CODE SEGMENT 361 - a new number card: add one line to the object that is returned here.
// approval rate = approved / (approved + rejected): undecided applications are left out. rate() returns null when there is nothing to divide by.
// LIVE-EDIT new KPI: 1. return the column in repository.js byProgram  2. sum it here  3. buildCsv, and tiles in buildPdf
// 4. a <StatCard> in Analytics.jsx  5. kpi.* in the analytics locales.
/**
 * Totals across the programme rows (each application belongs to one programme, so sums are exact).
 * Note: applications, approved, rejected and disbursed reflect the active region + date filters;
 * total_fund, fund_raised and disbursed_to_date are programme-level totals across matched programmes
 * so fund utilization (disbursed_to_date / total_fund) stays consistent under region filters.
 */
export function computeKpis(programs) {
  const sum = (k) => programs.reduce((acc, p) => acc + Number(p[k] || 0), 0);
  const approved = sum('approved');
  const rejected = sum('rejected');
  const totalFund = sum('total_fund');
  const disbursedToDate = sum('disbursed_to_date');

  // The answer that is sent back.
  return {
    programs: programs.length,
    applications: sum('applications'),
    approved,
    rejected,
    approval_rate: rate(approved, approved + rejected),
    disbursed: sum('disbursed'),
    disbursed_to_date: disbursedToDate,
    total_fund: totalFund,
    fund_raised: sum('fund_raised'),
    utilization: rate(disbursedToDate, totalFund),
  };
}




const withRates = (row) => ({
  ...row,
  approval_rate: rate(row.approved, row.approved + row.rejected),
  ...(row.total_fund !== undefined ? { utilization: rate(row.disbursed_to_date, row.total_fund) } : {}),
});






// ============================================================================
// DASHBOARD
// ============================================================================
// Security: the provider id comes from the login token, never from the query, so a provider can't read another's figures (403).
/** Providers may only ask for their own programmes. */
async function scopeFor(user, filters) {
  const providerId = user.role === 'provider' ? user.id : null;
  const foreign = await repo.foreignProgramIds(providerId, filters.program_ids);

  // Checks. The function stops here with an error if one fails: FORBIDDEN.
  if (foreign.length) {
    throw httpError(403, 'FORBIDDEN', 'You can only report on your own programmes', { program_ids: foreign });
  }
  const range = resolveRange(filters);

  return {
    providerId,
    programIds: filters.program_ids,
    districts: filters.districts,
    from: range.from,
    to: range.to,
    granularity: range.granularity,
  };
}




export async function dashboard(user, filters) {
  const scope = await scopeFor(user, filters);

  // Do these at the same time, because waiting for one after the other is slower.
  const [series, programs, regions] = await Promise.all([
    repo.series(scope),
    repo.byProgram(scope),
    repo.byRegion(scope),
  ]);

  // The answer that is sent back.
  return {
    filters: {
      program_ids: scope.programIds,
      districts: scope.districts,
      from: scope.from,
      to: scope.to,
      granularity: scope.granularity,
    },
    kpis: computeKpis(programs),
    series,
    by_program: programs.map(withRates),
    by_region: regions.map(withRates),
    generated_at: new Date().toISOString(),
  };
}




export async function options(user) {
  return repo.options(user.role === 'provider' ? user.id : null);
}

// ── CSV ──────────────────────────────────────────────────────────────────






// ============================================================================
// CSV
// ============================================================================
/** Quote every cell; neutralise spreadsheet formulas (=, +, -, @ at the start). */
export function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}




const csvRow = (cells) => cells.map(csvCell).join(',');




const pct = (v) => (v === null || v === undefined ? '' : v);




// LIVE-EDIT new CSV column: add the heading and the value at the same position in that section.
/** One sectioned CSV: summary, trend, by programme, by region. */
export function buildCsv(report, meta = {}) {
  const { filters: f, kpis: k } = report;

  const lines = [
    // Top of the file: title, date range and filters.
    csvRow(['Alokdaar analytics report']),
    csvRow(['Generated', report.generated_at]),
    csvRow(['Date range', `${f.from} to ${f.to}`]),
    csvRow(['Programmes', meta.programLabel ?? 'All programmes']),
    csvRow(['Regions', f.districts.length ? f.districts.join('; ') : 'All regions']),
    '',
    // Totals. A new total: add one line csvRow(['name', value]).
    csvRow(['Summary']),
    csvRow(['metric', 'value']),
    csvRow(['programmes', k.programs]),
    csvRow(['applications_submitted', k.applications]),
    csvRow(['approved', k.approved]),
    csvRow(['rejected', k.rejected]),
    csvRow(['approval_rate_pct', pct(k.approval_rate)]),
    csvRow(['disbursed_in_range_bdt', k.disbursed]),
    csvRow(['disbursed_to_date_bdt', k.disbursed_to_date]),
    csvRow(['total_fund_bdt', k.total_fund]),
    csvRow(['fund_raised_bdt', k.fund_raised]),
    csvRow(['fund_utilization_pct', pct(k.utilization)]),
    '',
    csvRow([`Trend (${f.granularity === 'week' ? 'weekly, week starting' : 'monthly'})`]),
    csvRow(['period', 'applications', 'approved', 'rejected', 'disbursed_bdt', 'payouts']),
    ...report.series.map((r) => csvRow([r.period, r.applications, r.approved, r.rejected, r.disbursed, r.payouts])),
    '',
    // One line for every programme.
    csvRow(['By programme']),
    csvRow(['programme_id', 'programme', 'provider', 'status', 'district', 'applications', 'approved', 'rejected',
      'approval_rate_pct', 'total_fund_bdt', 'fund_raised_bdt', 'disbursed_in_range_bdt',
      'disbursed_to_date_bdt', 'utilization_pct']),
    ...report.by_program.map((p) => csvRow([p.id, p.title, p.provider_name, p.status, p.district,
      p.applications, p.approved, p.rejected, pct(p.approval_rate), p.total_fund, p.fund_raised,
      p.disbursed, p.disbursed_to_date, pct(p.utilization)])),
    '',
    // One line for every district.
    csvRow(['By region (student district)']),
    csvRow(['district', 'applications', 'approved', 'rejected', 'approval_rate_pct', 'disbursed_bdt']),
    ...report.by_region.map((r) => csvRow([r.district, r.applications, r.approved, r.rejected,
      pct(r.approval_rate), r.disbursed])),
  ];

  // BOM so Excel opens it as UTF-8
  return `﻿${lines.join('\r\n')}\r\n`;
}

// ── PDF ──────────────────────────────────────────────────────────────────






// ============================================================================
// PDF: COLOURS AND SMALL HELPERS
// ============================================================================
const C = {
  ink: '#1f2a24',
  muted: '#5f6b64',
  line: '#d9dfda',
  brand: '#1f6b4a',
  bar: '#2f8a5f',
  bar2: '#c98a1b',
  soft: '#f3f6f3',
};




/** Standard PDF fonts are Latin-1 only; anything else becomes "?". */
const latin = (v) => String(v ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');




const money = (n) => `BDT ${Math.round(Number(n) || 0).toLocaleString('en-US')}`;




const pctText = (v) => (v === null || v === undefined ? '-' : `${v}%`);




function periodLabel(period, granularity) {
  const d = new Date(`${period}T00:00:00Z`);
  const mon = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  return granularity === 'week' ? `${d.getUTCDate()} ${mon}` : `${mon} ${String(d.getUTCFullYear()).slice(2)}`;
}




function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}






// ============================================================================
// PDF: CHART AND TABLE
// CODE SEGMENT 362 - a bar chart in any pdfkit PDF.
// ============================================================================
function barChart(doc, { x, y, w, h, title, rows, value, format, color, granularity }) {
  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text(title, x, y, { width: w, lineBreak: false });
  const top = y + 18;
  const left = x + 44;
  const plotW = w - 44;
  const plotH = h - 18 - 16;
  const max = niceMax(Math.max(0, ...rows.map(value)));
  doc.font('Helvetica').fontSize(7).fillColor(C.muted);

  for (let i = 0; i <= 2; i += 1) {
    const gy = top + plotH - (plotH * i) / 2;
    doc.moveTo(left, gy).lineTo(left + plotW, gy).lineWidth(0.5).strokeColor(C.line).stroke();
    doc.text(format((max * i) / 2), x, gy - 4, { width: 40, align: 'right', lineBreak: false });
  }

  if (!rows.length) return;
  const slot = plotW / rows.length;

  // Keep bar width strictly within its slot when bucket count is large (up to ~157 weekly buckets).
  const bw = Math.max(0.6, Math.min(28, slot * 0.7));
  const labelW = 30;
  const maxLabels = Math.max(2, Math.floor(plotW / labelW));
  const every = Math.max(1, Math.ceil(rows.length / maxLabels));
  let lastRight = -Infinity;

  rows.forEach((r, i) => {
    const v = value(r);
    const bh = (v / max) * plotH;
    const bx = left + i * slot + (slot - bw) / 2;
    if (bh > 0) doc.rect(bx, top + plotH - bh, bw, bh).fillColor(color).fill();

    if (i % every === 0) {
      const cx = left + i * slot + slot / 2;
      const lx = Math.max(left - 4, Math.min(left + plotW - labelW + 4, cx - labelW / 2));

      if (lx >= lastRight + 2) {
        doc.fillColor(C.muted).fontSize(6.5)
          .text(periodLabel(r.period, granularity), lx, top + plotH + 4, { width: labelW, align: 'center', lineBreak: false });
        lastRight = lx + labelW;
      }
    }
  });
}




/** Cut text with an ellipsis so it fits on one line of the given width. */
function fit(doc, text, width) {
  let t = latin(text);
  if (doc.widthOfString(t) <= width) return t;
  while (t.length > 1 && doc.widthOfString(`${t}...`) > width) t = t.slice(0, -1);
  return `${t.trimEnd()}...`;
}




// CODE SEGMENT 363 - a table in any pdfkit PDF. It starts a new page when the space is used up.
function table(doc, { x, y, columns, rows, bottom }) {
  const rowH = 16;
  const totalW = columns.reduce((a, c) => a + c.w, 0);


  const header = (yy) => {
    doc.rect(x, yy, totalW, rowH).fillColor(C.soft).fill();
    let cx = x;
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.ink);

    for (const c of columns) {
      doc.text(c.label, cx + 4, yy + 5, { width: c.w - 8, align: c.align || 'left', lineBreak: false });
      cx += c.w;
    }

    return yy + rowH;
  };


  let cy = header(y);

  if (!rows.length) {
    doc.font('Helvetica').fontSize(8).fillColor(C.muted).text('No data for these filters.', x + 4, cy + 5);
    return cy + rowH;
  }

  doc.font('Helvetica').fontSize(7.5);

  // Do this for every r in `rows`.
  for (const r of rows) {
    if (cy + rowH > bottom) {
      doc.addPage();
      cy = header(doc.page.margins.top);
      doc.font('Helvetica').fontSize(7.5);
    }

    let cx = x;
    doc.fillColor(C.ink);

    for (const c of columns) {
      doc.text(fit(doc, c.get(r), c.w - 8), cx + 4, cy + 5, { width: c.w - 8, align: c.align || 'left', lineBreak: false });
      cx += c.w;
    }

    doc.moveTo(x, cy + rowH).lineTo(x + totalW, cy + rowH).lineWidth(0.4).strokeColor(C.line).stroke();
    cy += rowH;
  }

  return cy;
}






// ============================================================================
// PDF: PUT THE REPORT TOGETHER
// ============================================================================
/** Render the report to a PDF Buffer (A4 portrait). */
export function buildPdf(report, meta = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 40, bottom: 50, left: 40, right: 40 },
      bufferPages: true,
      info: { Title: 'Alokdaar analytics report', Author: 'Alokdaar' },
    });

    // The PDF comes in pieces. Collect them and hand over one file at the end.
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const { filters: f, kpis: k } = report;
    const X = 40;
    const W = doc.page.width - 80;
    const bottom = doc.page.height - 50;
    let y = 86;


    // Starts a new page when the next part does not fit any more.
    const ensureSpace = (needed) => {
      if (y + needed > bottom) {
        doc.addPage();
        y = doc.page.margins.top;
      }
    };


    // Header
    doc.rect(0, 0, doc.page.width, 70).fillColor(C.brand).fill();
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(18).text('Alokdaar', X, 20, { lineBreak: false });
    doc.font('Helvetica').fontSize(10).text(latin(meta.title || 'Analytics report'), X, 44, { width: W, lineBreak: false });
    doc.fontSize(8).text(`Generated ${latin(meta.generatedLabel || report.generated_at)}`, X, 24, { width: W, align: 'right', lineBreak: false });

    // Filters
    ensureSpace(20);
    doc.fillColor(C.muted).font('Helvetica').fontSize(8.5);
    doc.text(`Date range: ${f.from} to ${f.to}   |   Programmes: ${latin(meta.programLabel || 'All programmes')}   |   Regions: ${latin(f.districts.length ? f.districts.join(', ') : 'All regions')}`, X, y, { width: W });
    y = doc.y + 12;

    // KPI tiles
    ensureSpace(74);

    // LIVE-EDIT PDF tiles: [label, value, small text]. The width below is for 4 tiles; for 5 use (W - 4 * 8) / 5.
    const tiles = [
      ['Applications', String(k.applications), `${k.programs} programmes`],
      ['Approval rate', pctText(k.approval_rate), `${k.approved} approved / ${k.rejected} rejected`],
      ['Disbursed in range', money(k.disbursed), `${money(k.disbursed_to_date)} to date`],
      ['Fund utilisation', pctText(k.utilization), `of ${money(k.total_fund)} budget`],
    ];

    const tw = (W - 3 * 8) / 4;

    tiles.forEach(([label, value, sub], i) => {
      const tx = X + i * (tw + 8);
      doc.roundedRect(tx, y, tw, 58, 6).lineWidth(0.8).strokeColor(C.line).stroke();
      doc.fillColor(C.muted).font('Helvetica').fontSize(7.5).text(label.toUpperCase(), tx + 8, y + 8, { width: tw - 16, lineBreak: false });
      doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(14).text(value, tx + 8, y + 21, { width: tw - 16, lineBreak: false, ellipsis: true });
      doc.fillColor(C.muted).font('Helvetica').fontSize(7).text(latin(sub), tx + 8, y + 41, { width: tw - 16, lineBreak: false, ellipsis: true });
    });

    y += 74;

    // Charts
    ensureSpace(146);
    const cw = (W - 16) / 2;
    const unit = f.granularity === 'week' ? 'per week' : 'per month';
    barChart(doc, { x: X, y, w: cw, h: 130, title: `Applications ${unit}`, rows: report.series,
      value: (r) => r.applications, format: (v) => String(Math.round(v)), color: C.bar, granularity: f.granularity });
    barChart(doc, { x: X + cw + 16, y, w: cw, h: 130, title: `Disbursed ${unit} (BDT)`, rows: report.series,
      value: (r) => r.disbursed, format: (v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v))),
      color: C.bar2, granularity: f.granularity });
    y += 146;

    // By programme
    ensureSpace(60);
    doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(11).text('By programme', X, y, { lineBreak: false });

    y = table(doc, {
      x: X, y: y + 16, bottom,
      columns: [
        { label: 'Programme', w: 150, get: (p) => p.title },
        { label: 'Apps', w: 38, align: 'right', get: (p) => p.applications },
        { label: 'Approved', w: 48, align: 'right', get: (p) => p.approved },
        { label: 'Rate', w: 40, align: 'right', get: (p) => pctText(p.approval_rate) },
        { label: 'Budget', w: 68, align: 'right', get: (p) => money(p.total_fund) },
        { label: 'Raised', w: 62, align: 'right', get: (p) => money(p.fund_raised) },
        { label: 'Disbursed', w: 64, align: 'right', get: (p) => money(p.disbursed_to_date) },
        { label: 'Used', w: W - 470, align: 'right', get: (p) => pctText(p.utilization) },
      ],
      rows: report.by_program,
    });

    // By region
    y += 18;
    ensureSpace(60);
    doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(11).text('By region (student district)', X, y, { lineBreak: false });

    table(doc, {
      x: X, y: y + 16, bottom,
      columns: [
        { label: 'District', w: 170, get: (r) => r.district },
        { label: 'Applications', w: 80, align: 'right', get: (r) => r.applications },
        { label: 'Approved', w: 70, align: 'right', get: (r) => r.approved },
        { label: 'Rejected', w: 70, align: 'right', get: (r) => r.rejected },
        { label: 'Rate', w: 50, align: 'right', get: (r) => pctText(r.approval_rate) },
        { label: 'Disbursed', w: W - 440, align: 'right', get: (r) => money(r.disbursed) },
      ],
      rows: report.by_region,
    });

    // Footer on every page
    const range = doc.bufferedPageRange();

    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0; // footer sits below the normal text area
      doc.fillColor(C.muted).font('Helvetica').fontSize(7)
        .text(`Alokdaar analytics  -  page ${i + 1} of ${range.count}  -  approval rate = approved / (approved + rejected); utilisation = disbursed to date / budget`,
          X, doc.page.height - 30, { width: W, align: 'center', lineBreak: false });
    }

    doc.end();
  });
}




/** Human labels for the export header. */
export async function exportMeta(user, report) {
  const ids = report.filters.program_ids;
  let programLabel = 'All programmes';

  if (ids.length) {
    const { programs } = await options(user);
    const byId = new Map(programs.map((p) => [Number(p.id), p.title]));
    programLabel = ids.map((id) => byId.get(id) || `#${id}`).join(', ');
  }

  const generatedLabel = new Date(report.generated_at).toLocaleString('en-US', {
    timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  }).replace(/ /g, ' ');

  return { programLabel, generatedLabel: `${generatedLabel} (Dhaka)`, title: `Analytics report for ${user.role === 'admin' ? 'all providers' : 'your programmes'}` };
}

// ── Saved report configurations ──────────────────────────────────────────






// ============================================================================
// SAVED REPORTS
// ============================================================================
// 23505 is the Postgres code for "this value already exists".
const isUniqueViolation = (err) => err && err.code === '23505';




export const listReports = (user) => repo.listReports(user.id);




// 23505 is PostgreSQL's code for a broken UNIQUE rule (report_configs_owner_name); it becomes 409 REPORT_NAME_TAKEN.
export async function createReport(user, { name, filters }) {
  await assertOwnPrograms(user, filters.program_ids);

  try {
    return await repo.createReport(user.id, name, filters);
  } catch (err) {
    // Checks. The function stops here with an error if one fails: REPORT_NAME_TAKEN.
    if (isUniqueViolation(err)) throw httpError(409, 'REPORT_NAME_TAKEN', 'You already have a report with this name');
    throw err;
  }
}




export async function updateReport(user, id, patch) {
  if (patch.filters) await assertOwnPrograms(user, patch.filters.program_ids);

  try {
    const row = await repo.updateReport(user.id, id, patch);

    // Checks. The function stops here with an error if one fails: NOT_FOUND.
    if (!row) throw httpError(404, 'NOT_FOUND', 'Report not found');
    return row;
  } catch (err) {
    // Checks. The function stops here with an error if one fails: REPORT_NAME_TAKEN.
    if (isUniqueViolation(err)) throw httpError(409, 'REPORT_NAME_TAKEN', 'You already have a report with this name');
    throw err;
  }
}




export async function deleteReport(user, id) {
  // Checks. The function stops here with an error if one fails: NOT_FOUND.
  if (!(await repo.deleteReport(user.id, id))) throw httpError(404, 'NOT_FOUND', 'Report not found');
}




async function assertOwnPrograms(user, ids = []) {
  const foreign = await repo.foreignProgramIds(user.role === 'provider' ? user.id : null, ids);

  // Checks. The function stops here with an error if one fails: FORBIDDEN.
  if (foreign.length) {
    throw httpError(403, 'FORBIDDEN', 'You can only report on your own programmes', { program_ids: foreign });
  }
}
