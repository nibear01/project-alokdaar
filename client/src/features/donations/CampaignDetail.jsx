/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs
 * FR: FR-DN-02 (campaign detail: progress, where money goes, public ledger note, recent donations)
 * FIGMA: R2-2 Campaign detail
 * API: GET /api/campaigns/:id · GET /api/ledger/public
 * PURPOSE: Why the campaign exists, a transparent money breakdown, the
 *          hash-chained ledger trust note with the latest block hash, anonymised
 *          recent donations, and a sticky donate card.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * id               the campaign's id, from the page address
 * user             who is logged in (empty for a guest). user.role = donor, student, provider or admin
 * data             the server's answer for this campaign
 * c                the campaign itself: c.title, c.status, c.provider_id ...
 * amount           the amount chosen in the donate box
 * ledger, entries  the public payment records, and the list of them
 * latest           the newest ledger entry
 * ledgerOpen       true = the ledger part is opened
 * closed           true = the campaign is not open any more
 * own              true = the logged-in provider owns this campaign (cannot donate to it)
 */

import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { Button, Card, Photo, Pill, ProgressBar, cx } from '../../common/components/ui.jsx';
import { ErrorState, Skeleton, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import { displayName, formatDate, formatDateTime, formatNumber, formatTaka, initials } from '../../common/lib/format.js';
import { AmountChips, FundingRing } from './donationUi.jsx';










// ============================================================================
// HELPER: "5 MINUTES AGO"
// ============================================================================
function timeAgo(date, t) {
  const mins = Math.max(1, Math.round((Date.now() - new Date(date).getTime()) / 60000));
  if (mins < 60) return t('donations:donate.minsAgo', { count: mins, n: formatNumber(mins) });
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return t('donations:donate.hoursAgo', { count: hrs, n: formatNumber(hrs) });
  return formatDate(date);
}










// ============================================================================
// THE PAGE
// ============================================================================
export default function CampaignDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();



  // Remembered while the page is open (changing one redraws it): amount, ledgerOpen.
  const [amount, setAmount] = useState(1000);
  const [ledgerOpen, setLedgerOpen] = useState(false);



  // Load the data from the server: GET /api/campaigns/{id}
  const { data, error, loading, reload } = useApi(`/campaigns/${id}`);



  // Load the data from the server: GET /api/ledger/public
  const ledger = useApi('/ledger/public', { program_id: id, limit: 8 });



  if (error) return <div className="mx-auto max-w-3xl px-4 py-14"><ErrorState error={error} onRetry={reload} /></div>;
  if (loading || !data) return <div className="mx-auto max-w-6xl space-y-4 px-4 py-10"><Skeleton className="h-48" /><Skeleton className="h-96" /></div>;



  const c = data.campaign;
  const entries = ledger.data?.items || ledger.data?.entries || [];
  const latest = entries[0];



  const share = async () => {
    try { await navigator.clipboard.writeText(window.location.href); toast(t('actions.copied')); } catch { toast(window.location.href); }
  };



  const closed = c.status !== 'open';



  // A provider cannot donate to their own programme. The server checks this too.
  const own = user?.role === 'provider' && Number(c.provider_id) === Number(user.id);



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Photo (its own component). */}
      <Photo className="h-56 md:h-64">
        <div className="mx-auto flex h-full max-w-6xl flex-col justify-end px-4 pb-8 md:px-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/80">{displayName(c.provider_name)}{c.location_district ? ` · ${c.location_district}` : ''}</p>
          <h1 className="mt-1 text-3xl font-bold text-white md:text-5xl">{c.title}</h1>
        </div>
      </Photo>



      {/* The part that shows "Why this campaign exists". */}
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 md:px-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {/* Card "Why this campaign exists". */}
          <Card className="p-6">
            <h2 className="text-2xl font-semibold">{t('donations:donate.why')}</h2>
            <p className="mt-3 whitespace-pre-line leading-relaxed text-forest/80">{c.description}</p>



            {/* The part that shows "seats open". */}
            <dl className="mt-5 grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
              <div className="rounded-xl bg-cream px-4 py-3">
                <dt className="text-xs font-medium text-muted">{t('donations:donate.seatsOpen')}</dt>
                <dd className="mt-0.5 font-display text-xl font-semibold text-forest tabular-nums">{formatNumber(c.seats_available ?? c.seats)}</dd>
              </div>



              {/* The part that shows "per student". */}
              <div className="rounded-xl bg-cream px-4 py-3">
                <dt className="text-xs font-medium text-muted">{t('donations:donate.perStudentLabel')}</dt>
                <dd className="mt-0.5 font-display text-xl font-semibold text-forest tabular-nums">{formatTaka(c.amount_per_student)}</dd>
              </div>
              <div className="rounded-xl bg-cream px-4 py-3">
                <dt className="text-xs font-medium text-muted">{t('donations:donate.districtLabel')}</dt>
                <dd className="mt-0.5 font-display text-lg font-semibold text-forest">{c.location_district || t('donations:donate.nationwide')}</dd>
              </div>
            </dl>
          </Card>



          {/* Card "Where the money goes". */}
          <Card className="p-6">
            <h2 className="text-2xl font-semibold">{t('donations:donate.whereMoney')}</h2>



            {/* The part that shows "Student awards (… students × …)". */}
            <dl className="mt-4 divide-y divide-line text-sm">
              <div className="flex justify-between py-3">
                <dt>{t('donations:donate.stipends', { seats: formatNumber(c.seats), amount: formatTaka(c.amount_per_student) })}</dt>
                <dd className="font-semibold">{formatTaka(c.total_fund)}</dd>
              </div>
              <div className="flex justify-between py-3"><dt>{t('donations:donate.gatewayFees')}</dt><dd>{t('donations:donate.absorbed')}</dd></div>
              <div className="flex justify-between py-3"><dt>{t('donations:donate.adminCost')}</dt><dd>{t('donations:donate.volunteer')}</dd></div>
            </dl>
          </Card>



          {/* Card "Every disbursement is on the ledger". */}
          <Card className="border-leaf/20 bg-sage-soft p-6">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-leaf">{t('donations:donate.transparency')}</span>
              <h2 className="font-semibold">{t('donations:donate.ledgerTitle')}</h2>
            </div>
            <p className="mt-3 text-sm text-forest/80">{t('donations:donate.ledgerBody')}</p>



            {/* The part that shows "Open public ledger". */}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {latest && <span className="font-mono text-xs text-muted">{t('donations:donate.block', { n: formatNumber(ledger.data?.total ?? entries.length) })} · {latest.hash_prefix}…</span>}
              <Button size="sm" variant="outline" onClick={() => setLedgerOpen(true)}>{t('donations:donate.openLedger')}</Button>
            </div>
          </Card>



          {/* Card "Recent donations". */}
          <Card className="p-6">
            <h2 className="text-2xl font-semibold">{t('donations:donate.recent')}</h2>
            {data.recent_donations.length === 0 && <p className="mt-3 text-sm text-muted">{t('donations:donate.noDonations')}</p>}



            {/* CODE SEGMENT 112 - (list) One list item for every item in `data.recent_donations`. */}
            {/* Also copy from this page: data. */}
            <ul className="mt-3 divide-y divide-line">
              {data.recent_donations.map((d, i) => (
                <li key={i} className="flex items-center gap-3 py-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sage text-xs font-semibold">{d.donor_label ? initials(d.donor_label) : ''}</span>
                  <div className="flex-1 text-sm">
                    <p className="font-medium">{d.donor_label || t('donations:donate.anonymous')}</p>
                    <p className="text-xs text-muted">{timeAgo(d.confirmed_at, t)}{(d.recurring || d.renewal_of) ? ` · ${t('donations:donate.monthly')}` : ''}</p>
                  </div>
                  <span className="font-semibold">{formatTaka(d.amount)}</span>
                </li>
              ))}
            </ul>
            {/* END OF COPY (list) */}
          </Card>
        </div>



        {/* Buttons: "Campaign closed" / "Donate to this campaign", "Share". */}
        <div className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <Card className="p-6 text-center">
            <FundingRing pct={c.progress.pct} size={96} className="mx-auto" />
            <p className="mt-4 font-display text-3xl font-semibold">{formatTaka(c.progress.raised)}</p>
            <p className="text-xs text-muted">{t('donations:donate.raisedOf', { goal: formatTaka(c.progress.goal) })}</p>
            <ProgressBar value={c.progress.pct} className="mt-4" />



            {/* The part that shows "seats open". */}
            <div className="mt-4 grid grid-cols-2 text-left">
              <div><p className="font-display text-xl font-semibold">{formatNumber(c.seats_available ?? c.seats)}</p><p className="text-xs text-muted">{t('donations:donate.seatsOpen')}</p></div>
              <div><p className="font-display text-xl font-semibold">{c.progress.days_left != null ? formatNumber(c.progress.days_left) : '—'}</p><p className="text-xs text-muted">{t('donations:donate.daysLeft')}</p></div>
            </div>
            <div className="mt-5 flex justify-center"><AmountChips value={amount} onChange={setAmount} amounts={[1000, 5000, 10000]} /></div>



            {/* Button "Campaign closed" / "Donate to this campaign": runs navigate(). */}
            <Button variant="amber" className="mt-4 w-full" disabled={closed || own} onClick={() => navigate(`/donate/${c.id}/checkout?amount=${amount}`)}>
              {closed ? t('donations:donate.closed') : t('donations:donate.donateToThis')}
            </Button>
            {own && <p className="mt-2 text-xs text-muted">{t('donations:checkout.ownProgramme')}</p>}
            <Button variant="outline" className="mt-2 w-full" onClick={share}>{t('donations:share')}</Button>
          </Card>



          {/* Card that shows "Provider". */}
          <Card className="p-5">
            <p className="label-caps">{t('donations:donate.provider')}</p>
            <div className="mt-3 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-sage text-xs font-semibold">{initials(c.provider_name)}</span>
              <div><p className="font-semibold">{displayName(c.provider_name)}</p><p className="text-xs text-muted">{t('donations:donate.providerRole')}</p></div>
            </div>
            <p className="mt-3 text-xs text-muted">{t('donations:closes', { date: formatDate(c.deadline) })}</p>
          </Card>
        </div>
      </div>



      {/* CODE SEGMENT 113 - (pop-up) Pop-up window: "Public ledger". Open when `ledgerOpen` is true. */}
      {/* Also copy from this page: ledgerOpen, setLedgerOpen, entries. */}
      <Dialog open={ledgerOpen} onClose={() => setLedgerOpen(false)} title={t('donations:donate.publicLedger')} size="lg">
        <p className="text-muted">{t('donations:donate.publicLedgerBody')}</p>
        {entries.length === 0 && <p className="mt-4 text-muted">{t('donations:donate.ledgerEmpty')}</p>}



        {/* One list item for every item in `entries`. */}
        <ul className="mt-4 divide-y divide-line">
          {entries.map((e, i) => {
            const tone = { disbursement: 'good', edit: 'warn', void: 'bad' }[e.entry_type] || 'neutral';
            const isVoid = e.entry_type === 'void';



            // What is shown on the screen.
            return (
              <li key={e.id ?? i} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                <span className="flex items-center gap-2">
                  <Pill tone={tone}>{t(`donations:donate.entryType.${e.entry_type}`, { defaultValue: e.entry_type || 'disbursement' })}</Pill>
                  <span>{e.program_title || e.program} · {e.district || '—'}</span>
                </span>
                <span className="text-muted">{e.month || formatDateTime(e.created_at)}</span>
                <span className={cx('font-semibold', isVoid && 'text-danger line-through')}>{formatTaka(e.amount)}</span>
                <span className="font-mono text-muted">{e.hash_prefix}</span>
              </li>
            );
          })}
        </ul>
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </>
  );
}
