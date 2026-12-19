/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Base UI kit shared by every feature — DESIGN.md §3 shared components:
 *   Button, Card, Pill / StatusPill, Chip, StatCard, ProgressBar, Tabs,
 *   PageHeader, Photo placeholder, Logo, form fields.
 */
import { forwardRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import BrandMark from './BrandMark.jsx';

const cx = (...c) => c.filter(Boolean).join(' ');
export { cx };

/* ── Buttons ──────────────────────────────────────────────────────────── */

const BTN_VARIANTS = {
  primary: 'bg-forest text-white hover:bg-forest-2',
  amber: 'bg-amber text-forest hover:bg-amber-dark',
  outline: 'bg-surface text-forest border border-line hover:border-forest/40',
  ghost: 'text-forest hover:bg-forest/5',
  danger: 'bg-danger text-white hover:bg-danger/90',
  'danger-outline': 'bg-surface text-danger border border-danger/30 hover:bg-danger-soft',
};
const BTN_SIZES = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-5 py-2.5 text-sm',
  lg: 'px-6 py-3 text-sm',
};

/** Pill button. Pass `to` for a router link, `href` for an external link. */
export function Button({
  variant = 'primary', size = 'md', to, href, className, loading, children, disabled, ...rest
}) {
  const cls = cx(
    'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors',
    'disabled:opacity-50 disabled:cursor-not-allowed',
    BTN_VARIANTS[variant], BTN_SIZES[size], className,
  );
  if (to) return <Link to={to} className={cls} {...rest}>{children}</Link>;
  if (href) return <a href={href} className={cls} {...rest}>{children}</a>;
  return (
    <button type="button" className={cls} disabled={disabled || loading} {...rest}>
      {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" />}
      {children}
    </button>
  );
}

/* ── Surfaces ─────────────────────────────────────────────────────────── */

export function Card({ className, children, as: Tag = 'div', ...rest }) {
  return <Tag className={cx('card', className)} {...rest}>{children}</Tag>;
}

/** Eyebrow label + big number + context line (DESIGN §3 Stat card). */
const ICON_TONES = {
  good: 'bg-sage-soft text-leaf',
  warn: 'bg-amber-soft text-amber-ink',
  bad: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  dark: 'bg-forest text-amber',
};

/** Round icon badge used on stat cards, quick links and section headings. */
export function IconBadge({ name, tone = 'good', size = 'md', className }) {
  const sizes = { sm: 'h-8 w-8 [&>svg]:h-4 [&>svg]:w-4', md: 'h-10 w-10 [&>svg]:h-5 [&>svg]:w-5', lg: 'h-12 w-12 [&>svg]:h-6 [&>svg]:w-6' };
  return (
    <span className={cx('inline-flex shrink-0 items-center justify-center rounded-xl', ICON_TONES[tone], sizes[size], className)} aria-hidden>
      <Icon name={name} />
    </span>
  );
}

/** Number tile. Pass `to` to make the whole tile a link (with a hover arrow). */
export function StatCard({ label, value, hint, hintTone = 'muted', icon, iconTone = 'good', className, children, to }) {
  const tones = { muted: 'text-muted', good: 'text-leaf', warn: 'text-amber-ink', bad: 'text-danger' };
  const body = (
    <Card className={cx('relative h-full p-5 transition-all hover:shadow-md', to && 'group-hover:-translate-y-0.5 group-hover:border-leaf/40', className)}>
      {icon && <IconBadge name={icon} tone={iconTone} size="sm" className="absolute right-4 top-4" />}
      <p className={cx('label-caps', icon && 'pr-10')}>{label}</p>
      <p className="mt-2 font-display text-3xl font-semibold">{value}</p>
      {hint && <p className={cx('mt-1 text-xs', tones[hintTone])}>{hint}</p>}
      {children}
      {to && <Icon name="chevronRight" className="absolute bottom-4 right-4 h-4 w-4 text-muted opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100" />}
    </Card>
  );
  if (!to) return body;
  return <Link to={to} className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf">{body}</Link>;
}

/** Deep-green botanical gradient banner with subtle circular motif (shared across Landing, Donate, Detail, Bookmarks). */
export function Photo({ className, children }) {
  return (
    <div className={cx('photo relative overflow-hidden', className)}>
      <svg className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 text-white/10" viewBox="0 0 160 160" fill="none" aria-hidden>
        <circle cx="80" cy="80" r="68" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 6" />
        <circle cx="80" cy="80" r="44" stroke="currentColor" strokeWidth="1.5" />
        <path d="M80 12v136M12 80h136" stroke="currentColor" strokeWidth="1" opacity="0.5" />
      </svg>
      {children}
    </div>
  );
}

export function Logo({ dark = false, suffix, size = 30 }) {
  const { t } = useTranslation();
  return (
    <span className="group inline-flex items-center gap-2">
      <BrandMark size={size} onDark={dark} className="shrink-0 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105" />
      <span className={cx('font-display text-lg font-bold tracking-tight', dark ? 'text-white' : 'text-forest')}>
        {t('brand')}
      </span>
      {suffix && <span className={cx('text-xs', dark ? 'text-white/60' : 'text-muted')}>{suffix}</span>}
    </span>
  );
}

export function PageHeader({ title, subtitle, eyebrow, actions, className }) {
  return (
    <div className={cx('mb-6 flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
        <h1 className="text-3xl font-semibold md:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ── Pills, chips, progress ───────────────────────────────────────────── */

const PILL_TONES = {
  good: 'bg-sage-soft text-leaf',
  warn: 'bg-amber-soft text-amber-ink',
  bad: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  neutral: 'bg-forest/5 text-forest/70',
  dark: 'bg-forest text-white',
};

export function Pill({ tone = 'neutral', dot = false, icon, className, children }) {
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium', PILL_TONES[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {icon && <Icon name={icon} className="h-3 w-3" strokeWidth={2.5} />}
      {children}
    </span>
  );
}

const STATUS_TONE = {
  draft: 'neutral', submitted: 'neutral', under_review: 'warn', shortlisted: 'good', approved: 'good',
  waitlisted: 'neutral', rejected: 'bad', withdrawn: 'neutral', open: 'good', paused: 'warn',
  closed: 'neutral', pending: 'warn', confirmed: 'good', failed: 'bad', verified: 'good',
  scheduled: 'info', completed: 'good', no_show: 'bad', cancelled: 'neutral', interview: 'info',
  reschedule_requested: 'warn',
};

/** Status pill with a leading dot, label translated from common:status.* */
export function StatusPill({ status, className }) {
  const { t } = useTranslation();
  return (
    <Pill tone={STATUS_TONE[status] || 'neutral'} dot className={className}>
      {t(`status.${status}`, { defaultValue: status })}
    </Pill>
  );
}

/** Filter chip (toggle). */
export function Chip({ active, onClick, children, className }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
        active ? 'border-leaf/40 bg-sage-soft text-forest' : 'border-line bg-surface text-forest/80 hover:border-forest/30',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function ProgressBar({ value = 0, className, tone = 'leaf', height = 'h-1.5' }) {
  const fill = { leaf: 'bg-leaf', amber: 'bg-amber', danger: 'bg-danger' }[tone];
  return (
    <div className={cx('w-full overflow-hidden rounded-full bg-line', height, className)} role="progressbar"
      aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-all', fill)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/** Underlined tab row, e.g. "All (4) · Under review (1) …". */
export function Tabs({ tabs, value, onChange, className }) {
  return (
    <div className={cx('flex gap-5 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_theme(colors.line)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={value === tab.value}
          onClick={() => onChange(tab.value)}
          className={cx(
            'whitespace-nowrap border-b-2 pb-2.5 text-sm transition-colors',
            value === tab.value ? 'border-forest font-semibold text-forest' : 'border-transparent text-muted hover:text-forest',
          )}
        >
          {tab.label}
          {tab.count !== undefined && <span className="ml-1">({tab.count})</span>}
        </button>
      ))}
    </div>
  );
}

/* ── Forms ─────────────────────────────────────────────────────────────── */

/** Label + control + hint/error (error shown adjacent with icon — DESIGN §7). */
export function Field({ label, hint, error, children, className, htmlFor }) {
  return (
    <div className={className}>
      {label && <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium">{label}</label>}
      {children}
      {error ? (
        <p className="mt-1 flex items-center gap-1 text-xs text-danger" role="alert">
          <Icon name="alert" className="h-3.5 w-3.5" /> {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export const Input = forwardRef(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx('input', className)} {...rest} />;
});

/** Password input with a show/hide eye button (same props as Input). */
export const PasswordInput = forwardRef(function PasswordInput({ className, ...rest }, ref) {
  const { t } = useTranslation();
  const [show, setShow] = useState(false);
  const label = show ? t('actions.hidePassword') : t('actions.showPassword');
  return (
    <div className="relative">
      <input ref={ref} {...rest} type={show ? 'text' : 'password'} className={cx('input pr-11', className)} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={label} title={label} aria-pressed={show}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-muted hover:text-forest focus-visible:text-forest">
        <Icon name={show ? 'eyeOff' : 'eye'} className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
});

export const Textarea = forwardRef(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx('input min-h-[120px] leading-relaxed', className)} {...rest} />;
});

export function Select({ className, children, ...rest }) {
  return (
    <select className={cx('input appearance-none bg-[length:16px] pr-9', className)} {...rest}>
      {children}
    </select>
  );
}

/** Rounded search input used in top bars and list pages. */
export function SearchInput({ className, ...rest }) {
  return (
    <div className={cx('relative', className)}>
      <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input type="search" className="w-full rounded-full border border-line bg-cream/60 py-2 pl-10 pr-4 text-sm placeholder:text-muted/80 focus:border-leaf focus:outline-none" {...rest} />
    </div>
  );
}
