/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs
 * FR: FR-DN-01 (campaigns page: monthly summary, cards with progress, featured, general fund)
 * FIGMA: R2-1 Donate — campaigns page (desktop + mobile)
 * API: GET /api/campaigns · GET /api/impact/public
 * PURPOSE: Public donation landing — hero with "This month on Alokdaar",
 *          filterable campaign cards, a featured campaign and the general fund.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * items           the campaigns shown on the page
 * page            which page of the list
 * closingSoon     true = the "closing soon" filter is on
 * featured        the one big campaign: highest progress that is still under 100%
 * featuredAmount  the amount chosen on the big campaign
 * generalAmount   the amount chosen for the general fund
 * impact          the public impact numbers
 */

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, Chip, Photo, ProgressBar } from '../../common/components/ui.jsx';
import { EmptyState, ErrorState, Skeleton, SkeletonCards } from '../../common/components/Feedback.jsx';
import SkeletonHandoff from '../../common/components/SkeletonHandoff.jsx';
import { formatNumber, formatTaka, formatTakaShort } from '../../common/lib/format.js';
import { AmountChips, CampaignCard, FundingRing } from './donationUi.jsx';










// ============================================================================
// CAMPAIGN LIST
// ============================================================================
const PAGE_SIZE = 12;










// CODE SEGMENT 114 - a list with a "Load more" button: new pages are added to the ones already shown.
export default function Campaigns() {
  const { t } = useTranslation();
  const navigate = useNavigate();



  // Remembered while the page is open (changing one redraws it): closingSoon, page, items, featuredAmount,
  // generalAmount.
  const [closingSoon, setClosingSoon] = useState(false);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [featuredAmount, setFeaturedAmount] = useState(5000);
  const [generalAmount, setGeneralAmount] = useState(5000);



  // Load the data from the server: GET /api/campaigns
  const { data, error, loading, reload } = useApi('/campaigns', {
    closing_soon: closingSoon ? 'true' : undefined,
    page,
    limit: PAGE_SIZE,
  });



  // Load the data from the server: GET /api/impact/public
  const impact = useApi('/impact/public');



  // Runs when the page opens and when data changes.
  useEffect(() => {
    if (!data) return;



    setItems((prev) => {
      if ((data.page ?? 1) === 1) return data.items || [];
      const seen = new Set(prev.map((c) => c.id));
      return [...prev, ...(data.items || []).filter((c) => !seen.has(c.id))];
    });
  }, [data]);



  const setFilter = (next) => {
    if (next === closingSoon) return;
    setClosingSoon(next);
    setPage(1);
    setItems([]);
  };



  // Featured = the campaign closest to its goal that still needs money.
  const featured = [...items].filter((c) => c.progress.pct < 100).sort((a, b) => b.progress.pct - a.progress.pct)[0];
  const top = items[0];



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Block "Give a student". */}
      <section className="bg-sage">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 md:grid-cols-[1.2fr_1fr] md:px-8">
          <div>
            <h1 className="text-4xl font-bold leading-tight md:text-5xl">
              {t('donations:donate.heroA')}<br />
              <span className="relative">{t('donations:donate.heroB')}<span className="absolute -bottom-1 left-0 h-1.5 w-full rounded bg-amber/80" aria-hidden /></span>
            </h1>
            <p className="mt-6 max-w-md text-forest/80">{t('donations:donate.heroSub')}</p>



            {/* Buttons: "Donate …", "How it works". */}
            <div className="mt-8 flex flex-wrap gap-3">
              <Button variant="amber" size="lg" to={top ? `/donate/${top.id}/checkout?amount=1000` : '/donate/general/checkout?amount=1000'}>
                {t('donations:donate.donateAmount', { amount: formatTaka(1000) })}
              </Button>
              <Button variant="outline" size="lg" href="#how-it-works">{t('donations:donate.howItWorks')}</Button>
            </div>
          </div>



          {/* Card that shows "Raised so far on Alokdaar". */}
          <Card className="p-6">
            <p className="font-semibold">{t('donations:donate.raisedSoFar')}</p>



            {/* One of these is shown: still loading → the real content. */}
            {impact.loading ? <Skeleton className="mt-4 h-16" /> : (
              <>
                <div className="mt-4 grid grid-cols-2 gap-4">
                  <div><p className="font-display text-3xl font-semibold">{formatTakaShort(impact.data?.summary?.funds_raised)}</p><p className="text-xs text-muted">{t('donations:donate.raised')}</p></div>
                  <div><p className="font-display text-3xl font-semibold">{formatNumber(impact.data?.summary?.students_supported)}</p><p className="text-xs text-muted">{t('donations:donate.studentsSupported')}</p></div>
                </div>
                <p className="mt-2 text-xs text-muted">{t('donations:donate.updatedToday')}</p>
              </>
            )}



            {top && (
              <div className="mt-5 flex items-center gap-4 border-t border-line pt-4">
                <FundingRing pct={top.progress.pct} />
                <div className="min-w-0 flex-1 text-xs">
                  <p className="truncate font-semibold">{top.title}</p>
                  <ProgressBar value={top.progress.pct} className="my-1.5" />
                  <p className="text-muted">{formatTaka(top.progress.raised)} / {formatTaka(top.progress.goal)}</p>
                </div>
              </div>
            )}
            {top && <Button className="mt-5 w-full" to={`/donate/${top.id}`}>{t('donations:donate.fundThis')}</Button>}
          </Card>
        </div>
      </section>



      {/* Block "Now we need your help". */}
      <section className="mx-auto max-w-6xl px-4 py-14 md:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-semibold">{t('landing.needHelp')}</h2>
            <p className="mt-1 text-sm text-muted">{t('donations:donate.publishedBy')}</p>
          </div>



          {/* Filter buttons: "All", "Closing soon". */}
          <div className="flex gap-2">
            <Chip active={!closingSoon} onClick={() => setFilter(false)}>{t('donations:donate.all')}</Chip>
            <Chip active={closingSoon} onClick={() => setFilter(true)}>{t('donations:donate.closingSoon')}</Chip>
          </div>
        </div>



        {/* Loading failed: show the error and a "try again" button. */}
        {error && <ErrorState error={error} onRetry={reload} />}
        {!error && !loading && data && items.length === 0 && <EmptyState icon="heart" title={t('landing.noCampaigns')} body={t('donations:donate.emptyBody')} action={<Button variant="amber" to="/donate/general/checkout">{t('landing.giveGeneral')}</Button>} />}



        {/* Still loading: show grey placeholders. */}
        {!error && (items.length > 0 || loading) && (
          <SkeletonHandoff loading={loading && items.length === 0} skeleton={<SkeletonCards count={3} variant="campaign" />}>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((c, i) => <CampaignCard key={c.id} campaign={c} primary={i === 0} />)}
            </div>
          </SkeletonHandoff>
        )}
        {data && data.total > items.length && (
          <div className="mt-8 text-center"><Button variant="outline" loading={loading} onClick={() => setPage((p) => p + 1)}>{t('donations:donate.more')}</Button></div>
        )}



        {/* Buttons: "Donate now", "Read the story". Only on bigger screens. Only if `featured`. */}
        {featured && (
          <Card className="mt-8 grid overflow-hidden md:grid-cols-2">
            <Photo className="min-h-[220px]" />



            {/* Buttons: "Donate now", "Read the story". */}
            <div className="p-6 md:p-8">
              <span className="rounded-full bg-amber-soft px-3 py-1 text-xs font-medium text-amber-ink">{t('donations:donate.featured')}</span>
              <h3 className="mt-4 text-3xl font-semibold leading-tight">{featured.title}</h3>
              <p className="mt-3 line-clamp-3 text-sm text-muted">{featured.description}</p>



              {/* The part that shows "raised". */}
              <div className="mt-5 flex items-center gap-5">
                <FundingRing pct={featured.progress.pct} size={72} />
                <div className="flex-1">
                  <ProgressBar value={featured.progress.pct} />
                  <div className="mt-2 flex justify-between text-xs"><strong>{formatTaka(featured.progress.raised)} {t('donations:donate.raisedShort')}</strong><span className="text-muted">{t('donations:donate.goal', { goal: formatTaka(featured.progress.goal) })}</span></div>
                  <div className="mt-3"><AmountChips value={featuredAmount} onChange={setFeaturedAmount} amounts={[1000, 5000, 10000]} /></div>
                </div>
              </div>



              {/* Buttons: "Donate now", "Read the story". */}
              <div className="mt-6 flex flex-wrap gap-2">
                <Button variant="amber" onClick={() => navigate(`/donate/${featured.id}/checkout?amount=${featuredAmount}`)}>{t('donations:donate.donateNow')}</Button>
                <Button variant="outline" to={`/donate/${featured.id}`}>{t('donations:donate.readStory')}</Button>
              </div>
            </div>
          </Card>
        )}



        {/* Card "General fund". Only on bigger screens. */}
        <Card className="relative mt-8 flex flex-col gap-5 overflow-hidden border-forest bg-forest p-6 text-white md:flex-row md:items-center md:p-8">
          <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-amber/15 blur-2xl" aria-hidden />



          {/* Block "General fund". */}
          <div className="relative flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber">{t('landing.generalEyebrow')}</p>
            <h3 className="mt-1.5 text-3xl font-semibold">{t('landing.generalFund')}</h3>
            <p className="mt-2 text-sm text-white/75">{t('donations:donate.generalBody')}</p>
            {data?.general_fund && <p className="mt-2 text-xs text-sage">{t('donations:donate.generalSoFar', { amount: formatTaka(data.general_fund.raised) })}</p>}
          </div>



          {/* The part that shows "Give". */}
          <div className="relative flex flex-wrap items-center gap-2">
            <AmountChips value={generalAmount} onChange={setGeneralAmount} amounts={[500, 1000, 5000]} dark />
            <Button variant="amber" onClick={() => navigate(`/donate/general/checkout?amount=${generalAmount}`)}>{t('donations:donate.give')}</Button>
          </div>
        </Card>



        {/* The same block repeated for each item of the list below. */}
        <div id="how-it-works" className="mt-14 grid gap-6 md:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n}>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-forest text-sm font-semibold text-white">{formatNumber(n)}</span>
              <h3 className="mt-3 font-semibold">{t(`donations:donate.how${n}`)}</h3>
              <p className="mt-1 text-sm text-muted">{t(`donations:donate.how${n}Body`)}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
