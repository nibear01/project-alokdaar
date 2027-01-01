/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: FR-M3-01 Disbursement & Installment Tracking — one scholar
 * API: GET /api/applications/:id/installments (schedule, payments incl. voided, award, ledger trail)
 * PURPOSE: Everything a provider does for one approved scholar: the award letter (PDF +
 *          verify link), creating the installment schedule, changing/adding unpaid
 *          installments, recording each payment (method + reference), and correcting or
 *          voiding a wrong payment with a reason. The ledger trail at the bottom shows every
 *          payment, correction and void in order. Nothing is ever deleted.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * applicationId  from the page address. One application = one scholar
 * app            the application: app.status ...
 * approved       true = the scholar is approved
 * fund           the programme's money
 * installments   the PLANNED payments
 * payments       the payments ALREADY MADE
 * live           installments that are not cancelled
 * nextSeq        the number of the next installment
 * lastDue        the due date of the last installment
 * ledger         the ledger entries of this scholar
 * dialog         which pop-up is open (null = none)
 * done()         closes the pop-up and loads the page again
 */

import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { EmptyState, ErrorState, SkeletonCards, SkeletonRows } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { Button, Card, PageHeader, Pill, StatCard, StatusPill, cx } from '../../common/components/ui.jsx';
import { formatDate, formatDateTime, formatTaka } from '../../common/lib/format.js';
import { useBase } from './Disbursements.jsx';
import {
  AwardCard, EditPaymentDialog, InstallmentBadge, InstallmentDialog, MethodLabel, PayDialog,
  ScheduleDialog, VoidDialog, installmentState, isoDay, todayIso,
} from './shared.jsx';










// ============================================================================
// PAGE FOR ONE SCHOLAR
// ============================================================================
const ENTRY_TONE = { disbursement: 'good', edit: 'warn', void: 'bad' };










// CODE SEGMENT 88 - a page with several pop-ups: one `dialog` value in state says which one is open.
export default function ScholarPayments() {
  const { t } = useTranslation();
  const { applicationId } = useParams();
  const base = useBase();



  // Load the data from the server: GET /api/applications/{applicationId}/installments
  const { data, error, loading, reload } = useApi(`/applications/${applicationId}/installments`);
  const [dialog, setDialog] = useState(null); // { kind, ...payload }
  const close = () => setDialog(null);



  // After a successful save: close the pop-up and load the page again.
  const done = () => { setDialog(null); reload(); };



  const back = (
    <Link to={`${base}/disbursements`} className="mb-1 inline-flex min-h-[36px] items-center gap-1 text-sm text-muted hover:text-forest">
      <Icon name="chevronLeft" className="h-4 w-4" />{t('disbursements:detail.back')}
    </Link>
  );



  if (error) return <>{back}<ErrorState error={error} onRetry={reload}>{t('disbursements:detail.loadFailed')}</ErrorState></>;
  if (loading && !data) return <>{back}<SkeletonCards count={4} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" /><div className="mt-6"><SkeletonRows rows={5} /></div></>;



  const { application: app, fund, award, installments, payments, ledger, totals } = data;
  const approved = app.status === 'approved';
  const live = installments.filter((i) => i.status !== 'void');
  const nextSeq = installments.reduce((m, i) => Math.max(m, Number(i.seq)), 0) + 1;
  const lastDue = live.length ? isoDay(live[live.length - 1].due_date) : todayIso();



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {back}



      {/* Page title. */}
      <PageHeader eyebrow={t('disbursements:detail.eyebrow')} title={app.student_name}
        subtitle={<>{app.program_title} · {t('disbursements:detail.perInstallment', { amount: formatTaka(app.amount_per_student) })}</>}
        actions={<StatusPill status={app.status} />} />



      {!approved && (
        <p className="mb-4 flex items-start gap-2 rounded-2xl bg-amber-soft px-4 py-3 text-sm text-amber-ink"><Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />{t('disbursements:detail.notApproved')}</p>
      )}



      {/* CODE SEGMENT 89 - (number cards) Number cards: "Paid to the student", "Scheduled in total", "Programme fund
          left", "Awaiting receipt". */}
      {/* Also copy from this page: totals, fund. */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t('disbursements:detail.paid')} value={formatTaka(totals.amount_paid)} icon="wallet" hint={t('disbursements:paidOf', { paid: totals.paid, total: totals.scheduled })} />
        <StatCard label={t('disbursements:detail.scheduledTotal')} value={formatTaka(totals.amount_total)} icon="calendar" iconTone="info" />
        <StatCard label={t('disbursements:detail.fundLeft')} value={fund.remaining == null ? t('disbursements:detail.noBudget') : formatTaka(fund.remaining)} icon="layers" iconTone={fund.remaining != null && fund.remaining < totals.amount_total - totals.amount_paid ? 'warn' : 'good'} />
        <StatCard label={t('disbursements:detail.toConfirm')} value={totals.unconfirmed} icon="clock" iconTone={totals.unconfirmed ? 'warn' : 'good'} />
      </div>
      {/* END OF COPY (number cards) */}



      {/* CODE SEGMENT 90 - (table) Table with the columns "Installment", "Amount", "Due", "Status". */}
      {/* Also copy from this page: approved, installments, setDialog, applicationId, app, nextSeq, lastDue,
          payments, ledger, award. */}
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">



          {/* schedule */}
          <Card className="overflow-hidden">
            {/* Block "Installment schedule". */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
              <h2 className="font-semibold">{t('disbursements:detail.scheduleTitle')}</h2>
              {approved && installments.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'inst', applicationId: app.id, nextSeq, defaultAmount: app.amount_per_student, defaultDue: lastDue })}>
                  <Icon name="plus" className="h-3.5 w-3.5" />{t('disbursements:detail.addInstallment')}
                </Button>
              )}
            </div>



            {/* Two versions: the first if `installments.length === 0`, otherwise the second. */}
            {installments.length === 0 ? (
              <div className="p-5">
                <EmptyState icon="calendar" title={t('disbursements:detail.scheduleEmpty')} body={t('disbursements:detail.scheduleEmptyBody')}
                  action={approved && <Button onClick={() => setDialog({ kind: 'schedule' })}><Icon name="plus" className="h-4 w-4" />{t('disbursements:detail.createSchedule')}</Button>} />
              </div>
            ) : (
              <div className="relative overflow-x-auto">
                {/* Table with the columns "Installment", "Amount", "Due", "Status". */}
                <table className="stack-table w-full min-w-[640px] text-sm">
                  <thead><tr className="label-caps border-b border-line text-left">
                    <th className="px-5 py-3">{t('disbursements:col.installment')}</th>
                    <th className="px-5 py-3">{t('disbursements:col.amount')}</th>
                    <th className="px-5 py-3">{t('disbursements:col.due')}</th>
                    <th className="px-5 py-3">{t('disbursements:col.status')}</th>
                    <th className="px-5 py-3"><span className="sr-only">{t('disbursements:col.status')}</span></th>
                  </tr></thead>



                  {/* One table row for every item in `installments`. */}
                  <tbody>
                    {installments.map((i) => {
                      const state = installmentState(i);



                      // What is shown on the screen: buttons: "Change", "Record payment".
                      return (
                        <tr key={i.id} className={cx('border-b border-line last:border-0', i.status === 'void' && 'text-muted line-through')}>
                          <td className="px-5 py-3 font-semibold">#{i.seq}</td>
                          <td className="px-5 py-3" data-label={t('disbursements:col.amount')}>{formatTaka(i.paid_amount ?? i.amount)}</td>
                          <td className={cx('px-5 py-3', state === 'overdue' && 'font-semibold text-danger')} data-label={t('disbursements:col.due')}>{formatDate(i.due_date)}</td>
                          <td className="px-5 py-3" data-label={t('disbursements:col.status')}>
                            <InstallmentBadge installment={i} />
                            {i.status === 'paid' && i.method && <p className="mt-1 text-xs text-muted"><MethodLabel method={i.method} /> · <span className="font-mono">{i.ref}</span></p>}
                            {i.on_hold && i.hold_reason && <p className="mt-1 text-xs text-danger [clear:both] md:max-w-[220px]">{i.hold_reason}</p>}
                          </td>



                          {/* Buttons: "Change", "Record payment". */}
                          <td className="px-5 py-3 text-right">
                            {approved && i.status === 'scheduled' && (
                              <div className="flex justify-end gap-1.5">
                                <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'inst', installment: i })}>{t('disbursements:detail.editInst')}</Button>
                                <Button size="sm" disabled={i.on_hold} onClick={() => setDialog({ kind: 'pay', installment: i })}>{t('disbursements:detail.pay')}</Button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>



          {/* payment records */}
          <Card className="overflow-hidden">
            <div className="border-b border-line px-5 py-4">
              <h2 className="font-semibold">{t('disbursements:detail.historyTitle')}</h2>
              <p className="mt-0.5 text-xs text-muted">{t('disbursements:detail.historyBody')}</p>
            </div>



            {/* Two versions: the first if `payments.length === 0`, otherwise the second. */}
            {payments.length === 0 ? <p className="px-5 py-6 text-sm text-muted">{t('disbursements:detail.historyEmpty')}</p> : (
              <ul className="divide-y divide-line">
                {/* One list item for every item in `payments`. */}
                {payments.map((p) => (
                  <li key={p.id} className={cx('flex flex-wrap items-start justify-between gap-3 px-5 py-4', p.voided && 'bg-forest/[0.02]')}>
                    {/* The part that shows "Installment". */}
                    <div className="min-w-0 flex-1 basis-64">
                      <p className={cx('font-semibold', p.voided && 'text-muted line-through')}>
                        {formatTaka(p.amount)} · <MethodLabel method={p.method} /> <span className="font-mono text-xs font-normal text-muted">{p.ref}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {t('disbursements:col.installment')} #{p.seq} · {formatDateTime(p.paid_at)}{p.recorded_by && <> · {t('disbursements:detail.recordedBy', { name: p.recorded_by })}</>}
                      </p>
                      {p.note && <p className="mt-1 text-xs">{p.note}</p>}
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {p.voided && <Pill tone="bad">{t('disbursements:detail.voided')}</Pill>}
                        {p.edit_count > 0 && <Pill tone="warn">{t('disbursements:detail.edited', { count: p.edit_count })}</Pill>}



                        {/* Two versions: the first if `p.receipt_confirmed_at`, otherwise the second. Only if
                            `!p.voided`. */}
                        {!p.voided && (p.receipt_confirmed_at
                          ? <Pill tone="good" icon="check">{t('disbursements:detail.confirmed', { date: formatDate(p.receipt_confirmed_at) })}</Pill>
                          : <Pill tone="info">{t('disbursements:detail.notConfirmed')}</Pill>)}
                      </div>
                      {p.voided && <p className="mt-1 text-xs text-danger [overflow-wrap:anywhere]">{t('disbursements:detail.voidedBy', { reason: p.void_reason })}</p>}
                    </div>



                    {/* Buttons: "Correct", "Void". */}
                    {!p.voided && !p.receipt_confirmed_at && approved && (
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'edit', payment: p })}>{t('disbursements:detail.edit')}</Button>
                        <Button size="sm" variant="danger-outline" onClick={() => setDialog({ kind: 'void', payment: p })}>{t('disbursements:detail.void')}</Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>



          {/* ledger trail */}
          <Card className="p-5">
            <h2 className="font-semibold">{t('disbursements:detail.trailTitle')}</h2>
            <p className="mt-0.5 text-xs text-muted">{t('disbursements:detail.trailBody')}</p>



            {/* Two versions: the first if `ledger.length === 0`, otherwise the second. */}
            {ledger.length === 0 ? <p className="mt-4 text-sm text-muted">{t('disbursements:detail.trailEmpty')}</p> : (
              <ol className="mt-4 space-y-3 border-l-2 border-line pl-4">
                {/* One list item for every item in `ledger`. */}
                {ledger.map((e) => {
                  const paid = payments.find((p) => String(p.id) === String(e.disbursement_id));



                  // the ledger has no 'confirm' entry, so a received payment shows its receipt on the payment row
                  const received = e.entry_type === 'payment' && paid?.receipt_confirmed_at && !paid.voided;



                  // What is shown on the screen.
                  return (
                  <li key={e.id} className="relative">
                    <span className={cx('absolute -left-[23px] top-1.5 h-3 w-3 rounded-full border-2 border-surface', e.entry_type === 'void' ? 'bg-danger' : e.entry_type === 'edit' ? 'bg-amber' : 'bg-leaf')} />



                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      {received
                        ? <Pill tone="good" icon="check">{t('disbursements:detail.confirmed', { date: formatDate(paid.receipt_confirmed_at) })}</Pill>
                        : <Pill tone={ENTRY_TONE[e.entry_type]}>{t(`disbursements:entryType.${e.entry_type}`)}</Pill>}
                      <span className="font-semibold">{formatTaka(e.amount)}</span>
                      <span className="text-muted"><MethodLabel method={e.method} /> · <span className="font-mono text-xs">{e.ref}</span></span>
                      <span className="text-xs text-muted">#{paid?.seq ?? '—'} · {formatDateTime(e.created_at)}</span>
                    </div>
                    {e.reason && <p className="mt-0.5 text-xs text-muted [overflow-wrap:anywhere]">“{e.reason}”</p>}
                    <p className="font-mono text-[11px] text-muted" title={e.hash}>{e.hash.slice(0, 16)}…</p>
                  </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </div>



        {/* on phones the award letter comes first, above the long schedule */}
        <div className="order-first space-y-4 xl:order-none">
          <AwardCard applicationId={app.id} award={award} />
        </div>
      </div>
      {/* END OF COPY (table) */}



      {/* Pop-up window. Only if `dialog.kind === 'schedule'`. */}
      {dialog?.kind === 'schedule' && (
        <ScheduleDialog open applicationId={app.id} defaultAmount={app.amount_per_student} fundLeft={fund.remaining} onClose={close} onDone={done} />
      )}



      {/* Pop-up window. Only if `dialog.kind === 'inst'`. */}
      {dialog?.kind === 'inst' && <InstallmentDialog key={dialog.installment?.id || 'new'} target={dialog} onClose={close} onDone={done} />}
      {dialog?.kind === 'pay' && <PayDialog key={dialog.installment.id} installment={dialog.installment} fundLeft={fund.remaining} onClose={close} onDone={done} />}



      {/* Pop-up window. Only if `dialog.kind === 'edit'`. */}
      {dialog?.kind === 'edit' && <EditPaymentDialog key={dialog.payment.id} payment={dialog.payment} onClose={close} onDone={done} />}
      {dialog?.kind === 'void' && <VoidDialog key={dialog.payment.id} payment={dialog.payment} onClose={close} onDone={done} />}
    </>
  );
}
