/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Base UI kit shared by every feature — DESIGN.md §3 shared components:
 *   Button, Card, Pill / StatusPill, Chip, StatCard, ProgressBar, Tabs,
 *   PageHeader, Photo placeholder, Logo, form fields.
 */
import { cloneElement, forwardRef, isValidElement, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import BrandMark from './BrandMark.jsx';






// ============================================================================
// JOIN CSS CLASS NAMES
// ============================================================================
// cx('a', isOn && 'b') gives "a b" or only "a". false and empty values are left out.
const cx = (...c) => c.filter(Boolean).join(' ');




export { cx };

/* ── Buttons ──────────────────────────────────────────────────────────── */






// ============================================================================
// BUTTON
// CODE SEGMENT 162 - a new button colour: add one line here, then use <Button variant="name">.
// ============================================================================
const BTN_VARIANTS = {
  primary: 'bg-forest text-white hover:bg-forest-2',
  amber: 'bg-amber text-forest hover:bg-amber-dark',
  outline: 'bg-surface text-forest border border-control hover:border-forest hover:bg-cream/60',
  ghost: 'text-forest hover:bg-forest/5',
  danger: 'bg-danger text-white hover:bg-danger/90',
  'danger-outline': 'bg-surface text-danger border border-danger/40 hover:bg-danger-soft',
};




const BTN_SIZES = {
  sm: 'min-h-[32px] px-3 py-1.5 text-xs',
  md: 'min-h-[40px] px-5 py-2.5 text-sm',
  lg: 'min-h-[44px] px-6 py-3 text-sm',
};




/** Pill button. Pass `to` for a router link, `href` for an external link (UX-43: disabled/loading renders button). */
// One component for three things: `to` = link inside the app, `href` = outside link, else a button.
export function Button({
  variant = 'primary', size = 'md', to, href, className, loading, children, disabled, ...rest
}) {
  // The look: basic classes + colour (variant) + size + your own className.
  const cls = cx(
    'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors',
    'disabled:opacity-50 disabled:cursor-not-allowed',
    BTN_VARIANTS[variant], BTN_SIZES[size], className,
  );

  // Switched off, or showing a small spinner.
  if (disabled || loading) {


    // What is shown on the screen.
    return (
      <button type="button" className={cls} disabled {...rest}>
        {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />}
        {children}
      </button>
    );
  }

  // `to` makes it a link inside the app, `href` a link to another website, otherwise a normal button.
  if (to) return <Link to={to} className={cls} {...rest}>{children}</Link>;
  if (href) return <a href={href} className={cls} {...rest}>{children}</a>;

  return (
    <button type="button" className={cls} {...rest}>
      {children}
    </button>
  );
}

/* ── Surfaces ─────────────────────────────────────────────────────────── */






// ============================================================================
// CARD, ICON BADGE AND NUMBER CARD
// ============================================================================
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




// CODE SEGMENT 163 - a number tile on a dashboard: <StatCard label="..." value={12} icon="users" />.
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
      {to && <Icon name="chevronRight" className="absolute bottom-4 right-4 h-4 w-4 text-muted/70 transition-all group-hover:translate-x-0.5 group-hover:text-forest" />}
    </Card>
  );

  if (!to) return body;
  return <Link to={to} className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf">{body}</Link>;
}






// ============================================================================
// BANNER, LOGO AND PAGE TITLE
// ============================================================================
/** Deep-green botanical gradient banner with subtle circular motif (shared across Landing, Donate, Detail, Bookmarks). */
export function Photo({ className, children }) {


  // What is shown on the screen.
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


  // What is shown on the screen.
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




// CODE SEGMENT 164 - the top of every page: <PageHeader title="..." subtitle="..." actions={<Button />} />.
export function PageHeader({ title, subtitle, eyebrow, actions, className }) {


  // What is shown on the screen.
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






// ============================================================================
// SMALL LABELS AND STATUS COLOURS
// ============================================================================
const PILL_TONES = {
  good: 'bg-sage-soft text-leaf',
  warn: 'bg-amber-soft text-amber-ink',
  bad: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  neutral: 'bg-forest/5 text-forest/70',
  dark: 'bg-forest text-white',
};




export function Pill({ tone = 'neutral', dot = false, icon, className, children }) {


  // What is shown on the screen.
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium', PILL_TONES[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {icon && <Icon name={icon} className="h-3 w-3" strokeWidth={2.5} />}
      {children}
    </span>
  );
}




// CODE SEGMENT 165 - a new status: add its colour here and its text to status.* in the common locale files.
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






// ============================================================================
// FILTER CHIP, PROGRESS BAR, TABS
// ============================================================================
/** Filter chip (toggle). */
export function Chip({ active, onClick, children, className }) {


  // What is shown on the screen.
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'inline-flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
        active ? 'border-leaf/50 bg-sage-soft text-forest' : 'border-control bg-surface text-forest hover:border-forest',
        className,
      )}
    >
      {children}
    </button>
  );
}




// CODE SEGMENT 166 - a progress line: <ProgressBar value={60} label="..." />.
export function ProgressBar({ value = 0, label, className, tone = 'leaf', height = 'h-1.5' }) {
  const fill = { leaf: 'bg-leaf', amber: 'bg-amber', danger: 'bg-danger' }[tone];
  const pct = Math.round(Math.max(0, Math.min(100, value)));


  // What is shown on the screen.
  return (
    <div className={cx('w-full overflow-hidden rounded-full bg-line', height, className)} role="progressbar"
      aria-label={label || undefined} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-all', fill)} style={{ width: `${pct}%` }} />
    </div>
  );
}




// CODE SEGMENT 167 - tabs on a page: <Tabs tabs={[...]} value={tab} onChange={setTab} />.
/** Underlined tab row with keyboard arrow navigation (UX-28). */
export function Tabs({ tabs, value, onChange, className }) {
  const listRef = useRef(null);


  // When the row is wider than the screen, slide the chosen tab into view.
  useEffect(() => {
    const list = listRef.current;
    const chosen = list?.querySelector('[aria-selected="true"]');
    if (!chosen || list.scrollWidth <= list.clientWidth) return;
    const offset = chosen.getBoundingClientRect().left - list.getBoundingClientRect().left;
    list.scrollLeft += offset - (list.clientWidth - chosen.offsetWidth) / 2;
  }, [value, tabs.length]);


  const onKeyDown = (e, idx) => {
    let next = null;

    if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;

    if (next === null) return;
    e.preventDefault();
    onChange(tabs[next].value);
    const buttons = e.currentTarget.parentElement?.querySelectorAll('[role="tab"]');
    buttons?.[next]?.focus();
  };


  // What is shown on the screen: one button for every item in `tabs`.
  return (
    <div ref={listRef} className={cx('flex gap-5 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_theme(colors.line)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)} role="tablist">
      {/* One button for every item in `tabs`. */}
      {tabs.map((tab, idx) => {
        const selected = value === tab.value;


        // What is shown on the screen.
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            tabIndex={selected ? 0 : -1}
            aria-selected={selected}
            onClick={() => onChange(tab.value)}
            onKeyDown={(e) => onKeyDown(e, idx)}
            className={cx(
              'min-h-[40px] whitespace-nowrap border-b-2 pb-2.5 text-sm transition-colors',
              selected ? 'border-forest font-semibold text-forest' : 'border-transparent text-muted hover:text-forest',
            )}
          >
            {tab.label}
            {tab.count !== undefined && <span className="ml-1">({tab.count})</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ── Forms ─────────────────────────────────────────────────────────────── */






// ============================================================================
// FORM FIELDS
// CODE SEGMENT 168 - a form row: <Field label="Name" error={errors.name}><Input value={name} onChange={...} /></Field>.
// ============================================================================
/** Label + control + hint/error with automatic aria-invalid / aria-describedby linking (UX-15). */
export function Field({ label, hint, error, required, children, className, htmlFor }) {
  const autoId = useId();
  const fieldId = htmlFor || autoId;
  const descId = error ? `${fieldId}-err` : hint ? `${fieldId}-hint` : undefined;

  // Native controls and our own components take the id; plain wrappers (div, fragment) don't.
  const isControl = isValidElement(children)
    && (typeof children.type === 'string' ? ['input', 'textarea', 'select'].includes(children.type) : typeof children.type !== 'symbol');
  const labelFor = isControl ? (children.props.id || fieldId) : htmlFor;

  const enhanced = isControl
    ? cloneElement(children, {
      id: labelFor,
      'aria-invalid': error ? true : children.props['aria-invalid'],
      'aria-describedby': descId || children.props['aria-describedby'],
    })
    : children;


  // What is shown on the screen.
  return (
    <div className={className}>
      {label && (
        <label htmlFor={labelFor} className="mb-1.5 block text-sm font-medium">
          {label}
          {required && <span className="ml-0.5 text-danger" aria-hidden>*</span>}
        </label>
      )}
      {enhanced}

      {/* Checked from top to bottom: `error` → `hint`. */}
      {error ? (
        <p id={descId} className="mt-1 flex items-center gap-1 text-xs font-medium text-danger" role="alert">
          <Icon name="alert" className="h-3.5 w-3.5 shrink-0" /> {error}
        </p>
      ) : hint ? (
        <p id={descId} className="mt-1 text-xs text-muted">{hint}</p>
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


  // What is shown on the screen.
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




// CODE SEGMENT 169 - a drop-down list: <Select value={v} onChange={...}><option value="a">A</option></Select>.
export function Select({ className, children, ...rest }) {
  return (
    <select className={cx('input appearance-none bg-[length:16px] pr-9', className)} {...rest}>
      {children}
    </select>
  );
}




/** Rounded search input used in top bars and list pages. */
export function SearchInput({ className, ...rest }) {


  // What is shown on the screen.
  return (
    <div className={cx('relative', className)}>
      <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input type="search" className="w-full rounded-full border border-line bg-cream/60 py-2 pl-10 pr-4 text-sm placeholder:text-muted/80 focus:border-leaf focus:outline-none" {...rest} />
    </div>
  );
}
