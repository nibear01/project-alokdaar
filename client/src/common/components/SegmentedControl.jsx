/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Sliding-pill segmented control (MI-04) with ResizeObserver re-measurement
 *          so the highlight tracks EN/বাংলা label widths and resizes cleanly.
 *          Supports `mode="tabs"` (tablist + Arrow keys) or `mode="radio"` (radiogroup).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cx } from './ui.jsx';






// ============================================================================
// SWITCH BETWEEN A FEW OPTIONS (SLIDING PILL)
// CODE SEGMENT 159 - tabs or a small choice: pass options, value and onChange.
// ============================================================================
export default function SegmentedControl({
  options,
  value,
  onChange,
  ariaLabel,
  mode = 'radio',
  dark = false,
  className,
}) {
  const wrapRef = useRef(null);
  const btnRefs = useRef([]);
  // Remembered while the page is open (changing one redraws it): pill.
  const [pill, setPill] = useState(null);
  const mountedRef = useRef(false);


  // Measures the chosen button, so the green pill has the right place and width.
  const measure = () => {
    const idx = options.findIndex((o) => o.value === value);
    const btn = btnRefs.current[idx];
    const wrap = wrapRef.current;
    if (!btn || !wrap) return;
    const wb = wrap.getBoundingClientRect();
    const bb = btn.getBoundingClientRect();
    setPill({ x: bb.left - wb.left - wrap.clientLeft, width: bb.width });
  };


  // Runs when the page opens and when value, options.map((o) => o.label).join('|') changes. The returned function
  // cleans up.
  useLayoutEffect(() => {
    measure();

    // Skip transition on first paint.
    const id = requestAnimationFrame(() => { mountedRef.current = true; });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, options.map((o) => o.label).join('|')]);


  // Runs when the page opens and when value changes. The returned function cleans up.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    btnRefs.current.forEach((b) => b && ro.observe(b)); // labels change width with the language
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);


  const onKeyDown = (e, idx) => {
    let next = null;

    if (e.key === 'ArrowRight') next = (idx + 1) % options.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + options.length) % options.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = options.length - 1;

    if (next === null) return;
    e.preventDefault();
    onChange(options[next].value);
    btnRefs.current[next]?.focus();
  };


  const isTabs = mode === 'tabs';



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div
      ref={wrapRef}
      role={isTabs ? 'tablist' : 'radiogroup'}
      aria-label={ariaLabel}
      className={cx(
        'relative inline-flex rounded-full border p-1',
        dark ? 'border-white/15 bg-white/5' : 'border-control/40 bg-cream',
        className,
      )}
    >
      {pill && (
        <span
          aria-hidden
          className={cx(
            'pointer-events-none absolute bottom-1 left-0 top-1 rounded-full shadow-sm',
            dark ? 'bg-amber' : 'bg-forest',
            mountedRef.current && 'transition-[transform,width] duration-[var(--motion-base)] ease-[var(--ease-out)]',
          )}
          style={{ transform: `translateX(${pill.x}px)`, width: `${pill.width}px` }}
        />
      )}

      {/* One button for every item in `options`. */}
      {options.map((opt, idx) => {
        // One button for every option; the chosen one gets the other text colour.
        const active = opt.value === value;


        // What is shown on the screen.
        return (
          <button
            key={String(opt.value)}
            ref={(el) => { btnRefs.current[idx] = el; }}
            type="button"
            role={isTabs ? 'tab' : 'radio'}
            tabIndex={active ? 0 : -1}
            aria-selected={isTabs ? active : undefined}
            aria-checked={!isTabs ? active : undefined}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => onKeyDown(e, idx)}
            className={cx(
              'relative z-10 min-h-[32px] whitespace-nowrap rounded-full px-3.5 py-1 text-xs font-semibold transition-colors',
              active
                ? (dark ? 'text-forest' : 'text-white')
                : (dark ? 'text-white/80 hover:text-white' : 'text-muted hover:text-forest'),
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
