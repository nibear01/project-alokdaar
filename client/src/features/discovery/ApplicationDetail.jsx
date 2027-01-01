/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ① Scholarship Discovery & Application
 * FR: FR-DA-05 (edit / withdraw before deadline, edit-locked after),
 *     FR-DA-06 (status timeline + interview slot + Meet link)
 * FIGMA: R1-10 Application detail · R1-11 Withdraw dialog + edit-locked
 * API: GET /api/discovery/applications/:id · PATCH …/:id (edit statement) ·
 *      POST /api/applications/:id/withdraw
 * PURPOSE: One application's progress: timeline (submitted → under review →
 *          shortlisted → interview → decision → first disbursement), interview
 *          block, statement (editable while allowed), provider remarks, withdraw.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * id                        the application's id, from the page address
 * app                       the application: app.status, app.statement ...
 * timeline                  the steps shown on the page
 * currentStep               which step the application is on now
 * interviewAt, meetLink     the interview's time and its link
 * decided                   true = approved, rejected or waitlisted
 * deadline                  the scholarship's last date
 * deadlinePassed            true = that date is over
 * programClosed             true = the scholarship is not open any more
 * locked                    true = the statement can no longer be edited
 * editing                   true = the statement box is open
 * draft                     the statement being typed
 * draftWords, draftTooLong  its number of words, and true if that is over 500
 * reason                    why the student is withdrawing
 * failure                   the error the server sent back
 * saveStatement()           runs when the student saves the statement
 * withdraw()                runs when the student withdraws
 */

import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, Field, Pill, StatusPill, Textarea, cx } from '../../common/components/ui.jsx';
import { Banner, ErrorState, Skeleton, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import HoldButton from '../../common/components/HoldButton.jsx';
import Icon from '../../common/components/Icon.jsx';
import { appCode, daysUntil, displayName, formatDate, formatDateTime, formatNumber, formatTaka } from '../../common/lib/format.js';










// ============================================================================
// WORD COUNT
// ============================================================================
const MIN_WORDS = 50;
const MAX_WORDS = 500;










const countWords = (s) => (s || '').trim().split(/\s+/).filter(Boolean).length;










// ============================================================================
// STEPS OF THE APPLICATION
// CODE SEGMENT 14 - a progress timeline: a list of steps with a title, a date and done / not done.
// ============================================================================
/** Build the six-step progress list from the event log + current state. */
function buildTimeline(app, events, interview, interviewEnd, disbursement, t) {
  const at = (status) => events.find((e) => e.to_status === status)?.created_at;
  const decided = ['approved', 'rejected', 'waitlisted'].includes(app.status);



  const reached = (s) => {
    const order = ['submitted', 'under_review', 'shortlisted', 'interview', 'decision'];
    const current = decided ? 'decision' : interview ? 'interview' : app.status;
    return order.indexOf(s) <= order.indexOf(current);
  };



  const interviewPassed = Boolean(interview) && new Date(interviewEnd || interview).getTime() <= Date.now();
  const interviewDone = Boolean(interview) && (decided || interviewPassed || ['completed', 'no_show'].includes(app.interview_status));



  return [
    { key: 'submitted', label: t('discovery:detailApp.tl.submitted'), date: app.submitted_at, done: Boolean(app.submitted_at) },
    { key: 'under_review', label: t('discovery:detailApp.tl.review'), date: at('under_review') || (reached('shortlisted') ? at('shortlisted') : null), done: reached('under_review') && app.status !== 'submitted' },
    { key: 'shortlisted', label: t('discovery:detailApp.tl.shortlisted'), date: at('shortlisted'), done: Boolean(at('shortlisted')) },
    { key: 'interview', label: t('discovery:detailApp.tl.interview'), date: interview, done: interviewDone, current: Boolean(interview) && !decided && !interviewDone },
    { key: 'decision', label: decided ? t(`status.${app.status}`) : t('discovery:detailApp.tl.decision'), date: app.decided_at && decided ? app.decided_at : null, done: decided, bad: app.status === 'rejected' },
    { key: 'disbursement', label: t('discovery:detailApp.tl.disbursement'), date: disbursement.date, done: disbursement.done },
  ];
}










// ============================================================================
// THE PAGE
// ============================================================================
export default function ApplicationDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const toast = useToast();



  // Load the data from the server: GET /api/discovery/applications/{id}
  const { data, error, loading, reload } = useApi(`/discovery/applications/${id}`);



  // Load the data from the server: GET /api/applications/{id}/installments
  const installmentsApi = useApi(data?.application?.status === 'approved' ? `/applications/${id}/installments` : null);



  // Remembered while the page is open (changing one redraws it): editing, draft, saving, withdrawOpen, reason,
  // withdrawing, failure.
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  const [failure, setFailure] = useState(null);



  // Loading failed: show the error and a "try again" button.
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data) return <div className="space-y-4"><Skeleton className="h-32" /><Skeleton className="h-80" /></div>;



  const app = data.application;
  const interviewAt = app.interview_at || null;
  const interviewEnd = app.interview_end || null;
  const meetLink = app.meet_link || null;



  const interviewActive = Boolean(interviewAt) &&
    !['approved', 'rejected', 'waitlisted', 'withdrawn'].includes(app.status) &&
    (!app.interview_status || ['scheduled', 'reschedule_requested'].includes(app.interview_status)) &&
    new Date(interviewEnd || interviewAt).getTime() > Date.now();



  const livePayments = (installmentsApi.data?.payments || []).filter((p) => !p.voided);
  const firstPaid = livePayments[0] || (installmentsApi.data?.installments || []).find((i) => i.status === 'paid');



  const disbursement = {
    done: (installmentsApi.data?.totals?.paid ?? livePayments.length) > 0 || Boolean(firstPaid),
    date: firstPaid?.paid_at || firstPaid?.created_at || null,
  };



  const timeline = buildTimeline(app, data.events, interviewAt, interviewEnd, disbursement, t);
  const decided = ['approved', 'rejected', 'waitlisted'].includes(app.status);
  const decisionIdx = timeline.findIndex((s) => s.key === 'decision');



  // "You are here": never mark skipped pre-decision steps as "In progress" once decided.
  const finished = ['rejected', 'withdrawn', 'waitlisted', 'draft'].includes(app.status);
  let currentStep = -1;



  if (!finished) {
    if (app.status === 'approved') {
      currentStep = disbursement.done ? -1 : timeline.findIndex((s) => s.key === 'disbursement');
    } else {
      const lastDone = timeline.reduce((acc, s, idx) => (s.done ? idx : acc), -1);
      currentStep = lastDone + 1 < timeline.length ? lastDone + 1 : -1;
    }
  }



  const deadline = app.program_deadline ?? app.deadline;
  const deadlinePassed = Boolean(deadline) && new Date(deadline).getTime() <= Date.now();
  const programClosed = Boolean(app.program_status) && app.program_status !== 'open';
  const locked = !data.can_edit && ['submitted', 'under_review'].includes(app.status) && (deadlinePassed || programClosed);
  const draftWords = countWords(draft);
  const draftTooLong = draftWords > MAX_WORDS;



  // ==========================================================================
  // SAVE AND WITHDRAW
  // ==========================================================================
  const saveStatement = async () => {
    setSaving(true);
    setFailure(null);



    try {
      await api(`/discovery/applications/${app.id}`, { method: 'PATCH', body: { statement: draft } });
      setEditing(false);
      toast(t('discovery:detailApp.saved'));
      reload();
    } catch (err) {
      setFailure(err);
    } finally {
      setSaving(false);
    }
  };



  // Sends POST /api/applications/{id}/withdraw to the server, then loads the list again.
  const withdraw = async () => {
    setWithdrawing(true);



    try {
      await api(`/applications/${app.id}/withdraw`, { method: 'POST', body: reason.trim() ? { reason: reason.trim() } : {} });
      setWithdrawOpen(false);
      toast(t('discovery:detailApp.withdrawn'));
      reload();
    } catch (err) {
      setWithdrawOpen(false);
      setFailure(err);
    } finally {
      setWithdrawing(false);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" to="/student/applications"><Icon name="chevronLeft" className="h-3.5 w-3.5" /> {t('nav.myApplications')}</Button>
        <span className="font-mono text-xs text-muted">{appCode(app.id, app.submitted_at || app.created_at)}</span>
      </div>



      {/* Card that shows "Closes …". */}
      <Card className="mb-5 p-6">
        <p className="eyebrow">{displayName(app.provider_name)}</p>
        <h1 className="mt-1 text-3xl font-semibold">{app.program_title}</h1>



        {/* The part that shows "Closes …". */}
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted">
          <StatusPill status={interviewActive && app.status === 'shortlisted' ? 'interview' : app.status} />
          {app.rank && <span>{t('discovery:myapps.rank', { rank: formatNumber(app.rank) })}</span>}
          <span>{formatTaka(app.amount_per_student)}</span>
          <span>{t('discovery:card.closes', { date: formatDate(deadline) })}</span>
        </div>
      </Card>



      {/* Message box. */}
      {failure && <Banner className="mb-5" title={failure.message}>{failure.code}</Banner>}
      {locked && (
        <Banner tone="warn" icon="clock" className="mb-5" title={t('discovery:detailApp.lockedTitle')}>
          {deadlinePassed ? t('discovery:detailApp.lockedBody', { date: formatDate(deadline) }) : t('discovery:detailApp.closedBody')}
        </Banner>
      )}



      {/* The part that shows "Progress". */}
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {/* Card "Progress". */}
          <Card className="p-6">
            <h2 className="text-2xl font-semibold">{t('discovery:detailApp.progress')}</h2>



            {/* CODE SEGMENT 15 - (list) One list item for every item in `timeline`. */}
            {/* Also copy from this page: timeline, currentStep, decided, decisionIdx. */}
            <ol className="mt-5 space-y-5">
              {timeline.map((s, i) => {
                const now = i === currentStep;



                // What is shown on the screen.
                return (
                  <li key={s.key} className="relative flex gap-4" aria-current={now ? 'step' : undefined}>
                    {i < timeline.length - 1 && (
                      <span className={cx('absolute left-[13px] top-7 h-[calc(100%+4px)]',
                        i + 1 === currentStep ? 'line-flow w-0.5 -translate-x-px' : s.done ? 'w-px bg-leaf/40' : 'w-px bg-line')} aria-hidden />
                    )}
                    <span className={cx('relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                      s.bad ? 'bg-danger-soft text-danger' : s.done ? 'bg-sage-soft text-leaf' : now ? 'step-current bg-amber-soft text-amber-ink' : 'border border-line bg-surface text-muted')}>
                      {s.bad ? <Icon name="x" className="h-3.5 w-3.5" /> : s.done ? <Icon name="check" className="h-3.5 w-3.5" strokeWidth={3} /> : now ? <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber" /> : <span className="h-1.5 w-1.5 rounded-full border border-muted" />}
                    </span>



                    {/* The part that shows "In progress" / "pending". */}
                    <div className={cx(!s.done && !now && 'text-muted')}>
                      <p className={cx('font-medium', now && 'font-semibold')}>{s.label}</p>
                      <p className={cx('text-xs', now ? 'font-medium text-amber-ink' : 'text-muted')}>
                        {s.date ? formatDateTime(s.date) : now ? t('discovery:detailApp.inProgress') : (decided && !s.done && i < decisionIdx) ? '—' : t('discovery:detailApp.pending')}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
            {/* END OF COPY (list) */}
          </Card>



          {/* Card "Your statement". */}
          <Card className="p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold">{t('discovery:detailApp.statement')}</h2>
              {data.can_edit && !editing && (
                <Button size="sm" variant="outline" onClick={() => { setDraft(app.statement || ''); setEditing(true); }}>{t('discovery:detailApp.edit')}</Button>
              )}
            </div>



            {/* Two versions: the first if `editing`, otherwise the second. */}
            {editing ? (
              <div className="mt-4">
                <Field hint={t('discovery:wizard.s3.words', { n: formatNumber(draftWords), min: formatNumber(MIN_WORDS), max: formatNumber(MAX_WORDS) })}>
                  <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} className="min-h-[200px]" aria-label={t('discovery:detailApp.statement')} />
                </Field>



                {/* Message box: "Please keep it under … words.". Only if `draftTooLong`. */}
                {draftTooLong && <Banner className="mt-3">{t('discovery:wizard.s3.tooLong', { max: formatNumber(MAX_WORDS) })}</Banner>}
                <div className="mt-3 flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setEditing(false)}>{t('actions.cancel')}</Button>
                  <Button size="sm" loading={saving} disabled={draftWords < MIN_WORDS || draftTooLong} onClick={saveStatement}>{t('actions.save')}</Button>
                </div>
              </div>
            ) : (
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-forest/80">{app.statement || '—'}</p>
            )}
          </Card>



          {/* Card "Provider remarks". Only if `app.decision_remarks`. */}
          {app.decision_remarks && (
            <Card className="p-6">
              <h2 className="text-xl font-semibold">{t('discovery:detailApp.remarks')}</h2>
              <p className="mt-3 text-sm text-forest/80">{app.decision_remarks}</p>
            </Card>
          )}
        </div>



        {/* Buttons: "Join Google Meet", "Interview details", "Withdraw application", "Award letter & payments",
            "View programme". */}
        <div className="space-y-5">
          {interviewActive && (
            <Card className="border-info/20 bg-info-soft/50 p-5">
              <Pill tone="info" dot>{t('status.interview')}</Pill>
              <p className="mt-3 font-display text-xl font-semibold">{formatDateTime(interviewAt)}</p>
              <p className="text-xs text-muted">{t('discovery:detailApp.inDays', { count: Math.max(0, daysUntil(interviewAt)), n: formatNumber(Math.max(0, daysUntil(interviewAt))) })}</p>
              {meetLink && <Button className="mt-4 w-full" href={meetLink} target="_blank" rel="noreferrer"><Icon name="video" /> {t('discovery:detailApp.joinMeet')}</Button>}
              <Button variant="outline" size="sm" className="mt-2 w-full" to="/student/interviews">{t('discovery:detailApp.interviewDetails')}</Button>
            </Card>
          )}



          {/* Card "Actions". */}
          <Card className="p-5">
            <h2 className="font-semibold">{t('discovery:detailApp.actions')}</h2>
            <p className="mt-1 text-xs text-muted">
              {data.can_withdraw ? t('discovery:detailApp.withdrawHint', { date: formatDate(app.deadline) }) : t('discovery:detailApp.noWithdraw')}
            </p>



            {/* Button "Withdraw application". */}
            <Button variant="danger-outline" className="mt-4 w-full" disabled={!data.can_withdraw} onClick={() => setWithdrawOpen(true)}>
              {t('discovery:detailApp.withdraw')}
            </Button>
            {app.status === 'approved' && <Button className="mt-2 w-full" to="/student/payments">{t('disbursements:studentLink')}</Button>}
            <Button variant="outline" className="mt-2 w-full" to={`/student/scholarships/${app.program_id}`}>{t('discovery:detailApp.viewProgramme')}</Button>
          </Card>
        </div>
      </div>



      {/* CODE SEGMENT 16 - (pop-up) Pop-up window: "Withdraw from …?". Open when `withdrawOpen` is true. Buttons: "Keep
          application". */}
      {/* Also copy from this page: withdrawOpen, setWithdrawOpen, app, withdrawing, withdraw, reason, setReason. */}
      <Dialog open={withdrawOpen} onClose={() => setWithdrawOpen(false)} icon="alert" tone="bad"
        title={t('discovery:detailApp.withdrawTitle', { program: app.program_title })}
        footer={(
          <>
            <Button variant="outline" onClick={() => setWithdrawOpen(false)}>{t('discovery:detailApp.keep')}</Button>
            <HoldButton loading={withdrawing} onConfirm={withdraw} label={t('discovery:detailApp.withdraw')} />
          </>
        )}>
        <p className="text-muted">{t('discovery:detailApp.withdrawBody')}</p>



        {/* Message box: "You've been approved — withdrawing releases your…". Only if `app.status === 'approved'`. */}
        {app.status === 'approved' && <Banner tone="warn" className="mt-3">{t('discovery:detailApp.withdrawApproved')}</Banner>}
        <Field label={t('discovery:detailApp.reason')} className="mt-4" htmlFor="withdraw-reason">
          <Textarea id="withdraw-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-[80px]" />
        </Field>
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </>
  );
}
