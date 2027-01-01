/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: Analytics Dashboard & Report Export (FR-M3-04)
 * PURPOSE: Chart pieces for the analytics page (Recharts + plain HTML).
 *   Palette (validated with the dataviz checker on white, light mode):
 *   leaf #4A7A35 = applications / approved, info #2F5A9E = rejected,
 *   amber #B7791F = money paid out. Colours follow the measure, never its rank.
 *   Marks: bars ≤ 24px, 4px rounded tops, hairline solid grid, hover tooltips,
 *   a table view for every time chart.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Card, cx } from '../../common/components/ui.jsx';
import { formatNumber, formatTaka, formatTakaShort, localDigits } from '../../common/lib/format.js';






// ============================================================================
// COLOURS AND LABELS
// ============================================================================
// LIVE-EDIT chart colours: change them here (the PDF has its own colours in C, server analytics/service.js).
export const COLORS = {
  applications: '#4A7A35',
  approved: '#4A7A35',
  rejected: '#2F5A9E',
  paid: '#B7791F',
  raised: '#A9C89A',
  grid: '#ECE8DE',
  axis: '#6B6F66',
};




/** "2026-11-09" → "9 Nov" (week) / "Nov 26" (month), in the UI language. */
export function periodLabel(period, granularity, lang, long = false) {
  const d = new Date(`${period}T00:00:00Z`);
  const locale = lang === 'bn' ? 'bn-BD' : 'en-GB';
  const opts = granularity === 'week'
    ? { day: 'numeric', month: 'short', ...(long ? { year: 'numeric' } : {}), timeZone: 'UTC' }
    : { month: long ? 'long' : 'short', year: long ? 'numeric' : '2-digit', timeZone: 'UTC' };
  return d.toLocaleDateString(locale, opts);
}






// ============================================================================
// FRAME AROUND A CHART
// CODE SEGMENT 229 - a box for any chart, with a "show as table" button.
// ============================================================================
/** Card with a title, a one-line subtitle and an optional "show as table" toggle. */
export function ChartCard({ title, subtitle, table, children, className, legend }) {
  const { t } = useTranslation('analytics');
  const [showTable, setShowTable] = useState(false);


  // What is shown on the screen.
  return (
    <Card className={cx('flex flex-col p-5', className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-forest">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>

        {table && (
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            className="rounded-full px-2.5 py-1 text-xs font-medium text-leaf hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf"
            aria-expanded={showTable}
          >
            {/* Two versions: the first if `showTable`, otherwise the second. */}
            {showTable ? t('charts.hideTable') : t('charts.showTable')}
          </button>
        )}
      </div>
      {legend}

      {/* Two versions: the first if `showTable && table`, otherwise the second. */}
      {showTable && table ? <div className="max-h-72 overflow-auto">{table}</div> : children}
    </Card>
  );
}




export function LegendRow({ items }) {


  // What is shown on the screen: one list item for every item in `items`.
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {/* One list item for every item in `items`. */}
      {items.map((it) => (
        <li key={it.label} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: it.color }} aria-hidden />
          {it.label}
        </li>
      ))}
    </ul>
  );
}






// ============================================================================
// BAR CHART OVER TIME
// ============================================================================
function TooltipBox({ active, payload, label, granularity, lang, money }) {
  if (!active || !payload?.length) return null;


  // What is shown on the screen: one block for every item in `payload`.
  return (
    <div className="rounded-xl border border-line bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-forest">{periodLabel(label, granularity, lang, true)}</p>

      {/* One block for every item in `payload`. */}
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-forest">
          <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} aria-hidden />
          <span className="text-muted">{p.name}</span>
          <span className="ml-auto pl-3 font-semibold tabular-nums">{money ? formatTaka(p.value) : formatNumber(p.value)}</span>
        </p>
      ))}
    </div>
  );
}




// CODE SEGMENT 230 - a bar chart: <TimeBars data={rows} series={[{ key, name, color }]} granularity="month" />.
// LIVE-EDIT extra bars in a chart: pass another { key, name, color } in "series"; key is a field of the rows from repository.js series().
/**
 * Bars over time. `series` = [{ key, name, color }]; one series → no legend,
 * two → legend row above (passed in by the caller).
 */
export function TimeBars({ data, series, granularity, money = false, height = 220 }) {
  const { i18n } = useTranslation();
  const lang = i18n.language;


  // What is shown on the screen.
  return (
    <div style={{ height }} className="-ml-2">
      {/* Responsive Container (its own component). */}
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke={COLORS.grid} strokeWidth={1} />

          {/* XAxis (its own component). */}
          <XAxis
            dataKey="period"
            tickFormatter={(v) => periodLabel(v, granularity, lang)}
            interval="preserveStartEnd"
            minTickGap={12}
            tick={{ fontSize: 11, fill: COLORS.axis }}
            tickLine={false}
            axisLine={{ stroke: COLORS.grid }}
          />

          {/* YAxis (its own component). */}
          <YAxis
            allowDecimals={false}
            width={money ? 64 : 36}
            tickFormatter={(v) => (money ? formatTakaShort(v) : localDigits(v))}
            tick={{ fontSize: 11, fill: COLORS.axis }}
            tickLine={false}
            axisLine={false}
          />

          {/* Tooltip (its own component). */}
          <Tooltip
            cursor={{ fill: 'rgba(31,42,34,0.05)' }}
            content={<TooltipBox granularity={granularity} lang={lang} money={money} />}
          />
          {series.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}




/** Small table used by the "show as table" toggle of the time charts. */
export function SeriesTable({ data, columns, granularity }) {
  const { t, i18n } = useTranslation('analytics');


  // What is shown on the screen: table.
  return (
    <table className="w-full text-sm">
      <thead className="sticky top-0 bg-white text-left text-xs text-muted">
        <tr>
          <th className="py-1.5 font-medium">{t('charts.period')}</th>
          {columns.map((c) => <th key={c.key} className="py-1.5 text-right font-medium">{c.label}</th>)}
        </tr>
      </thead>

      {/* One table row for every item in `data`. */}
      <tbody>
        {data.map((r) => (
          <tr key={r.period} className="border-t border-line">
            <td className="py-1.5">{periodLabel(r.period, granularity, i18n.language, true)}</td>
            {columns.map((c) => (
              <td key={c.key} className="py-1.5 text-right tabular-nums">
                {/* Two versions: the first if `c.money`, otherwise the second. */}
                {c.money ? formatTaka(r[c.key]) : formatNumber(r[c.key])}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}






// ============================================================================
// HORIZONTAL BARS
// CODE SEGMENT 231 - a simple bar per row without a chart library: a div with width in percent.
// ============================================================================
/** Horizontal bars: approval rate per programme (only programmes with decisions). */
export function ApprovalBars({ rows }) {
  const { t } = useTranslation('analytics');


  // What is shown on the screen: one list item for every item in `rows`.
  return (
    <ul className="space-y-3">
      {/* One list item for every item in `rows`. */}
      {rows.map((p) => {
        const decided = p.approved + p.rejected;


        // What is shown on the screen.
        return (
          <li key={p.id} className="group" title={`${p.title}: ${p.approval_rate}%`}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate text-forest">{p.title}</span>
              <span className="shrink-0 tabular-nums text-forest">
                <span className="font-semibold">{localDigits(p.approval_rate)}%</span>
                <span className="ml-1.5 text-xs text-muted">{t('charts.decided', { count: localDigits(decided) })}</span>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-sage-soft" aria-hidden>
              {p.approval_rate > 0 && (
                <div className="h-full rounded-full" style={{ width: `${Math.max(2, p.approval_rate)}%`, background: COLORS.approved }} />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}




/**
 * Fund utilisation per programme: the track is the budget (100%), the light
 * bar is money raised, the dark bar inside it is money paid out.
 */
export function UtilizationBars({ rows }) {
  const { t } = useTranslation('analytics');
  const share = (v, total) => (total > 0 ? Math.min(100, (v / total) * 100) : 0);


  // What is shown on the screen: one list item for every item in `rows`.
  return (
    <ul className="grid gap-x-10 gap-y-3.5 md:grid-cols-2">
      {/* One list item for every item in `rows`. */}
      {rows.map((p) => {
        const raised = share(p.fund_raised, p.total_fund);
        const paid = share(p.disbursed_to_date, p.total_fund);


        // What is shown on the screen.
        return (
          <li key={p.id}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate text-forest">{p.title}</span>
              <span className="shrink-0 font-semibold tabular-nums text-forest">{localDigits(p.utilization ?? 0)}%</span>
            </div>

            <div
              className="relative h-3 w-full overflow-hidden rounded-full bg-cream ring-1 ring-inset ring-line"
              role="img"
              aria-label={`${t('charts.budget')} ${formatTaka(p.total_fund)}, ${t('charts.raised')} ${formatTaka(p.fund_raised)}, ${t('charts.paid')} ${formatTaka(p.disbursed_to_date)}`}
            >
              {raised > 0 && <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(1.5, raised)}%`, background: COLORS.raised }} />}
              {paid > 0 && <div className="absolute inset-y-[3px] left-0 rounded-full" style={{ width: `${Math.max(1.5, paid)}%`, background: COLORS.paid }} />}
            </div>
            <p className="mt-1 text-[11px] text-muted tabular-nums">
              {t('charts.paid')} {formatTakaShort(p.disbursed_to_date)} · {t('charts.raised')} {formatTakaShort(p.fund_raised)} · {t('charts.budget')} {formatTakaShort(p.total_fund)}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

