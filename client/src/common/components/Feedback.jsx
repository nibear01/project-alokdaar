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

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, tone = 'good') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((ts) => [...ts, { id, message, tone }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 4000);
  }, []);
  const value = useMemo(() => push, [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="no-print pointer-events-none fixed bottom-5 left-1/2 z-[60] flex w-full max-w-sm -translate-x-1/2 flex-col gap-2 px-4" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={cx(
            'pointer-events-auto flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-lg',
            toast.tone === 'bad' ? 'bg-danger text-white' : 'bg-forest text-white',
          )}>
            <Icon name={toast.tone === 'bad' ? 'alert' : 'check'} className="h-4 w-4 shrink-0" />
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** const toast = useToast(); toast('Saved'); toast('Failed', 'bad'); */
export function useToast() {
  return useContext(ToastContext);
}
