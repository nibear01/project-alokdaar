/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs
 * FR: FR-DN-08 (provider: donations received — amount raised, donors, recurring vs one-time, CSV)
 * FIGMA: R2-9 Donations received (provider)
 * API: GET /api/providers/donations (+ format=csv) · GET /api/programs?mine=true
 * PURPOSE: Provider/admin view of confirmed donations to their programmes, with
 *          programme + date filters and CSV export. Anonymous donors stay hidden.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { downloadFile } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { Button, Card, Field, Input, PageHeader, Select, StatCard } from '../../common/components/ui.jsx';
import { EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { formatDate, formatNumber, formatTaka, pct } from '../../common/lib/format.js';

const toIso = (d, end) => (d ? new Date(`${d}T${end ? '23:59:59' : '00:00:00'}`).toISOString() : undefined);

export default function DonationsReceived() {
  const { t } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();
  const [programId, setProgramId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [exporting, setExporting] = useState(false);
  const query = { program_id: programId || undefined, from: toIso(from), to: toIso(to, true), limit: 200 };
  const { data, error, loading, reload } = useApi('/providers/donations', query);
  const programs = useApi('/programs', { mine: user.role === 'provider' ? 'true' : undefined, limit: 100 });

  const s = data?.summary;
  const items = data?.items || [];
  const recurringPct = s ? pct(s.recurring_amount, s.total_raised) : 0;

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadFile('/providers/donations', { ...query, format: 'csv' }, 'donations.csv');
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader title={t('donations:received.title')} subtitle={t(user.role === 'admin' ? 'donations:received.subtitleAdmin' : 'donations:received.subtitle')}
        actions={<Button variant="outline" loading={exporting} onClick={exportCsv}><Icon name="download" /> {t('actions.exportCsv')}</Button>} />

      <Card className="mb-5 grid gap-3 p-4 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
        <Field label={t('donations:received.programme')} htmlFor="dr-prog">
          <Select id="dr-prog" value={programId} onChange={(e) => setProgramId(e.target.value)}>
            <option value="">{t('donations:received.allProgrammes')}</option>
            {(programs.data?.programs || []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </Select>
        </Field>
        <Field label={t('donations:received.from')} htmlFor="dr-from"><Input id="dr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={t('donations:received.to')} htmlFor="dr-to"><Input id="dr-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Button variant="ghost" onClick={() => { setProgramId(''); setFrom(''); setTo(''); }}>{t('actions.reset')}</Button>
      </Card>

      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={5} />}
      {!error && !loading && s && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label={t('donations:received.raised')} value={formatTaka(s.total_raised)} />
            <StatCard label={t('donations:received.count')} value={formatNumber(s.donations)} />
            <StatCard label={t('donations:received.split')} value={`${formatNumber(recurringPct)}%`} hint={t('donations:received.splitHint', { n: formatNumber(s.recurring_count) })}>
              <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-sage-soft">
                <div className="bg-leaf" style={{ width: `${recurringPct}%` }} />
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-muted"><span>{t('donations:checkout.monthly')}</span><span>{t('donations:checkout.oneTime')}</span></div>
            </StatCard>
          </div>

          <Card className="mt-6 p-6">
            <h2 className="text-lg font-semibold">{t('donations:received.donors')}</h2>
            {items.length === 0 ? (
              <EmptyState className="mt-4 border-0 shadow-none" icon="heart" title={t('donations:received.empty')} body={t('donations:received.emptyBody')} action={<Button variant="outline" to="/donate">{t('donations:received.seeCampaigns')}</Button>} />
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead><tr className="label-caps text-left"><th className="py-2">{t('donations:mine.date')}</th><th>{t('donations:received.donor')}</th><th>{t('donations:mine.programme')}</th><th>{t('donations:status.type')}</th><th className="text-right">{t('donations:status.amount')}</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {items.map((d) => (
                      <tr key={d.id}>
                        <td className="py-2.5">{formatDate(d.confirmed_at)}</td>
                        <td>{d.donor_name ? <>{d.donor_name}<span className="block text-xs text-muted">{d.donor_email}</span></> : <span className="text-muted">{t('donations:donate.anonymous')}</span>}</td>
                        <td>{d.program_title || t('landing.generalFund')}</td>
                        <td>{d.monthly ? t('donations:checkout.monthly') : t('donations:checkout.oneTime')}</td>
                        <td className="text-right font-medium">{formatTaka(d.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </>
  );
}
