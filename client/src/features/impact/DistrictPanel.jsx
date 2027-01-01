/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ④ Regional Impact Map
 * FR: FR-IM-03 (district detail panel: amounts, upazila chart/table, active programmes,
 *     create campaign), FR-IM-04 (upazila drill-down: disbursed vs unfunded toggle,
 *     breadcrumbs, breakdown table)
 * FIGMA: N2-2 District detail panel · N2-3 Upazila drill-down
 * API: GET /api/impact/districts/:district (fetched by ImpactMap with the page's filters)
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, Chip, StatusPill, cx } from '../../common/components/ui.jsx';
import { ErrorState, Skeleton } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { formatDate, formatNumber, formatTaka } from '../../common/lib/format.js';
import { districtLabel } from '../../common/lib/districts.js';
import { normName } from './LeafletMap.jsx';






// ============================================================================
// WHAT CAN BE SHOWN
// ============================================================================
// LIVE-EDIT measures in the upazila table: each must be returned by districtDetail (server) and named in impact:panel.m.*.
const MEASURES = ['funds_disbursed', 'funds_committed', 'unfunded_eligible'];
const MONEY = new Set(['funds_disbursed', 'funds_committed']);






// ============================================================================
// DETAILS OF THE CHOSEN DISTRICT
// ============================================================================
export default function DistrictPanel({ district, row, detail, base, canCreate, onClose }) {
  const { t, i18n } = useTranslation();
  const [measure, setMeasure] = useState('funds_disbursed');
  const { data: rawData, error, loading, reload } = detail;
  const data = rawData && (!rawData.district || normName(rawData.district) === normName(district)) ? rawData : null;
  const upazilas = data?.upazilas || [];
  const max = Math.max(1, ...upazilas.map((u) => Number(u[measure] || 0)));
  const fmt = (v) => (MONEY.has(measure) ? formatTaka(v) : formatNumber(v));
  const isUnknown = normName(district) === 'unknown';
  const name = isUnknown ? t('impact:panel.unknown') : districtLabel(district, i18n.language);



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Card className="p-5">
      <nav className="flex items-center gap-1 text-xs text-muted" aria-label={t('impact:panel.breadcrumb')}>
        <button type="button" onClick={onClose} className="hover:text-forest hover:underline">{t('impact:panel.bangladesh')}</button>
        <Icon name="chevronRight" className="h-3 w-3" /> <span className="font-semibold text-forest">{name}</span>
        <button type="button" onClick={onClose} className="ml-auto rounded-full p-1 hover:bg-cream" aria-label={t('actions.close')}><Icon name="x" /></button>
      </nav>
      <h2 className="mt-2 text-2xl font-semibold">{name}</h2>

      {/* The same block repeated for each item of the list below. */}
      <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
        {[
          [t('impact:metric.funds_disbursed'), formatTaka(row?.funds_disbursed)],
          [t('impact:metric.funds_committed'), formatTaka(row?.funds_committed)],
          [t('impact:metric.students_supported'), formatNumber(row?.students_supported || 0)],
          [t('impact:metric.unfunded_eligible'), formatNumber(row?.unfunded_eligible || 0)],
        ].map(([k, v]) => <div key={k} className="rounded-xl bg-cream p-3"><p className="text-[11px] text-muted">{k}</p><p className="font-display text-lg font-semibold">{v}</p></div>)}
      </div>

      {/* Block "Upazila breakdown". */}
      <div className="mt-5 flex items-center justify-between">
        <h3 className="font-semibold">{t('impact:panel.upazilas')}</h3>
        <div className="flex flex-wrap gap-1">
          {MEASURES.map((m) => <Chip key={m} active={measure === m} onClick={() => setMeasure(m)}>{t(`impact:panel.m.${m}`)}</Chip>)}
        </div>
      </div>

      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} className="mt-3 py-6" />}
      {loading && !data && <Skeleton className="mt-3 h-32" />}



      {/* CODE SEGMENT 265 - (table) Table with the columns "Upazila". Only if `data && !error`. */}
      {/* Also copy from this page: data, error, measure, upazilas, max, fmt. */}
      {data && !error && (
        <table className="mt-3 w-full text-sm">
          <thead><tr className="label-caps text-left"><th className="py-1.5">{t('impact:panel.upazila')}</th><th className="w-1/2" /><th className="text-right">{t(`impact:panel.m.${measure}`)}</th></tr></thead>

          {/* One table row for every item in `upazilas`. */}
          <tbody>
            {upazilas.map((u) => (
              <tr key={u.upazila}>
                <td className="py-1.5 pr-2">{u.upazila === 'Unknown' ? t('impact:panel.unknown') : u.upazila}</td>
                <td><div className="h-2 rounded-full bg-line"><div className={cx('h-2 rounded-full', measure === 'unfunded_eligible' ? 'bg-amber' : 'bg-leaf')} style={{ width: `${(Number(u[measure] || 0) / max) * 100}%` }} /></div></td>
                <td className="pl-2 text-right font-medium">{fmt(u[measure])}</td>
              </tr>
            ))}
            {upazilas.length === 0 && <tr><td colSpan={3} className="py-3 text-muted">{t('impact:panel.noUpazilas')}</td></tr>}
          </tbody>
        </table>
      )}
      {/* END OF COPY (table) */}

      {/* One list item for every item in `data.programs.slice(0, 5`. Only if `data.programs.length > 0`. */}
      {data?.programs?.length > 0 && (
        <>
          <h3 className="mt-5 font-semibold">{t('impact:panel.programmes')}</h3>



          {/* CODE SEGMENT 266 - (list) One list item for every item in `data.programs.slice(0, 5`. */}
          {/* Also copy from this page: data. */}
          <ul className="mt-2 divide-y divide-line text-sm">
            {data.programs.slice(0, 5).map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1 truncate">{p.title}</span>
                <span className="text-xs text-muted">{formatDate(p.deadline, { day: 'numeric', month: 'short' })}</span>
                <StatusPill status={p.status} />
              </li>
            ))}
          </ul>
          {/* END OF COPY (list) */}
        </>
      )}
      {canCreate && !isUnknown && (
        <Button variant="outline" className="mt-5 w-full" to={`${base}/programmes/new?district=${encodeURIComponent(district)}`}>
          {t('impact:unmet.create', { district: name })}
        </Button>
      )}
    </Card>
  );
}
