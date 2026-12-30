/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: FR-M1-03 Scholarship renewal — NGO (provider) review
 * API: GET /api/renewals · POST /api/renewals/:id/decision
 * PURPOSE: Every semester result a scholar uploads lands here for the programme's own
 *          provider. Results below the renewal minimum arrive already "On hold" (the
 *          next installment is held and payouts are blocked). The NGO renews (releases
 *          holds), puts a renewal on hold, or ends the scholarship (remaining unpaid
 *          installments are voided). Only mounted for providers — admins have no access
 *          (the API answers 403 for them too).
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import Dialog from '../../common/components/Dialog.jsx';
import { EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { Button, Card, Chip, Field, PageHeader, Pill, StatCard, Textarea, cx } from '../../common/components/ui.jsx';
import { formatDate, formatDateTime, formatTaka } from '../../common/lib/format.js';
import { formatGrade, gradeName } from '../../common/lib/grades.js';
import { formatTerm } from '../../common/lib/terms.js';



// ============================================================================
// COLOURS, FILTERS AND BUTTONS
// ============================================================================
const TONE = { pending: 'warn', on_hold: 'bad', renewed: 'good', terminated: 'neutral' };
const FILTERS = ['', 'on_hold', 'pending', 'renewed', 'terminated'];
// Which buttons are shown for each status. A finished renewal has no buttons.
const ACTIONS = { pending: ['renew', 'hold', 'terminate'], on_hold: ['renew', 'terminate'], renewed: ['hold', 'terminate'], terminated: [] };



// ============================================================================
// INSTALLMENTS OF ONE STUDENT
// ============================================================================
function Installments({ list }) {
  const { t } = useTranslation();
  const items = list || [];
  if (!items.length) return <span className="text-xs text-muted">{t('renewals:noSchedule')}</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((i) => (
        <span key={i.id} title={i.hold_reason || `${formatTaka(i.amount)} · ${formatDate(i.due_date)}`}
          className={cx('rounded-md px-1.5 py-0.5 text-[11px] font-semibold',
            i.status === 'paid' ? 'bg-leaf/15 text-leaf'
              : i.status === 'void' ? 'bg-forest/5 text-muted line-through'
                : i.on_hold ? 'bg-danger-soft text-danger' : 'bg-cream text-forest')}>
          #{i.seq}{i.on_hold ? ' ⏸' : ''}
        </span>
      ))}
    </div>
  );
}



// ============================================================================
// POP-UP: DECIDE
// COPY ME: a decision pop-up where a reason is needed only for some choices.
// ============================================================================
function DecisionDialog({ target, onClose, onDone }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (!target) return null;
  const { renewal: r, decision } = target;
  const needsReason = decision !== 'renew' || r.below_threshold;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api(`/renewals/${r.id}/decision`, { method: 'POST', body: { decision, note: note.trim() || undefined } });
      const affected = Number(res.installments_affected || 0);
      const toastKey = affected === 0 && (decision === 'renew' || decision === 'terminate')
        ? `renewals:done.${decision}_none`
        : `renewals:done.${decision}`;
      toast(t(toastKey, { count: affected }));
      setNote('');
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={t(`renewals:dialog.${decision}.title`, { name: r.student_name })}
      icon={decision === 'renew' ? 'check' : decision === 'hold' ? 'clock' : 'alert'} tone={decision === 'renew' ? 'neutral' : decision === 'hold' ? 'warn' : 'bad'}
      footer={<>
        <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>
        <Button variant={decision === 'terminate' ? 'danger' : 'primary'} loading={busy} disabled={needsReason && note.trim().length < 5} onClick={submit}>
          {t(`renewals:action.${decision}`)}
        </Button>
      </>}>
      <p className="text-sm">{t(`renewals:dialog.${decision}.body`, { program: r.program_title, term: formatTerm(r.term) })}</p>
      <div className="mt-3 rounded-xl bg-cream p-3 text-sm">
        <p><span className="text-muted">{t('renewals:col.result')}:</span> <b>{formatGrade(r.grade, r.grade_scale)}</b> {gradeName(r.grade_scale)}
          {r.threshold != null && <> · <span className="text-muted">{t('renewals:min')}</span> {Number(r.threshold).toFixed(2)}</>}</p>
        {r.below_threshold && <p className="mt-1 flex items-center gap-1 text-xs text-danger"><Icon name="alert" className="h-3.5 w-3.5" />{t('renewals:belowWarn')}</p>}
      </div>
      <Field className="mt-4" htmlFor="renewal-note" label={needsReason ? t('renewals:reasonRequired') : t('renewals:noteOptional')} error={error}>
        <Textarea id="renewal-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500}
          placeholder={t(`renewals:dialog.${decision}.placeholder`)} />
      </Field>
    </Dialog>
  );
}



// ============================================================================
// THE PAGE
// COPY ME: a review page with filters, groups and action buttons.
// ============================================================================
export default function RenewalsQueue() {
  const { t } = useTranslation();
  const [status, setStatus] = useState('');
  const [target, setTarget] = useState(null);
  const { data, error, loading, reload } = useApi('/renewals', status ? { status } : undefined);
  const counts = data?.counts || {};
  const rows = data?.renewals || [];
  // One card per programme, in the order the server sorted the rows.
  // Groups the rows by programme, so each programme gets one card.
  const programs = [...rows.reduce((m, r) => m.set(r.program_id, [...(m.get(r.program_id) || []), r]), new Map()).values()];



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      <PageHeader title={t('renewals:title')} subtitle={t('renewals:subtitle')} />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t('renewals:status.on_hold')} value={counts.on_hold || 0} icon="alert" iconTone="bad" hint={t('renewals:stat.onHold')} />
        <StatCard label={t('renewals:status.pending')} value={counts.pending || 0} icon="clock" iconTone="warn" hint={t('renewals:stat.pending')} />
        <StatCard label={t('renewals:status.renewed')} value={counts.renewed || 0} icon="check" iconTone="good" />
        <StatCard label={t('renewals:status.terminated')} value={counts.terminated || 0} icon="x" iconTone="info" />
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Chip key={f || 'all'} active={status === f} onClick={() => setStatus(f)}>
            {f ? t(`renewals:status.${f}`) : t('renewals:all')}{f && counts[f] ? ` (${counts[f]})` : ''}
          </Chip>
        ))}
      </div>

      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={5} />}
      {!error && !loading && rows.length === 0 && (
        <EmptyState icon="graduation" title={t('renewals:emptyTitle')} body={t('renewals:emptyBody')} />
      )}
      {!error && !loading && rows.length > 0 && (
        <div className="space-y-5">
        {programs.map((group) => (
        <Card key={group[0].program_id} className="overflow-x-auto">
          <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-3">
            <h2 className="font-semibold [overflow-wrap:anywhere]">{group[0].program_title}</h2>
            <span className="shrink-0 text-xs text-muted">{t('renewals:groupCount', { count: group.length })}</span>
          </div>
          <table className="w-full min-w-[860px] text-sm">
            <thead><tr className="label-caps border-b border-line text-left">
              <th className="px-4 py-3">{t('renewals:col.scholar')}</th>
              <th>{t('renewals:col.term')}</th>
              <th>{t('renewals:col.result')}</th>
              <th>{t('renewals:col.status')}</th>
              <th>{t('renewals:col.installments')}</th>
              <th className="px-4 text-right">{t('renewals:col.decide')}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {group.map((r) => {
                const canDecide = (r.application_status == null || r.application_status === 'approved') && !r.scholarship_terminated;
                const actions = canDecide ? (ACTIONS[r.status] || []) : [];
                return (
                <tr key={r.id} className={cx(r.status === 'on_hold' && 'bg-danger-soft/30')}>
                  <td className="px-4 py-3">
                    <Link to={`/provider/applicants/${r.application_id}`} className="font-medium hover:text-leaf">{r.student_name}</Link>
                  </td>
                  <td>
                    <p className="font-medium">{formatTerm(r.term)}</p>
                    <p className="text-xs text-muted">{formatDateTime(r.created_at)}</p>
                  </td>
                  <td>
                    <p className={cx('font-semibold', r.below_threshold && 'text-danger')}>{formatGrade(r.grade, r.grade_scale)}</p>
                    <p className="text-xs text-muted">{r.threshold != null ? t('renewals:minOf', { name: gradeName(r.grade_scale), v: Number(r.threshold).toFixed(2) }) : t('renewals:noMin')}</p>
                  </td>
                  <td>
                    <Pill tone={TONE[r.status]} dot>{t(`renewals:status.${r.status}`)}</Pill>
                    {r.decision_note && <p className="mt-1 max-w-[220px] truncate text-xs text-muted" title={r.decision_note}>“{r.decision_note}”</p>}
                  </td>
                  <td><Installments list={r.installments} /></td>
                  <td className="px-4 text-right">
                    <span className="inline-flex flex-wrap justify-end gap-1">
                      {actions.map((a) => (
                        <Button key={a} size="sm" variant={a === 'renew' ? 'primary' : a === 'terminate' ? 'danger-outline' : 'outline'}
                          onClick={() => setTarget({ renewal: r, decision: a })}>
                          {t(`renewals:action.${a}`)}
                        </Button>
                      ))}
                      {!actions.length && <span className="text-xs text-muted">{r.decided_at ? formatDate(r.decided_at) : '—'}</span>}
                    </span>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        ))}
        </div>
      )}
      <p className="mt-3 text-xs text-muted">{t('renewals:legend')}</p>
      <DecisionDialog key={target ? `${target.renewal.id}-${target.decision}` : 'none'} target={target}
        onClose={() => setTarget(null)} onDone={() => { setTarget(null); reload(); }} />
    </>
  );
}
