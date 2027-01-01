/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ④ Regional Impact Map
 * FR: FR-IM-01 (summary cards, metric tabs, programme/provider/date filters, Leaflet map,
 *     top districts, "where the need is unmet" → create campaign),
 *     FR-IM-02 (Bangla via the shared language toggle — district names + digits),
 *     FR-IM-03/04 (district panel, see DistrictPanel.jsx), FR-IM-05 (mobile layout),
 *     FR-IM-07 (loading / no data / error with table fallback + retry + CSV)
 * FIGMA: N2-1 Regional impact map (EN + Bangla) · N2-4 mobile · N2-5 states
 *     FR-IM-08 (Leaflet map + heatmap layer, see LeafletMap.jsx)
 * API: GET /api/impact/summary (+ format=csv) · GET /api/impact/districts/:d · GET /api/impact/providers
 *      GET /api/programs
 * NOTE: "Funds disbursed" is money actually paid out (disbursement ledger);
 *       "Funds committed" is approved awards (approved × amount per student).
 */
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { downloadFile } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import ProgressButton from '../../common/components/ProgressButton.jsx';
import { Button, Card, Chip, Input, PageHeader, Select, StatCard, Tabs, cx } from '../../common/components/ui.jsx';
import { useProgressAction } from '../../common/hooks/useProgressAction.js';
import { EmptyState, ErrorState, Skeleton, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import SegmentedControl from '../../common/components/SegmentedControl.jsx';
import { formatNumber, formatTaka, formatTakaShort, localDigits } from '../../common/lib/format.js';
import { districtLabel } from '../../common/lib/districts.js';
import { DISTRICT_SHAPES } from './DistrictMap.jsx';
import DistrictPanel from './DistrictPanel.jsx';
import LeafletMap, { normName, upazilaKey } from './LeafletMap.jsx';






// ============================================================================
// WHAT CAN BE SHOWN ON THE MAP
// CODE SEGMENT 267 - a new number on the map: return it from byDistrict() on the server, then add its key here and
//          its text in the impact locale files.
// ============================================================================
// Tabs above the map; each name is a column returned by server impact/repository.js byDistrict.
// LIVE-EDIT tab order: reorder this list. First tab shown: useState('students_supported') below.
const METRICS = ['funds_disbursed', 'funds_committed', 'students_supported', 'unfunded_eligible', 'funds_raised'];
const MONEY = new Set(['funds_disbursed', 'funds_committed', 'funds_raised']);




// Date boxes are Bangladesh calendar days.
const toIso = (d, end) => (d ? `${d}T${end ? '23:59:59' : '00:00:00'}+06:00` : undefined);




// LIVE-EDIT how many of the neediest districts get a pulsing ring.
const HOTSPOTS = 3;






// ============================================================================
// THE PAGE: FILTERS AND DATA
// ============================================================================
export default function ImpactMap() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();
  const base = user.role === 'admin' ? '/admin' : '/provider';
  const isAdmin = user.role === 'admin';
  // Remembered while the page is open (changing one redraws it): metric, mode, programId, providerId, from, to,
  // view, selected.
  const [metric, setMetric] = useState('students_supported');
  const [mode, setMode] = useState('both');
  const [programId, setProgramId] = useState('');
  const [providerId, setProviderId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [view, setView] = useState('map');
  const [selected, setSelected] = useState(null);
  const badRange = Boolean(from && to && from > to);

  const query = {
    program_id: programId || undefined,
    provider_id: isAdmin && providerId ? providerId : undefined,
    from: toIso(from),
    to: toIso(to, true),
  };

  // Load the data from the server: GET /api/impact/summary
  const { data, error, loading, reload } = useApi(badRange ? null : '/impact/summary', query);

  // Load the data from the server: GET /api/programs
  const programs = useApi('/programs', { mine: user.role === 'provider' ? 'true' : undefined, limit: 100 });

  // Load the data from the server: GET /api/impact/providers
  const providers = useApi(isAdmin ? '/impact/providers' : null);

  // Load the data from the server: GET /api/impact/districts/…
  const detail = useApi(!badRange && selected ? `/impact/districts/${encodeURIComponent(selected)}` : null, query);
  const programOptions = (programs.data?.programs || []).filter((p) => !providerId || String(p.provider_id) === String(providerId));
  const select = useCallback((d) => setSelected(d || null), []);



  // ==========================================================================
  // NUMBERS WORKED OUT FROM THE DATA
  // ==========================================================================
  const rows = data?.by_district || [];
  const known = rows.filter((r) => r.district && normName(r.district) !== 'unknown');
  const fmt = (v) => (MONEY.has(metric) ? formatTaka(v) : formatNumber(v));

  // Calculated again only when known, metric changes.
  const values = useMemo(() => {
    const m = new Map();

    for (const r of known) {
      const k = normName(r.district);
      m.set(k, (m.get(k) || 0) + Number(r[metric] || 0));
    }

    return m;
  }, [known, metric]);

  const total = (k) => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
  const reached = known.filter((r) => Number(r.students_supported) > 0 || Number(r.donations) > 0 || Number(r.funds_disbursed) > 0).length;

  // LIVE-EDIT length of the "top districts" list: change 5 at the end of this line.
  const top = [...known].sort((a, b) => Number(b[metric]) - Number(a[metric])).filter((r) => Number(r[metric]) > 0).slice(0, 5);
  const byNeed = [...known].sort((a, b) => Number(b.unfunded_eligible) - Number(a.unfunded_eligible));
  const neediest = byNeed[0];

  // Calculated again only when data changes.
  const hotspots = useMemo(() => byNeed.filter((r) => Number(r.unfunded_eligible) > 0).slice(0, HOTSPOTS).map((r) => r.district), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const matchedDetailData = detail.data && normName(detail.data.district) === normName(selected) ? detail.data : null;

  // Calculated again only when badRange, detail, matchedDetailData, selected changes.
  const panelDetail = useMemo(
    () => ({
      ...detail,
      data: matchedDetailData,
      loading: !badRange && (detail.loading || (Boolean(selected) && !matchedDetailData && !detail.error)),
    }),
    [badRange, detail, matchedDetailData, selected],
  );

  // Calculated again only when matchedDetailData, metric, selected changes.
  const upazilaValues = useMemo(() => {
    const m = new Map();

    for (const u of matchedDetailData?.upazilas || []) {
      if (u[metric] === undefined) continue;
      const k = upazilaKey(u.upazila, selected);
      m.set(k, (m.get(k) || 0) + Number(u[metric] || 0));
    }

    return m;
  }, [matchedDetailData, metric, selected]);

  const empty = !loading && !error && !badRange && rows.every((r) => (
    !Number(r.students_supported)
    && !Number(r.unfunded_eligible)
    && !Number(r.funds_raised)
    && !Number(r.funds_disbursed)
    && !Number(r.funds_committed)
  ));

  const selectedRow = rows.find((r) => normName(r.district) === normName(selected));
  const unmapped = rows.filter((r) => !DISTRICT_SHAPES.some(([name]) => normName(name) === normName(r.district)));



  // ==========================================================================
  // BUTTONS
  // ==========================================================================
  const csv = useProgressAction();


  const exportCsv = () => {
    if (badRange) return;

    csv.run(
      () => downloadFile('/impact/summary', { ...query, format: 'csv' }, 'impact-by-district.csv'),
      (err) => toast(err.message, 'bad'),
    );
  };


  const resetFilters = () => { setProgramId(''); setProviderId(''); setFrom(''); setTo(''); };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Regional impact map". */}
      <PageHeader title={t('impact:title')} subtitle={t('impact:subtitle')}
        actions={<ProgressButton variant="outline" size="sm" icon="download" label={t('actions.exportCsv')} state={csv.state} onClick={exportCsv} disabled={badRange} />} />

      {/* Filters */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {/* Dropdown "Provider": its value is kept in `providerId`. Only if `isAdmin`. */}
        {isAdmin && (
          <Select aria-label={t('impact:filters.provider')} value={providerId} onChange={(e) => { setProviderId(e.target.value); setProgramId(''); }} className="w-auto max-w-xs rounded-full py-2 text-xs">
            <option value="">{t('impact:filters.allProviders')}</option>
            {(providers.data?.providers || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        )}

        {/* Dropdown "Programme": its value is kept in `programId`. */}
        <Select aria-label={t('impact:filters.programme')} value={programId} onChange={(e) => setProgramId(e.target.value)} className="w-auto max-w-xs rounded-full py-2 text-xs">
          <option value="">{t('impact:filters.allProgrammes')}</option>
          {programOptions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </Select>
        <label className="flex items-center gap-1 text-xs text-muted">{t('impact:filters.from')}
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-auto rounded-full py-1.5 text-xs" /></label>
        <label className="flex items-center gap-1 text-xs text-muted">{t('impact:filters.to')}
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-auto rounded-full py-1.5 text-xs" /></label>
        {badRange && <span className="text-xs text-danger">{t('impact:filters.badRange')}</span>}
        {(programId || providerId || from || to) && <Chip onClick={resetFilters}>{t('actions.reset')} <Icon name="x" className="h-3 w-3" /></Chip>}
      </div>

      {/* Summary cards */}
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Two versions: the first if `loading && !data`, otherwise the second. */}
        {loading && !data ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />) : (
          <>
            <StatCard label={t('impact:metric.funds_disbursed')} value={formatTakaShort(total('funds_disbursed'))} hint={t('impact:cards.disbursedHint', { amount: formatTakaShort(total('funds_committed')) })} />
            <StatCard label={t('impact:metric.students_supported')} value={formatNumber(total('students_supported'))} hint={t('impact:cards.raisedHint', { amount: formatTakaShort(total('funds_raised')) })} />
            <StatCard label={t('impact:cards.reached')} value={t('impact:cards.ofDistricts', { n: localDigits(reached) })} />

            {/* Number card "Unfunded eligible". */}
            <StatCard label={t('impact:metric.unfunded_eligible')} value={formatNumber(total('unfunded_eligible'))} hintTone="warn"
              hint={neediest && Number(neediest.unfunded_eligible) > 0 ? t('impact:cards.highestIn', { district: districtLabel(neediest.district, i18n.language) }) : null} />
          </>
        )}
      </div>



      {/* CODE SEGMENT 268 - (table) Table with the columns "District". */}
      {/* Also copy from this page: metric, setMetric, view, setView, error, reload, csv, exportCsv, badRange,
          loading, data, empty, …. */}
      <div className="grid gap-5 xl:grid-cols-[1fr_360px] [&>*]:min-w-0">
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            {/* Tabs: the chosen one is kept in `metric`. */}
            <Tabs value={metric} onChange={setMetric} tabs={METRICS.map((m) => ({ value: m, label: t(`impact:metric.${m}`) }))} className="min-w-0 max-w-full border-0" />

            <SegmentedControl
              value={view}
              onChange={setView}
              ariaLabel={t('impact:view.label')}
              options={['map', 'table'].map((v) => ({
                value: v,
                label: (
                  <span className="inline-flex items-center gap-1">
                    <Icon name={v === 'map' ? 'map' : 'list'} className="h-3.5 w-3.5" />
                    {t(`impact:view.${v}`)}
                  </span>
                ),
              }))}
            />
          </div>
          <h2 className="mb-4 font-semibold">{t('impact:mapTitle', { metric: t(`impact:metric.${metric}`) })}</h2>

          {/* Loading failed: show the error and a "try again" button. */}
          {error && (
            <ErrorState error={error} onRetry={reload}>
              <ProgressButton variant="outline" icon="download" label={t('actions.exportCsv')} state={csv.state} onClick={exportCsv} disabled={badRange} />
            </ErrorState>
          )}

          {/* Still loading: show grey placeholders. */}
          {!error && loading && !data && (
            <Skeleton className="h-[460px] md:h-[560px]" aria-busy="true" />
          )}
          {!error && empty && (
            <EmptyState icon="map" title={t('impact:empty.title')} body={t('impact:empty.body')}
              action={<Button variant="outline" onClick={resetFilters}>{t('impact:empty.reset')}</Button>} className="border-0 shadow-none" />
          )}

          {/* Shown: only on small screens (phones). */}
          {!error && data && !empty && view === 'map' && (
            <>
              {/* Leaflet Map (its own component). */}
              <LeafletMap
                values={values}
                upazilaValues={upazilaValues}
                mode={mode}
                onModeChange={setMode}
                need={metric === 'unfunded_eligible'}
                selected={selected}
                onSelect={select}
                formatValue={fmt}
                hotspots={hotspots}
              />

              {/* Shown: only on small screens (phones). */}
              <p className="mt-2 text-xs text-muted sm:hidden">{t('impact:map.hintTouch')}</p>
              <p className="mt-2 hidden text-xs text-muted sm:block">{t('impact:map.hint')}</p>
              {unmapped.length > 0 && <p className="mt-2 text-xs text-muted">{t('impact:legend.unmapped', { n: localDigits(unmapped.length), list: unmapped.map((r) => (normName(r.district) === 'unknown' ? t('impact:panel.unknown') : r.district)).join(', ') })}</p>}
            </>
          )}

          {/* Table with the columns "District". */}
          {!error && data && !empty && view === 'table' && (
            <div className="overflow-x-auto">
              <table className="stack-table stack-table-grid w-full min-w-[560px] text-sm">
                <thead><tr className="label-caps text-left"><th className="py-2">{t('impact:table.district')}</th>{METRICS.map((m) => <th key={m} className="text-right">{t(`impact:metric.${m}`)}</th>)}</tr></thead>

                <tbody className="divide-y divide-line">
                  {[...rows].sort((a, b) => Number(b[metric]) - Number(a[metric])).map((r) => {
                    const activeRow = normName(selected) === normName(r.district);
                    const dName = normName(r.district) === 'unknown' ? t('impact:panel.unknown') : districtLabel(r.district, i18n.language);


                    // What is shown on the screen: one block for every item in `METRICS`.
                    return (
                      <tr key={r.district} className={cx('hover:bg-cream', activeRow && 'bg-sage-soft/50')}>
                        <td className="py-2 font-medium">
                          <button
                            type="button"
                            aria-pressed={activeRow}
                            onClick={() => setSelected(r.district)}
                            className="text-left hover:underline"
                          >
                            {dName}
                          </button>
                        </td>

                        {/* One block for every item in `METRICS`. */}
                        {METRICS.map((m) => <td key={m} className="text-right tabular-nums" data-label={t(`impact:metric.${m}`)}>{MONEY.has(m) ? formatTaka(r[m]) : formatNumber(r[m])}</td>)}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-5">
          {/* Two versions: the first if `selected`, otherwise the second. */}
          {selected ? (
            <DistrictPanel key={selected} district={selected} row={selectedRow} detail={panelDetail} base={base} canCreate={user.role === 'provider'} onClose={() => setSelected(null)} />
          ) : (
            <Card className="p-5">
              <h2 className="text-lg font-semibold">{t('impact:top')}</h2>

              {/* One list item for every item in `top`. */}
              <ol className="mt-3 space-y-2.5">
                {top.map((r, i) => (
                  <li key={r.district}>
                    <button type="button" onClick={() => setSelected(r.district)} className="flex w-full items-center gap-3 text-left text-sm hover:underline">
                      <span className={cx('h-3.5 w-3.5 rounded', i === 0 ? 'bg-map-5' : i < 3 ? 'bg-map-4' : 'bg-map-3')} />
                      <span className="flex-1">{districtLabel(r.district, i18n.language)}</span>
                      <span className="font-semibold">{fmt(r[metric])}</span>
                    </button>
                  </li>
                ))}
                {!loading && top.length === 0 && <li className="text-sm text-muted">{t('impact:noTop')}</li>}
              </ol>
            </Card>
          )}

          {/* Card "Where the need is unmet". */}
          {neediest && Number(neediest.unfunded_eligible) > 0 && (
            <Card className="border-amber/30 bg-amber-soft/40 p-5">
              <span className="rounded-full bg-amber-soft px-2.5 py-0.5 text-xs font-medium text-amber-ink">{t('impact:unmet.badge')}</span>
              <h2 className="mt-3 text-lg font-semibold">{t('impact:unmet.title')}</h2>
              <p className="mt-1 text-sm text-muted">{t('impact:unmet.body', { district: districtLabel(neediest.district, i18n.language), n: formatNumber(neediest.unfunded_eligible) })}</p>
              {user.role === 'provider' && (
                <Button variant="outline" className="mt-4 w-full" to={`${base}/programmes/new?district=${encodeURIComponent(neediest.district)}`}>
                  {t('impact:unmet.create', { district: districtLabel(neediest.district, i18n.language) })}
                </Button>
              )}
            </Card>
          )}
        </div>
      </div>
      {/* END OF COPY (table) */}
    </>
  );
}
