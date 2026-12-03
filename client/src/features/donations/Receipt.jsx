/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs
 * FR: FR-DN-05 (printable receipt + Download PDF)
 * FIGMA: R2-6 Printable receipt
 * API: GET /api/donations/:id/receipt (confirmed donations only)
 * PURPOSE: Print-ready receipt. "Download PDF" uses the browser's print dialog
 *          (Save as PDF); the print stylesheet hides the site chrome.
 */
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, Logo } from '../../common/components/ui.jsx';
import { ErrorState, Skeleton } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { formatDateTime, formatTaka } from '../../common/lib/format.js';

export default function Receipt() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { data, error, loading, reload } = useApi(`/donations/${id}/receipt`);

  if (error) return <div className="mx-auto max-w-xl px-4 py-14"><ErrorState error={error} onRetry={reload} /></div>;
  if (loading || !data) return <div className="mx-auto max-w-xl px-4 py-14"><Skeleton className="h-[480px]" /></div>;

  const r = data.receipt;
  const rows = [
    [t('donations:receipt.donor'), r.donor],
    [t('donations:receipt.email'), r.email],
    [t('donations:receipt.program'), r.program],
    [t('donations:receipt.type'), r.type === 'Monthly recurring' ? t('donations:receipt.monthly') : t('donations:checkout.oneTime')],
    [t('donations:receipt.date'), formatDateTime(r.confirmed_at)],
    [t('donations:receipt.ref'), <span key="ref" className="font-mono text-xs">{r.transaction_ref}</span>],
  ];

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <div className="no-print mb-4 flex justify-between">
        <Button variant="outline" size="sm" to="/student/donations"><Icon name="chevronLeft" className="h-3.5 w-3.5" /> {t('nav.myDonations')}</Button>
        <Button size="sm" onClick={() => window.print()}><Icon name="download" /> {t('donations:receipt.download')}</Button>
      </div>
      <Card className="p-8 print:border-0 print:shadow-none">
        <div className="flex items-start justify-between">
          <Logo />
          <div className="text-right">
            <p className="label-caps">{t('donations:receipt.title')}</p>
            <p className="font-mono text-sm">{r.receipt_no}</p>
          </div>
        </div>
        <p className="mt-6 text-sm text-muted">{t('donations:receipt.thanks')}</p>
        <dl className="mt-6 divide-y divide-line text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
          ))}
        </dl>
        <div className="mt-4 space-y-1.5 rounded-xl bg-cream p-4 text-sm">
          <div className="flex justify-between"><span>{t('donations:checkout.donation')}</span><span>{formatTaka(r.amount)}</span></div>
          <div className="flex justify-between"><span>{t('donations:checkout.tipLine')}</span><span>{formatTaka(r.tip_amount)}</span></div>
          <div className="flex justify-between border-t border-line pt-2 text-base font-semibold"><span>{t('donations:checkout.total')}</span><span>{formatTaka(r.total)}</span></div>
        </div>
        <p className="mt-6 text-[11px] leading-relaxed text-muted">{t('donations:receipt.footer')}</p>
      </Card>
    </div>
  );
}
