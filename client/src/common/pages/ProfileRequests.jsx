/**
 * OWNER: Common (My profile)
 * ROUTE: /admin/profile-requests
 * API:   GET /api/admin/profile-requests?status=…, POST /api/admin/profile-requests/:id/decide
 * PURPOSE: Admin queue of student profile changes (name, phone, district,
 *          upazila, education level, institution). Approve applies them;
 *          reject needs a short note that is sent to the student.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { useApi } from '../api/useApi.js';
import { Button, Card, Chip, Field, PageHeader, Pill, Textarea } from '../components/ui.jsx';
import { EmptyState, ErrorState, SkeletonRows, useToast } from '../components/Feedback.jsx';
import Dialog from '../components/Dialog.jsx';
import Icon from '../components/Icon.jsx';
import { displayName, formatDateTime, initials } from '../lib/format.js';
import { ChangeList } from './ProfileChange.jsx';






// ============================================================================
// FILTERS AND COLOURS
// ============================================================================
const STATUSES = ['pending', 'approved', 'rejected'];
const TONE = { pending: 'warn', approved: 'good', rejected: 'bad', cancelled: 'neutral' };






// ============================================================================
// ADMIN PAGE: APPROVE OR REJECT CHANGES
// CODE SEGMENT 206 - any approve / reject page: list, filter by status, two buttons and a reason pop-up.
// ============================================================================
export default function ProfileRequests() {
  const { t } = useTranslation();
  const toast = useToast();
  const [status, setStatus] = useState('pending');

  // Load the data from the server: GET /api/admin/profile-requests
  const { data, error, loading, reload } = useApi('/admin/profile-requests', { status });
  // Remembered while the page is open (changing one redraws it): busyId, rejecting, note.
  const [busyId, setBusyId] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [note, setNote] = useState('');


  // Sends the decision, shows a message and loads the list again.
  const decide = async (r, decision, reason) => {
    setBusyId(r.id);

    try {
      await api(`/admin/profile-requests/${r.id}/decide`, { method: 'POST', body: { decision, note: reason || undefined } });
      toast(decision === 'approve' ? t('profile.admin.approvedToast', { name: displayName(r.student_name) }) : t('profile.admin.rejectedToast'));
      setRejecting(null);
      setNote('');
      reload();
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      setBusyId(null);
    }
  };


  const list = data?.requests || [];



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Profile changes". */}
      <PageHeader title={t('profile.admin.title')} subtitle={t('profile.admin.subtitle')} />
      <div className="mb-4 flex flex-wrap gap-2">
        {STATUSES.map((s) => (
          <Chip key={s} active={status === s} onClick={() => setStatus(s)}>
            {t(`profile.admin.status.${s}`)}{s === 'pending' && data?.pending > 0 ? ` (${data.pending})` : ''}
          </Chip>
        ))}
      </div>

      {/* Checked from top to bottom: loading failed → `loading` → nothing to show → otherwise the last one. */}
      {error ? <ErrorState error={error} onRetry={reload} />
        : loading ? <Card className="p-6"><SkeletonRows rows={4} /></Card>
          : list.length === 0 ? (
            <EmptyState icon="checkCheck" title={t(status === 'pending' ? 'profile.admin.emptyPending' : 'profile.admin.empty')} />
          ) : (
            <div className="space-y-3">
              {/* One card for every item in `list`. */}
              {list.map((r) => (
                <Card key={r.id} className="flex flex-col gap-4 p-5 lg:flex-row lg:items-start">
                  <div className="flex min-w-0 items-start gap-3 lg:w-64 lg:shrink-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage text-sm font-semibold text-forest">{initials(r.student_name)}</span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{displayName(r.student_name)}</p>
                      <p className="truncate text-xs text-muted">{r.student_email}</p>
                      <p className="mt-1 text-xs text-muted">{formatDateTime(r.created_at)}</p>
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <ChangeList changes={r.changes} previous={r.previous} />
                    {r.reason && <p className="mt-2 rounded-lg bg-cream px-3 py-2 text-sm"><span className="text-muted">{t('profile.admin.reason')}: </span>{r.reason}</p>}
                    {r.status !== 'pending' && (
                      <p className="mt-2 text-xs text-muted">
                        {t('profile.admin.decidedBy', { name: displayName(r.reviewer_name || '—'), when: formatDateTime(r.decided_at) })}

                        {/* Two versions: the first if `r.review_note`, otherwise the second. */}
                        {r.review_note ? ` · “${r.review_note}”` : ''}
                      </p>
                    )}
                  </div>

                  {/* Buttons: "Reject", "Approve". */}
                  <div className="flex shrink-0 items-center gap-2">
                    {r.status === 'pending' ? (
                      <>
                        <Button size="sm" variant="danger-outline" disabled={busyId === r.id} onClick={() => { setRejecting(r); setNote(''); }}>{t('profile.admin.reject')}</Button>
                        <Button size="sm" loading={busyId === r.id} onClick={() => decide(r, 'approve')}><Icon name="check" className="h-4 w-4" /> {t('profile.admin.approve')}</Button>
                      </>
                    ) : <Pill tone={TONE[r.status]}>{t(`profile.admin.status.${r.status}`)}</Pill>}
                  </div>
                </Card>
              ))}
            </div>
          )}



      {/* CODE SEGMENT 207 - (pop-up) Pop-up window: "Reject …'s change?". Open when `Boolean(rejecting` is true. Buttons:
          "Cancel", "Reject". */}
      {/* Also copy from this page: rejecting, setRejecting, note, busyId, decide, setNote. */}
      <Dialog open={Boolean(rejecting)} onClose={() => setRejecting(null)} icon="alert" tone="bad"
        title={t('profile.admin.rejectTitle', { name: displayName(rejecting?.student_name || '') })}
        footer={(
          <>
            <Button variant="outline" onClick={() => setRejecting(null)}>{t('actions.cancel')}</Button>
            <Button variant="danger" disabled={!note.trim()} loading={busyId === rejecting?.id} onClick={() => decide(rejecting, 'reject', note.trim())}>{t('profile.admin.reject')}</Button>
          </>
        )}>
        {/* Field "Reason (sent to the student)". */}
        <Field label={t('profile.admin.noteLabel')} htmlFor="pr-note" hint={t('profile.admin.noteHint')}>
          <Textarea id="pr-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </>
  );
}
