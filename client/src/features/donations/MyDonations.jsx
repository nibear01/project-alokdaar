/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs
 * FR: FR-DN-06 (my donations: totals, recurring pause / resume / cancel, history)
 * FIGMA: R2-7 My donations
 * API: GET /api/donations/mine · POST /api/donations/:id/recurring/pause|resume|cancel
 * PURPOSE: Donor's giving history with receipts, and control of monthly gifts:
 *          next due date and "Pay this month" (the reminder job also emails it).
 *          Also the donor account's home page (/donor).
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * items              all my donations on this page of the history
 * confirmed          only the donations that were really paid
 * total              all the money I gave
 * confirmedCount     how many paid donations
 * programmes         how many different programmes I supported
 * recurring          the LIST of my monthly gifts (in Checkout.jsx it is only true / false)
 * isDue(d)           true = this monthly gift must be paid now
 * dueNow             the monthly gifts that must be paid now
 * monthly            the money of all active monthly gifts added together
 * d.recurring_state  active, paused or cancelled
 * busy               which button is waiting for the server
 * cancelling         the gift in the "Are you sure?" pop-up (null = closed)
 * act(d, action)     runs when the donor pauses, resumes or cancels
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, PageHeader, Pill, StatCard, StatusPill } from '../../common/components/ui.jsx';
import { EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import Icon from '../../common/components/Icon.jsx';
import { formatDate, formatNumber, formatTaka } from '../../common/lib/format.js';
import { useGivingPaths } from './donationUi.jsx';










// ============================================================================
// MY DONATIONS AND MONTHLY GIFTS
// ============================================================================
const PAGE_SIZE = 20;










// CODE SEGMENT 121 - a history page with total cards, a table and page buttons.
export default function MyDonations() {
  const { t } = useTranslation();
  const toast = useToast();
  const [page, setPage] = useState(1);



  // Load the data from the server: GET /api/donations/mine
  const { data, error, loading, reload } = useApi('/donations/mine', { page, limit: PAGE_SIZE });



  // Remembered while the page is open (changing one redraws it): busy, cancelling.
  const [busy, setBusy] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const paths = useGivingPaths();



  const items = data?.items || [];
  const confirmed = items.filter((d) => d.status === 'confirmed');
  const total = data?.summary ? Number(data.summary.total_given) : confirmed.reduce((s, d) => s + Number(d.amount), 0);
  const confirmedCount = data?.summary ? Number(data.summary.confirmed_count) : confirmed.length;
  const programmes = data?.summary ? Number(data.summary.programmes_count) : new Set(confirmed.map((d) => d.program_id ?? 'general')).size;
  const recurring = (data?.recurring || []).filter((d) => d.status === 'confirmed' && d.recurring_state !== 'cancelled');
  const isDue = (d) => d.recurring_state === 'active' && d.next_due_at && new Date(d.next_due_at) <= new Date();
  const dueNow = recurring.filter(isDue);
  const monthly = recurring.filter((d) => d.recurring_state === 'active').reduce((s, d) => s + Number(d.amount), 0);
  const pages = Math.max(1, Math.ceil((data?.total || 0) / PAGE_SIZE));



  // Pause, resume or cancel a monthly gift. All three use this one function.
  const act = async (d, action) => {
    setBusy(`${d.id}:${action}`);



    try {
      await api(`/donations/${d.id}/recurring/${action}`, { method: 'POST' });
      toast(t({ pause: 'donations:mine.pausedToast', resume: 'donations:mine.resumedToast', cancel: 'donations:mine.cancelledToast' }[action]));
      setCancelling(null);
      reload();
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      setBusy(null);
    }
  };



  // Loading failed: show the error and a "try again" button.
  if (error) return <ErrorState error={error} onRetry={reload} />;



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "My donations", with the button "My impact", "Donate now" beside it. */}
      <PageHeader title={t('nav.myDonations')} subtitle={t('donations:mine.subtitle')}
        actions={<><Button variant="outline" to={paths.impact}>{t('nav.myImpact')}</Button><Button variant="amber" to="/donate">{t('landing.donateNow')}</Button></>} />



      {/* One of these is shown: still loading → the real content. */}
      {loading ? <SkeletonRows rows={5} /> : (
        <>
          {/* CODE SEGMENT 122 - (number cards) Number cards: "Total given", "Programmes supported", "Monthly giving". */}
          {/* Also copy from this page: total, confirmedCount, programmes, monthly, recurring. */}
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label={t('donations:mine.totalGiven')} value={formatTaka(total)} hint={t('donations:mine.gifts', { count: confirmedCount, n: formatNumber(confirmedCount) })} />
            <StatCard label={t('donations:mine.programmes')} value={formatNumber(programmes)} />
            <StatCard label={t('donations:mine.monthly')} value={formatTaka(monthly)} hint={t('donations:mine.activePlans', { count: recurring.filter((d) => d.recurring_state === 'active').length, n: formatNumber(recurring.filter((d) => d.recurring_state === 'active').length) })} hintTone="good" />
          </div>
          {/* END OF COPY (number cards) */}



          {/* One block for every item in `dueNow`. Only if `dueNow.length > 0`. */}
          {dueNow.length > 0 && (
            <div className="mt-6 space-y-2">
              {/* One block for every item in `dueNow`. */}
              {dueNow.map((d) => (
                <div key={d.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber/60 bg-amber-soft p-4">
                  <Icon name="bell" className="h-5 w-5 text-amber-ink" />
                  <p className="min-w-0 flex-1 text-sm">{t('donations:mine.dueBanner', { amount: formatTaka(Number(d.amount) + Number(d.tip_amount || 0)), program: d.program_title || t('landing.generalFund') })}</p>
                  <Button size="sm" variant="amber" to={`/donate/renew/${d.id}`}>{t('donations:mine.payNow')}</Button>
                </div>
              ))}
            </div>
          )}



          {/* Card "Monthly donations". Only if `recurring.length > 0`. */}
          {recurring.length > 0 && (
            <Card className="mt-6 p-6">
              <h2 className="text-lg font-semibold">{t('donations:mine.recurring')}</h2>



              {/* CODE SEGMENT 123 - (list) One list item for every item in `recurring`. */}
              {/* Also copy from this page: recurring, isDue, busy, act, setCancelling. */}
              <ul className="mt-3 divide-y divide-line">
                {recurring.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-3 py-3">
                    {/* The part that shows "General fund". */}
                    <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                      <p className="font-medium">{d.program_title || t('landing.generalFund')}</p>
                      <p className="text-xs text-muted">{formatTaka(d.amount)} {t('donations:checkout.perMonth')} · {t('donations:mine.since', { date: formatDate(d.created_at) })}
                        {d.months_paid ? ` · ${t('donations:mine.monthsPaid', { count: Number(d.months_paid), n: formatNumber(d.months_paid) })}` : ''}
                        {d.recurring_state === 'active' && d.next_due_at ? ` · ${t('donations:mine.nextDue', { date: formatDate(d.next_due_at) })}` : ''}</p>
                    </div>
                    <Pill tone={d.recurring_state === 'active' ? 'good' : 'warn'} dot>{t(`donations:mine.state.${d.recurring_state}`)}</Pill>
                    {d.recurring_state === 'active' && isDue(d) && <Button size="sm" variant="amber" to={`/donate/renew/${d.id}`}>{t('donations:mine.payNow')}</Button>}
                    {d.recurring_state === 'active' && <Button size="sm" variant="outline" loading={busy === `${d.id}:pause`} onClick={() => act(d, 'pause')}>{t('donations:mine.pause')}</Button>}
                    {d.recurring_state === 'paused' && <Button size="sm" variant="outline" loading={busy === `${d.id}:resume`} onClick={() => act(d, 'resume')}>{t('donations:mine.resume')}</Button>}
                    <Button size="sm" variant="danger-outline" onClick={() => setCancelling(d)}>{t('donations:mine.cancel')}</Button>
                  </li>
                ))}
              </ul>
              {/* END OF COPY (list) */}
            </Card>
          )}



          {/* CODE SEGMENT 124 - (table) Card "History". */}
          {/* Also copy from this page: items, pages, page, setPage. */}
          <Card className="mt-6 p-6">
            <h2 className="text-lg font-semibold">{t('donations:mine.history')}</h2>



            {/* One of these is shown: nothing to show → the real content. */}
            {items.length === 0 ? (
              <EmptyState className="mt-4 border-0 shadow-none" icon="heart" title={t('donations:mine.emptyTitle')} action={<Button variant="amber" to="/donate">{t('landing.donateNow')}</Button>} />
            ) : (
              <div className="mt-3 overflow-x-auto">
                {/* Table with the columns "Date", "Programme", "Amount", "Type", "Status". */}
                <table className="stack-table w-full min-w-[560px] text-sm">
                  <thead><tr className="label-caps text-left"><th className="py-2">{t('donations:mine.date')}</th><th>{t('donations:mine.programme')}</th><th>{t('donations:status.amount')}</th><th>{t('donations:status.type')}</th><th>{t('donations:mine.status')}</th><th /></tr></thead>



                  {/* One table row for every item in `items`. */}
                  <tbody className="divide-y divide-line">
                    {items.map((d) => (
                      <tr key={d.id}>
                        <td className="py-2.5" data-label={t('donations:mine.date')}>{formatDate(d.confirmed_at || d.created_at)}</td>
                        <td data-label={t('donations:mine.programme')}>{d.program_title || t('landing.generalFund')}</td>
                        <td className="font-medium" data-label={t('donations:status.amount')}>{formatTaka(d.amount)}</td>
                        <td data-label={t('donations:status.type')}>{d.recurring || d.renewal_of ? t('donations:checkout.monthly') : t('donations:checkout.oneTime')}</td>
                        <td data-label={t('donations:mine.status')}><StatusPill status={d.status} /></td>
                        <td className="text-right">{d.status === 'confirmed' && <Button size="sm" variant="ghost" to={`/donate/receipt/${d.id}`}>{t('donations:mine.receipt')}</Button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}



            {/* Buttons: "Previous", "Next". Only if `pages > 1`. */}
            {pages > 1 && (
              <div className="mt-4 flex items-center justify-end gap-2 text-sm">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>{t('donations:mine.prev')}</Button>
                <span className="text-muted">{t('donations:mine.page', { page: formatNumber(page), pages: formatNumber(pages) })}</span>
                <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>{t('donations:mine.next')}</Button>
              </div>
            )}
          </Card>
          {/* END OF COPY (table) */}
        </>
      )}



      {/* CODE SEGMENT 125 - (pop-up) Pop-up window: "Cancel this monthly donation?". Open when `Boolean(cancelling` is
          true. Buttons: "Keep it", "Cancel plan". */}
      {/* Also copy from this page: cancelling, setCancelling, busy, act. */}
      <Dialog open={Boolean(cancelling)} onClose={() => setCancelling(null)} title={t('donations:mine.cancelTitle')} icon="alert" tone="bad"
        footer={(
          <>
            <Button variant="outline" onClick={() => setCancelling(null)}>{t('donations:mine.keep')}</Button>
            <Button variant="danger" loading={busy === `${cancelling?.id}:cancel`} onClick={() => act(cancelling, 'cancel')}>{t('donations:mine.cancel')}</Button>
          </>
        )}>
        <p className="text-muted">{t('donations:mine.cancelBody', { amount: formatTaka(cancelling?.amount), program: cancelling?.program_title || t('landing.generalFund') })}</p>
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </>
  );
}
