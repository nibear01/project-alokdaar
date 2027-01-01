/**
 * OWNER: Common (shared by all members)
 * PURPOSE: The one place every toast appears: a quiet stack in the bottom-right
 *          corner (full width at the bottom on phones). Both action feedback
 *          ("Saved", "Upload failed") and live notifications use it.
 *
 * Behaviour, chosen to stay out of the way:
 *  - Stacked: only the newest card is fully shown; up to two more peek out
 *    behind it. Hover (or keyboard focus) fans the stack out.
 *  - Timers pause while the stack is hovered/focused or the tab is hidden, and
 *    the thin bar at the bottom shows the time left.
 *  - Same message twice → one card with a "×2" counter, not two cards.
 *  - At most MAX cards are kept; older ones drop off.
 *  - Esc dismisses the newest; motion is off for prefers-reduced-motion.
 *
 * API (unchanged for existing callers):
 *   const toast = useToast();
 *   toast('Saved');                          // success
 *   toast('Upload failed', 'bad');           // good | info | warn | bad
 *   toast(body, 'info', { title, icon, duration, key,
 *     onClick,                               // whole card clickable
 *     action: { label, onClick },            // one button
 *     link: { label, href } });              // external link (e.g. Join call)
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import { cx } from './ui.jsx';






// ============================================================================
// SETTINGS
// ============================================================================
const ToastContext = createContext(() => {});

const MAX = 5;        // kept in the stack
const PEEK = 3;       // visible when collapsed (front + 2 behind)
const GAP = 10;       // px between cards when expanded
const PEEK_OFFSET = 14;
const LEAVE_MS = 220;
// How long each kind of message stays, in milliseconds.
const DURATION = { good: 4000, info: 6000, warn: 7000, bad: 8000 };




const TONE = {
  good: { icon: 'check', chip: 'bg-sage-soft text-leaf', bar: 'bg-leaf' },
  info: { icon: 'bell', chip: 'bg-info-soft text-info', bar: 'bg-info' },
  warn: { icon: 'alert', chip: 'bg-amber-soft text-amber-ink', bar: 'bg-amber' },
  bad: { icon: 'alert', chip: 'bg-danger-soft text-danger', bar: 'bg-danger' },
};




let seq = 0;






// ============================================================================
// ONE MESSAGE CARD
// ============================================================================
function ToastCard({ toast, index, count, expanded, paused, frontHeight, offset, onHeight, onDismiss }) {
  const { t } = useTranslation();
  const tone = TONE[toast.tone] || TONE.good;
  const [entered, setEntered] = useState(false);
  const inner = useRef(null);
  const left = useRef(toast.duration);
  const started = useRef(0);


  // Runs once, when this appears on the screen. The returned function cleans up.
  useEffect(() => { const id = requestAnimationFrame(() => setEntered(true)); return () => cancelAnimationFrame(id); }, []);


  // Report the natural height so the stack can lay cards out.
  useEffect(() => {
    const el = inner.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => onHeight(toast.id, el.offsetHeight + 2)); // + border
    ro.observe(el);
    return () => ro.disconnect();
  }, [toast.id, onHeight]);


  // A repeat of the same toast restarts its time.
  useEffect(() => { left.current = toast.duration; }, [toast.bump, toast.duration]);


  // Countdown that pauses with the stack.
  useEffect(() => {
    if (paused || toast.leaving) return undefined;
    started.current = Date.now();
    const id = setTimeout(() => onDismiss(toast.id), Math.max(left.current, 0));
    return () => { clearTimeout(id); left.current -= Date.now() - started.current; };
  }, [paused, toast.leaving, toast.bump, toast.id, onDismiss]);

  const hidden = !expanded && index >= PEEK;
  const y = expanded ? -offset : -index * PEEK_OFFSET;
  const scale = expanded ? 1 : 1 - index * 0.05;

  const style = {
    transform: toast.leaving
      ? `translate3d(110%, ${y}px, 0) scale(${scale})`
      : entered ? `translate3d(0, ${y}px, 0) scale(${scale})` : 'translate3d(0, 100%, 0) scale(0.96)',
    opacity: toast.leaving || hidden || !entered ? 0 : 1,
    zIndex: count - index,
    // Collapsed cards behind the front one take its height, so they peek evenly.
    height: !expanded && index > 0 && frontHeight ? frontHeight : undefined,
    pointerEvents: hidden ? 'none' : undefined,
  };

  const clickable = Boolean(toast.onClick);
  const open = () => { toast.onClick?.(); onDismiss(toast.id); };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div
      role={toast.tone === 'bad' ? 'alert' : 'status'}
      aria-hidden={hidden || undefined}
      style={style}
      className={cx(
        'absolute bottom-0 right-0 w-full origin-bottom overflow-hidden rounded-2xl border border-line',
        // Cards tucked behind the front one are tinted so their edges read as a stack.
        !expanded && index > 0 ? (index === 1 ? 'bg-[#F4F0E6]' : 'bg-[#ECE7DA]') : 'bg-surface',
        'shadow-[0_10px_30px_-8px_rgba(31,42,34,0.22),0_2px_6px_rgba(31,42,34,0.06)]',
        'transition-[transform,opacity,height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
      )}
    >
      <div ref={inner} className={cx('flex items-start gap-3 py-3.5 pl-3.5 pr-10', !expanded && index > 0 && 'invisible')}>
        <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', tone.chip)} aria-hidden>
          <Icon name={toast.icon || tone.icon} className="h-4 w-4" strokeWidth={2.25} />
        </span>

        <div
          className={cx('min-w-0 flex-1 pt-0.5', clickable && 'cursor-pointer rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-leaf')}
          {...(clickable ? {
            role: 'button', tabIndex: 0, onClick: open,
            onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } },
          } : {})}
        >
          {toast.title && (
            <p className="flex items-center gap-2 text-sm font-semibold leading-snug text-forest">
              <span className="min-w-0 truncate">{toast.title}</span>
              {toast.count > 1 && <Counter n={toast.count} />}
            </p>
          )}
          {toast.message && (
            <p className={cx(toast.title ? 'mt-0.5 line-clamp-2 text-[13px] leading-snug text-muted' : 'text-sm font-medium leading-snug text-forest')}>
              {toast.message}
              {!toast.title && toast.count > 1 && <> <Counter n={toast.count} /></>}
            </p>
          )}

          {(toast.action || toast.link) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {toast.action && (
                <button type="button"
                  onClick={(e) => { e.stopPropagation(); toast.action.onClick(); onDismiss(toast.id); }}
                  className="rounded-full bg-forest px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-forest/90">
                  {toast.action.label}
                </button>
              )}
              {toast.link && (
                <a href={toast.link.href} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1 text-xs font-semibold text-forest hover:bg-cream">
                  <Icon name={toast.link.icon || 'link'} className="h-3 w-3" /> {toast.link.label}
                </a>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Button "Close": runs onDismiss(). */}
      <button type="button" onClick={() => onDismiss(toast.id)} aria-label={t('actions.close', { defaultValue: 'Close' })}
        className="absolute right-2 top-2 rounded-full p-1.5 text-muted transition-colors hover:bg-cream hover:text-forest">
        <Icon name="x" className="h-3.5 w-3.5" />
      </button>
      <span
        key={toast.bump}
        className={cx('toast-countdown absolute bottom-0 left-0 h-[3px] w-full origin-left opacity-70', tone.bar)}
        style={{ animationDuration: `${toast.duration}ms`, animationPlayState: paused ? 'paused' : 'running' }}
        aria-hidden
      />
    </div>
  );
}




function Counter({ n }) {
  return <span className="shrink-0 rounded-full bg-cream px-1.5 py-px text-[11px] font-semibold tabular-nums text-muted">×{n}</span>;
}






// ============================================================================
// LIST OF MESSAGES
// ============================================================================
export function ToastProvider({ children }) {
  const { t } = useTranslation();
  // Remembered while the page is open (changing one redraws it): toasts, heights, hovered, focused, tabHidden.
  const [toasts, setToasts] = useState([]); // newest first
  const [heights, setHeights] = useState({});
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tabHidden, setTabHidden] = useState(typeof document !== 'undefined' && document.visibilityState === 'hidden');


  // Runs once, when this appears on the screen. The returned function cleans up.
  useEffect(() => {
    const onVis = () => setTabHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const remove = useCallback((id) => {
    setToasts((ts) => ts.filter((x) => x.id !== id));
    setHeights((h) => { const { [id]: _drop, ...rest } = h; return rest; });
  }, []);

  const dismiss = useCallback((id) => {
    setToasts((ts) => ts.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    setTimeout(() => remove(id), LEAVE_MS);
  }, [remove]);

  // Adds a message. The same message again only raises the counter.
  const push = useCallback((message, tone = 'good', opts = {}) => {
    const safeTone = TONE[tone] ? tone : 'good';
    const key = opts.key ?? `${safeTone}|${opts.title || ''}|${message}`;

    // Everything the message needs to be shown.
    const base = {
      key, message, tone: safeTone, title: opts.title, icon: opts.icon,
      duration: opts.duration ?? DURATION[safeTone],
      action: opts.action, link: opts.link, onClick: opts.onClick,
    };

    let id;

    setToasts((ts) => {
      // The same message is already on the screen: count it (×2) instead of showing it twice.
      const same = ts.find((x) => x.key === key && !x.leaving);

      if (same) {
        id = same.id;
        const repeat = same.message === message && same.title === opts.title;
        const merged = { ...same, ...base, count: repeat ? same.count + 1 : same.count, bump: same.bump + 1 };
        return [merged, ...ts.filter((x) => x.id !== same.id)];
      }

      seq += 1;
      id = `t${seq}`;

      // A new message goes on top; the oldest ones disappear when there are too many.
      const next = [{ ...base, id, count: 1, bump: 0 }, ...ts];
      return next.slice(0, MAX);
    });

    return id;
  }, []);


  // Dev only: window.__toast('Hello', 'info', { title: 'Try me' }) from the console.
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    window.__toast = push;
    return () => { delete window.__toast; };
  }, [push]);

  const onHeight = useCallback((id, h) => setHeights((prev) => (prev[id] === h ? prev : { ...prev, [id]: h })), []);


  // Esc closes the newest toast (only while focus is inside the stack, so it
  // never fights with dialogs).
  const onKeyDown = (e) => {
    if (e.key === 'Escape' && toasts[0]) { e.stopPropagation(); dismiss(toasts[0].id); }
  };


  const live = toasts.filter((x) => !x.leaving);
  const expanded = (hovered || focused) && live.length > 1;
  const paused = hovered || focused || tabHidden;

  // Offsets when fanned out: each card sits above all newer ones.
  const offsets = [];
  let acc = 0;
  toasts.forEach((x, i) => { offsets.push(acc); acc += (heights[x.id] || 72) + GAP; });
  const frontHeight = heights[toasts[0]?.id] || 0;
  const stackHeight = expanded
    ? acc - GAP
    : frontHeight + Math.max(0, Math.min(live.length, PEEK) - 1) * PEEK_OFFSET;

  // Calculated again only when push changes.
  const value = useMemo(() => push, [push]);



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <ToastContext.Provider value={value}>
      {children}

      {createPortal(
        <section
          aria-label={t('live.region', { defaultValue: 'Notifications' })}
          aria-live="polite"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocus={() => setFocused(true)}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}
          onKeyDown={onKeyDown}
          className={cx(
            'no-print fixed bottom-3 left-3 right-3 z-[70] sm:bottom-5 sm:left-auto sm:right-5 sm:w-[380px]',
            toasts.length ? 'pointer-events-auto' : 'pointer-events-none',
          )}
          style={{ height: toasts.length ? stackHeight : 0, transition: 'height 300ms cubic-bezier(0.22,1,0.36,1)' }}
        >
          {/* One block for every item in `toasts`. */}
          {toasts.map((toast, i) => (
            <ToastCard
              key={toast.id}
              toast={toast}
              index={i}
              count={toasts.length}
              expanded={expanded}
              paused={paused}
              frontHeight={frontHeight}
              offset={offsets[i]}
              onHeight={onHeight}
              onDismiss={dismiss}
            />
          ))}
        </section>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}






// ============================================================================
// HOOK USED BY EVERY PAGE
// CODE SEGMENT 161 - show a message: const toast = useToast(); toast('Saved'); or toast('Failed', 'bad');
// ============================================================================
export function useToast() {
  return useContext(ToastContext);
}
