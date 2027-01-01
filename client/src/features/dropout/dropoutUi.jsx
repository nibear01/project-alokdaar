/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: Dropout Risk Early Warning
 * FR: FR-M3-05 (shared pieces)
 * PURPOSE: Level pill, factor chips with their points, and the /provider vs
 *          /admin base path (both roles use the same screens).
 */
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Pill, cx } from '../../common/components/ui.jsx';
import { formatNumber } from '../../common/lib/format.js';






// ============================================================================
// SMALL PIECES USED BY BOTH PAGES
// ============================================================================
const LEVEL_TONE = { high: 'bad', medium: 'warn', low: 'good' };




// CODE SEGMENT 238 - a coloured label for low / medium / high.
export function LevelPill({ level }) {
  const { t } = useTranslation();
  return <Pill tone={LEVEL_TONE[level] || 'neutral'} dot>{t(`dropout:level.${level}`)}</Pill>;
}




export function FactorChips({ factors = [], className }) {
  const { t } = useTranslation();
  if (!factors.length) return <p className={cx('text-xs text-muted', className)}>{t('dropout:factor.none')}</p>;


  // What is shown on the screen: one block for every item in `factors`.
  return (
    <div className={cx('flex flex-wrap gap-1.5', className)}>
      {/* One block for every item in `factors`. */}
      {factors.map((f, i) => (
        <span key={i} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px]">
          {t(`dropout:factor.${f.factor}`, { value: typeof f.value === 'number' ? formatNumber(f.value) : f.value })}
          <span className="font-semibold text-danger">+{formatNumber(f.points)}</span>
        </span>
      ))}
    </div>
  );
}




// Admin and provider use the same pages. This gives the right start of the link for each.
export function useAreaBase() {
  const { pathname } = useLocation();
  return pathname.startsWith('/admin') ? '/admin' : '/provider';
}
