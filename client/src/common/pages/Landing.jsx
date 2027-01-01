/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Public landing page (Figma C1 / DESIGN §2.1): hero with count-up live
 *          stats and a switchable viewer of real school photos, slim trust strip,
 *          a draggable photo strip, role-switched
 *          "How it works" journey with flowing connector path, campaign cards
 *          with scroll-swept funding rings + interactive General Fund impact
 *          slider, scholar voice quote, and Trust Hub (live public ledger with
 *          "Verify chain" cascade + inline award letter verifier).
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { useApi } from '../api/useApi.js';
import { Button, Card, IconBadge, ProgressBar, cx } from '../components/ui.jsx';
import ClosingCall from './landing/ClosingCall.jsx';
import HeroPhotos from './landing/HeroPhotos.jsx';
import KanthaLotus from './landing/KanthaLotus.jsx';
import PhotoWall from './landing/PhotoWall.jsx';
import { CARD_PHOTOS } from './landing/photos.js';
import Icon from '../components/Icon.jsx';
import SegmentedControl from '../components/SegmentedControl.jsx';
import { Skeleton } from '../components/Feedback.jsx';
import { useMagnetic } from '../hooks/useMagnetic.js';
import { useVelocityTilt } from '../hooks/useVelocityTilt.js';
import {
  displayName, formatDate, formatNumber, formatTaka, formatTakaShort, localDigits,
} from '../lib/format.js';






// ============================================================================
// ANIMATIONS: APPEAR ON SCROLL, COUNT UP, RING
// CODE SEGMENT 189 - run something only when it becomes visible on the screen.
// ============================================================================
/** Scroll-reveal wrapper that also exposes `visible` to children when needed. */
function useInView(threshold = 0.14) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);


  // Runs when the page opens and when threshold changes. The returned function cleans up.
  useEffect(() => {
    const el = ref.current;

    // Very old browser: show everything at once.
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return undefined;
    }

    // The browser tells us when the element scrolls into view. Then we show it and stop watching.
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShown(true);
          obs.disconnect();
        }
      },
      { threshold },
    );

    obs.observe(el);
    return () => obs.disconnect();
  }, [threshold]);

  return [ref, shown];
}




function Reveal({ className, children }) {
  const [ref, shown] = useInView(0.12);

  return (
    <div ref={ref} className={cx('reveal', shown && 'is-visible', className)}>
      {children}
    </div>
  );
}




// CODE SEGMENT 190 - a number that counts up: <CountUp value={total} format={formatNumber} />.
/** Smooth 650ms ease-out count-up for numeric headline stats (respects reduced motion). */
function CountUp({ value, format }) {
  const target = Number(value || 0);
  const [current, setCurrent] = useState(target);


  // Runs when the page opens and when target changes. The returned function cleans up.
  useEffect(() => {
    if (!Number.isFinite(target) || target <= 0) {
      setCurrent(target);
      return undefined;
    }

    // The user switched animations off: show the final number at once.
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setCurrent(target);
      return undefined;
    }

    let raf = 0;
    const duration = 680;
    const start = performance.now();


    // Runs for every frame: p goes from 0 to 1, fast at first and slower at the end.
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setCurrent(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };


    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return format(current);
}




/** Circular SVG funding ring that sweeps smoothly from 0% when scrolled into view. */
function Ring({ pct = 0, active = true }) {
  const r = 21;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, Number(pct || 0)));
  const shown = active ? clamped : 0;


  // What is shown on the screen.
  return (
    <div className="relative inline-flex h-14 w-14 shrink-0 items-center justify-center">
      {/* Drawing (SVG). */}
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
          strokeDasharray={c}
          strokeDashoffset={c * (1 - shown / 100)}
          style={{ transition: 'stroke-dashoffset 0.9s cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <span className="absolute font-mono text-xs font-semibold tabular-nums text-white">
        {localDigits(clamped)}%
      </span>
    </div>
  );
}






// ============================================================================
// NUMBERS UNDER THE MAIN TITLE
// ============================================================================
function HeroStats() {
  const { t } = useTranslation();

  // Load the data from the server: GET /api/impact/public
  const { data, loading } = useApi('/impact/public', undefined, { cache: true });
  const s = data?.summary;

  const stats = [
    [s ? <CountUp value={s.students_supported} format={formatNumber} /> : '—', t('landing.studentsSupported')],
    [s ? <CountUp value={s.funds_committed} format={formatTakaShort} /> : '—', t('landing.disbursed')],
    [s ? <CountUp value={s.districts_reached} format={formatNumber} /> : '—', t('landing.districts')],
  ];


  // What is shown on the screen.
  return (
    <div className="mt-8 border-t border-line pt-5">
      {/* One block for every item in `stats`. */}
      <dl className="grid max-w-md grid-cols-3 gap-5 sm:gap-8">
        {stats.map(([value, label]) => (
          <div key={label}>
            <dt className="sr-only">{label}</dt>
            <dd className="whitespace-nowrap font-display text-2xl font-extrabold tabular-nums text-leaf sm:text-3xl">
              {/* One of these is shown: still loading → the real content. */}
              {loading ? <Skeleton className="h-8 w-20" /> : value}
            </dd>
            <dd className="mt-0.5 text-xs text-muted">{label}</dd>
          </div>
        ))}
      </dl>
      {s && <p className="mt-3 text-xs text-muted">{t('landing.updatedToday')}</p>}
    </div>
  );
}






// ============================================================================
// DONATION CARDS
// ============================================================================
const GENERAL_AMOUNTS = [500, 1000, 5000];




// Turns an amount into a sentence such as "books for 2 students".
function impactCopy(t, amount, monthly) {
  const effective = monthly ? amount * 6 : amount;

  if (effective >= 10000) {
    const count = Math.max(1, Math.floor(effective / 10000));
    return t('landing.impactSemester', { count, n: localDigits(count) });
  }

  if (effective >= 2500) {
    const count = Math.max(1, Math.floor(effective / 2500));
    return t('landing.impactStipend', { count, n: localDigits(count) });
  }

  const count = Math.max(1, Math.floor(effective / 500));
  return t('landing.impactBooks', { count, n: localDigits(count) });
}




function LandingCampaignCard({ c, photo, featured, visible, fadeDelay }) {
  const { t } = useTranslation();
  const tiltRef = useVelocityTilt();
  const pctVal = c.progress?.pct ?? 0;
  const daysLeft = c.progress?.days_left;
  const donors = Number(c.donor_count || 0);



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div ref={tiltRef} style={fadeDelay == null ? undefined : { animationDelay: `${fadeDelay}ms`, animationFillMode: 'backwards' }}
      className={cx('h-full will-change-transform', fadeDelay != null && 'handoff-in', featured ? 'lg:col-span-5' : 'lg:col-span-4')}>
      {/* Card that shows "raised". */}
      <Card className="group flex h-full flex-col overflow-hidden transition-shadow duration-300 hover:shadow-md">
        <div className="relative overflow-hidden bg-forest px-5 pb-5 pt-24 text-white">
          <img src={photo.src} alt="" width={photo.w} height={photo.h} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105" />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#111913]/90 via-[#111913]/45 to-transparent" />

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
            <Ring pct={pctVal} active={visible} />
          </div>
        </div>

        {/* The part that shows "raised". */}
        <div className="flex flex-1 flex-col p-5">
          <div>
            <Link to={`/donate/${c.id}`} className="block text-lg font-semibold leading-snug text-forest hover:underline">{c.title}</Link>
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
              <span>{t('landing.donors', { count: donors, n: formatNumber(donors) })}</span>
            </p>
          </div>

          {/* Button "Donate" and the text around it. */}
          <div className="mt-auto border-t border-line pt-4">
            <ProgressBar value={visible ? pctVal : 0} label={t('landing.funded', { pct: localDigits(Math.round(pctVal)) })} />
            <div className="mt-2 flex items-baseline justify-between text-xs tabular-nums">
              <span><strong className="text-sm font-semibold text-forest">{formatTaka(c.progress.raised)}</strong> {t('landing.raised')}</span>
              <span className="text-muted">{t('landing.of', { goal: formatTaka(c.progress.goal) })}</span>
            </div>
            <Button variant={featured ? 'amber' : 'outline'} className="mt-4 w-full" to={`/donate/${c.id}`}>
              {t('landing.donate')}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}




function CampaignStrip({ campaignsData, loading }) {
  const { t } = useTranslation();
  const [stripRef, visible] = useInView(0.15);
  // Remembered while the page is open (changing one redraws it): generalAmount, monthly, spot.
  const [generalAmount, setGeneralAmount] = useState(1000);
  const [monthly, setMonthly] = useState(false);
  const [spot, setSpot] = useState({ x: 80, y: 20 });
  const items = campaignsData?.items || [];
  const sawSkeleton = useRef(loading); // cached campaigns appear at once, without a fade
  const generalRaised = Number(campaignsData?.general_fund?.raised || 0);


  const onSpotMove = (e) => {
    const box = e.currentTarget.getBoundingClientRect();

    setSpot({
      x: Math.round(((e.clientX - box.left) / box.width) * 100),
      y: Math.round(((e.clientY - box.top) / box.height) * 100),
    });
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div ref={stripRef} className="grid gap-6 lg:grid-cols-12">
      {loading && [0, 1].map((i) => (
        <Skeleton key={i} className={cx('h-96 rounded-2xl', i === 0 ? 'lg:col-span-5' : 'lg:col-span-4')} />
      ))}
      {!loading && items.length === 0 && (
        <Card className="flex items-center p-8 text-sm text-muted lg:col-span-9">
          {t('landing.noCampaigns')}
        </Card>
      )}

      {/* One block for every item in `items`. */}
      {items.map((c, i) => (
        <LandingCampaignCard key={c.id} c={c} photo={CARD_PHOTOS[i % CARD_PHOTOS.length]} featured={i === 0} visible={visible} fadeDelay={sawSkeleton.current ? i * 30 : null} />
      ))}

      {/* Interactive General Fund card with impact slider + one-time/monthly toggle + cursor spotlight */}
      <Card
        onMouseMove={onSpotMove}
        className="relative flex flex-col justify-between overflow-hidden border-forest bg-forest p-6 text-white lg:col-span-3"
        style={{
          backgroundImage: `radial-gradient(240px circle at ${spot.x}% ${spot.y}%, rgba(240,180,41,0.16), transparent 65%)`,
        }}
      >
        {/* Block "General fund". */}
        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber">
              {t('landing.generalEyebrow')}
            </p>

            {/* Tabs. */}
            <SegmentedControl
              dark
              mode="radio"
              value={monthly ? 'monthly' : 'once'}
              onChange={(v) => setMonthly(v === 'monthly')}
              ariaLabel={t('landing.generalFund')}
              options={[
                { value: 'once', label: t('landing.freqOneTime') },
                { value: 'monthly', label: t('landing.freqMonthly') },
              ]}
            />
          </div>

          <h3 className="mt-2.5 text-2xl font-semibold text-white">{t('landing.generalFund')}</h3>
          <p className="mt-2 text-xs leading-relaxed text-white/70">{t('landing.generalFundBody')}</p>

          {/* Interactive slider + live impact preview */}
          <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.05] p-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-display text-2xl font-bold tabular-nums text-white">
                {formatTaka(generalAmount)}
              </span>
              {generalRaised > 0 && (
                <span className="text-xs tabular-nums text-sage">
                  {t('landing.generalRaised', { amount: formatTaka(generalRaised) })}
                </span>
              )}
            </div>

            <input
              type="range"
              min={250}
              max={20000}
              step={250}
              value={generalAmount}
              onChange={(e) => setGeneralAmount(Number(e.target.value))}
              aria-label={t('landing.generalFund')}
              className="taka-slider mt-3 w-full"
            />
            <p className="mt-2.5 text-xs leading-snug text-amber-soft/95">
              {impactCopy(t, generalAmount, monthly)}
            </p>
          </div>
        </div>

        {/* The part that shows "Give …/mo to general fund" / "Give … to general fund". */}
        <div className="relative mt-4">
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t('landing.generalFund')}>
            {/* One button for every item in `GENERAL_AMOUNTS`. */}
            {GENERAL_AMOUNTS.map((a) => {
              const active = generalAmount === a;


              // What is shown on the screen.
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() => setGeneralAmount(a)}
                  aria-pressed={active}
                  className={cx(
                    'rounded-lg border px-2 py-1.5 text-xs font-semibold tabular-nums transition-colors',
                    active
                      ? 'border-amber bg-amber text-forest'
                      : 'border-white/15 bg-white/5 text-white/85 hover:bg-white/15',
                  )}
                >
                  {formatTaka(a)}
                </button>
              );
            })}
          </div>

          {/* Button "Give …/mo to general fund" / "Give … to general fund". */}
          <Button
            variant="amber"
            className="mt-3 w-full"
            to={`/donate/general/checkout?amount=${generalAmount}${monthly ? '&frequency=monthly' : ''}`}
          >
            {/* Two versions: the first if `monthly`, otherwise the second. */}
            {monthly
              ? t('landing.giveGeneralMonthly', { amount: formatTaka(generalAmount) })
              : t('landing.giveGeneralAmount', { amount: formatTaka(generalAmount) })}
          </Button>
          {monthly && (
            <p className="mt-1.5 text-center text-xs text-white/75">{t('landing.monthlyReminderHint')}</p>
          )}
        </div>
      </Card>
    </div>
  );
}






// ============================================================================
// PUBLIC LEDGER AND AWARD LETTER CHECK
// ============================================================================
/** Tabbed interactive Trust Hub: live Public Ledger (real /api/ledger/public/verify) + inline Award Letter Verifier. */
function TrustHub() {
  const { t } = useTranslation();
  const [tab, setTab] = useState('ledger');

  // Load the data from the server: GET /api/ledger/public
  const { data, loading } = useApi('/ledger/public', { limit: 4 }, { cache: true });
  const rows = data?.items || [];

  // Real server-backed integrity verification (UX-01: never fake green ticks!)
  const [verifyState, setVerifyState] = useState({ status: 'idle', checkedAt: null, records: 0 });


  // Asks the server to check the ledger. The green tick is shown only when the server says so.
  const runRealVerify = async () => {
    setVerifyState({ status: 'checking', checkedAt: null, records: 0 });

    try {
      const res = await api('/ledger/public/verify');

      if (res && typeof res.ok === 'boolean') {
        setVerifyState({
          status: res.ok ? 'passed' : 'failed',
          checkedAt: res.checked_at || new Date().toISOString(),
          records: Number(res.records_checked || 0),
        });
      } else {
        setVerifyState({ status: 'unavailable', checkedAt: null, records: 0 });
      }
    } catch {
      setVerifyState({ status: 'unavailable', checkedAt: null, records: 0 });
    }
  };


  // Short names for the possible results, used in the screen below.
  const verifying = verifyState.status === 'checking';
  const verifiedDone = verifyState.status === 'passed';
  const verifyFailed = verifyState.status === 'failed';
  const verifyUnavailable = verifyState.status === 'unavailable';
  const verifyStep = verifiedDone ? rows.length : verifying ? 0 : -1;

  // Inline Award Letter code verifier (calls public GET /api/verify/award/:code)
  const [awardCode, setAwardCode] = useState('');
  const [awardBusy, setAwardBusy] = useState(false);
  const [awardResult, setAwardResult] = useState(null);
  const [awardErr, setAwardErr] = useState(null);


  // Sends GET /api/verify/award/… to the server.
  const checkAward = async (e) => {
    e.preventDefault();
    const cleaned = awardCode.trim();
    if (!cleaned) return;
    setAwardBusy(true);
    setAwardErr(null);
    setAwardResult(null);

    try {
      const res = await api(`/verify/award/${encodeURIComponent(cleaned)}`);
      setAwardResult({ code: cleaned, ...res });
    } catch (err) {
      setAwardErr(err?.message || t('states.errorTitle'));
    } finally {
      setAwardBusy(false);
    }
  };


  const labelFor = (type) => {
    if (type === 'void') return t('landing.ledgerTypeVoid');
    if (type === 'edit') return t('landing.ledgerTypeEdit');
    return t('landing.ledgerTypeDisbursement');
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div className="rounded-2xl border border-white/15 bg-white/[0.04] p-5 backdrop-blur-sm sm:p-6">

      {/* Header tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3.5">
        {/* Tabs: the chosen one is kept in `tab`. */}
        <SegmentedControl
          dark
          mode="tabs"
          value={tab}
          onChange={setTab}
          ariaLabel={t('landing.trustTitle')}
          options={[
            { value: 'ledger', label: t('landing.tabLedger') },
            { value: 'award', label: t('landing.tabAward') },
          ]}
        />

        {/* Button "Checking hashes…" / "Chain verified" / "Integrity check failed — please contact support." /
            "Verification unavailable right now — try again…" / "Verify chain": runs runRealVerify(). Only if `tab
            === 'ledger' && rows.length > 0`. */}
        {tab === 'ledger' && rows.length > 0 && (
          <button
            type="button"
            disabled={verifying}
            onClick={runRealVerify}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
              verifiedDone
                ? 'border-sage/60 bg-sage/20 text-sage-soft'
                : verifyFailed
                  ? 'border-danger/60 bg-danger/20 text-white'
                  : verifyUnavailable
                    ? 'border-amber/60 bg-amber/15 text-amber'
                    : 'border-white/25 bg-white/5 text-white hover:border-amber/70 hover:text-amber',
            )}
          >
            <Icon name={verifiedDone ? 'check' : verifyFailed ? 'alert' : 'shield'} className="h-3.5 w-3.5" />

            {/* Checked from top to bottom: `verifying` → `verifiedDone` → `verifyFailed` → `verifyUnavailable` →
                otherwise the last one. */}
            {verifying
              ? t('landing.verifyingChain')
              : verifiedDone
                ? t('landing.chainVerified', { count: verifyState.records, n: formatNumber(verifyState.records) })
                : verifyFailed
                  ? t('landing.chainFailed')
                  : verifyUnavailable
                    ? t('landing.chainUnavailable')
                    : t('landing.verifyChain')}
          </button>
        )}
      </div>

      {/* Two versions: the first if `tab === 'ledger'`, otherwise the second. */}
      {tab === 'ledger' ? (
        <div key="ledger" className="panel-in">
          {/* Checked from top to bottom: `loading` → `rows.length === 0` → otherwise the last one. */}
          {loading ? (
            <div className="mt-4 space-y-3">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-11 animate-pulse rounded-lg bg-white/5" />)}
            </div>
          ) : rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-white/60">{t('landing.ledgerEmpty')}</p>
          ) : (
            <ul className="divide-y divide-white/10">
              {/* One list item for every item in `rows`. */}
              {rows.map((r, idx) => {
                // Rows before the current step are checked; the row at the current step is being checked.
                const isRowVerified = verifyStep > idx;
                const isRowChecking = verifyStep === idx;


                // What is shown on the screen.
                return (
                  <li
                    key={r.id}
                    className={cx(
                      'flex items-center justify-between gap-4 rounded-lg px-2 py-3 transition-colors duration-200',
                      isRowChecking && 'bg-amber/15',
                      isRowVerified && 'bg-sage/10',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">{r.program_title}</p>

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[11px] text-white/55">
                        <span className="inline-flex items-center gap-1 font-mono text-sage">
                          {isRowVerified && <Icon name="check" className="h-3 w-3 text-sage" strokeWidth={2.5} />}
                          #{r.hash_prefix}
                        </span>
                        {r.district && <span>{r.district}</span>}
                        {r.month && <span className="font-mono">{localDigits(r.month)}</span>}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-display text-sm font-semibold tabular-nums text-white">
                        {formatTaka(r.amount)}
                      </p>
                      <p className={cx('mt-0.5 text-[11px]', r.entry_type === 'void' ? 'text-amber' : 'text-sage/90')}>
                        {labelFor(r.entry_type)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <p className="mt-3.5 border-t border-white/10 pt-3.5 text-xs leading-relaxed text-white/55">
            {t('landing.ledgerNote')}
          </p>
        </div>
      ) : (
        <div key="award" className="panel-in pt-4">
          <p className="text-xs leading-relaxed text-white/70">{t('landing.awardHint')}</p>



          {/* CODE SEGMENT 191 - (form) Form. Sending it runs checkAward(). */}
          {/* Also copy from this page: checkAward, awardCode, setAwardCode, awardBusy. */}
          <form onSubmit={checkAward} className="mt-4 flex gap-2">
            <input
              type="text"
              value={awardCode}
              onChange={(e) => setAwardCode(e.target.value)}
              placeholder={t('landing.awardPlaceholder')}
              aria-label={t('landing.awardPlaceholder')}
              className="min-w-0 flex-1 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 font-mono text-xs text-white placeholder:text-white/45 outline-none focus:border-amber"
            />
            <Button type="submit" variant="amber" size="sm" loading={awardBusy} disabled={!awardCode.trim()}>
              {/* Two versions: the first if `awardBusy`, otherwise the second. */}
              {awardBusy ? t('landing.awardChecking') : t('landing.awardCheck')}
            </Button>
          </form>
          {/* END OF COPY (form) */}

          {awardErr && (
            <p className="mt-3 rounded-xl border border-danger/40 bg-danger/15 px-3.5 py-2.5 text-xs text-danger-soft">
              {awardErr}
            </p>
          )}

          {awardResult && (
            <div className="panel-in mt-4 rounded-xl border border-white/15 bg-white/[0.06] p-4 text-xs">
              {/* Two versions: the first if `!awardResult.application_status`, otherwise the second. */}
              {!awardResult.application_status ? (
                <p className="flex items-center gap-2 font-semibold text-amber">
                  <Icon name="x" className="h-4 w-4" />
                  {t('landing.awardInvalid')}
                </p>
              ) : (
                <>
                  {/* The part that shows "Genuine active award" / "Award no longer active". */}
                  <p className={cx('flex items-center gap-2 font-semibold', awardResult.valid ? 'text-sage' : 'text-amber')}>
                    <Icon name={awardResult.valid ? 'shield' : 'alert'} className="h-4 w-4" />
                    {awardResult.valid ? t('landing.awardValid') : t('landing.awardInactive')}
                  </p>
                  <div className="mt-3 space-y-1.5 text-white/80">
                    <p className="font-semibold text-white">{awardResult.program_title}</p>
                    <p className="text-white/65">{awardResult.provider_name} · {awardResult.student}</p>
                    <p className="tabular-nums text-sage-soft">
                      {formatTaka(awardResult.amount_paid)} / {formatTaka(awardResult.amount_per_student)}
                    </p>
                  </div>

                  {/* The part that shows "Open full verification page". */}
                  <Link
                    to={`/verify/award/${encodeURIComponent(awardResult.code)}`}
                    className="mt-3 inline-flex items-center gap-1 font-semibold text-amber hover:underline"
                  >
                    {t('landing.awardFullPage')}
                    <Icon name="chevronRight" className="h-3.5 w-3.5" />
                  </Link>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}






// ============================================================================
// EXAMPLE STORIES SLIDER
// ============================================================================
const STORIES = [
  { id: 's1', quote: 'landing.storyQuote', author: 'landing.storyAuthor', meta: 'landing.storyMeta', initials: 'NJ', roleKey: 'landing.storyRoleScholar', tone: 'bg-forest text-amber' },
  { id: 's2', quote: 'landing.story2Quote', author: 'landing.story2Author', meta: 'landing.story2Meta', initials: 'TA', roleKey: 'landing.storyRoleScholar', tone: 'bg-leaf text-white' },
  { id: 's3', quote: 'landing.story3Quote', author: 'landing.story3Author', meta: 'landing.story3Meta', initials: 'FY', roleKey: 'landing.storyRoleDonor', tone: 'bg-amber text-forest' },
  { id: 's4', quote: 'landing.story4Quote', author: 'landing.story4Author', meta: 'landing.story4Meta', initials: 'MH', roleKey: 'landing.storyRoleScholar', tone: 'bg-forest-2 text-sage-soft' },
  { id: 's5', quote: 'landing.story5Quote', author: 'landing.story5Author', meta: 'landing.story5Meta', initials: 'SR', roleKey: 'landing.storyRoleProvider', tone: 'bg-info text-white' },
];




// CODE SEGMENT 192 - a slider with next / previous buttons and swipe.
/** Illustrative example stories carousel (manual controls only — UX-09 & UX-38). */
function ScholarsVoiceSlider() {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const touchStartX = useRef(null);
  const total = STORIES.length;

  const go = (next) => setIndex(((next % total) + total) % total);

  const onTouchStart = (e) => { touchStartX.current = e.touches[0].clientX; };


  const onTouchEnd = (e) => {
    if (touchStartX.current == null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) > 40) go(dx < 0 ? index + 1 : index - 1);
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <section
      className="mx-auto max-w-6xl px-4 pb-16 md:px-8"
      aria-roledescription="carousel"
      aria-label={t('landing.storyEyebrow')}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') go(index - 1);
        if (e.key === 'ArrowRight') go(index + 1);
      }}
    >
      {/* Block "Stories from across Bangladesh". */}
      <div className="relative overflow-hidden rounded-3xl border border-sage/45 bg-sage-soft/55 p-6 sm:p-10">

        {/* Header row: eyebrow + title + example badge + prev/next controls */}
        <div className="relative mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            {/* The part that shows "Scholars' voice". */}
            <div className="flex flex-wrap items-center gap-2">
              <p className="eyebrow">{t('landing.storyEyebrow')}</p>
              <span className="rounded-full border border-forest/20 bg-surface/80 px-2.5 py-0.5 text-xs font-medium text-forest">
                {t('landing.storyExampleBadge')}
              </span>
            </div>
            <h2 className="mt-1 text-2xl font-semibold text-forest sm:text-3xl">{t('landing.storyTitle')}</h2>
          </div>

          <div className="flex items-center gap-2">
            {/* Button "Previous story": runs go(). */}
            <button
              type="button"
              onClick={() => go(index - 1)}
              aria-label={t('landing.storyPrev')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-forest/15 bg-surface text-forest transition-colors hover:border-forest hover:bg-forest hover:text-white"
            >
              <Icon name="chevronLeft" className="h-4 w-4" />
            </button>

            {/* Button "Next story": runs go(). */}
            <button
              type="button"
              onClick={() => go(index + 1)}
              aria-label={t('landing.storyNext')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-forest/15 bg-surface text-forest transition-colors hover:border-forest hover:bg-forest hover:text-white"
            >
              <Icon name="chevronRight" className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Horizontal sliding track */}
        <div
          className="relative overflow-hidden"
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          {/* One block for every item in `STORIES`. */}
          <div
            className="flex transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: `translateX(-${index * 100}%)` }}
          >
            {STORIES.map((story, i) => (
              <figure
                key={story.id}
                aria-hidden={i !== index || undefined}
                inert={i !== index ? '' : undefined}
                className="w-full shrink-0 pr-1"
              >
                <div className="rounded-2xl border border-line/80 bg-surface/95 p-6 shadow-card sm:p-8">
                  <blockquote className="max-w-3xl font-display text-lg font-medium leading-relaxed text-forest sm:text-2xl">
                    {t(story.quote)}
                  </blockquote>

                  <figcaption className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm">
                    <div className="flex items-center gap-3">
                      <span className={cx('inline-flex h-10 w-10 items-center justify-center rounded-full font-display text-xs font-bold', story.tone)}>
                        {story.initials}
                      </span>
                      <div>
                        <p className="font-semibold text-forest">{t(story.author)}</p>
                        <p className="text-xs text-muted">{t(story.meta)}</p>
                      </div>
                    </div>
                    <span className="rounded-full bg-sage-soft px-3 py-1 text-xs font-medium text-leaf">
                      {t(story.roleKey)}
                    </span>
                  </figcaption>
                </div>
              </figure>
            ))}
          </div>
        </div>

        {/* Pill indicators; slides only change when the visitor asks */}
        <div className="relative mt-6 flex items-center justify-center gap-2">
          {/* One button for every item in `STORIES`. */}
          {STORIES.map((story, i) => {
            const active = i === index;


            // What is shown on the screen.
            return (
              <button
                key={story.id}
                type="button"
                onClick={() => go(i)}
                aria-label={`${i + 1} / ${total}`}
                aria-current={active ? 'true' : undefined}
                className={cx(
                  'relative h-2 overflow-hidden rounded-full transition-all duration-300',
                  active ? 'w-10 bg-forest/20' : 'w-2 bg-forest/25 hover:bg-forest/45',
                )}
              >
                {active && <span className="block h-full w-full rounded-full bg-forest" />}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}






// ============================================================================
// TEXTS AND ICONS FOR "HOW IT WORKS"
// ============================================================================
const ROLE_STEPS = {
  student: [
    ['search', 'good', 'landing.how1', 'landing.how1Body'],
    ['clipboard', 'info', 'landing.how2', 'landing.how2Body'],
    ['chart', 'warn', 'landing.how3', 'landing.how3Body'],
    ['handHeart', 'dark', 'landing.how4', 'landing.how4Body'],
  ],
  donor: [
    ['map', 'good', 'landing.howDonor1', 'landing.howDonor1Body'],
    ['wallet', 'warn', 'landing.howDonor2', 'landing.howDonor2Body'],
    ['fileCheck', 'info', 'landing.howDonor3', 'landing.howDonor3Body'],
    ['eyeOff', 'dark', 'landing.howDonor4', 'landing.howDonor4Body'],
  ],
  provider: [
    ['layers', 'good', 'landing.howProvider1', 'landing.howProvider1Body'],
    ['sliders', 'warn', 'landing.howProvider2', 'landing.howProvider2Body'],
    ['video', 'info', 'landing.howProvider3', 'landing.howProvider3Body'],
    ['link', 'dark', 'landing.howProvider4', 'landing.howProvider4Body'],
  ],
};




const STEP_COLOURS = ['bg-[#D5E7C9]', 'bg-[#FBDF97]', 'bg-[#F6CDBF]', 'bg-[#CBDCF3]'];
const TRUST_ICONS = ['link', 'scan', 'users', 'eyeOff'];




const STRIP_ITEMS = [
  ['map', 'landing.stripDistricts'],
  ['scan', 'landing.stripOcr'],
  ['link', 'landing.stripLedger'],
  ['shield', 'landing.stripGateways'],
];






// ============================================================================
// LIGHT THAT FOLLOWS THE MOUSE (ONLY DECORATION)
// ============================================================================
/**
 * Landing-page-only "Alokdaar Lantern" spotlight overlay.
 * Dims the page gently into dusk while turning the user's cursor into a warm
 * lantern pool that illuminates whatever section they point at (0 React
 * re-renders per mousemove — updates CSS variables via rAF). Automatically
 * unmounts when navigating away from the landing page.
 */
function LanternOverlay() {
  const { t } = useTranslation();
  // UX-11: off by default so text stays at WCAG AA contrast; preference persists in localStorage.
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem('alokdaar:lantern') === 'on'; } catch { return false; }
  });
  const rootRef = useRef(null);


  const toggleLantern = () => {
    setEnabled((v) => {
      const next = !v;
      try { localStorage.setItem('alokdaar:lantern', next ? 'on' : 'off'); } catch { /* ignore */ }
      return next;
    });
  };


  // Runs when the page opens and when enabled changes. The returned function cleans up.
  useEffect(() => {
    if (!enabled) return undefined;
    const node = rootRef.current;
    if (!node) return undefined;
    let raf = 0;

    // Start position of the light: the middle of the window.
    let nextX = window.innerWidth * 0.5;
    let nextY = window.innerHeight * 0.38;


    // Hands the position to the CSS (--lx, --ly in index.css).
    const flush = () => {
      raf = 0;
      node.style.setProperty('--lx', `${nextX}px`);
      node.style.setProperty('--ly', `${nextY}px`);
    };


    // The mouse moved: remember where, and redraw at most once per frame.
    const onMove = (e) => {
      nextX = e.clientX;
      nextY = e.clientY;
      if (!raf) raf = requestAnimationFrame(flush);
    };


    flush();
    window.addEventListener('pointermove', onMove, { passive: true });

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
    };
  }, [enabled]);


  // What is shown on the screen.
  return (
    <div ref={rootRef} className="no-print">
      {enabled && (
        <>
          <div className="lantern-veil" aria-hidden />
          <div className="lantern-glow" aria-hidden />
        </>
      )}

      {/* Subtle corner toggle so visitors can switch full room-light on/off anytime */}
      <button
        type="button"
        onClick={toggleLantern}
        aria-pressed={enabled}
        className="fixed bottom-5 right-5 z-40 hidden items-center gap-2 rounded-full border border-amber/40 bg-forest/95 px-3.5 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur transition-all hover:border-amber hover:bg-forest md:inline-flex"
      >
        <Icon name="flame" className={cx('h-3.5 w-3.5', enabled ? 'text-amber' : 'text-white/50')} />
        <span>{enabled ? t('landing.lanternOn') : t('landing.lanternOff')}</span>
      </button>
    </div>
  );
}






// ============================================================================
// THE LANDING PAGE
// CODE SEGMENT 193 - a new block on the landing page: write a component above and put it between two sections below.
// ============================================================================
export default function Landing({ extraSections = [] }) {
  const { t } = useTranslation();
  const [howRole, setHowRole] = useState('student');

  // Load the data from the server: GET /api/campaigns
  const campaigns = useApi('/campaigns', { limit: 2 }, { cache: true });
  const trust = [1, 2, 3, 4];
  const activeSteps = ROLE_STEPS[howRole];
  const magFind = useMagnetic();
  const magDonate = useMagnetic();



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      <LanternOverlay />

      {/* Hero — calm cream page, whole classroom photo beside the text */}
      <section className="hero-wash relative overflow-hidden text-forest">
        <KanthaLotus className="-right-32 bottom-[-9rem] h-[38rem] w-[38rem] text-leaf/25 lg:-top-28 lg:bottom-auto lg:left-[calc(50%-3rem)] lg:right-auto lg:h-[50rem] lg:w-[50rem]" />

        {/* Block "Every deserving student,". */}
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-12 pt-12 md:px-8 lg:grid-cols-2 lg:gap-14 lg:pb-14 lg:pt-14">
          <div>
            {/* Title "Every deserving student,". */}
            <h1 className="text-[2.125rem] font-extrabold leading-[1.15] tracking-tight sm:text-[2.75rem] lg:text-[2.25rem] xl:text-[2.75rem]">
              {t('landing.headline1')}

              {/* The part that shows "lit up by your support.". */}
              <span className="relative mt-1 block w-fit text-leaf">
                {t('landing.headline2')}

                {/* Hand-drawn underline */}
                <svg
                  className="pointer-events-none absolute -bottom-3 left-0 h-2.5 w-full text-amber"
                  viewBox="0 0 220 14"
                  fill="none"
                  preserveAspectRatio="none"
                  aria-hidden
                >
                  <path
                    d="M3 10.5C58 3.5 148 2.5 217 8.5"
                    pathLength="1"
                    stroke="currentColor"
                    strokeWidth="4"
                    strokeLinecap="round"
                    className="draw-stroke"
                  />
                </svg>
              </span>
            </h1>
            <p className="mt-7 max-w-lg text-base leading-relaxed text-muted sm:text-[17px]">
              {t('landing.sub')}
            </p>

            {/* Buttons: "Find a scholarship", "Donate now". */}
            <div className="mt-7 flex flex-wrap gap-3">
              <span ref={magFind.outerRef} className="inline-flex">
                <span ref={magFind.innerRef} className="inline-flex will-change-transform">
                  <Button size="lg" variant="outline" to="/student/scholarships">
                    {t('landing.findScholarship')}
                  </Button>
                </span>
              </span>

              {/* Button "Donate now". */}
              <span ref={magDonate.outerRef} className="inline-flex">
                <span ref={magDonate.innerRef} className="inline-flex will-change-transform">
                  <Button size="lg" variant="amber" to="/donate">{t('landing.donateNow')}</Button>
                </span>
              </span>
            </div>
            <HeroStats />
          </div>
          <HeroPhotos />
        </div>
      </section>

      {/* Slim trust & partner cue strip */}
      <div className="border-y border-line bg-[#EFEADF]">
        {/* One block for every item in `STRIP_ITEMS`. */}
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-2.5 px-4 py-4 text-xs font-medium text-forest/80 md:justify-between md:px-8">
          {STRIP_ITEMS.map(([icon, key]) => (
            <span key={key} className="inline-flex items-center gap-2">
              <Icon name={icon} className="h-4 w-4 text-leaf" />
              {t(key)}
            </span>
          ))}
        </div>
      </div>

      {/* Textured body wrapper (landing page only) */}
      <div className="landing-surface">
        <Reveal><PhotoWall /></Reveal>

        {/* How Alokdaar works — role-switched 4-step journey with flowing dashed SVG path */}
        <Reveal>
        {/* Block "How Alokdaar works". */}
        <section className="mx-auto max-w-6xl px-4 pt-16 md:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-3xl font-semibold text-forest sm:text-4xl">{t('landing.howTitle')}</h2>

            {/* Tabs: the chosen one is kept in `howRole`. */}
            <SegmentedControl
              mode="tabs"
              value={howRole}
              onChange={setHowRole}
              ariaLabel={t('landing.howTitle')}
              options={[
                { value: 'student', label: t('landing.roleTabStudent') },
                { value: 'donor', label: t('landing.roleTabDonor') },
                { value: 'provider', label: t('landing.roleTabProvider') },
              ]}
            />
          </div>



          {/* CODE SEGMENT 194 - (list) One list item for every item in `activeSteps`. */}
          {/* Also copy from this page: howRole, activeSteps. */}
          <ol key={howRole} className="relative mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">

            {/* Flowing animated dashed SVG journey line behind step icons on desktop */}
            <svg
              aria-hidden
              className="pointer-events-none absolute left-14 right-14 top-10 hidden h-2 w-[calc(100%-7rem)] text-sage-deep/75 lg:block"
              viewBox="0 0 1000 8"
              preserveAspectRatio="none"
            >
              <line
                x1="0"
                y1="4"
                x2="1000"
                y2="4"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray="6 8"
                className="dash-flow"
              />
            </svg>

            {activeSteps.map(([icon, tone, titleKey, bodyKey], i) => (
              <li
                key={titleKey}
                style={{ animationDelay: `${i * 65}ms` }}
                className={cx('panel-in group relative rounded-2xl p-5 transition-transform duration-300 hover:-translate-y-1.5', STEP_COLOURS[i])}
              >
                <div className="flex items-center justify-between">
                  <IconBadge name={icon} tone={tone} size="lg" className="step-icon relative z-10" />
                  <span className="font-display text-3xl font-extrabold tabular-nums text-forest/75">
                    {localDigits(i + 1)}
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-bold leading-snug text-forest">{t(titleKey)}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-forest/80">{t(bodyKey)}</p>
              </li>
            ))}
          </ol>
          {/* END OF COPY (list) */}
        </section>
      </Reveal>

      {/* Active Campaigns + Interactive General Fund */}
      <Reveal>
        {/* Block "Now we need your help". */}
        <section className="mx-auto max-w-6xl px-4 py-16 md:px-8">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-3xl font-semibold text-forest sm:text-4xl">{t('landing.needHelp')}</h2>
              <p className="mt-1.5 text-sm text-muted">{t('landing.needHelpSub')}</p>
            </div>
            <Button variant="outline" size="sm" to="/donate">{t('landing.seeAll')}</Button>
          </div>
          <CampaignStrip campaignsData={campaigns.data} loading={campaigns.loading} />
        </section>
      </Reveal>

      {/* Injected feature sections (Interactive Regional Impact Map) */}
      <Reveal>
        {extraSections.map((Section, i) => <Section key={i} />)}
      </Reveal>

        {/* Scholars' voice auto-advancing horizontal slider */}
        <Reveal>
          <ScholarsVoiceSlider />
        </Reveal>
      </div>

      {/* Atmospheric dark Trust & transparency + tabbed live ledger / award verifier */}
      <section className="relative overflow-hidden bg-forest text-white">
        {/* Block "Trust & transparency". */}
        <div className="relative mx-auto grid max-w-6xl items-start gap-12 px-4 py-16 md:px-8 lg:grid-cols-[1.05fr_1fr] lg:py-20">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber">
              {t('landing.trustEyebrow')}
            </p>

            {/* Title "Trust & transparency". */}
            <h2 className="mt-2 text-3xl font-semibold text-white sm:text-4xl">
              {t('landing.trustTitle')}
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-white/70">
              {t('landing.trustSub')}
            </p>

            {/* One block for every item in `trust`. */}
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {trust.map((n) => (
                <div
                  key={n}
                  className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 transition-colors hover:border-amber/30 hover:bg-white/[0.07]"
                >
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber/15 text-amber" aria-hidden>
                    <Icon name={TRUST_ICONS[n - 1]} className="h-4 w-4" />
                  </span>
                  <h3 className="mt-3 text-sm font-semibold text-white">{t(`landing.trust${n}`)}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-white/65">{t(`landing.trust${n}Body`)}</p>
                </div>
              ))}
            </div>
          </div>

          <TrustHub />
        </div>
      </section>

      <ClosingCall />
    </>
  );
}
