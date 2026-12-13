/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Public landing page (Figma C1 / DESIGN §2.1): green hero with live
 *          headline numbers, "Now we need your help" campaign strip + general
 *          fund, Trust & transparency band.
 *          `extraSections` lets features add their own blocks without
 *          editing this file — e.g. the impact feature's FR-IM-06 section is injected
 *          from app/router.jsx.
 */
import { useTranslation } from 'react-i18next';
import { useApi } from '../api/useApi.js';
import { Button, Card, IconBadge, Photo, ProgressBar } from '../components/ui.jsx';
import heroPhoto from '../../assets/student-hero.webp';
import Icon from '../components/Icon.jsx';
import { Skeleton } from '../components/Feedback.jsx';
import { displayName, formatDate, formatNumber, formatTaka, formatTakaShort } from '../lib/format.js';

function HeroStats() {
  const { t } = useTranslation();
  const { data, loading } = useApi('/impact/public', undefined, { cache: true });
  const s = data?.summary;
  const stats = [
    [s && formatNumber(s.students_supported), t('landing.studentsSupported')],
    [s && formatTakaShort(s.funds_committed), t('landing.disbursed')],
    [s && formatNumber(s.districts_reached), t('landing.districts')],
  ];
  return (
    <dl className="mt-10 flex flex-wrap gap-x-10 gap-y-4">
      {stats.map(([value, label]) => (
        <div key={label}>
          <dt className="sr-only">{label}</dt>
          <dd className="font-display text-2xl font-semibold">{loading ? <Skeleton className="h-7 w-20 bg-white/40" /> : value}</dd>
          <dd className="text-xs text-forest/70">{label}</dd>
        </div>
      ))}
    </dl>
  );
}

function CampaignStrip() {
  const { t } = useTranslation();
  const { data, loading } = useApi('/campaigns', { closing_soon: true, limit: 2 }, { cache: true });
  const items = data?.items || [];

  return (
    <div className="grid gap-5 md:grid-cols-3">
      {loading && [0, 1].map((i) => <Skeleton key={i} className="h-80" />)}
      {!loading && items.length === 0 && (
        <Card className="p-6 text-sm text-muted md:col-span-2">{t('landing.noCampaigns')}</Card>
      )}
      {items.map((c, i) => (
        <Card key={c.id} className="flex flex-col overflow-hidden">
          <Photo className="h-36">
            <span className="absolute left-3 top-3 rounded-lg bg-leaf px-2 py-1 text-center text-[10px] font-semibold leading-tight text-white">
              {formatDate(c.deadline, { day: 'numeric', month: 'short' })}
            </span>
          </Photo>
          <div className="flex flex-1 flex-col p-5">
            <p className="eyebrow">{c.location_district} · {displayName(c.provider_name)}</p>
            <h3 className="mt-1 font-semibold">{c.title}</h3>
            <ProgressBar value={c.progress.pct} className="mt-4" />
            <div className="mt-2 flex justify-between text-xs">
              <span><strong>{formatTaka(c.progress.raised)}</strong> {t('landing.raised')}</span>
              <span className="text-muted">{t('landing.of', { goal: formatTaka(c.progress.goal) })}</span>
            </div>
            <Button variant={i === 0 ? 'amber' : 'outline'} className="mt-5 w-full" to={`/donate/${c.id}`}>{t('landing.donate')}</Button>
          </div>
        </Card>
      ))}
      <Card className="flex flex-col border-forest bg-forest p-6 text-white">
        <h3 className="text-2xl font-semibold">{t('landing.generalFund')}</h3>
        <p className="mt-3 text-sm text-white/75">{t('landing.generalFundBody')}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          {[500, 1000, 5000].map((a, i) => (
            <Button key={a} size="sm" variant={i === 2 ? 'amber' : 'ghost'} className={i === 2 ? '' : 'bg-white/10 text-white hover:bg-white/20'} to={`/donate/general/checkout?amount=${a}`}>
              {formatTaka(a)}
            </Button>
          ))}
        </div>
        <Button variant="amber" className="mt-auto w-full" to="/donate/general/checkout">{t('landing.giveGeneral')}</Button>
      </Card>
    </div>
  );
}

/**
 * Hand-drawn pointer from the headline side to the student photo: rises, loops
 * once and points at the photo. Draws itself on load, then the dashes keep
 * flowing toward the photo. Wide screens only (see .hero-arrow in index.css).
 */
const ARROW_PATH = 'M 12,150 C 4,100 16,52 50,48 C 84,44 90,100 66,106 C 44,111 44,70 78,56 C 112,42 160,40 204,50';
function HeroArrow() {
  return (
    <svg className="hero-arrow" width="160" height="116" viewBox="0 0 220 160" fill="none" aria-hidden>
      <defs>
        <mask id="hero-arrow-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="220" height="160">
          <path className="hero-arrow-reveal" d={ARROW_PATH} pathLength="1" stroke="white" strokeWidth="14" strokeLinecap="round" />
        </mask>
      </defs>
      <g mask="url(#hero-arrow-mask)">
        <path className="hero-arrow-dash" d={ARROW_PATH} stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeDasharray="7 9" />
      </g>
      <path className="hero-arrow-head" d="M 189,36 L 205,50 L 190,64" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** [icon, tone] for the four "How it works" steps (landing.how1..4). */
const HOW_STEPS = [['search', 'good'], ['clipboard', 'info'], ['chart', 'warn'], ['handHeart', 'dark']];
const TRUST_ICONS = ['link', 'scan', 'users', 'eyeOff'];

export default function Landing({ extraSections = [] }) {
  const { t } = useTranslation();
  const trust = [1, 2, 3, 4];

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-sage">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 pb-24 pt-14 md:grid-cols-[1.3fr_1fr] md:px-8">
          <div>
            <span className="inline-block rounded-full bg-white/70 px-3 py-1 text-xs">{t('landing.badge')}</span>
            <h1 className="mt-6 text-4xl font-bold leading-[1.05] md:text-6xl">
              {t('landing.headline1')}<br />
              <span className="relative">{t('landing.headline2')}<span className="absolute -bottom-1 left-0 h-1.5 w-24 rounded bg-amber" aria-hidden /></span>
            </h1>
            <p className="mt-6 max-w-lg text-forest/80">{t('landing.sub')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" to="/student/scholarships">{t('landing.findScholarship')}</Button>
              <Button size="lg" variant="amber" to="/donate">{t('landing.donateNow')}</Button>
            </div>
            <HeroStats />
          </div>
          <div className="relative flex min-h-[260px] items-center justify-center md:min-h-[360px]">
            <HeroArrow />
            {/* glow + student photo (black-and-white, colour on hover) */}
            <div className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber/30 blur-3xl" aria-hidden />
            <div className="hero-photo relative aspect-square w-full max-w-[300px] md:max-w-[380px]">
              <img src={heroPhoto} alt={t('landing.heroPhotoAlt')} width="720" height="720" loading="eager" />
            </div>
            {/* floating trust chips */}
            <div aria-hidden className="absolute right-0 top-6 z-10 hidden md:flex animate-[float_6s_ease-in-out_infinite] items-center gap-2 rounded-full bg-white px-3 py-2 shadow-lg">
              <IconBadge name="scan" size="sm" tone="good" />
              <span className="pr-1 text-xs font-semibold">{t('landing.chipOcr')}</span>
            </div>
            <div aria-hidden className="absolute left-0 top-24 z-10 hidden md:flex animate-[float_7s_ease-in-out_infinite_1s] items-center gap-2 rounded-full bg-white px-3 py-2 shadow-lg">
              <IconBadge name="link" size="sm" tone="dark" />
              <span className="pr-1 text-xs font-semibold">{t('landing.chipLedger')}</span>
            </div>
            <div aria-hidden className="absolute bottom-8 right-2 z-10 hidden md:flex animate-[float_6.5s_ease-in-out_infinite_0.5s] items-center gap-3 rounded-full bg-white px-4 py-2 shadow-lg">
              <IconBadge name="flame" size="sm" tone="warn" />
              <span className="text-xs leading-tight"><strong className="block text-sm">{t('landing.funded', { pct: 65 })}</strong>Rural Girls' STEM</span>
            </div>
          </div>
        </div>
        <svg className="absolute bottom-0 left-0 h-8 w-full text-cream" viewBox="0 0 1200 32" preserveAspectRatio="none" aria-hidden>
          <path fill="currentColor" d="M0 32V14l60 8 70-14 80 12 60-10 90 14 70-12 80 10 60-14 90 12 70-8 80 14 60-12 90 10 70-12 80 12 60-8 50 6v20Z" />
        </svg>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-6xl px-4 pt-14 md:px-8">
        <h2 className="text-3xl font-semibold">{t('landing.howTitle')}</h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {HOW_STEPS.map(([icon, tone], i) => (
            <li key={icon} className="card group relative p-5 transition-all hover:-translate-y-1 hover:shadow-md">
              <span className="absolute right-4 top-4 font-display text-3xl font-bold text-line transition-colors group-hover:text-sage">{i + 1}</span>
              <IconBadge name={icon} tone={tone} size="lg" />
              <h3 className="mt-4 font-semibold">{t(`landing.how${i + 1}`)}</h3>
              <p className="mt-1 text-sm text-muted">{t(`landing.how${i + 1}Body`)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Campaigns */}
      <section className="mx-auto max-w-6xl px-4 py-16 md:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-3xl font-semibold">{t('landing.needHelp')}</h2>
            <p className="mt-1 text-sm text-muted">{t('landing.needHelpSub')}</p>
          </div>
          <Button variant="outline" size="sm" to="/donate">{t('landing.seeAll')}</Button>
        </div>
        <CampaignStrip />
      </section>

      {extraSections.map((Section, i) => <Section key={i} />)}

      {/* Trust */}
      <section className="bg-forest text-white">
        <div className="mx-auto max-w-6xl px-4 py-16 md:px-8">
          <h2 className="text-3xl font-semibold">{t('landing.trustTitle')}</h2>
          <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {trust.map((n) => (
              <div key={n}>
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-amber text-forest" aria-hidden>
                  <Icon name={TRUST_ICONS[n - 1]} className="h-5 w-5" />
                </span>
                <h3 className="mt-4 font-semibold">{t(`landing.trust${n}`)}</h3>
                <p className="mt-1 text-sm text-white/70">{t(`landing.trust${n}Body`)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
