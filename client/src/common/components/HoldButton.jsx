/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Destructive hold-to-confirm button (MI-02) with an accessible
 *          two-click fallback ("Click again to confirm" for 5s) for keyboard,
 *          screen-reader, and reduced-motion users. Timed in JS, never CSS.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from './ui.jsx';






// ============================================================================
// BUTTON YOU MUST HOLD DOWN (FOR DELETE)
// CODE SEGMENT 151 - any dangerous action: <HoldButton onConfirm={remove}>Delete</HoldButton>.
// ============================================================================
export default function HoldButton({
  onConfirm,
  holdMs = 1000,
  label,
  loading = false,
  disabled = false,
  className,
}) {
  const { t } = useTranslation();
  // Remembered while the page is open (changing one redraws it): holding, armed, progress.
  const [holding, setHolding] = useState(false);
  const [armed, setArmed] = useState(false);
  const [progress, setProgress] = useState(0);
  const holdTimer = useRef(null);
  const armTimer = useRef(null);
  const rafRef = useRef(null);
  const startRef = useRef(0);
  const firedRef = useRef(false);
  const suppressClickRef = useRef(false); // swallow the click that follows a completed hold
  const enterDownRef = useRef(false);

  const reducedMotion = typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;


  // Stops the timer and the animation when the finger or mouse is lifted too early.
  const stopHold = () => {
    clearTimeout(holdTimer.current);
    cancelAnimationFrame(rafRef.current);
    setHolding(false);
    setProgress(0);
  };


  // Runs once, when this appears on the screen.
  useEffect(() => () => {
    stopHold();
    clearTimeout(armTimer.current);
  }, []);


  // Runs the action once. firedRef stops it from running twice.
  // Really does the action, but only once.
  const fire = () => {
    if (firedRef.current || disabled || loading) return;
    firedRef.current = true;
    stopHold();
    clearTimeout(armTimer.current);
    setArmed(false);
    Promise.resolve(onConfirm?.()).finally(() => {
      firedRef.current = false;
    });
  };


  // The button is pressed: fill the bar, and do the action when it is full.
  const startHold = () => {
    suppressClickRef.current = false;
    if (disabled || loading || reducedMotion) return;
    stopHold();
    firedRef.current = false;
    startRef.current = performance.now();
    setHolding(true);


    // Moves the bar for every frame.
    const tick = () => {
      const pct = Math.min(1, (performance.now() - startRef.current) / holdMs);
      setProgress(pct);
      if (pct < 1) rafRef.current = requestAnimationFrame(tick);
    };


    rafRef.current = requestAnimationFrame(tick);
    holdTimer.current = setTimeout(() => { suppressClickRef.current = true; fire(); }, holdMs);
  };


  // A normal click, for the keyboard and for people without animations.
  const onClick = (e) => {
    e?.preventDefault();

    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }

    if (disabled || loading) return;

    // Two-click fallback for mouse quick-clicks, screen readers, and reduced motion.
    if (armed) {
      fire();
    } else {
      setArmed(true);
      clearTimeout(armTimer.current);
      armTimer.current = setTimeout(() => setArmed(false), 5000);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <button
      type="button"
      disabled={disabled || loading}
      onPointerDown={(e) => { if (e.button === 0) startHold(); }}
      onPointerUp={stopHold}
      onPointerCancel={stopHold}
      onPointerLeave={stopHold}
      onBlur={() => { enterDownRef.current = false; stopHold(); }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { stopHold(); setArmed(false); }
        else if (e.key === ' ' || e.key === 'Enter') {
          // A held Enter repeats its click, which would confirm early: handle it on key-up.
          if (e.key === 'Enter') { e.preventDefault(); enterDownRef.current = true; }
          if (!e.repeat) startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') stopHold();
        if (e.key === 'Enter' && enterDownRef.current) { enterDownRef.current = false; onClick(); }
      }}
      onClick={onClick}
      className={cx(
        'relative inline-flex min-h-[40px] select-none items-center justify-center gap-2 overflow-hidden rounded-full bg-danger px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-danger/90 disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
    >
      {!reducedMotion && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 origin-left bg-black/25"
          style={{ transform: `scaleX(${progress})`, transition: holding ? 'none' : 'transform 200ms ease-out' }}
        />
      )}

      {/* The part that shows "Click again to confirm" / "Keep holding…". */}
      <span className="relative z-10 inline-flex items-center gap-2">
        {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />}

        {/* Checked from top to bottom: `armed` → `holding` → otherwise the last one. */}
        {armed ? t('actions.clickAgainConfirm') : (holding ? t('actions.keepHolding') : label)}
      </span>
    </button>
  );
}
