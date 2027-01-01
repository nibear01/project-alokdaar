/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Loading / empty / error states (RULES §4: every fetched view has all
 *          three) + translated error helper (UX-22) + toast notifications.
 */
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import { Button, cx } from './ui.jsx';






// ============================================================================
// ERROR TEXT IN THE USER'S LANGUAGE
// CODE SEGMENT 144 - a new error code: add it to errors.* in client/src/common/i18n/locales (English and Bangla).
// ============================================================================
/** Map API error codes to calm, translated user-facing copy (UX-22). */
export function errorText(err, t) {
  if (!err) return t('states.errorBody');
  const code = err.code;

  if (code) {
    const key = `errors.${code}`;
    const mapped = t(key, { defaultValue: '' });
    if (mapped) return mapped;
  }

  return err.message || t('states.errorBody');
}






// ============================================================================
// LOADING
// ============================================================================
export function Skeleton({ className, ...rest }) {
  return <div className={cx('animate-pulse rounded-xl bg-line/70', className)} {...rest} />;
}




/** Grid of card-shaped skeletons (variant: campaign | scholarship | stat). */
export function SkeletonCards({ count = 3, variant = 'campaign', className = 'grid gap-5 sm:grid-cols-2 xl:grid-cols-3' }) {
  const { t } = useTranslation();


  // What is shown on the screen: one block for every item in `Array.from({ length: count }`.
  return (
    <div className={className} aria-busy="true" aria-label={t('states.loading')}>
      {/* One block for every item in `Array.from({ length: count }`. */}
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card overflow-hidden">
          {/* Still loading: show grey placeholders. */}
          {variant === 'campaign' && <Skeleton className="h-28 rounded-none" />}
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




// CODE SEGMENT 145 - a loading list: if (loading) return <SkeletonRows />;
export function SkeletonRows({ rows = 5 }) {
  const { t } = useTranslation();

  return (
    <div className="space-y-3" aria-busy="true" aria-label={t('states.loading')}>
      {/* One block for every item in `Array.from({ length: rows }`. */}
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
    </div>
  );
}




export function FullPageSpinner() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-screen items-center justify-center bg-cream">
      <span className="h-8 w-8 animate-spin rounded-full border-4 border-leaf border-r-transparent" aria-label={t('states.loading')} />
    </div>
  );
}




/** Loading a page's code inside a shell: the header and sidebar stay on screen. */
export function PageSpinner() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-label={t('states.loading')}>
      <span className="h-8 w-8 animate-spin rounded-full border-4 border-leaf border-r-transparent" aria-hidden />
    </div>
  );
}






// ============================================================================
// NOTHING TO SHOW
// CODE SEGMENT 146 - an empty list: <EmptyState title="..." body="..." />.
// ============================================================================
export function EmptyState({ title, body, action, icon = 'search', className }) {
  const { t } = useTranslation();


  // What is shown on the screen.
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






// ============================================================================
// LOADING FAILED
// CODE SEGMENT 147 - every page that loads data: if (error) return <ErrorState error={error} onRetry={reload} />;
// ============================================================================
/** Shows a translated error reason + optional support code inside <details> (UX-22) + retry. */
export function ErrorState({ error, onRetry, className, children }) {
  const { t } = useTranslation();


  // What is shown on the screen.
  return (
    <div className={cx('card flex flex-col items-center border-danger/20 px-6 py-12 text-center', className)} role="alert">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-danger-soft text-danger">
        <Icon name="alert" className="h-5 w-5" />
      </div>
      <h3 className="text-lg font-semibold">{t('states.errorTitle')}</h3>
      <p className="mt-1 max-w-md text-sm text-muted">{errorText(error, t)}</p>

      {/* The part that shows "Details for support". Only if `error.code`. */}
      {error?.code && (
        <details className="mt-2 text-xs text-muted">
          <summary className="cursor-pointer hover:text-forest">{t('states.supportDetails')}</summary>
          <code className="mt-1 block rounded bg-cream px-2 py-1 font-mono text-xs">{error.code}</code>
        </details>
      )}
      <div className="mt-5 flex gap-2">
        {onRetry && <Button variant="outline" onClick={onRetry}><Icon name="refresh" /> {t('actions.retry')}</Button>}
        {children}
      </div>
    </div>
  );
}






// ============================================================================
// MESSAGE BOX INSIDE A PAGE
// CODE SEGMENT 148 - a notice or form error: <Banner tone="warn" title="...">text</Banner>.
// ============================================================================
/** Inline banner for form-level errors / notices. */
export function Banner({ tone = 'bad', icon = 'alert', title, children, className, action, actionInline = false }) {
  const tones = {
    bad: 'bg-danger-soft text-danger border-danger/20',
    warn: 'bg-amber-soft text-amber-ink border-amber/30',
    good: 'bg-sage-soft text-leaf border-leaf/20',
    info: 'bg-info-soft text-info border-info/20',
  };


  // What is shown on the screen.
  return (
    <div className={cx('flex items-start gap-3 rounded-xl border px-4 py-3 text-sm', action && !actionInline && 'flex-wrap sm:flex-nowrap', tones[tone], className)} role={tone === 'bad' ? 'alert' : 'status'}>
      <Icon name={icon} className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'mt-0.5 opacity-90' : ''}>{children}</div>}
      </div>

      {/* On phones a button goes under the text, so the text keeps the full width. */}
      {action && (actionInline ? action : <div className="w-full shrink-0 pl-7 sm:w-auto sm:pl-0">{action}</div>)}
    </div>
  );
}




/* ── Toasts: one bottom-right stack, see Toaster.jsx ───────────────────── */
export { ToastProvider, useToast } from './Toaster.jsx';
