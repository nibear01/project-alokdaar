/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ④ Regional Impact Map
 * FR: FR-IM-01 (district map with colour scale), FR-IM-05 (scales to mobile),
 *     FR-IM-07 (loading silhouette), FR-IM-08 (geographic map — replaces the v1 tile cartogram)
 * FIGMA: N2-1 map panel — same green scale low → high, district codes, amber selection ring
 * PURPOSE: Choropleth of Bangladesh's 64 districts drawn from real boundaries
 *          (bdDistricts.js — geoBoundaries / BBS, CC BY 3.0 IGO). Every district
 *          is a focusable button (Enter/Space selects) with a hover tooltip;
 *          the page also keeps a table view as the accessible fallback.
 */
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../../common/components/ui.jsx';
import { districtLabel } from '../../common/lib/districts.js';
import { DISTRICT_SHAPES, VIEWBOX } from './bdDistricts.js';

export { DISTRICT_SHAPES };






// ============================================================================
// COLOURS
// ============================================================================
const FILL = ['fill-map-0', 'fill-map-1', 'fill-map-2', 'fill-map-3', 'fill-map-4', 'fill-map-5'];
const SWATCH = ['bg-map-0', 'bg-map-1', 'bg-map-2', 'bg-map-3', 'bg-map-4', 'bg-map-5'];




const norm = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');




/** 0 → lightest, max → darkest; 6 steps. */
// Turns a number into one of 6 colour steps, compared with the highest number.
export function bucketOf(value, max) {
  if (!value || !max) return 0;
  return Math.min(5, Math.max(1, Math.ceil((value / max) * 5)));
}






// ============================================================================
// LEGEND AND MAP CREDIT
// ============================================================================
export function Legend({ className }) {
  const { t } = useTranslation();


  // What is shown on the screen: one block for every item in `SWATCH`.
  return (
    <div className={cx('flex items-center gap-1.5 text-[11px] text-muted', className)}>
      <span>{t('impact:legend.low')}</span>
      {SWATCH.map((c) => <span key={c} className={cx('h-3 w-5 rounded', c)} />)}
      <span>{t('impact:legend.high')}</span>
    </div>
  );
}




/** Credit line required by the boundary data licence. */
export function MapAttribution({ className }) {
  const { t } = useTranslation();


  // What is shown on the screen.
  return (
    <p className={cx('text-[10px] text-muted', className)}>
      {t('impact:legend.source')}{' '}
      <a href="https://www.geoboundaries.org/" target="_blank" rel="noreferrer" className="underline hover:text-forest">geoBoundaries</a>
      {' '}(BBS / OCHA, CC BY 3.0 IGO)
    </p>
  );
}






// ============================================================================
// THE MAP
// CODE SEGMENT 264 - colour the 64 districts by any number: pass `values` as a Map of district name to number.
// ============================================================================
/**
 * @param values      Map<lower-case district name, number>
 * @param selected    district name
 * @param decorative  neutral silhouette, no interaction (landing page)
 * @param loading     pulsing silhouette while data loads
 */
export default function DistrictMap({
  values = new Map(), selected, onSelect, formatValue = String, decorative = false, loading = false, showLabels = true, scaleMax, baseFill = 'fill-map-0', className,
}) {
  const { i18n } = useTranslation();
  const wrap = useRef(null);
  // Remembered while the page is open (changing one redraws it): hover.
  const [hover, setHover] = useState(null); // { name, x, y }
  const max = scaleMax ?? Math.max(0, ...values.values());
  const interactive = !decorative && !loading;

  // Draw the selected district last so its outline sits on top of its neighbours.
  const shapes = [...DISTRICT_SHAPES].sort(([a], [b]) => (norm(a) === norm(selected) ? 1 : norm(b) === norm(selected) ? -1 : 0));


  const moveTip = (name) => (e) => {
    const box = wrap.current?.getBoundingClientRect();
    if (box) setHover({ name, x: e.clientX - box.left, y: e.clientY - box.top });
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div ref={wrap} className={cx('relative mx-auto w-full', className || 'max-w-[500px]')}>
      {/* One block for every item in `shapes`. */}
      <svg viewBox={VIEWBOX} className={cx('h-auto w-full', loading && 'animate-pulse')} role={interactive ? 'group' : 'img'}
        aria-label={decorative || loading ? 'Map of Bangladesh' : undefined} aria-hidden={decorative || undefined}>
        {shapes.map(([name, code, d]) => {
          // b is the colour step: a higher value gives a darker green.
          const v = values.get(norm(name)) || 0;
          const b = decorative ? 2 : loading ? 0 : bucketOf(v, max);
          const isSel = !decorative && norm(selected) === norm(name);
          const label = `${districtLabel(name, i18n.language)}: ${formatValue(v)}`;
          const select = () => onSelect?.(name);


          // What is shown on the screen.
          return (
            <g
              key={code}
              role={interactive ? 'button' : undefined}
              tabIndex={interactive ? 0 : undefined}
              aria-label={interactive ? label : undefined}
              aria-pressed={interactive ? isSel : undefined}
              onClick={interactive ? select : undefined}
              onKeyDown={interactive ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); } } : undefined}
              onMouseMove={interactive ? moveTip(name) : undefined}
              onMouseLeave={interactive ? () => setHover(null) : undefined}
              onFocus={interactive ? () => setHover(null) : undefined}
              className={cx('outline-none', interactive && 'cursor-pointer [&:focus-visible>path]:stroke-amber [&:hover>path]:stroke-forest')}
            >
              <path
                d={d}
                className={cx(isSel ? 'fill-forest' : b === 0 ? baseFill : FILL[b], 'transition-colors')}
                stroke={isSel ? '#F0B429' : '#FFFFFF'}
                strokeWidth={isSel ? 3 : 1}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          );
        })}

        {/* Labels in their own top layer so neighbouring shapes never cover them. */}
        {showLabels && !loading && (
          <g pointerEvents="none" aria-hidden>
            {/* One block for every item in `DISTRICT_SHAPES`. */}
            {DISTRICT_SHAPES.map(([name, code, , lx, ly]) => {
              const b = decorative ? 2 : bucketOf(values.get(norm(name)) || 0, max);
              const isSel = !decorative && norm(selected) === norm(name);


              // What is shown on the screen.
              return (
                <text key={code} x={lx} y={ly} textAnchor="middle" dominantBaseline="central"
                  className={cx('select-none font-sans text-[9px] font-semibold', isSel || b >= 4 ? 'fill-white' : 'fill-forest/70')}>
                  {code}
                </text>
              );
            })}
          </g>
        )}
      </svg>

      {hover && (
        <div className="pointer-events-none select-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-forest px-2.5 py-1.5 text-xs text-white shadow-lg"
          style={{ left: hover.x, top: hover.y - 10 }}>
          <p className="font-semibold">{districtLabel(hover.name, i18n.language)}</p>
          <p className="opacity-80">{formatValue(values.get(norm(hover.name)) || 0)}</p>
        </div>
      )}
    </div>
  );
}
