/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs
 * PURPOSE: Small pieces shared by Rafi's donation screens — campaign card,
 *          funding ring, amount chips, guest tran_id memory for the
 *          "verifying payment" poll.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Card, Photo, ProgressBar, cx } from '../../common/components/ui.jsx';
import { displayName, formatDate, formatNumber, formatTaka, localDigits } from '../../common/lib/format.js';

export const PRESET_AMOUNTS = [500, 1000, 5000, 10000];

/** Circular % funded indicator (Figma "65%" ring). */
export function FundingRing({ pct = 0, size = 64, className }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className={cx('relative inline-flex items-center justify-center', className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" stroke="#E3EEDB" strokeWidth="7" />
        <circle cx="32" cy="32" r={r} fill="none" stroke="#4A7A35" strokeWidth="7" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, pct) / 100)} />
      </svg>
      <span className="font-display text-sm font-semibold">{localDigits(Math.round(pct))}%</span>
    </div>
  );
}

export function AmountChips({ value, onChange, amounts = PRESET_AMOUNTS, dark = false }) {
  return (
    <div className="flex flex-wrap gap-2" role="group">
      {amounts.map((a) => (
        <button key={a} type="button" onClick={() => onChange(a)} aria-pressed={value === a}
          className={cx('rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
            value === a ? 'border-amber bg-amber text-forest'
              : dark ? 'border-white/15 bg-white/10 text-white hover:bg-white/20' : 'border-line bg-surface hover:border-forest/30')}>
          {formatTaka(a)}
        </button>
      ))}
    </div>
  );
}

export function CampaignCard({ campaign: c, primary = false }) {
  const { t } = useTranslation();
  return (
    <Card className="flex flex-col overflow-hidden">
      <Photo className="h-32">
        <span className="absolute left-3 top-3 rounded-lg bg-leaf px-2 py-1 text-center text-[10px] font-semibold leading-tight text-white">
          {formatDate(c.deadline, { day: 'numeric', month: 'short' })}
        </span>
      </Photo>
      <div className="flex flex-1 flex-col p-5">
        <p className="eyebrow">{displayName(c.provider_name)}{c.location_district ? ` · ${c.location_district}` : ''}</p>
        <Link to={`/donate/${c.id}`} className="mt-1 font-semibold hover:underline">{c.title}</Link>
        <p className="mt-1 line-clamp-2 text-xs text-muted">{c.description}</p>
        <ProgressBar value={c.progress.pct} className="mt-4" />
        <div className="mt-2 flex justify-between text-xs">
          <strong>{formatTaka(c.progress.raised)}</strong>
          <span className="text-muted">{t('donations:donate.ofGoal', { goal: formatTaka(c.progress.goal) })}</span>
        </div>
        <div className="mt-1 flex justify-between text-xs text-muted">
          <span>{t('donations:donate.donors', { count: Number(c.donor_count || 0), n: formatNumber(c.donor_count || 0) })}</span>
          {c.progress.days_left != null && <span>{t('donations:daysLeft', { count: c.progress.days_left, n: formatNumber(c.progress.days_left) })}</span>}
        </div>
        <Button variant={primary ? 'amber' : 'outline'} className="mt-5 w-full" to={`/donate/${c.id}`}>{t('donations:donate.donate')}</Button>
      </div>
    </Card>
  );
}

/* Guests poll /donations/:id/status with their tran_id — remember it for this tab. */
const KEY = (id) => `alokdaar.tran.${id}`;
export function rememberTran(id, tranId) {
  try { sessionStorage.setItem(KEY(id), tranId); } catch { /* storage blocked — the id stays in the URL */ }
}
export function recallTran(id) {
  try { return sessionStorage.getItem(KEY(id)); } catch { return null; }
}
