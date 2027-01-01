/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Button-to-progress control (MI-06) with states idle | working | done | error.
 *          Shows real determinate fill when `progress` (0..1) is provided, or
 *          indeterminate shimmer when progress is unknown (omits aria-valuenow).
 *          Never fakes a check before the server confirms.
 */
import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { cx } from './ui.jsx';






// ============================================================================
// BUTTON THAT SHOWS WORKING, DONE OR ERROR
// CODE SEGMENT 157 - a save button with feedback: use it together with the useProgressAction() hook.
// ============================================================================
export default function ProgressButton({
  state = 'idle',
  progress = null,
  showPct = true,
  label,
  workingLabel,
  doneLabel,
  onClick,
  disabled = false,
  variant = 'primary',
  size = 'md',
  icon,
  className,
  type = 'button',
}) {
  // Remembered while the page is open (changing one redraws it): announce.
  const [announce, setAnnounce] = useState('');


  // Runs when the page opens and when state, workingLabel, doneLabel, label changes.
  useEffect(() => {
    if (state === 'working') setAnnounce(workingLabel || label || '');
    else if (state === 'done') setAnnounce(doneLabel || label || '');
    else if (state === 'error') setAnnounce(''); // the caller shows the reason
  }, [state, workingLabel, doneLabel, label]);

  const busy = state === 'working';
  const done = state === 'done';
  const hasPct = typeof progress === 'number' && Number.isFinite(progress);
  const clamped = hasPct ? Math.max(0, Math.min(1, progress)) : 0;

  const sizes = {
    sm: 'min-h-[32px] px-3.5 py-1.5 text-xs',
    md: 'min-h-[40px] px-5 py-2.5 text-sm',
    lg: 'min-h-[44px] px-6 py-3 text-base',
  };

  const variants = {
    primary: 'bg-forest text-white hover:bg-forest-2',
    amber: 'bg-amber text-forest hover:bg-amber/90',
    outline: 'border border-control bg-surface text-forest hover:bg-cream',
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <button
      type={type}
      disabled={disabled || busy || done}
      onClick={(e) => { if (!busy) onClick?.(e); }}
      aria-busy={busy || undefined}
      className={cx(
        'relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-full font-semibold transition-colors ',
        disabled && !busy && !done && 'cursor-not-allowed opacity-50',
        sizes[size] || sizes.md,
        done ? cx('bg-leaf text-white', variant === 'outline' && 'border border-leaf') : (variants[variant] || variants.primary),
        className,
      )}
    >
      {busy && (
        <span
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={hasPct ? Math.round(clamped * 100) : undefined}
          aria-label={workingLabel || label}
          className={cx(
            'pointer-events-none absolute inset-y-0 left-0 bg-current opacity-20',
            hasPct ? 'w-full origin-left transition-transform duration-150' : 'progress-sweep',
          )}
          style={hasPct ? { transform: `scaleX(${clamped})` } : undefined}
        />
      )}

      <span className="relative z-10 inline-flex items-center gap-1.5">
        {/* Checked from top to bottom: `done` → `busy` → otherwise the last one. */}
        {done ? (
          <>
            <Icon name="check" className="h-4 w-4" />
            {doneLabel || label}
          </>
        ) : busy ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />
            {workingLabel || label}
            {hasPct && showPct && <span className="tabular-nums">({Math.round(clamped * 100)}%)</span>}
          </>
        ) : (
          <>
            {icon && <Icon name={icon} className="h-4 w-4" />}
            {label}
          </>
        )}
      </span>
      <span className="sr-only" aria-live="polite">{announce}</span>
    </button>
  );
}
