/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: Dropout Risk Early Warning
 * FR: FR-M3-05 (risk scoring, follow-up, recommendations)
 * FIGMA: — (no board; follows the review-queue list pattern, DESIGN §3)
 * API: GET /api/dropout/cases · POST /api/dropout/recompute
 * PURPOSE: Students ranked by dropout risk (CGPA trend, attendance, income per
 *          family member) with the factors that drove each score, level and
 *          follow-up-status filters, and a "Re-score now" action.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { Button, Card, Chip, PageHeader, Pill, StatCard } from '../../common/components/ui.jsx';
import { formatDateTime, formatNumber } from '../../common/lib/format.js';
import { FactorChips, LevelPill, useAreaBase } from './dropoutUi.jsx';






// ============================================================================
// LIST OF RISK CASES
// CODE SEGMENT 234 - the cleanest list page to copy: useApi, filter chips, loading, error, empty state and cards.
// ============================================================================
export default function RiskCases() {
  const { t } = useTranslation();
  const toast = useToast();
  const base = useAreaBase();
  // Remembered while the page is open (changing one redraws it): level, status, busy, summary.
  const [level, setLevel] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState(null);

  // Load the data from the server: GET /api/dropout/cases
  const { data, error, loading, reload } = useApi('/dropout/cases', { level, status, limit: 100 });
  const items = data?.items || [];
  const count = (lv) => data?.counts?.[lv] ?? summary?.[lv] ?? items.filter((c) => c.level === lv).length;


  // Asks the server to calculate all scores again and then loads the list.
  const recompute = async () => {
    setBusy(true);

    try {
      const res = await api('/dropout/recompute', { method: 'POST', body: {} });
      setSummary(res);
      toast(t('dropout:list.rescored', { n: formatNumber(res.scored) }));
      reload();
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      setBusy(false);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Dropout risk", with the button "Re-score now" beside it. */}
      <PageHeader title={t('dropout:list.title')} subtitle={t('dropout:list.subtitle')}
        actions={<Button loading={busy} onClick={recompute}><Icon name="refresh" /> {t('dropout:list.recompute')}</Button>} />



      {/* CODE SEGMENT 235 - (number cards) Number cards: "High risk", "Medium risk", "Low risk". */}
      {/* Also copy from this page: data, count. */}
      <div className="mb-5 grid gap-3 sm:grid-cols-3 sm:gap-4">
        <StatCard label={t('dropout:level.high')} value={data ? formatNumber(count('high')) : '—'} hint={t('dropout:list.highHint')} hintTone="bad" />
        <StatCard label={t('dropout:level.medium')} value={data ? formatNumber(count('medium')) : '—'} hintTone="warn" hint={t('dropout:list.mediumHint')} />
        <StatCard label={t('dropout:level.low')} value={data ? formatNumber(count('low')) : '—'} hintTone="good" hint={t('dropout:list.lowHint')} />
      </div>
      {/* END OF COPY (number cards) */}



      {/* CODE SEGMENT 236 - (filters) Filter buttons: "All levels", "Any status". */}
      {/* Also copy from this page: level, setLevel, status, setStatus. */}
      <div className="mb-4 flex flex-wrap gap-2">
        <Chip active={!level} onClick={() => setLevel('')}>{t('dropout:list.allLevels')}</Chip>
        {['high', 'medium', 'low'].map((l) => <Chip key={l} active={level === l} onClick={() => setLevel(l)}>{t(`dropout:level.${l}`)}</Chip>)}
        <span className="mx-1 hidden w-px bg-line sm:block" />
        <Chip active={!status} onClick={() => setStatus('')}>{t('dropout:list.anyStatus')}</Chip>

        {/* The same button repeated for each item of this list. */}
        {['open', 'monitoring', 'resolved'].map((s) => <Chip key={s} active={status === s} onClick={() => setStatus(s)}>{t(`dropout:status.${s}`)}</Chip>)}
      </div>
      {/* END OF COPY (filters) */}

      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={5} />}
      {!error && !loading && items.length === 0 && (
        <EmptyState icon="shield" title={t('dropout:list.emptyTitle')} body={t('dropout:list.emptyBody')}
          action={<Button variant="outline" onClick={recompute} loading={busy}>{t('dropout:list.recompute')}</Button>} />
      )}



      {/* CODE SEGMENT 237 - (list) One card for every item in `items`. */}
      {/* Also copy from this page: items, base. */}
      <div className="space-y-3">
        {items.map((c) => (
          <Card key={c.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3 sm:w-48">
              <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-cream">
                <span className="font-display text-lg font-bold leading-none">{formatNumber(c.score)}</span>
                <span className="text-[10px] text-muted">/100</span>
              </div>
              <LevelPill level={c.level} />
            </div>

            {/* The part that shows "District not set". */}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{c.student_name}</p>
              <p className="text-xs text-muted">{c.district || t('dropout:list.noDistrict')} · {t('dropout:list.scored', { date: formatDateTime(c.computed_at) })}</p>
              <FactorChips factors={c.factors} className="mt-2" />
            </div>

            {/* The part that shows "View case". */}
            <div className="flex items-center gap-3">
              <Pill tone={c.status === 'resolved' ? 'good' : c.status === 'monitoring' ? 'info' : 'neutral'}>{t(`dropout:status.${c.status}`)}</Pill>
              <Button size="sm" variant={c.level === 'high' && c.status === 'open' ? 'primary' : 'outline'} to={`${base}/dropout/${c.id}`}>{t('dropout:list.viewCase')}</Button>
            </div>
          </Card>
        ))}
      </div>
      {/* END OF COPY (list) */}
    </>
  );
}
