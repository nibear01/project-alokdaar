/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ③ Application Review & Smart Selection
 * FR: FR-RS-01 (breakdown bar), FR-RS-02/03 (score parts)
 * PURPOSE: Pieces reused across the review screens — segmented score bar,
 *          score-part helpers, programme picker, and the /provider vs /admin
 *          base path (both roles use these screens).
 */
import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { Select, cx } from '../../common/components/ui.jsx';
import { localDigits } from '../../common/lib/format.js';






// ============================================================================
// SCORE PARTS AND LINKS
// ============================================================================
// The order here is the order of the sliders, the bar segments and scoreParts().
// LIVE-EDIT bar colours: change PART_COLORS. New part: see the steps above computeScore in server ranking/scoring.js.
export const PART_KEYS = ['merit', 'need', 'attendance'];
export const PART_COLORS = { merit: 'bg-leaf', need: 'bg-amber', attendance: 'bg-[#2F5A9E]' };




/** '/provider' or '/admin' — all links inside these screens go through this. */
export function useAreaBase() {
  const { user } = useAuth();
  return user?.role === 'admin' ? '/admin' : '/provider';
}






// ============================================================================
// WORK WITH THE SCORE
// ============================================================================
/** Normalised 0–100 inputs + weighted points per part from a stored breakdown. */
export function scoreParts(breakdown) {
  const b = breakdown || {};

  return PART_KEYS.map((key) => ({
    key,
    weight: Number(b[key]?.weight ?? 0),
    normalized: Number(b[key]?.normalized ?? b[key]?.raw ?? 0),
    points: Number(b[key]?.points ?? 0),
  }));
}




/** Re-score from stored normalised inputs with new weights (live preview, FR-RS-02). */
export function rescore(breakdown, weights) {
  return scoreParts(breakdown).reduce((sum, p) => sum + (p.normalized * Number(weights[p.key] || 0)) / 100, 0);
}






// ============================================================================
// SCORE BAR
// CODE SEGMENT 305 - a coloured bar made of several parts.
// ============================================================================
/** Colour-coded breakdown bar with 2px white gaps + earned points legend (UX-35). */
export function ScoreBar({ breakdown, showLegend = true, className }) {
  const { t } = useTranslation();
  const parts = scoreParts(breakdown);
  const total = parts.reduce((s, p) => s + p.points, 0) || 1;
  const byKey = Object.fromEntries(parts.map((p) => [p.key, localDigits(Math.round(p.points))]));


  // What is shown on the screen.
  return (
    <div className={className}>
      {/* One block for every item in `parts`. */}
      <div className="flex h-2.5 w-full min-w-[120px] gap-0.5 overflow-hidden rounded-full bg-white" aria-hidden>
        {parts.map((p) => (
          <div
            key={p.key}
            className={cx(PART_COLORS[p.key], 'first:rounded-l-full last:rounded-r-full')}
            style={{ width: `${(p.points / total) * 100}%` }}
          />
        ))}
      </div>
      {showLegend && (
        <p className="mt-1 whitespace-nowrap text-xs text-muted tabular-nums">
          {t('review:detail.scorePoints', { merit: byKey.merit ?? localDigits(0), need: byKey.need ?? localDigits(0), attendance: byKey.attendance ?? localDigits(0) })}
        </p>
      )}
    </div>
  );
}






// ============================================================================
// CHOOSE A PROGRAMME
// ============================================================================
/** Programmes owned by the provider (or all, for admin). */
export function useProgrammes() {
  const { user } = useAuth();
  return useApi('/programs', { mine: user?.role === 'provider' ? 'true' : undefined, limit: 100 });
}




// CODE SEGMENT 306 - a drop-down list filled from the API.
export function ProgrammeSelect({ value, onChange, className, includeAll = false }) {
  const { t } = useTranslation();
  const { data } = useProgrammes();
  const list = data?.programs || [];


  // What is shown on the screen: dropdown "Programme".
  return (
    <Select aria-label={t('review:common.programme')} value={value || ''} onChange={(e) => onChange(e.target.value)}
      className={cx('w-auto max-w-xs rounded-full py-2 text-xs', className)}>
      {includeAll && <option value="">{t('review:common.allProgrammes')}</option>}
      {!includeAll && !value && <option value="">{t('review:common.pickProgramme')}</option>}

      {/* One option for every item in `list`. */}
      {list.map((p) => <option key={p.id} value={p.id}>{t('review:common.programmeLabel', { title: p.title })} · {t(`status.${p.status}`)}</option>)}
    </Select>
  );
}
