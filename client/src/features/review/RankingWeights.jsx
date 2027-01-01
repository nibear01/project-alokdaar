/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ③ Application Review & Smart Selection
 * FR: FR-RS-02 (merit / need / attendance weights, live top-5 preview,
 *     validation when ≠ 100%, reset / save → re-rank)
 * FIGMA: N1-2 Ranking weights settings
 * API: GET/PUT /api/programs/:id/weights · GET /api/programs/:id/applications
 * PURPOSE: Sliders whose total must be exactly 100. The preview re-scores the
 *          current applicants in the browser from their stored normalised
 *          inputs, so the provider sees rank movement before saving; saving
 *          re-ranks server-side in one transaction.
 */
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, PageHeader, Pill, cx } from '../../common/components/ui.jsx';
import { Banner, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { displayName, formatNumber, localDigits } from '../../common/lib/format.js';
import { PART_COLORS, PART_KEYS, rescore, useAreaBase } from './shared.jsx';






// ============================================================================
// RANKING WEIGHTS
// ============================================================================
// What the Reset button restores. Keep equal to DEFAULT_WEIGHTS in server ranking/repository.js.
const DEFAULTS = { merit: 40, need: 40, attendance: 20 };




// CODE SEGMENT 285 - sliders that must add up to 100, with a live preview.
export default function RankingWeights() {
  const { programId } = useParams();
  const { t } = useTranslation();
  const toast = useToast();
  const base = useAreaBase();

  // Load the data from the server: GET /api/programs/{programId}/weights
  const current = useApi(`/programs/${programId}/weights`);

  // Load the data from the server: GET /api/programs/{programId}/applications
  const apps = useApi(`/programs/${programId}/applications`, { limit: 100, sort: 'rank' });
  // Remembered while the page is open (changing one redraws it): weights, busy, failure.
  const [weights, setWeights] = useState(DEFAULTS);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);


  // Runs when the page opens and when current.data changes.
  useEffect(() => { if (current.data?.weights) setWeights(current.data.weights); }, [current.data]);

  // "valid" disables Save while the total isn't 100; the server checks again and answers 400 WEIGHTS_SUM.
  const total = PART_KEYS.reduce((s, k) => s + Number(weights[k] || 0), 0);
  const valid = total === 100;

  // Live preview: rank everyone (non-withdrawn) by the draft weights.
  // Works out the new order in the browser. Nothing is saved until the button is pressed.
  const preview = useMemo(() => {
    const list = (apps.data?.applications || []).filter((a) => a.status !== 'withdrawn' && a.breakdown);

    return list
      .map((a) => ({ ...a, preview: rescore(a.breakdown, weights) }))
      .sort((a, b) => b.preview - a.preview)
      .map((a, i) => ({ ...a, newRank: i + 1, move: (a.rank ?? i + 1) - (i + 1) }));
  }, [apps.data, weights]);

  // LIVE-EDIT show more applicants in the preview: change 5 (and the "top 5" wording in the locales).
  const top5 = preview.slice(0, 5);
  const movers = preview.filter((a) => a.move !== 0).length;

  const setPart = (k, v) => setWeights((w) => ({ ...w, [k]: Math.max(0, Math.min(100, Math.round(Number(v) || 0))) }));



  // ==========================================================================
  // SAVE
  // ==========================================================================
  const save = async () => {
    setBusy(true);
    setFailure(null);

    try {
      const res = await api(`/programs/${programId}/weights`, { method: 'PUT', body: weights });
      toast(t('review:weights.saved', { n: formatNumber(res.applications_ranked ?? 0) }));
      current.reload();
      apps.reload();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };


  // Loading failed: show the error and a "try again" button.
  if (current.error) return <ErrorState error={current.error} onRetry={current.reload} />;



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Ranking weights", with the button "Review queue" beside it. */}
      <PageHeader title={t('review:weights.title')} subtitle={t('review:weights.subtitle')}
        actions={<Button variant="outline" size="sm" to={`${base}/review/${programId}`}><Icon name="chevronLeft" className="h-3.5 w-3.5" /> {t('nav.reviewQueue')}</Button>} />
      {failure && <Banner className="mb-4" title={failure.message}>{failure.code}</Banner>}

      {/* One of these is shown: still loading → the real content. */}
      {!current.data ? <SkeletonRows rows={4} /> : (
        <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
          {/* One block for every item in `PART_KEYS`. */}
          <Card className="p-6">
            {PART_KEYS.map((k) => (
              <div key={k} className="mb-6">
                <div className="flex items-center justify-between">
                  <label htmlFor={`w-${k}`} className="font-medium">{t(`review:part.long.${k}`)}</label>
                  <div className="flex items-center gap-1">
                    <input type="number" min="0" max="100" value={weights[k]} onChange={(e) => setPart(k, e.target.value)}
                      aria-label={t(`review:part.long.${k}`)} className="w-16 rounded-lg border border-line px-2 py-1 text-right font-display text-lg font-semibold" />
                    <span className="font-display text-lg font-semibold">%</span>
                  </div>
                </div>
                <input id={`w-${k}`} type="range" min="0" max="100" value={weights[k]} onChange={(e) => setPart(k, e.target.value)}
                  className={cx('mt-3 w-full', k === 'need' ? 'accent-amber' : k === 'merit' ? 'accent-leaf' : 'accent-sage-deep')} />
                <p className="mt-1 text-xs text-muted">{t(`review:weights.hint.${k}`)}</p>
              </div>
            ))}

            {/* The part that shows "Total". */}
            <div className={cx('flex items-center justify-between rounded-xl border px-4 py-3', valid ? 'border-leaf/20 bg-sage-soft' : 'border-danger/20 bg-danger-soft')}>
              <span className="font-medium">{t('review:weights.total')}</span>
              <span className={cx('font-display text-2xl font-semibold', valid ? 'text-leaf' : 'text-danger')}>
                {localDigits(total)}% {valid && <span className="ml-1 text-xs">✓ {t('review:weights.valid')}</span>}
              </span>
            </div>

            {/* Message box: "Error — total …%". Only if `!valid`. */}
            {!valid && (
              <Banner className="mt-3" title={t('review:weights.errorTotal', { n: localDigits(total) })}>
                {total > 100 ? t('review:weights.reduce', { n: localDigits(total - 100) }) : t('review:weights.increase', { n: localDigits(100 - total) })}
              </Banner>
            )}

            {/* Buttons: "Reset to default (40/40/20)", "Save & re-rank … applications". */}
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setWeights(DEFAULTS)}>{t('review:weights.reset')}</Button>
              <Button disabled={!valid} loading={busy} onClick={save}>{t('review:weights.save', { n: formatNumber(preview.length) })}</Button>
            </div>
          </Card>

          {/* Card "Live preview — new top 5". */}
          <Card className="h-fit p-6">
            <h2 className="text-lg font-semibold">{t('review:weights.preview')}</h2>
            <p className="text-xs text-muted">{t('review:weights.previewSub')}</p>
            <div className="mt-3 flex h-2 overflow-hidden rounded-full">
              {PART_KEYS.map((k) => <div key={k} className={PART_COLORS[k]} style={{ width: `${total ? (weights[k] / total) * 100 : 0}%` }} />)}
            </div>

            {/* One of these is shown: still loading → the real content. */}
            {apps.loading ? <SkeletonRows rows={5} /> : (
              <ol className="mt-4 space-y-2">
                {/* One list item for every item in `top5`. */}
                {top5.map((a) => (
                  <li key={a.id} className={cx('flex items-center gap-3 rounded-xl border px-3 py-2.5',
                    a.move > 0 ? 'border-leaf/20 bg-sage-soft/60' : a.move < 0 ? 'border-danger/20 bg-danger-soft/60' : 'border-line')}>
                    <span className="w-6 font-display text-lg font-semibold">{formatNumber(a.newRank)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{displayName(a.student.name)}</p>
                      <p className="text-xs text-muted">{formatNumber(a.preview, 1)}</p>
                    </div>

                    {/* Checked from top to bottom: `a.move === 0` → `a.move > 0` → otherwise the last one. */}
                    {a.move === 0 ? <Pill>{t('review:weights.noChange')}</Pill>
                      : a.move > 0 ? <Pill tone="good" icon="arrowUp">{t('review:weights.up', { n: formatNumber(a.move) })}</Pill>
                        : <Pill tone="bad" icon="arrowDown">{t('review:weights.down', { n: formatNumber(-a.move) })}</Pill>}
                  </li>
                ))}
                {top5.length === 0 && <li className="text-sm text-muted">{t('review:queue.empty')}</li>}
              </ol>
            )}

            {/* Message box: "… applicants would change position with these…". Only if `movers > 0`. */}
            {movers > 0 && <Banner tone="warn" className="mt-4">{t('review:weights.movers', { n: formatNumber(movers) })}</Banner>}
          </Card>
        </div>
      )}
    </>
  );
}
