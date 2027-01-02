/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * DRILL 2
 *   "Add ৳2,500 as a quick amount button on the donation page."
 *   line    59
 *   before  nothing, start here
 *   after   nothing, this is the last file
 *
 * If I add lines, these numbers move. Then search for the name, like:  DRILL 2 (1
 */

/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs
 * PURPOSE: Small pieces shared by Rafi's donation screens — campaign card,
 *          funding ring, amount chips, guest tran_id memory for the
 *          "verifying payment" poll, the payment-option picker, and the
 *          donor/student base path.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * PRESET_AMOUNTS                the ready-made amount buttons
 * AmountChips                   draws those buttons. value = the chosen one, onChange = runs on click
 * CampaignCard                  one campaign card. c = the campaign, pctVal = percent collected, daysLeft = days left
 * FundingRing                   the progress circle. pct = percent
 * PaymentOptions                the list of payment companies. onPick = runs on click
 * chosenGateway()               the company the donor picked, or the default one
 * GATEWAY_NAMES                 the names shown for the payment companies
 * rememberTran(), recallTran()  save and read back the order number in the browser
 */

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { Skeleton } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { useVelocityTilt } from '../../common/hooks/useVelocityTilt.js';
import { Button, Card, ProgressBar, cx } from '../../common/components/ui.jsx';
import { displayName, formatDate, formatNumber, formatTaka, localDigits } from '../../common/lib/format.js';










// ============================================================================
// AMOUNTS AND FUNDING RING
// ============================================================================



// DRILL 2: add a 2,500 taka quick amount on the checkout page. Swap with the line below. The server needs no change.
// export const PRESET_AMOUNTS = [500, 1000, 2500, 5000, 10000];
export const PRESET_AMOUNTS = [500, 1000, 5000, 10000];










// CODE SEGMENT 130 - a round "65% funded" picture.
/** Circular % funded indicator (Figma "65%" ring). */
export function FundingRing({ pct = 0, size = 64, className }) {
  const r = 26;
  const c = 2 * Math.PI * r;



  // What is shown on the screen.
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










// CODE SEGMENT 131 - quick amount buttons (500, 1000, ...).
export function AmountChips({ value, onChange, amounts = PRESET_AMOUNTS, dark = false }) {



  // What is shown on the screen: one button for every item in `amounts`.
  return (
    <div className="flex flex-wrap gap-2" role="group">
      {/* One button for every item in `amounts`. */}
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










// ============================================================================
// CAMPAIGN CARD
// ============================================================================
export function CampaignCard({ campaign: c, primary = false }) {
  const { t } = useTranslation();
  const tiltRef = useVelocityTilt();
  const pctVal = c.progress?.pct ?? 0;
  const daysLeft = c.progress?.days_left;
  const donors = Number(c.donor_count || 0);
  const r = 21;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, Number(pctVal || 0)));



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div ref={tiltRef} className="h-full will-change-transform">
    {/* Card that shows "raised". */}
    <Card className="group flex h-full flex-col overflow-hidden transition-shadow duration-300 hover:shadow-md">
      <div
        className={cx(
          'relative overflow-hidden px-5 py-5 text-white',
          primary
            ? 'bg-gradient-to-br from-[#2C472B] via-[#355630] to-[#3F6636]'
            : 'bg-gradient-to-br from-[#2F4B2A] via-[#3C5F34] to-[#4C733E]',
        )}
      >
        {/* Drawing (SVG). */}
        <svg className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 text-white/10" viewBox="0 0 160 160" fill="none" aria-hidden>
          <circle cx="80" cy="80" r="68" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 6" />
          <circle cx="80" cy="80" r="44" stroke="currentColor" strokeWidth="1.5" />
          <path d="M80 12v136M12 80h136" stroke="currentColor" strokeWidth="1" opacity="0.5" />
        </svg>



        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {daysLeft !== null && daysLeft !== undefined && daysLeft >= 0 && daysLeft <= 14 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber px-2.5 py-0.5 text-xs font-semibold text-forest">
                  <Icon name="clock" className="h-3 w-3" />
                  {t('landing.daysLeft', { n: localDigits(daysLeft) })}
                </span>
              ) : c.deadline ? (
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium text-white">
                  {formatDate(c.deadline, { day: 'numeric', month: 'short' })}
                </span>
              ) : null}
              {daysLeft !== null && daysLeft !== undefined && daysLeft >= 0 && daysLeft <= 14 && (
                <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium text-white">
                  {t('landing.closingSoon')}
                </span>
              )}
            </div>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-white">
              {/* Two versions: the first if `c.location_district`, otherwise the second. */}
              {c.location_district ? `${c.location_district} · ` : ''}{displayName(c.provider_name)}
            </p>
          </div>



          <div className="relative inline-flex h-14 w-14 shrink-0 items-center justify-center">
            <svg viewBox="0 0 52 52" className="h-14 w-14 -rotate-90" aria-hidden>
              <circle cx="26" cy="26" r={r} fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="4.5" />



              <circle
                cx="26"
                cy="26"
                r={r}
                fill="none"
                stroke="#F0B429"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={circ * (1 - clamped / 100)}
              />
            </svg>
            <span className="absolute font-mono text-xs font-semibold tabular-nums text-white">
              {localDigits(clamped)}%
            </span>
          </div>
        </div>
      </div>



      {/* The part that shows "raised". */}
      <div className="flex flex-1 flex-col p-5">
        <div>
          <Link to={`/donate/${c.id}`} className="block text-lg font-semibold leading-snug text-forest hover:underline">
            {c.title}
          </Link>
          {c.description && (
            <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">{c.description}</p>
          )}



          <p className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted tabular-nums">
            {Number(c.amount_per_student) > 0 && (
              <span>{t('landing.perStudent', { amount: formatTaka(c.amount_per_student) })}</span>
            )}
            {Number(c.amount_per_student) > 0 && Number(c.seats) > 0 && <span aria-hidden>·</span>}
            {Number(c.seats) > 0 && <span>{t('landing.seats', { n: formatNumber(c.seats) })}</span>}
            {(Number(c.amount_per_student) > 0 || Number(c.seats) > 0) && <span aria-hidden>·</span>}
            <span>{t('donations:donate.donors', { count: donors, n: formatNumber(donors) })}</span>
          </p>
        </div>



        {/* Button "Donate" and the text around it. */}
        <div className="mt-auto border-t border-line pt-4">
          <ProgressBar value={clamped} />
          <div className="mt-2 flex items-baseline justify-between text-xs tabular-nums">
            <span><strong className="text-sm font-semibold text-forest">{formatTaka(c.progress.raised)}</strong> {t('landing.raised')}</span>
            <span className="text-muted">{t('donations:donate.ofGoal', { goal: formatTaka(c.progress.goal) })}</span>
          </div>
          <Button variant={primary ? 'amber' : 'outline'} className="mt-4 w-full" to={`/donate/${c.id}`}>
            {t('donations:donate.donate')}
          </Button>
        </div>
      </div>
    </Card>
    </div>
  );
}










// ============================================================================
// REMEMBER THE PAYMENT NUMBER OF A GUEST
// ============================================================================
/* Guests poll /donations/:id/status with their tran_id — remember it for this tab. */
// sessionStorage belongs to this one tab and is empty again after the tab is closed.
const KEY = (id) => `alokdaar.tran.${id}`;










export function rememberTran(id, tranId) {
  try { sessionStorage.setItem(KEY(id), tranId); } catch { /* storage blocked — the id stays in the URL */ }
}










export function recallTran(id) {
  try { return sessionStorage.getItem(KEY(id)); } catch { return null; }
}










// ============================================================================
// LINKS FOR EACH ROLE
// ============================================================================
/**
 * Where the signed-in user's own giving pages live. Donors: /donor; students:
 * /student; providers and admins: "My giving" (their /donations page is the
 * list of donations their programmes RECEIVED, not ones they gave).
 */
export function useGivingPaths() {
  const { user } = useAuth();
  const role = user?.role;
  if (role === 'provider' || role === 'admin') return { donations: `/${role}/my-giving`, impact: `/${role}/my-impact` };
  const base = role === 'donor' ? '/donor' : '/student';
  return { donations: `${base}/donations`, impact: `${base}/my-impact` };
}










// ============================================================================
// CHOOSE THE PAYMENT SERVICE
// CODE SEGMENT 132 - a new payment service: add its name here and in GATEWAYS in server donations/service.js.
// ============================================================================
export const GATEWAY_NAMES = { sslcommerz: 'SSLCommerz', shurjopay: 'ShurjoPay' };










/**
 * Payment-option picker (SSLCommerz / ShurjoPay). `gateways` is the useApi result
 * of GET /api/donations/gateways; unavailable gateways are shown but disabled.
 */
export function PaymentOptions({ gateways, provider, onPick, error, className }) {
  const { t } = useTranslation();
  const options = gateways.data?.providers ?? [];
  const simulated = Boolean(gateways.data?.simulated);



  // What is shown on the screen: card "Payment option".
  return (
    <Card className={cx('p-6', className)}>
      <h2 className="font-semibold">{t('donations:checkout.paymentOption')}</h2>
      <p className="mt-1 text-xs text-muted">{t('donations:checkout.paymentOptionHint')}</p>



      {/* Two versions: the first if `gateways.loading`, otherwise the second. */}
      {gateways.loading ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={t('donations:checkout.paymentOption')}>
          {/* One block for every item in `options`. */}
          {options.map((o) => {
            const selected = provider === o.id;
            const usable = o.available || simulated;



            // What is shown on the screen.
            return (
              <label key={o.id}
                className={cx('relative flex cursor-pointer flex-col rounded-2xl border p-4 transition',
                  selected ? 'border-leaf bg-sage-soft ring-1 ring-leaf' : 'border-line hover:border-forest/30',
                  !usable && 'cursor-not-allowed opacity-60')}>
                <input type="radio" name="gateway" value={o.id} className="sr-only" checked={selected} disabled={!usable}
                  onChange={() => onPick(o.id)} />
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{GATEWAY_NAMES[o.id]}</span>
                  {selected && <Icon name="check" className="h-4 w-4 text-leaf" />}
                </span>
                <span className="mt-1 text-xs text-muted">{t(`donations:checkout.gateway.${o.id}`)}</span>
                {!o.available && !simulated && <span className="mt-2 text-xs font-medium text-amber-ink">{t('donations:checkout.gatewayUnavailable')}</span>}
              </label>
            );
          })}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
      {simulated && <p className="mt-3 rounded-xl bg-cream p-3 text-xs text-muted">{t('donations:checkout.simulatedNote')}</p>}
    </Card>
  );
}










/** Which gateway is selected: the donor's pick, else the server default, else the first usable one. */
export function chosenGateway(gateways, picked) {
  const options = gateways.data?.providers ?? [];
  return picked ?? gateways.data?.default ?? options.find((o) => o.available)?.id ?? null;
}
