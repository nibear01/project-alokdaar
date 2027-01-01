/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs
 * FR: FR-DN-05 (printable receipt + Download PDF)
 * FIGMA: R2-6 Printable receipt
 * API: GET /api/donations/:id/receipt (confirmed donations only)
 * PURPOSE: Receipt page. "Download PDF" fetches a real PDF from the server
 *          (GET /api/donations/:id/receipt?format=pdf); "Print" still works.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * id          the donation's id, from the page address
 * r           the receipt itself
 * rows        the lines shown on the receipt
 * download()  downloads the PDF
 */

import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { downloadFile } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import ProgressButton from '../../common/components/ProgressButton.jsx';
import { Button, Card, Logo } from '../../common/components/ui.jsx';
import { useProgressAction } from '../../common/hooks/useProgressAction.js';
import { ErrorState, Skeleton, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { formatDateTime, formatTaka } from '../../common/lib/format.js';
import sealImg from '../../assets/seal.png';
import { useGivingPaths } from './donationUi.jsx';










// ============================================================================
// RECEIPT PAGE
// CODE SEGMENT 129 - a page that can be printed or downloaded as PDF.
// ============================================================================
export default function Receipt() {
  const { id } = useParams();
  const { t } = useTranslation();



  // Load the data from the server: GET /api/donations/{id}/receipt
  const { data, error, loading, reload } = useApi(`/donations/${id}/receipt`);
  const paths = useGivingPaths();
  const toast = useToast();
  const pdf = useProgressAction();



  const download = () => pdf.run(
    () => downloadFile(`/donations/${id}/receipt`, { format: 'pdf' }, `alokdaar-receipt-${data.receipt.receipt_no}.pdf`),
    (err) => toast(err.message, 'bad'),
  );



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



  // What is shown on the screen.
  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      {/* Buttons: "My donations", "Print". */}
      <div className="no-print mb-4 flex justify-between">
        <Button variant="outline" size="sm" to={paths.donations}><Icon name="chevronLeft" className="h-3.5 w-3.5" /> {t('nav.myDonations')}</Button>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => window.print()}><Icon name="print" /> {t('donations:receipt.print')}</Button>
          <ProgressButton size="sm" icon="download" label={t('donations:receipt.download')} state={pdf.state} onClick={download} />
        </div>
      </div>



      {/* Card that shows "Donation receipt". */}
      <Card className="p-8 print:border-0 print:shadow-none">
        <div className="flex items-start justify-between">
          <Logo />
          <div className="text-right">
            <p className="label-caps">{t('donations:receipt.title')}</p>
            <p className="font-mono text-sm">{r.receipt_no}</p>
          </div>
        </div>
        <p className="mt-6 text-sm text-muted">{t('donations:receipt.thanks')}</p>



        {/* One block for every item in `rows`. */}
        <dl className="mt-6 divide-y divide-line text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
          ))}
        </dl>



        {/* The part that shows "Donation". */}
        <div className="mt-4 space-y-1.5 rounded-xl bg-cream p-4 text-sm">
          <div className="flex justify-between"><span>{t('donations:checkout.donation')}</span><span>{formatTaka(r.amount)}</span></div>
          <div className="flex justify-between"><span>{t('donations:checkout.tipLine')}</span><span>{formatTaka(r.tip_amount)}</span></div>
          <div className="flex justify-between border-t border-line pt-2 text-base font-semibold"><span>{t('donations:checkout.total')}</span><span>{formatTaka(r.total)}</span></div>
        </div>



        {/* The part that shows "This receipt was issued after the payment…". */}
        <div className="mt-6 flex items-center justify-between gap-6">
          <p className="text-[11px] leading-relaxed text-muted">{t('donations:receipt.footer')}</p>



          {/* Decorative: the band in the seal image is blank, so the name is set along it */}
          <div className="relative h-28 w-28 shrink-0" aria-hidden>
            <img src={sealImg} alt="" className="h-full w-full" />
            <span className="absolute inset-0 grid -rotate-[10.8deg] place-items-center text-[11px] font-bold leading-none text-[#3B2A7E]">ALOKDAAR</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
