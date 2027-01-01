/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ③ Application Review & Smart Selection
 * FR: FR-RS-04 (duplicate-aid conflict modal, reason required to force-approve),
 *     FR-RS-05 (Approve: seats + committed amount + message · Reject: required
 *     remarks + quick chips · Waitlist: position)
 * FIGMA: N1-4 Duplicate-aid conflict modal · N1-5 Decision modals
 * API: POST /api/applications/:id/pre-approve-check · POST /api/applications/:id/decide
 * PURPOSE: One component that walks approve → (conflict?) → confirm, or opens
 *          the reject / waitlist modal. The server re-checks everything; any
 *          refusal (SEATS_EXHAUSTED, DUPLICATE_AID…) is shown verbatim.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { Button, Chip, Field, Input, Pill, Select, Textarea } from '../../common/components/ui.jsx';
import { Banner, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import { displayName, formatDate, formatNumber, formatTaka } from '../../common/lib/format.js';
import { REJECT_CHIPS } from './ReviewQueue.jsx';
import { holdDecision, isDecisionPending } from './pendingDecisions.js';






// ============================================================================
// APPROVE, REJECT AND WAITLIST POP-UPS
// ============================================================================
// LIVE-EDIT undo time: change this. Bulk shortlist has its own 6000 (twice) in ReviewQueue.jsx queueBulkShortlist.
/** Decisions wait this long (with an Undo button) before they are sent — the
 *  student is notified the moment the server records one. */
export const UNDO_MS = 6000;




/**
 * @param mode 'approve' | 'reject' | 'waitlist' | null
 * @param app  { id, name, program: { amount_per_student, seats, seats_available } }
 */
export default function DecisionDialogs({ mode, app, waitlistSize = 0, onClose, onDone, onPendingChange }) {
  const { t } = useTranslation();
  const toast = useToast();
  // Remembered while the page is open (changing one redraws it): check, step, message, forceReason, remarks,
  // position, busy, failure.
  const [check, setCheck] = useState(null);
  const [step, setStep] = useState(null); // conflict | approve | reject | waitlist
  const [message, setMessage] = useState('');
  const [forceReason, setForceReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [position, setPosition] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);


  // Runs when the page opens and when mode, app.id changes: POST /api/applications/{id}/pre-approve-check. The
  // returned function cleans up.
  useEffect(() => {
    let cancelled = false;
    setFailure(null); setCheck(null); setMessage(''); setForceReason(''); setRemarks(''); setPosition('');
    if (mode !== 'approve') { setStep(mode); return; }
    setStep(null);

    api(`/applications/${app.id}/pre-approve-check`, { method: 'POST' })
      .then((c) => {
        if (cancelled) return;
        setCheck(c);
        setStep(c.conflict ? 'conflict' : 'approve');
      })
      .catch((err) => {
        if (cancelled) return;
        setCheck(null);
        setFailure(err);
        setStep('approve');
      });

    return () => { cancelled = true; };
  }, [mode, app.id]);

  const close = () => { setStep(null); onClose(); };
  const appPending = isDecisionPending(app.id);



  // CODE SEGMENT 272 - an action with an Undo button: wait a few seconds before sending the request.
  // Close the dialog now, send after UNDO_MS unless the provider clicks Undo.
  // body is exactly what decideSchema (server applications/schemas.js) accepts. It is sent when the undo time ends.
  const decide = (body) => {
    const appKey = String(app.id);
    if (isDecisionPending(appKey)) return;
    const who = displayName(app.name);
    setBusy(true);
    onPendingChange?.(true, appKey);
    close();


    const clearPending = () => {
      setBusy(false);
      onPendingChange?.(false, appKey);
    };


    // Sends POST /api/applications/{id}/decide to the server.
    const send = async () => {
      try {
        const res = await api(`/applications/${app.id}/decide`, { method: 'POST', body });
        toast(t(`review:decide.done.${body.decision}`, { name: app.name }));
        onDone(res);
      } catch (err) {
        toast(err.message, 'bad', { title: t('review:decide.undo.failed', { name: who }) });
      }
    };


    // The decision is sent after a short wait, so the provider can still press "undo".
    const cancel = holdDecision(appKey, UNDO_MS, send, clearPending);

    toast(t('review:decide.undo.body'), body.decision === 'reject' ? 'warn' : 'good', {
      title: t(`review:decide.undo.${body.decision}`, { name: who }),
      duration: UNDO_MS,
      action: {
        label: t('review:decide.undo.action'),
        onClick: () => {
          if (cancel()) toast(t('review:decide.undo.cancelled', { name: who }));
        },
      },
    });
  };


  const name = displayName(app.name);
  const amount = check?.amount_per_student ?? app.program?.amount_per_student;
  const seatsLeft = check?.seats_available ?? app.program?.seats_available;
  const failureBanner = failure && <Banner className="mb-3" title={failure.message}>{failure.code}</Banner>;



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Duplicate-aid conflict (N1-4) */}
      <Dialog open={step === 'conflict'} onClose={close} dirty={forceReason.trim().length > 0} dismissible={forceReason.trim().length === 0} size="lg" icon="alert" tone="warn"
        title={t('review:decide.conflictTitle', { name })}
        footer={(
          <>
            <Button variant="outline" onClick={close}>{t('review:decide.dontApprove')}</Button>
            <Button disabled={forceReason.trim().length < 3} onClick={() => setStep('approve')}>{t('review:decide.continueApprove')}</Button>
          </>
        )}>
        <Pill tone="warn" icon="alert">{t('review:queue.duplicate')}</Pill>

        {/* The same block repeated for each item of the list below. Only if `check.existing`. */}
        {check?.existing && (
          <dl className="mt-4 space-y-2 rounded-xl border border-amber/30 bg-amber-soft/50 p-4">
            {/* The same block repeated for each item of this list. */}
            {[
              [t('review:decide.c.programme'), check.existing.program_title],
              [t('review:decide.c.amount'), formatTaka(check.existing.amount_per_student)],
              [t('review:decide.c.since'), formatDate(check.existing.decided_at)],
              [t('review:decide.c.ref'), <span key="r" className="font-mono text-xs">APP-{String(check.existing.application_id).padStart(6, '0')}</span>],
            ].map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
          </dl>
        )}
        <p className="mt-4 text-muted">{t('review:decide.conflictPolicy')}</p>

        {/* Field "Reason for approving anyway". */}
        <Field label={t('review:decide.forceReason')} htmlFor="force-reason" className="mt-4">
          <Input id="force-reason" value={forceReason} onChange={(e) => setForceReason(e.target.value)} placeholder={t('review:decide.forcePlaceholder')} />
        </Field>
      </Dialog>

      {/* Approve */}
      <Dialog open={step === 'approve'} onClose={close} title={t('review:decide.approveTitle', { name })}
        footer={(
          <>
            <Button variant="outline" onClick={close}>{t('actions.cancel')}</Button>

            {/* Button "Approve": runs decide(). */}
            <Button loading={busy} disabled={busy || appPending} onClick={() => decide({ decision: 'approve', ...(message.trim() ? { message: message.trim() } : {}), ...(forceReason.trim() ? { force_reason: forceReason.trim() } : {}) })}>
              {t('review:decide.approve')}
            </Button>
          </>
        )}>
        <Pill tone="good">{t('review:decide.approve')}</Pill>
        {failureBanner}
        <p className="mt-3 text-muted">{t('review:decide.approveBody', { amount: formatTaka(amount) })}</p>

        {/* The part that shows "Seats after approval". */}
        <dl className="mt-4 space-y-2 rounded-xl border border-leaf/20 bg-sage-soft p-4">
          <div className="flex justify-between"><dt className="text-leaf">{t('review:decide.seatsAfter')}</dt><dd className="font-semibold">{seatsLeft != null ? t('review:decide.seatsLeft', { n: formatNumber(Math.max(0, seatsLeft - 1)) }) : '—'}</dd></div>
          <div className="flex justify-between"><dt className="text-leaf">{t('review:decide.committed')}</dt><dd className="font-semibold">{formatTaka(amount)}</dd></div>
        </dl>
        {forceReason && <p className="mt-3 text-xs text-amber-ink">{t('review:decide.forceNote', { reason: forceReason })}</p>}

        {/* Field "Message to the student (optional)". */}
        <Field label={t('review:decide.message')} htmlFor="approve-msg" className="mt-4">
          <Input id="approve-msg" value={message} onChange={(e) => setMessage(e.target.value)} placeholder={t('review:decide.messagePlaceholder')} />
        </Field>
      </Dialog>

      {/* Reject */}
      <Dialog open={step === 'reject'} onClose={close} dirty={remarks.trim().length > 0} dismissible={remarks.trim().length === 0} title={t('review:decide.rejectTitle', { name })} tone="bad"
        footer={(
          <>
            <Button variant="outline" onClick={close}>{t('actions.cancel')}</Button>
            <Button variant="danger" loading={busy} disabled={busy || appPending || remarks.trim().length < 3} onClick={() => decide({ decision: 'reject', remarks: remarks.trim() })}>{t('review:decide.reject')}</Button>
          </>
        )}>
        <Pill tone="bad">{t('review:decide.reject')}</Pill>
        {failureBanner}
        <p className="mt-3 text-muted">{t('review:decide.rejectBody')}</p>
        <Field className="mt-4" htmlFor="reject-remarks" label={<>{t('review:decide.remarks')} <span className="text-danger">· {t('review:decide.required')}</span></>}
          error={remarks.trim().length < 3 ? t('review:decide.remarksRequired') : null}>
          <Textarea id="reject-remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} className="min-h-[90px]" />
        </Field>

        {/* One button for every item in `REJECT_CHIPS`. */}
        <div className="mt-3 flex flex-wrap gap-2">
          {REJECT_CHIPS.map((c) => <Chip key={c} onClick={() => setRemarks(t(`review:decide.chip.${c}`))}>{t(`review:decide.chipLabel.${c}`)}</Chip>)}
        </div>
      </Dialog>

      {/* Waitlist */}
      <Dialog open={step === 'waitlist'} onClose={close} title={t('review:decide.waitlistTitle', { name })}
        footer={(
          <>
            <Button variant="outline" onClick={close}>{t('actions.cancel')}</Button>
            <Button loading={busy} disabled={busy || appPending} onClick={() => decide({ decision: 'waitlist', ...(position ? { position: Number(position) } : {}) })}>{t('review:decide.addWaitlist')}</Button>
          </>
        )}>
        <Pill>{t('status.waitlisted')}</Pill>
        {failureBanner}
        <p className="mt-3 text-muted">{t('review:decide.waitlistBody')}</p>

        {/* Field "Waitlist position". */}
        <Field label={t('review:decide.position')} htmlFor="wl-pos" className="mt-4">
          <Select id="wl-pos" value={position} onChange={(e) => setPosition(e.target.value)}>
            <option value="">{t('review:decide.nextPosition', { n: formatNumber(waitlistSize + 1) })}</option>
            {Array.from({ length: waitlistSize }).map((_, i) => <option key={i} value={i + 1}>{t('review:decide.positionN', { n: formatNumber(i + 1) })}</option>)}
          </Select>
        </Field>
      </Dialog>
    </>
  );
}
