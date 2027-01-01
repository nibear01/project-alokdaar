/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: FR-M3-01 Disbursement & Installment Tracking — student side
 * API: GET /api/me/payments · POST /api/disbursements/:id/confirm-receipt
 *      GET /api/applications/:id/award-letter?format=pdf
 * PURPOSE: A scholar's complete scholarship and payment history: one card per scholarship
 *          (award letter PDF + verify link, installment schedule), a "I received it"
 *          button on every payment not yet confirmed, and the full history — corrections
 *          and voided payments included, with the provider's reason.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * scholarships  the student's scholarships
 * sc            one scholarship inside a loop
 * items         the installments (planned payments)
 * history       the payments already made
 * live          installments that are not cancelled (in ScholarshipCard)
 * paid          HOW MANY installments are paid (a number)
 * received      the money received so far
 * totals        the numbers on the cards at the top
 * confirming    the payment in the "I received it" pop-up (null = closed)
 * confirm()     runs when the student presses "I received it"
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import Dialog from '../../common/components/Dialog.jsx';
import { EmptyState, ErrorState, SkeletonCards, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { Button, Card, PageHeader, Pill, ProgressBar, StatCard, StatusPill, cx } from '../../common/components/ui.jsx';
import { formatDate, formatDateTime, formatNumber, formatTaka, pct } from '../../common/lib/format.js';
import { AwardCard, InstallmentBadge, MethodLabel, installmentState, useErrorText } from './shared.jsx';










// ============================================================================
// "I RECEIVED IT" POP-UP
// CODE SEGMENT 85 - an "Are you sure?" pop-up that sends one request.
// ============================================================================
function ConfirmDialog({ payment, onClose, onDone }) {
  const { t } = useTranslation();
  const toast = useToast();
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);



  // Sends POST /api/disbursements/{id}/confirm-receipt to the server.
  const confirm = async () => {
    setBusy(true);



    try {
      await api(`/disbursements/${payment.id}/confirm-receipt`, { method: 'POST' });
      toast(t('disbursements:student.confirmDone'));
      onDone();
    } catch (err) {
      toast(errorText(err), 'bad');
    } finally {
      setBusy(false);
    }
  };



  // What is shown on the screen: pop-up window: "Confirm you received …?". Buttons: "Cancel", "I received it".
  return (
    <Dialog open onClose={onClose} icon="check" title={t('disbursements:student.confirmTitle', { amount: formatTaka(payment.amount) })}
      footer={<>
        <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>
        <Button onClick={confirm} loading={busy}>{t('disbursements:student.confirm')}</Button>
      </>}>
      <p className="text-sm">{t('disbursements:student.confirmBody', { method: t(`disbursements:method.${payment.method}`) })}</p>
      <div className="mt-3 rounded-xl bg-cream p-3 text-sm">
        <b>{formatTaka(payment.amount)}</b> · <MethodLabel method={payment.method} /> · <span className="font-mono text-xs">{payment.ref}</span>
        <p className="mt-0.5 text-xs text-muted">{payment.program_title} · {formatDateTime(payment.paid_at)}</p>
      </div>
      <p className="mt-3 text-xs text-muted">{t('disbursements:student.notReceived')}</p>
    </Dialog>
  );
}










// ============================================================================
// ONE SCHOLARSHIP
// ============================================================================
function ScholarshipCard({ sc, installments, history, onConfirm }) {
  const { t } = useTranslation();
  const live = installments.filter((i) => i.status !== 'void');
  const paid = live.filter((i) => i.status === 'paid').length;
  const received = history.filter((h) => !h.voided).reduce((s, h) => s + Number(h.amount), 0);
  const award = sc.award_code ? { code: sc.award_code, issued_at: sc.issued_at, verify_url: sc.verify_url } : null;



  // What is shown on the screen: card "Payment schedule".
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">{sc.program_title}</h2>
          <p className="text-sm text-muted">{t('disbursements:student.by', { provider: sc.provider_name })} · {t('disbursements:detail.perInstallment', { amount: formatTaka(sc.amount_per_student) })}</p>
        </div>
        <StatusPill status={sc.status} />
      </div>



      {/* Block "Payment schedule". */}
      <div className="grid gap-5 p-5 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0">
          <h3 className="label-caps">{t('disbursements:student.scheduleTitle')}</h3>



          {/* Two versions: the first if `live.length === 0`, otherwise the second. */}
          {live.length === 0 ? <p className="mt-2 text-sm text-muted">{t('disbursements:student.noSchedule')}</p> : (
            <>
              <div className="mt-2 flex items-center justify-between text-sm">
                <span className="font-semibold">{formatTaka(received)}</span>
                <span className="text-muted">{t('disbursements:paidOf', { paid, total: live.length })}</span>
              </div>
              <ProgressBar className="mt-1" value={pct(paid, live.length)} />



              {/* CODE SEGMENT 86 - (list) One list item for every item in `installments`. */}
              {/* Also copy from this page: installments, history, onConfirm, sc. */}
              <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
                {installments.map((i) => {
                  const pay = history.find((h) => String(h.id) === String(i.disbursement_id));



                  // What is shown on the screen.
                  return (
                    <li key={i.installment_id} className={cx('flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm', i.status === 'void' && 'text-muted line-through')}>
                      <div>
                        <span className="font-semibold">#{i.seq}</span> · {formatTaka(i.paid_amount ?? pay?.amount ?? i.amount)}
                        <span className={cx('ml-2 text-xs', installmentState(i) === 'overdue' ? 'text-danger' : 'text-muted')}>{formatDate(i.due_date)}</span>
                        {pay && <p className="text-xs text-muted"><MethodLabel method={pay.method} /> · <span className="font-mono">{pay.ref}</span></p>}
                      </div>



                      {/* Button "I received it" and the text around it. */}
                      <div className="flex flex-wrap items-center gap-2">
                        <InstallmentBadge installment={i} />
                        {pay && (pay.receipt_confirmed_at
                          ? <Pill tone="good" icon="check">{t('disbursements:student.confirmed', { date: formatDate(pay.receipt_confirmed_at) })}</Pill>
                          : <Button size="sm" onClick={() => onConfirm({ ...pay, program_title: sc.program_title })}>{t('disbursements:student.confirm')}</Button>)}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {/* END OF COPY (list) */}
            </>
          )}
        </div>



        {/* Two versions: the first if `award`, otherwise the second. */}
        {award ? <AwardCard applicationId={sc.application_id} award={award} className="h-fit bg-cream/50" />
          : <p className="rounded-2xl bg-cream p-4 text-sm text-muted">{t('disbursements:student.noAward')}</p>}
      </div>
    </Card>
  );
}










// ============================================================================
// THE PAGE
// ============================================================================
export default function MyScholarships() {
  const { t } = useTranslation();



  // Load the data from the server: GET /api/me/payments
  const { data, error, loading, reload } = useApi('/me/payments');
  const [confirming, setConfirming] = useState(null);



  if (error) return <><PageHeader title={t('disbursements:student.title')} /><ErrorState error={error} onRetry={reload} /></>;
  const scholarships = data?.scholarships || [];
  const items = data?.items || [];
  const history = data?.history || [];
  const totals = data?.totals || {};



  // What is shown on the screen.
  return (
    <>
      {/* Page title "My scholarships". */}
      <PageHeader title={t('disbursements:student.title')} subtitle={t('disbursements:student.subtitle')} />
      {loading && !data && <SkeletonCards count={3} />}
      {data && scholarships.length === 0 && (
        <EmptyState icon="graduation" title={t('disbursements:student.emptyTitle')} body={t('disbursements:student.emptyBody')}
          action={<Button to="/student/scholarships">{t('disbursements:student.findCta')}</Button>} />
      )}



      {/* The main content (shown when the data is here). Only if `scholarships.length > 0`. */}
      {scholarships.length > 0 && (
        <>
          {/* CODE SEGMENT 87 - (number cards) Number cards: "Received so far", "Upcoming installments", "Waiting for your
              confirmation". */}
          {/* Also copy from this page: totals. */}
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <StatCard label={t('disbursements:student.received')} value={formatTaka(totals.received || 0)} icon="wallet" />
            <StatCard label={t('disbursements:student.upcoming')} value={formatNumber(totals.upcoming || 0)} icon="calendar" iconTone="info" />
            <StatCard label={t('disbursements:student.toConfirm')} value={formatNumber(totals.to_confirm || 0)} icon="check"
              iconTone={totals.to_confirm ? 'warn' : 'good'} hint={totals.to_confirm ? t('disbursements:student.toConfirmHint') : undefined} />
          </div>
          {/* END OF COPY (number cards) */}



          {/* One block for every item in `scholarships`. */}
          <div className="space-y-5">
            {scholarships.map((sc) => (
              <ScholarshipCard key={sc.application_id} sc={sc}
                installments={items.filter((i) => String(i.application_id) === String(sc.application_id))}
                history={history.filter((h) => String(h.application_id) === String(sc.application_id))}
                onConfirm={setConfirming} />
            ))}
          </div>



          {/* Card "Payment history". */}
          <Card className="mt-6 overflow-hidden">
            <div className="border-b border-line px-5 py-4">
              <h2 className="font-semibold">{t('disbursements:student.historyTitle')}</h2>
              <p className="mt-0.5 text-xs text-muted">{t('disbursements:student.historyBody')}</p>
            </div>



            {/* Two versions: the first if `history.length === 0`, otherwise the second. */}
            {history.length === 0 ? <p className="px-5 py-6 text-sm text-muted">{t('disbursements:student.historyEmpty')}</p> : (
              <ul className="divide-y divide-line">
                {/* One list item for every item in `history`. */}
                {history.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5">
                    {/* The part that shows "Installment". */}
                    <div className="min-w-0 flex-1 basis-64">
                      <p className={cx('font-semibold', h.voided && 'text-muted line-through')}>
                        {formatTaka(h.amount)} · <MethodLabel method={h.method} /> <span className="font-mono text-xs font-normal text-muted">{h.ref}</span>
                      </p>
                      <p className="text-xs text-muted">{h.program_title} · {t('disbursements:col.installment')} #{h.seq} · {formatDateTime(h.paid_at)}</p>
                      {h.voided && <p className="mt-1 flex items-start gap-1 text-xs text-danger [overflow-wrap:anywhere]"><Icon name="alert" className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{t('disbursements:student.voidedNote', { reason: h.void_reason })}</span></p>}
                      {!h.voided && h.edit_count > 0 && <p className="mt-1 text-xs text-amber-ink">{t('disbursements:student.editedNote')}</p>}
                    </div>



                    {/* Two versions: the first if `h.receipt_confirmed_at`, otherwise the second. Only if
                        `!h.voided`. */}
                    {!h.voided && (h.receipt_confirmed_at
                      ? <Pill tone="good" icon="check">{t('disbursements:student.confirmed', { date: formatDate(h.receipt_confirmed_at) })}</Pill>
                      : <Button size="sm" variant="outline" onClick={() => setConfirming(h)}>{t('disbursements:student.confirm')}</Button>)}
                    {h.voided && <Pill tone="bad">{t('disbursements:detail.voided')}</Pill>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}



      {/* Pop-up window. Only if `confirming`. */}
      {confirming && <ConfirmDialog key={confirming.id} payment={confirming} onClose={() => setConfirming(null)} onDone={() => { setConfirming(null); reload(); }} />}
    </>
  );
}
