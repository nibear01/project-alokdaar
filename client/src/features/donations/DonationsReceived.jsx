/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs
 * FR: FR-DN-08 (provider: donations received — amount raised, donors, recurring vs one-time, CSV)
 * FIGMA: R2-9 Donations received (provider)
 * API: GET /api/providers/donations (+ format=csv) · GET /api/programs?mine=true
 * PURPOSE: Provider/admin view of confirmed donations to their programmes, with
 *          programme + date filters and CSV export. Anonymous donors stay hidden.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * programId, from, to  the filters: programme, start date, end date
 * query                those filters together, as sent to the server
 * items                the donations in the table
 * s                    the summary numbers (s.total_raised, s.recurring_amount)
 * recurringPct         how many percent of the money came from monthly gifts
 * programs             the programmes for the filter list
 * exportCsv()          downloads the table as a file
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { downloadFile } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import ProgressButton from '../../common/components/ProgressButton.jsx';
import { Button, Card, Field, Input, PageHeader, Select, StatCard } from '../../common/components/ui.jsx';
import { useProgressAction } from '../../common/hooks/useProgressAction.js';
import { EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import { formatDate, formatNumber, formatTaka, pct } from '../../common/lib/format.js';










// ============================================================================
// DONATIONS RECEIVED BY A PROVIDER
// ============================================================================
// The end date gets 23:59:59, so donations made on that last day are included.
const toIso = (d, end) => (d ? new Date(`${d}T${end ? '23:59:59' : '00:00:00'}`).toISOString() : undefined);










// CODE SEGMENT 117 - a report page: date filters, total cards, a table and a CSV button.
export default function DonationsReceived() {
  const { t } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();



  // Remembered while the page is open (changing one redraws it): programId, from, to.
  const [programId, setProgramId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const csv = useProgressAction();
  const query = { program_id: programId || undefined, from: toIso(from), to: toIso(to, true), limit: 200 };



  // Load the data from the server: GET /api/providers/donations
  const { data, error, loading, reload } = useApi('/providers/donations', query);



  // Load the data from the server: GET /api/programs
  const programs = useApi('/programs', { mine: user.role === 'provider' ? 'true' : undefined, limit: 100 });



  const s = data?.summary;
  const items = data?.items || [];
  const recurringPct = s ? pct(s.recurring_amount, s.total_raised) : 0;



  // CODE SEGMENT 118 - the CSV button.
  const exportCsv = () => csv.run(
    () => downloadFile('/providers/donations', { ...query, format: 'csv' }, 'donations.csv'),
    (err) => toast(err.message, 'bad'),
  );



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Donations received". */}
      <PageHeader title={t('donations:received.title')} subtitle={t(user.role === 'admin' ? 'donations:received.subtitleAdmin' : 'donations:received.subtitle')}
        actions={<ProgressButton variant="outline" icon="download" label={t('actions.exportCsv')} state={csv.state} onClick={exportCsv} />} />



      {/* Fields: "Programme", "From", "To". */}
      <Card className="mb-5 grid gap-3 p-4 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
        <Field label={t('donations:received.programme')} htmlFor="dr-prog">
          <Select id="dr-prog" value={programId} onChange={(e) => setProgramId(e.target.value)}>
            <option value="">{t('donations:received.allProgrammes')}</option>
            {(programs.data?.programs || []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </Select>
        </Field>



        {/* Field "From". */}
        <Field label={t('donations:received.from')} htmlFor="dr-from"><Input id="dr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={t('donations:received.to')} htmlFor="dr-to"><Input id="dr-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Button variant="ghost" onClick={() => { setProgramId(''); setFrom(''); setTo(''); }}>{t('actions.reset')}</Button>
      </Card>



      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={5} />}



      {/* The main content (shown when the data is here). Only if `!error && !loading && s`. */}
      {!error && !loading && s && (
        <>
          {/* CODE SEGMENT 119 - (number cards) Number cards: "Amount raised", "Donations", "Recurring share". */}
          {/* Also copy from this page: s, recurringPct. */}
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label={t('donations:received.raised')} value={formatTaka(s.total_raised)} />
            <StatCard label={t('donations:received.count')} value={formatNumber(s.donations)} />



            {/* Number card "Recurring share". */}
            <StatCard label={t('donations:received.split')} value={`${formatNumber(recurringPct)}%`} hint={t('donations:received.splitHint', { n: formatNumber(s.recurring_count) })}>
              <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-sage-soft">
                <div className="bg-leaf" style={{ width: `${recurringPct}%` }} />
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-muted"><span>{t('donations:checkout.monthly')}</span><span>{t('donations:checkout.oneTime')}</span></div>
            </StatCard>
          </div>
          {/* END OF COPY (number cards) */}



          {/* CODE SEGMENT 120 - (table) Card "Donors". */}
          {/* Also copy from this page: items. */}
          <Card className="mt-6 p-6">
            <h2 className="text-lg font-semibold">{t('donations:received.donors')}</h2>



            {/* One of these is shown: nothing to show → the real content. */}
            {items.length === 0 ? (
              <EmptyState className="mt-4 border-0 shadow-none" icon="heart" title={t('donations:received.empty')} body={t('donations:received.emptyBody')} action={<Button variant="outline" to="/donate">{t('donations:received.seeCampaigns')}</Button>} />
            ) : (
              <div className="mt-3 overflow-x-auto">
                {/* Table with the columns "Date", "Donor", "Programme", "Type", "Amount". */}
                <table className="stack-table w-full min-w-[640px] text-sm">
                  <thead><tr className="label-caps text-left"><th className="py-2">{t('donations:mine.date')}</th><th>{t('donations:received.donor')}</th><th>{t('donations:mine.programme')}</th><th>{t('donations:status.type')}</th><th className="text-right">{t('donations:status.amount')}</th></tr></thead>



                  {/* One table row for every item in `items`. */}
                  <tbody className="divide-y divide-line">
                    {items.map((d) => (
                      <tr key={d.id}>
                        <td className="py-2.5" data-label={t('donations:mine.date')}>{formatDate(d.confirmed_at)}</td>
                        <td data-label={t('donations:received.donor')}>{d.donor_name ? <>{d.donor_name}<span className="block text-xs text-muted">{d.donor_email}</span></> : <span className="text-muted">{t('donations:donate.anonymous')}</span>}</td>
                        <td data-label={t('donations:mine.programme')}>{d.program_title || t('landing.generalFund')}</td>
                        <td data-label={t('donations:status.type')}>{d.monthly ? t('donations:checkout.monthly') : t('donations:checkout.oneTime')}</td>
                        <td className="text-right font-medium" data-label={t('donations:status.amount')}>{formatTaka(d.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          {/* END OF COPY (table) */}
        </>
      )}
    </>
  );
}
