/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: FR-M3-01 Disbursement & Installment Tracking — public award verification
 * API: GET /api/verify/award/:code (no sign-in)
 * PURPOSE: The page the award letter's QR code opens. Anyone (a bank, a school, a parent)
 *          can confirm the letter is genuine and still active, which programme and
 *          provider issued it, and how much has been paid so far. Only the scholar's
 *          initials are shown.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * code   the award letter's code, from the page address
 * data   the server's answer
 * state  invalid (no such code), valid, or inactive
 * look   the colour and words for each state
 */

import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { ErrorState, Skeleton } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { Button, Card, cx } from '../../common/components/ui.jsx';
import { formatDate, formatTaka } from '../../common/lib/format.js';










// ============================================================================
// ONE LINE OF THE RESULT
// ============================================================================
function Row({ label, children }) {



  // What is shown on the screen.
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-b border-line py-3 text-sm last:border-0">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  );
}










// ============================================================================
// PUBLIC CHECK PAGE
// CODE SEGMENT 91 - a public page that checks a code from the URL.
// ============================================================================
export default function VerifyAward() {
  const { t } = useTranslation();
  const { code } = useParams();



  // Load the data from the server: GET /api/verify/award/…
  const { data, error, loading, reload } = useApi(`/verify/award/${encodeURIComponent(code)}`);



  const state = !data ? null : !data.application_status ? 'invalid' : data.valid ? 'valid' : 'inactive';



  const look = {
    valid: { icon: 'shield', ring: 'bg-sage-soft text-leaf', title: t('disbursements:verify.validTitle'), body: t('disbursements:verify.validBody') },
    inactive: { icon: 'alert', ring: 'bg-amber-soft text-amber-ink', title: t('disbursements:verify.inactiveTitle'), body: t('disbursements:verify.inactiveBody', { status: t(`status.${data?.application_status}`, { defaultValue: data?.application_status }).toLowerCase() }) },
    invalid: { icon: 'x', ring: 'bg-danger-soft text-danger', title: t('disbursements:verify.invalidTitle'), body: t('disbursements:verify.invalidBody') },
  }[state];



  // What is shown on the screen.
  return (
    <section className="mx-auto max-w-xl px-4 py-12 md:py-16">
      <p className="eyebrow mb-2 text-center">{t('disbursements:verify.title')}</p>



      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} />}
      {loading && !data && (
        <Card className="p-8 text-center" aria-busy="true">
          {/* Still loading: show grey placeholders. */}
          <Skeleton className="mx-auto h-14 w-14 rounded-full" />
          <p className="mt-4 text-sm text-muted">{t('disbursements:verify.checking')}</p>
        </Card>
      )}



      {/* Card that shows "Alokdaar never charges a fee to issue, verify or…". Only if `look`. */}
      {look && (
        <Card className="overflow-hidden">
          <div className="flex flex-col items-center px-6 pb-6 pt-8 text-center">
            <span className={cx('grid h-16 w-16 place-items-center rounded-full', look.ring)}><Icon name={look.icon} className="h-8 w-8" /></span>
            <h1 className="mt-4 text-2xl font-semibold">{look.title}</h1>
            <p className="mt-1 max-w-sm text-sm text-muted">{look.body}</p>
          </div>



          {state !== 'invalid' && (
            <dl className="border-t border-line bg-cream/40 px-6 py-2">
              <Row label={t('disbursements:verify.student')}>{data.student}</Row>
              <Row label={t('disbursements:verify.programme')}>{data.program_title}</Row>
              <Row label={t('disbursements:verify.provider')}>{data.provider_name}</Row>
              <Row label={t('disbursements:verify.amount')}>{formatTaka(data.amount_per_student)}</Row>
              <Row label={t('disbursements:verify.issued')}>{formatDate(data.issued_at)}</Row>
              <Row label={t('disbursements:verify.progress')}>
                {t('disbursements:verify.progressValue', { amount: formatTaka(data.amount_paid), paid: data.paid, total: data.installments })}
              </Row>
            </dl>
          )}



          {/* The part that shows "Alokdaar never charges a fee to issue, verify or…". */}
          <div className="space-y-1 border-t border-line px-6 py-4 text-xs text-muted">
            {state !== 'invalid' && <p>{t('disbursements:verify.privacy')}</p>}
            <p className="flex items-center gap-1"><Icon name="shield" className="h-3.5 w-3.5" />{t('disbursements:verify.fees')}</p>
          </div>
        </Card>
      )}
      <div className="mt-6 text-center"><Button variant="outline" to="/">{t('disbursements:verify.home')}</Button></div>
    </section>
  );
}
