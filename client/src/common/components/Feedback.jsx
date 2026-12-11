/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Loading / empty / error states (RULES §4: every fetched view has all
 *          three) + toast notifications.
 */
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import { Button, cx } from './ui.jsx';

export function Skeleton({ className, ...rest }) {
  return <div className={cx('animate-pulse rounded-xl bg-line/70', className)} {...rest} />;
}

/** Grid of card-shaped skeletons (discovery, campaigns). */
export function SkeletonCards({ count = 3, className = 'grid gap-5 sm:grid-cols-2 xl:grid-cols-3' }) {
  return (
    <div className={className} aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card overflow-hidden">
          <Skeleton className="h-32 rounded-none" />
          <div className="space-y-3 p-5">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-9 w-full rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SkeletonRows({ rows = 5 }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
    </div>
  );
}

export function FullPageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-cream">
      <span className="h-8 w-8 animate-spin rounded-full border-4 border-leaf border-r-transparent" aria-label="Loading" />
    </div>
  );
}

export function EmptyState({ title, body, action, icon = 'search', className }) {
  const { t } = useTranslation();
  return (
    <div className={cx('card flex flex-col items-center px-6 py-14 text-center', className)}>
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-amber-soft text-amber-ink">
        <Icon name={icon} className="h-6 w-6" />
      </div>
      <h3 className="text-lg font-semibold">{title || t('states.emptyTitle')}</h3>
      {body && <p className="mt-1 max-w-md text-sm text-muted">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Shows the server's own message (exact reason, RULES §4) + retry. */
export function ErrorState({ error, onRetry, className, children }) {
  const { t } = useTranslation();
  return (
    <div className={cx('card flex flex-col items-center border-danger/20 px-6 py-12 text-center', className)} role="alert">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-danger-soft text-danger">
        <Icon name="alert" className="h-5 w-5" />
      </div>
      <h3 className="text-lg font-semibold">{t('states.errorTitle')}</h3>
      <p className="mt-1 max-w-md text-sm text-muted">{error?.message || t('states.errorBody')}</p>
      {error?.code && <p className="mt-1 font-mono text-[11px] text-muted">{error.code}</p>}
      <div className="mt-5 flex gap-2">
        {onRetry && <Button variant="outline" onClick={onRetry}><Icon name="refresh" /> {t('actions.retry')}</Button>}
        {children}
      </div>
    </div>
  );
}

/** Inline banner for form-level errors / notices. */
export function Banner({ tone = 'bad', icon = 'alert', title, children, className, action }) {
  const tones = {
    bad: 'bg-danger-soft text-danger border-danger/20',
    warn: 'bg-amber-soft text-amber-ink border-amber/30',
    good: 'bg-sage-soft text-leaf border-leaf/20',
    info: 'bg-info-soft text-info border-info/20',
  };
  return (
    <div className={cx('flex items-start gap-3 rounded-xl border px-4 py-3 text-sm', tones[tone], className)} role={tone === 'bad' ? 'alert' : 'status'}>
      <Icon name={icon} className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'mt-0.5 opacity-90' : ''}>{children}</div>}
      </div>
      {action}
    </div>
  );
}

/* ── Toasts ───────────────────────────────────────────────────────────── */

const ToastContext = createContext(() => {});

const TOAST_STYLE = {
  good: { box: 'bg-forest text-white', bar: 'bg-white/60', icon: 'check' },
  warn: { box: 'bg-amber text-forest', bar: 'bg-forest/50', icon: 'alert' },
  bad: { box: 'bg-danger text-white', bar: 'bg-white/70', icon: 'alert' },
};

/**
 * Toasts show a countdown bar. Warnings/errors (or any toast with a title) are the
 * large variant and stay longer, so they are hard to miss.
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const dismiss = useCallback((id) => setToasts((ts) => ts.filter((x) => x.id !== id)), []);
  const push = useCallback((message, tone = 'good', opts = {}) => {
    const id = Math.random().toString(36).slice(2);
    const big = tone !== 'good' || Boolean(opts.title);
    const duration = opts.duration ?? (big ? 7000 : 4000);
    setToasts((ts) => [...ts, { id, message, tone: TOAST_STYLE[tone] ? tone : 'good', title: opts.title, big, duration, action: opts.action }]);
    setTimeout(() => dismiss(id), duration);
    return id;
  }, [dismiss]);
  const value = useMemo(() => push, [push]);
  const { t } = useTranslation();
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="no-print pointer-events-none fixed bottom-5 left-1/2 z-[60] flex w-full max-w-md -translate-x-1/2 flex-col gap-2 px-4" aria-live="assertive">
        {toasts.map((toast) => {
          const st = TOAST_STYLE[toast.tone];
          return (
            <div key={toast.id} role={toast.tone === 'good' ? 'status' : 'alert'} className={cx(
              'pointer-events-auto relative overflow-hidden rounded-2xl shadow-xl',
              st.box,
              toast.big ? 'px-5 pb-5 pt-4' : 'px-4 pb-3.5 pt-3 text-sm font-medium',
            )}>
              <div className="flex items-start gap-3">
                <span className={cx('flex shrink-0 items-center justify-center rounded-full',
                  toast.big ? 'h-9 w-9 bg-white/20' : 'h-4 w-4')}>
                  <Icon name={st.icon} className={toast.big ? 'h-5 w-5' : 'h-4 w-4'} strokeWidth={toast.big ? 2.5 : 2} />
                </span>
                <div className="min-w-0 flex-1">
                  {toast.title && <p className="text-base font-bold leading-snug">{toast.title}</p>}
                  <p className={toast.big ? cx('text-sm', !toast.title && 'text-base font-semibold', toast.title && 'mt-0.5 opacity-95') : ''}>{toast.message}</p>
                </div>
                {toast.action && (
                  <button type="button" onClick={() => { toast.action.onClick(); dismiss(toast.id); }}
                    className="shrink-0 self-center rounded-full bg-white px-4 py-1.5 text-sm font-bold text-forest shadow-sm hover:bg-cream">
                    {toast.action.label}
                  </button>
                )}
                {toast.big && (
                  <button type="button" onClick={() => dismiss(toast.id)} aria-label={t('actions.close', { defaultValue: 'Close' })}
                    className="-mr-1 rounded-full p-1 opacity-80 hover:bg-white/15 hover:opacity-100">
                    <Icon name="x" className="h-4 w-4" />
                  </button>
                )}
              </div>
              <span className={cx('toast-countdown absolute bottom-0 left-0 w-full origin-left', toast.big ? 'h-1.5' : 'h-1', st.bar)}
                style={{ animationDuration: `${toast.duration}ms` }} aria-hidden="true" />
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

/** const toast = useToast(); toast('Saved'); toast('Failed', 'bad'); toast('Body', 'bad', { title: 'Heading', duration: 8000, action: { label: 'Undo', onClick } }); */
export function useToast() {
  return useContext(ToastContext);
}
