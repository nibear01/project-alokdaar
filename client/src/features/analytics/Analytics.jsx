/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: Analytics Dashboard & Report Export (FR-M3-04)
 * FR: charts of applications over time, approval rates, fund utilisation and
 *     disbursement trends per programme; reports by programme, region or date
 *     range; PDF / CSV download; save, edit and delete report configurations.
 * API: GET /api/analytics/options · /dashboard · /export?format=csv|pdf
 *      GET|POST /api/analytics/reports · PATCH|DELETE /api/analytics/reports/:id
 * NOTE: filters live in the URL, so a view can be bookmarked or shared. Preset
 *       ranges ("last 3 months") are saved as presets, so a saved report always
 *       covers the latest months when it is opened again.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, downloadFile } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import ProgressButton from '../../common/components/ProgressButton.jsx';
import { Button, Card, Field, Input, PageHeader, Select, StatCard, cx } from '../../common/components/ui.jsx';
import { useProgressAction } from '../../common/hooks/useProgressAction.js';
import { EmptyState, ErrorState, Skeleton, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import Icon from '../../common/components/Icon.jsx';
import { formatDate, formatNumber, formatTaka, formatTakaShort, localDigits } from '../../common/lib/format.js';
import { districtLabel } from '../../common/lib/districts.js';
import {
  ApprovalBars, COLORS, ChartCard, LegendRow, SeriesTable, TimeBars, UtilizationBars,
} from './charts.jsx';






// ============================================================================
// DATE RANGES
// ============================================================================
// LIVE-EDIT new period (e.g. '7d'): add it here, a case in presetRange below, the preset enum in server analytics/schemas.js
// storedFilters, and filters.presets.* in the locales. TOP_N = programmes shown in the per-programme charts.
const PRESETS = ['30d', '3m', '6m', '12m', 'custom'];
const DEFAULT_PRESET = '6m';
const TOP_N = 8;
/** Same limit as the server (schemas.js MAX_RANGE_DAYS = 3 × 366). */
export const MAX_RANGE_DAYS = 3 * 366;




/** Today's calendar date in Bangladesh, YYYY-MM-DD. */
const dhakaToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Dhaka' });




const DATE_UTC = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' };




const formatIsoDate = (iso) => formatDate(iso, DATE_UTC);




export function shiftDate(iso, { days = 0, months = 0 }) {
  const [y, m, day] = iso.split('-').map(Number);
  let d;

  if (months) {
    const totalMonths = y * 12 + (m - 1) + months;
    const ny = Math.floor(totalMonths / 12);
    const nm = ((totalMonths % 12) + 12) % 12;
    const lastDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
    d = new Date(Date.UTC(ny, nm, Math.min(day, lastDay)));
  } else {
    d = new Date(Date.UTC(y, m - 1, day));
  }

  if (days) d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}




// CODE SEGMENT 220 - a new quick range (for example "1 week"): add it to PRESETS, add a case here and its text.
/** Preset → concrete from/to (inclusive). */
export function presetRange(preset, today = dhakaToday()) {
  switch (preset) {
    case '30d': return { from: shiftDate(today, { days: -29 }), to: today };
    case '3m': return { from: shiftDate(shiftDate(today, { months: -3 }), { days: 1 }), to: today };
    case '12m': return { from: shiftDate(shiftDate(today, { months: -12 }), { days: 1 }), to: today };
    default: return { from: shiftDate(shiftDate(today, { months: -6 }), { days: 1 }), to: today };
  }
}




export function isRealDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}




/**
 * Why a custom range can't be used: 'order' (from after to), 'tooLong' (> 3 years)
 * or 'invalid' (not a real date). null = fine.
 */
export function rangeProblem(from, to) {
  if (!isRealDate(from) || !isRealDate(to)) return 'invalid';
  if (from > to) return 'order';
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  return days > MAX_RANGE_DAYS ? 'tooLong' : null;
}






// ============================================================================
// FILTERS IN THE PAGE ADDRESS (URL)
// CODE SEGMENT 221 - keep filters in the URL, so refresh, back and sharing the link all work.
// ============================================================================
/** URL search params ⇄ filter object. */
// Reads the filters from the address bar, so a link with filters can be shared.
function readFilters(sp) {
  const preset = PRESETS.includes(sp.get('preset')) ? sp.get('preset') : (sp.get('from') ? 'custom' : DEFAULT_PRESET);

  return {
    program: sp.get('program') || '',
    district: sp.get('district') || '',
    preset,
    from: sp.get('from') || '',
    to: sp.get('to') || '',
    granularity: ['week', 'month'].includes(sp.get('group')) ? sp.get('group') : 'auto',
    report: sp.get('report') || '',
  };
}




// The other way round: puts the filters into the address bar and leaves the default values out.
function toParams(f) {
  const out = {};
  if (f.program) out.program = f.program;
  if (f.district) out.district = f.district;
  if (f.preset && f.preset !== DEFAULT_PRESET) out.preset = f.preset;

  if (f.preset === 'custom') {
    if (f.from) out.from = f.from;
    if (f.to) out.to = f.to;
  }

  if (f.granularity !== 'auto') out.group = f.granularity;
  if (f.report) out.report = f.report;
  return out;
}




/** Filters → saved-report JSON (what the API stores). */
function toStored(f) {
  return {
    program_ids: f.program ? [Number(f.program)] : [],
    districts: f.district ? [f.district] : [],
    preset: f.preset,
    ...(f.preset === 'custom' ? { from: f.from || undefined, to: f.to || undefined } : {}),
    granularity: f.granularity,
  };
}




/** Saved-report JSON → filters (first programme / region; the UI picks one of each). */
function fromStored(s, id) {
  const preset = s.preset || (s.from || s.to ? 'custom' : DEFAULT_PRESET);

  return {
    program: s.program_ids?.[0] ? String(s.program_ids[0]) : '',
    district: s.districts?.[0] || '',
    preset,
    from: preset === 'custom' ? s.from || '' : '',
    to: preset === 'custom' ? s.to || '' : '',
    granularity: s.granularity || 'auto',
    report: String(id),
  };
}




const sameFilters = (a, b) => JSON.stringify(toStored(a)) === JSON.stringify(toStored(b));






// ============================================================================
// THE PAGE
// ============================================================================
export default function Analytics() {
  const { t, i18n } = useTranslation('analytics');
  const lang = i18n.language;
  const toast = useToast();
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();

  // Calculated again only when sp changes.
  const filters = useMemo(() => readFilters(sp), [sp]);

  // Changing a filter keeps the open saved report selected, so it can be updated.
  const setFilters = (patch) => setSp(toParams({ ...filters, ...patch }), { replace: true });

  const wanted = filters.preset === 'custom'
    ? { from: filters.from || presetRange(DEFAULT_PRESET).from, to: filters.to || dhakaToday() }
    : presetRange(filters.preset);

  // A bad range can still arrive from an old link or saved report: show the default
  // range instead of an error page, and say why.
  const badRange = filters.preset === 'custom' ? rangeProblem(wanted.from, wanted.to) : null;
  const range = badRange ? presetRange(DEFAULT_PRESET) : wanted;

  // Say why in a toast, and put the default range in the address so the date
  // boxes match what is shown.
  const warnedFor = useRef('');


  // Runs when the page opens and when badRange changes.
  useEffect(() => {
    if (!badRange) return;
    const key = `${filters.from}|${filters.to}`;
    if (warnedFor.current === key) return; // one toast per bad link
    warnedFor.current = key;
    toast(`${t('filters.rangeIgnored')}. ${t(`filters.rangeReason.${badRange}`)}`, 'warn');
    setSp(toParams({ ...filters, preset: DEFAULT_PRESET, from: '', to: '' }), { replace: true });
  }, [badRange]); // eslint-disable-line react-hooks/exhaustive-deps

  // The dashboard, the CSV and the PDF all use this same object, so a download always matches the screen.
  const query = {
    program_ids: filters.program || undefined,
    districts: filters.district || undefined,
    from: range.from,
    to: range.to,
    granularity: filters.granularity,
  };

  // Load the data from the server: GET /api/analytics/options
  const options = useApi('/analytics/options');

  // Load the data from the server: GET /api/analytics/dashboard
  const dash = useApi('/analytics/dashboard', query);

  // Load the data from the server: GET /api/analytics/reports
  const reports = useApi('/analytics/reports');

  const d = dash.data;
  const unit = t(`filters.${d?.filters.granularity === 'month' ? 'month' : 'week'}`).toLowerCase();
  const activeReport = reports.data?.reports.find((r) => String(r.id) === filters.report) || null;
  const reportChanged = activeReport ? !sameFilters(fromStored(activeReport.filters, activeReport.id), filters) : false;

  const csv = useProgressAction();
  const pdf = useProgressAction();


  const download = (format) => (format === 'csv' ? csv : pdf).run(
    () => downloadFile('/analytics/export', { ...query, format }, `alokdaar-analytics-${range.from}-to-${range.to}.${format}`),
    (err) => toast(t('export.failed', { msg: err.message }), 'bad'),
  );


  const hasData = d && (d.kpis.applications > 0 || d.kpis.approved + d.kpis.rejected > 0 || d.kpis.disbursed > 0);
  const decidedPrograms = d ? d.by_program.filter((p) => p.approved + p.rejected > 0)
    .sort((a, b) => b.approved + b.rejected - (a.approved + a.rejected)) : [];
  const fundedPrograms = d ? d.by_program.filter((p) => p.total_fund > 0)
    .sort((a, b) => (b.utilization ?? 0) - (a.utilization ?? 0) || b.fund_raised - a.fund_raised) : [];



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div>
      {/* Page title. */}
      <PageHeader
        eyebrow={t('eyebrow')}
        title={t('title')}
        subtitle={user.role === 'admin' ? t('subtitleAdmin') : t('subtitleProvider')}
        actions={(
          <>
            <ProgressButton variant="outline" size="sm" icon="download" label={t('export.csv')} state={csv.state} onClick={() => download('csv')} disabled={!d} />
            <ProgressButton variant="outline" size="sm" icon="file" label={t('export.pdf')} state={pdf.state} onClick={() => download('pdf')} disabled={!d} />
          </>
        )}
      />

      {/* Filter Bar (its own component). */}
      <FilterBar
        filters={filters}
        range={range}
        options={options.data}
        onChange={setFilters}
        onReset={() => setSp({}, { replace: true })}
        lang={lang}
      />

      {/* Saved Reports (its own component). */}
      <SavedReports
        state={reports}
        filters={filters}
        active={activeReport}
        changed={reportChanged}
        onOpen={(r) => setSp(toParams(fromStored(r.filters, r.id)), { replace: true })}
        onSaved={(r) => setSp(toParams({ ...filters, report: String(r.id) }), { replace: true })}
        onDeleted={(id) => { if (String(id) === filters.report) setSp(toParams({ ...filters, report: '' }), { replace: true }); }}
        lang={lang}
        programs={options.data?.programs || []}
      />

      {dash.error ? (
        <ErrorState error={dash.error} onRetry={dash.reload} className="mt-6" />
      ) : !d ? (
        <LoadingBody />
      ) : (
        <div className={cx('space-y-6 transition-opacity', dash.loading && 'opacity-60')} aria-busy={dash.loading}>
          <p className="text-xs text-muted">
            {t('filters.showing', { from: formatIsoDate(d.filters.from), to: formatIsoDate(d.filters.to), unit })}
          </p>



          {/* CODE SEGMENT 222 - (number cards) Number cards: . */}
          {/* Also copy from this page: d. */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={t('kpi.applications')}
              value={formatNumber(d.kpis.applications)}
              hint={t('kpi.applicationsHint', { count: localDigits(d.kpis.programs) })}
              icon="clipboard"
            />
            <StatCard
              label={t('kpi.approvalRate')}
              value={d.kpis.approval_rate === null ? '—' : `${localDigits(d.kpis.approval_rate)}%`}
              hint={d.kpis.approval_rate === null ? t('kpi.noDecisions')
                : t('kpi.approvalHint', { approved: localDigits(d.kpis.approved), rejected: localDigits(d.kpis.rejected) })}
              icon="checkCheck"
            />
            <StatCard
              label={t('kpi.disbursed')}
              value={formatTakaShort(d.kpis.disbursed)}
              hint={t('kpi.disbursedHint', { total: formatTakaShort(d.kpis.disbursed_to_date) })}
              icon="wallet"
              iconTone="warn"
            />
            <StatCard
              label={t('kpi.utilization')}
              value={d.kpis.utilization === null ? '—' : `${localDigits(d.kpis.utilization)}%`}
              hint={t('kpi.utilizationHint', { budget: formatTakaShort(d.kpis.total_fund) })}
              icon="target"
              iconTone="info"
            />
          </div>
          {/* END OF COPY (number cards) */}

          {/* Nothing to show. */}
          {!hasData && (
            <EmptyState
              icon="chart"
              title={t('empty.title')}
              body={t('empty.body')}
              action={<Button variant="outline" size="sm" onClick={() => setSp({}, { replace: true })}>{t('filters.reset')}</Button>}
            />
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Chart Card (its own component). */}
            <ChartCard
              title={t('charts.applications')}
              subtitle={t('charts.applicationsSub', { unit })}
              table={<SeriesTable data={d.series} granularity={d.filters.granularity} columns={[{ key: 'applications', label: t('tables.applications') }]} />}
            >
              <TimeBars data={d.series} granularity={d.filters.granularity} series={[{ key: 'applications', name: t('tables.applications'), color: COLORS.applications }]} />
            </ChartCard>

            <ChartCard
              title={t('charts.decisions')}
              subtitle={t('charts.decisionsSub', { unit })}
              legend={<LegendRow items={[{ label: t('charts.approved'), color: COLORS.approved }, { label: t('charts.rejected'), color: COLORS.rejected }]} />}
              table={<SeriesTable data={d.series} granularity={d.filters.granularity} columns={[{ key: 'approved', label: t('charts.approved') }, { key: 'rejected', label: t('charts.rejected') }]} />}
            >
              {/* Time Bars (its own component). */}
              <TimeBars
                data={d.series}
                granularity={d.filters.granularity}
                series={[
                  { key: 'approved', name: t('charts.approved'), color: COLORS.approved },
                  { key: 'rejected', name: t('charts.rejected'), color: COLORS.rejected },
                ]}
              />
            </ChartCard>

            <ChartCard
              title={t('charts.disbursements')}
              subtitle={t('charts.disbursementsSub', { unit })}
              table={<SeriesTable data={d.series} granularity={d.filters.granularity} columns={[{ key: 'disbursed', label: t('tables.disbursed'), money: true }]} />}
            >
              <TimeBars money data={d.series} granularity={d.filters.granularity} series={[{ key: 'disbursed', name: t('tables.disbursed'), color: COLORS.paid }]} />
            </ChartCard>

            <ChartCard title={t('charts.approvalByProgramme')} subtitle={t('charts.approvalByProgrammeSub')}>
              {/* Two versions: the first if `decidedPrograms.length`, otherwise the second. */}
              {decidedPrograms.length ? (
                <>
                  <ApprovalBars rows={decidedPrograms.slice(0, TOP_N)} />
                  {decidedPrograms.length > TOP_N && <p className="mt-3 text-xs text-muted">{t('charts.more', { shown: localDigits(TOP_N), total: localDigits(decidedPrograms.length) })}</p>}
                </>
              ) : <p className="py-10 text-center text-sm text-muted">{t('charts.noDecisionsYet')}</p>}
            </ChartCard>

            <ChartCard
              className="lg:col-span-2"
              title={t('charts.utilization')}
              subtitle={t('charts.utilizationSub')}
              legend={<LegendRow items={[{ label: t('charts.paid'), color: COLORS.paid }, { label: t('charts.raised'), color: COLORS.raised }, { label: t('charts.budget'), color: '#F6F3EA' }]} />}
            >
              {/* Two versions: the first if `fundedPrograms.length`, otherwise the second. */}
              {fundedPrograms.length ? (
                <>
                  <UtilizationBars rows={fundedPrograms.slice(0, TOP_N)} />
                  {fundedPrograms.length > TOP_N && <p className="mt-3 text-xs text-muted">{t('charts.more', { shown: localDigits(TOP_N), total: localDigits(fundedPrograms.length) })}</p>}
                </>
              ) : <p className="py-10 text-center text-sm text-muted">{t('charts.noProgrammes')}</p>}
            </ChartCard>
          </div>

          <ProgrammeTable rows={d.by_program} showProvider={user.role === 'admin'} />
          <RegionTable rows={d.by_region} lang={lang} />
        </div>
      )}
    </div>
  );
}

/* ── Filters ─────────────────────────────────────────────────────────── */






// ============================================================================
// FILTER BAR
// ============================================================================
function FilterBar({ filters, range, options, onChange, onReset, lang }) {
  const { t } = useTranslation('analytics');
  // Users can edit "from" and "to" in either order (including shifting a window >3 years).
  // Valid pairs apply immediately; invalid intermediate pairs show an inline hint without snapping back.
  const [draft, setDraft] = useState({ from: filters.from, to: filters.to });
  const [problem, setProblem] = useState(null);


  // Runs when the page opens and when filters.from, filters.to changes.
  useEffect(() => {
    setDraft({ from: filters.from, to: filters.to });
    setProblem(null);
  }, [filters.from, filters.to]);


  const changeDate = (key, value) => {
    const next = { ...draft, [key]: value };
    setDraft(next);

    // While a year is being typed the browser reports years like 0002 or 0202; wait for a full year.
    if (!value || Number(value.slice(0, 4)) < 1900) { setProblem(null); return; }
    const why = rangeProblem(next.from, next.to);

    if (!why) {
      setProblem(null);
      onChange({ from: next.from, to: next.to });
      return;
    }

    setProblem(why);
  };


  const active = filters.program || filters.district || filters.preset !== DEFAULT_PRESET || filters.granularity !== 'auto';



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Card className="mb-4 p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_0.8fr_auto] lg:items-end">
        <Field label={t('filters.programme')} htmlFor="an-program">
          {/* Dropdown: its value is kept in `filters.program`. */}
          <Select id="an-program" value={filters.program} onChange={(e) => onChange({ program: e.target.value })}>
            <option value="">{t('filters.allProgrammes')}</option>
            {(options?.programs || []).map((p) => <option key={p.id} value={String(p.id)}>{p.title}</option>)}
          </Select>
        </Field>

        <Field label={t('filters.region')} htmlFor="an-district">
          {/* Dropdown: its value is kept in `filters.district`. */}
          <Select id="an-district" value={filters.district} onChange={(e) => onChange({ district: e.target.value })}>
            <option value="">{t('filters.allRegions')}</option>
            {(options?.districts || []).map((dname) => (
              <option key={dname} value={dname}>{dname === 'Unknown' ? t('tables.unknown') : districtLabel(dname, lang)}</option>
            ))}
          </Select>
        </Field>

        <Field label={t('filters.period')} htmlFor="an-preset">
          {/* Dropdown: its value is kept in `filters.preset`. */}
          <Select
            id="an-preset"
            value={filters.preset}
            onChange={(e) => {
              const preset = e.target.value;
              onChange(preset === 'custom' ? { preset, from: range.from, to: range.to } : { preset, from: '', to: '' });
            }}
          >
            {/* One option for every item in `PRESETS`. */}
            {PRESETS.map((p) => <option key={p} value={p}>{t(`filters.presets.${p}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('filters.granularity')} htmlFor="an-group">
          <Select id="an-group" value={filters.granularity} onChange={(e) => onChange({ granularity: e.target.value })}>
            {/* The same option repeated for each item of this list. */}
            {['auto', 'week', 'month'].map((g) => <option key={g} value={g}>{t(`filters.${g}`)}</option>)}
          </Select>
        </Field>
        <Button variant="ghost" size="sm" onClick={onReset} disabled={!active} className="justify-self-start lg:mb-1">
          <Icon name="x" className="h-4 w-4" /> {t('filters.reset')}
        </Button>
      </div>

      {filters.preset === 'custom' && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:max-w-md">
          <Field label={t('filters.from')} htmlFor="an-from">
            <Input id="an-from" type="date" value={draft.from} onChange={(e) => changeDate('from', e.target.value)} />
          </Field>
          <Field label={t('filters.to')} htmlFor="an-to">
            <Input id="an-to" type="date" value={draft.to} onChange={(e) => changeDate('to', e.target.value)} />
          </Field>
        </div>
      )}
      {filters.preset === 'custom' && (
        <p className={cx('mt-2 text-xs', problem ? 'text-danger' : 'text-muted')} role={problem ? 'alert' : undefined}>
          {/* Two versions: the first if `problem`, otherwise the second. */}
          {problem ? t(`filters.rangeReason.${problem}`) : t('filters.rangeHint')}
        </p>
      )}
    </Card>
  );
}

/* ── Saved reports ───────────────────────────────────────────────────── */






// ============================================================================
// SAVED REPORTS
// CODE SEGMENT 223 - save / rename / delete for a small list.
// ============================================================================
function SavedReports({ state, filters, active, changed, onOpen, onSaved, onDeleted, lang, programs }) {
  const { t } = useTranslation('analytics');
  const toast = useToast();
  // Remembered while the page is open (changing one redraws it): dialog, name, error, busy.
  const [dialog, setDialog] = useState(null); // { mode: 'save'|'rename'|'delete', report? }
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const list = state.data?.reports || [];


  const open = (mode, report = null) => {
    setDialog({ mode, report });
    setName(mode === 'rename' ? report.name : '');
    setError('');
  };


  const close = () => !busy && setDialog(null);


  async function run(fn, okMsg) {
    setBusy(true);
    setError('');

    // Try it; if the server refuses, show the message.
    try {
      const out = await fn();
      toast(okMsg, 'good');
      state.reload();
      setDialog(null);
      return out;
    } catch (err) {
      setError(err.code === 'REPORT_NAME_TAKEN' ? t('reports.nameTaken') : err.message);
      return null;
    } finally {
      setBusy(false);
    }
  }


  // Sends POST /api/analytics/reports to the server.
  const save = async () => {
    const out = await run(() => api('/analytics/reports', { method: 'POST', body: { name, filters: toStored(filters) } }), t('reports.saved'));
    if (out) onSaved(out.report);
  };


  const rename = () => run(() => api(`/analytics/reports/${dialog.report.id}`, { method: 'PATCH', body: { name } }), t('reports.updated'));


  // Sends DELETE /api/analytics/reports/{id} to the server.
  const remove = async () => {
    const id = dialog.report.id;
    const out = await run(async () => { await api(`/analytics/reports/${id}`, { method: 'DELETE' }); return true; }, t('reports.deleted'));
    if (out) onDeleted(id);
  };


  // Sends PATCH /api/analytics/reports/{id} to the server, then loads the list again.
  const update = async (r) => {
    setBusy(true);

    try {
      await api(`/analytics/reports/${r.id}`, { method: 'PATCH', body: { filters: toStored(filters) } });
      toast(t('reports.updated'), 'good');
      state.reload();
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      setBusy(false);
    }
  };


  const describe = (s) => {
    const f = fromStored(s, 0);
    const rangeText = f.preset === 'custom'
      ? `${f.from ? formatIsoDate(f.from) : '…'} – ${f.to ? formatIsoDate(f.to) : '…'}`
      : t(`filters.presets.${f.preset}`);
    const prog = f.program ? (programs.find((p) => String(p.id) === f.program)?.title || `#${f.program}`) : t('filters.allProgrammes');
    const region = f.district ? districtLabel(f.district, lang) : t('filters.allRegions');
    return `${rangeText} · ${prog} · ${region}`;
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Card className="mb-6 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-forest">{t('reports.title')}</h2>
          <p className="text-xs text-muted">{t('reports.sub')}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {active && changed && (
            <Button size="sm" variant="outline" onClick={() => update(active)} loading={busy}>
              <Icon name="refresh" className="h-4 w-4" /> {t('reports.update')}
            </Button>
          )}
          <Button size="sm" onClick={() => open('save')}>
            <Icon name="bookmark" className="h-4 w-4" /> {active ? t('reports.saveAs') : t('reports.save')}
          </Button>
        </div>
      </div>

      {/* Checked from top to bottom: still loading → loading failed → `list.length === 0` → otherwise the last
          one. */}
      {state.loading && !state.data ? (
        <Skeleton className="mt-3 h-10" />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} className="mt-3" />
      ) : list.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{t('reports.empty')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
          {/* One list item for every item in `list`. */}
          {list.map((r) => {
            const isActive = active?.id === r.id;


            // What is shown on the screen.
            return (
              <li key={r.id} className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5', isActive && 'bg-sage-soft/50')}>
                <button type="button" onClick={() => onOpen(r)} className="min-w-0 basis-full text-left sm:flex-1 sm:basis-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf rounded-md">
                  <p className="truncate text-sm font-semibold text-forest">
                    {r.name}
                    {isActive && <span className="ml-2 rounded-full bg-leaf/10 px-2 py-0.5 text-[11px] font-medium text-leaf">{t('reports.active')}</span>}
                  </p>
                  <p className="truncate text-xs text-muted">{describe(r.filters)}</p>
                </button>
                <div className="-ml-3 flex shrink-0 gap-1 sm:ml-0">
                  {!isActive && <Button size="sm" variant="ghost" onClick={() => onOpen(r)}>{t('reports.load')}</Button>}
                  <Button size="sm" variant="ghost" onClick={() => open('rename', r)}>{t('reports.rename')}</Button>
                  <Button size="sm" variant="ghost" className="text-danger" onClick={() => open('delete', r)}>{t('reports.delete')}</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}



      {/* CODE SEGMENT 224 - (pop-up) Pop-up window. */}
      {/* Also copy from this page: dialog, close, busy, rename, save, name, error, setName, describe, filters. */}
      <Dialog
        open={dialog?.mode === 'save' || dialog?.mode === 'rename'}
        onClose={close}
        title={dialog?.mode === 'rename' ? t('reports.renameTitle') : t('reports.saveTitle')}
        icon="bookmark"
        footer={(
          <>
            <Button variant="ghost" onClick={close} disabled={busy}>{t('reports.cancel')}</Button>
            <Button onClick={dialog?.mode === 'rename' ? rename : save} loading={busy} disabled={!name.trim()}>
              {/* Two versions: the first if `dialog.mode === 'rename'`, otherwise the second. */}
              {dialog?.mode === 'rename' ? t('reports.rename') : t('reports.save')}
            </Button>
          </>
        )}
      >
        {/* Form. */}
        <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) (dialog?.mode === 'rename' ? rename : save)(); }}>
          {dialog?.mode === 'save' && <p className="mb-3 text-sm text-muted">{t('reports.saveBody')}</p>}
          <Field label={t('reports.name')} htmlFor="an-report-name" error={error}>
            <Input id="an-report-name" value={name} maxLength={80} placeholder={t('reports.namePlaceholder')} onChange={(e) => setName(e.target.value)} />
          </Field>
          {dialog?.mode === 'save' && <p className="mt-2 text-xs text-muted">{describe(toStored(filters))}</p>}
        </form>
      </Dialog>
      {/* END OF COPY (pop-up) */}



      {/* CODE SEGMENT 225 - (pop-up) Pop-up window. Open when `dialog.mode === 'delete'` is true. */}
      {/* Also copy from this page: dialog, close, name, busy, remove, error. */}
      <Dialog
        open={dialog?.mode === 'delete'}
        onClose={close}
        title={t('reports.deleteTitle', { name: dialog?.report?.name })}
        icon="alert"
        tone="bad"
        footer={(
          <>
            <Button variant="ghost" onClick={close} disabled={busy}>{t('reports.cancel')}</Button>
            <Button variant="danger" onClick={remove} loading={busy}>{t('reports.delete')}</Button>
          </>
        )}
      >
        <p className="text-sm text-muted">{t('reports.deleteBody')}</p>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </Card>
  );
}

/* ── Tables ──────────────────────────────────────────────────────────── */






// ============================================================================
// TABLES
// ============================================================================
const rateText = (v) => (v === null || v === undefined ? '—' : `${localDigits(v)}%`);




// CODE SEGMENT 226 - a table with totals or percentages.
function ProgrammeTable({ rows, showProvider }) {
  const { t } = useTranslation('analytics');


  // What is shown on the screen: table.
  return (
    <Card className="overflow-hidden">
      <h2 className="px-5 pt-5 font-display text-base font-semibold text-forest">{t('tables.byProgramme')}</h2>



      {/* CODE SEGMENT 227 - (table) Table. */}
      {/* Also copy from this page: rows, showProvider. */}
      <div className="mt-3 overflow-x-auto">
        <table className="stack-table stack-table-grid w-full min-w-[760px] text-sm">
          <thead className="bg-cream/70 text-left text-xs text-muted">
            <tr>
              <th className="px-5 py-2 font-medium">{t('tables.programme')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('tables.applications')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('tables.approved')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('tables.rejected')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('tables.rate')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('tables.budget')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('tables.raised')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('tables.disbursed')}</th>
              <th className="px-5 py-2 text-right font-medium">{t('tables.used')}</th>
            </tr>
          </thead>

          {/* One table row for every item in `rows`. */}
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={9} className="px-5 py-6 text-center text-muted">{t('charts.noProgrammes')}</td></tr>
            )}

            {rows.map((p) => (
              <tr key={p.id} className="border-t border-line">
                <td className="max-w-[280px] px-3 py-2.5 md:px-5">
                  <p className="md:truncate font-medium text-forest" title={p.title}>{p.title}</p>
                  {showProvider && <p className="truncate text-xs text-muted">{p.provider_name}</p>}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums" data-label={t('tables.applications')}>{formatNumber(p.applications)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums" data-label={t('tables.approved')}>{formatNumber(p.approved)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums" data-label={t('tables.rejected')}>{formatNumber(p.rejected)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums" data-label={t('tables.rate')}>{rateText(p.approval_rate)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums" data-label={t('tables.budget')}>{formatTaka(p.total_fund)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums" data-label={t('tables.raised')}>{formatTaka(p.fund_raised)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums" data-label={t('tables.disbursed')}>{formatTaka(p.disbursed_to_date)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums md:px-5" data-label={t('tables.used')}>{rateText(p.utilization)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* END OF COPY (table) */}
    </Card>
  );
}




function RegionTable({ rows, lang }) {
  const { t } = useTranslation('analytics');


  // What is shown on the screen: table.
  return (
    <Card className="overflow-hidden">
      <div className="px-5 pt-5">
        <h2 className="font-display text-base font-semibold text-forest">{t('tables.byRegion')}</h2>
        <p className="text-xs text-muted">{t('tables.byRegionSub')}</p>
      </div>



      {/* CODE SEGMENT 228 - (table) Table. */}
      {/* Also copy from this page: rows, lang. */}
      <div className="mt-3 overflow-x-auto">
        <table className="stack-table stack-table-grid w-full min-w-[560px] text-sm">
          <thead className="bg-cream/70 text-left text-xs text-muted">
            <tr>
              <th className="px-5 py-2 font-medium">{t('tables.district')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('tables.applications')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('tables.approved')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('tables.rejected')}</th>
              <th className="px-3 py-2 text-right font-medium">{t('tables.rate')}</th>
              <th className="px-5 py-2 text-right font-medium">{t('tables.disbursed')}</th>
            </tr>
          </thead>

          {/* One table row for every item in `rows`. */}
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-5 py-6 text-center text-muted">{t('empty.title')}</td></tr>
            )}

            {rows.map((r) => (
              <tr key={r.district} className="border-t border-line">
                <td className="px-3 py-2.5 font-medium text-forest md:px-5">{r.district === 'Unknown' ? t('tables.unknown') : districtLabel(r.district, lang)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums" data-label={t('tables.applications')}>{formatNumber(r.applications)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums" data-label={t('tables.approved')}>{formatNumber(r.approved)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums" data-label={t('tables.rejected')}>{formatNumber(r.rejected)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums" data-label={t('tables.rate')}>{rateText(r.approval_rate)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums md:px-5" data-label={t('tables.disbursed')}>{formatTaka(r.disbursed)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* END OF COPY (table) */}
    </Card>
  );
}






// ============================================================================
// LOADING STATE
// ============================================================================
function LoadingBody() {


  // What is shown on the screen.
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}
      </div>

      {/* The same block repeated for each item of the list below. */}
      <div className="grid gap-5 lg:grid-cols-2">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-72" />)}
      </div>
    </div>
  );
}
