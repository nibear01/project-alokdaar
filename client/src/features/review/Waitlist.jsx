/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ③ Application Review & Smart Selection
 * FR: FR-RS-08 (waitlist order, manual promote / reorder, auto-promotion banner)
 * FIGMA: N1-8 Waitlist & auto-promotion
 * API: GET /api/programs/:id/waitlist · PUT /api/programs/:id/waitlist/reorder ·
 *      POST /api/programs/:id/waitlist/:applicationId/promote
 * PURPOSE: Ordered waitlist. Moving a row sends the full new order (the server
 *          rejects partial lists). Promote approves into a free seat; a
 *          duplicate-aid conflict asks for a force reason, as in the decide flow.
 */
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, Field, Input, PageHeader, Pill } from '../../common/components/ui.jsx';
import { Banner, EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import Icon from '../../common/components/Icon.jsx';
import { displayName, formatDate, formatNumber } from '../../common/lib/format.js';
import { useAreaBase } from './shared.jsx';






// ============================================================================
// WAITLIST PAGE
// CODE SEGMENT 300 - a list whose order can be changed and saved.
// ============================================================================
export default function Waitlist() {
  const { programId } = useParams();
  const { t } = useTranslation();
  const toast = useToast();
  const base = useAreaBase();

  // Load the data from the server: GET /api/programs/{programId}/waitlist
  const { data, error, loading, reload, setData } = useApi(`/programs/${programId}/waitlist`);

  // Load the data from the server: GET /api/programs/{programId}
  const program = useApi(`/programs/${programId}`);
  // Remembered while the page is open (changing one redraws it): promoting, reason, busy.
  const [promoting, setPromoting] = useState(null); // { row, conflict }
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const p = program.data?.program ?? program.data;
  const rows = data?.waitlist || [];
  const seatsFree = p ? Number(p.seats_available ?? 0) : 0;



  // ==========================================================================
  // CHANGE THE ORDER
  // ==========================================================================
  // Optimistic update: the list moves at once, and the old order comes back if the server refuses. dir is -1 (up) or +1 (down).
  const move = async (index, dir) => {
    const next = [...rows];
    const [row] = next.splice(index, 1);
    next.splice(index + dir, 0, row);
    const before = data;
    setData({ ...data, waitlist: next.map((r, i) => ({ ...r, position: i + 1 })) });

    try {
      await api(`/programs/${programId}/waitlist/reorder`, { method: 'PUT', body: { application_ids: next.map((r) => Number(r.application_id)) } });
    } catch (err) {
      setData(before);
      toast(err.message, 'bad');
    }
  };


  const closeConflict = () => {
    setPromoting(null);
    setReason('');
  };



  // ==========================================================================
  // PROMOTE A STUDENT
  // ==========================================================================
  const promote = async (row, forceReason) => {
    setBusy(true);

    try {
      await api(`/programs/${programId}/waitlist/${row.application_id}/promote`, { method: 'POST', body: forceReason ? { force_reason: forceReason } : {} });
      toast(t('review:waitlist.promoted', { name: displayName(row.student_name) }));
      closeConflict();
      reload(); program.reload();
    } catch (err) {
      if (err.code === 'DUPLICATE_AID') setPromoting({ row, conflict: err });
      else { toast(err.message, 'bad'); closeConflict(); }
    } finally {
      setBusy(false);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Waitlist", with the button "Review queue" beside it. */}
      <PageHeader title={t('review:waitlist.title')} subtitle={p ? p.title : ' '}
        actions={<Button variant="outline" size="sm" to={`${base}/review/${programId}`}><Icon name="chevronLeft" className="h-3.5 w-3.5" /> {t('nav.reviewQueue')}</Button>} />
      {seatsFree > 0 && rows.length > 0 && (
        <Banner tone="info" icon="info" className="mb-4" title={t('review:waitlist.seatsFree', { n: formatNumber(seatsFree) })}>{t('review:waitlist.seatsFreeBody')}</Banner>
      )}

      {/* Message box: "If an approved student withdraws, the student at…". */}
      <Banner tone="good" icon="refresh" className="mb-5">{t('review:waitlist.autoNote')}</Banner>
      {error && <ErrorState error={error} onRetry={reload} />}

      {/* Still loading: show grey placeholders. */}
      {!error && loading && <SkeletonRows rows={3} />}
      {!error && !loading && rows.length === 0 && <EmptyState icon="list" title={t('review:waitlist.empty')} />}



      {/* CODE SEGMENT 301 - (list) One card for every item in `rows`. */}
      {/* Also copy from this page: rows, move, base, busy, promoting, setReason, setPromoting, promote. */}
      <ol className="space-y-3">
        {rows.map((r, i) => (
          <Card as="li" key={r.application_id} className="flex flex-wrap items-center gap-4 p-4">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-cream font-display text-lg font-semibold">{formatNumber(r.position)}</span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{displayName(r.student_name)}</p>
              <p className="text-xs text-muted">{t('review:waitlist.meta', { rank: r.rank != null ? formatNumber(r.rank) : '—', score: formatNumber(Number(r.score || 0), 1), date: formatDate(r.waitlisted_at) })}</p>
            </div>
            {r.duplicate_aid && <Pill tone="warn" icon="alert">{t('review:queue.duplicate')}</Pill>}
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t('review:waitlist.up')}><Icon name="arrowUp" /></Button>
              <Button size="sm" variant="ghost" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label={t('review:waitlist.down')}><Icon name="arrowDown" /></Button>
            </div>
            <Button size="sm" variant="outline" to={`${base}/applicants/${r.application_id}`}>{t('actions.open')}</Button>
            <Button size="sm" disabled={busy} loading={busy && promoting?.row === r} onClick={() => { setReason(''); setPromoting({ row: r }); promote(r); }}>{t('review:waitlist.promote')}</Button>
          </Card>
        ))}
      </ol>
      {/* END OF COPY (list) */}



      {/* CODE SEGMENT 302 - (pop-up) Pop-up window: "… already receives another scholarship". Open when
          `Boolean(promoting.conflict` is true. Buttons: "Cancel", "Promote". */}
      {/* Also copy from this page: promoting, closeConflict, busy, reason, promote, setReason. */}
      <Dialog open={Boolean(promoting?.conflict)} onClose={closeConflict} icon="alert" tone="warn"
        title={t('review:decide.conflictTitle', { name: displayName(promoting?.row?.student_name) })}
        footer={(
          <>
            <Button variant="outline" onClick={closeConflict}>{t('actions.cancel')}</Button>
            <Button loading={busy} disabled={busy || reason.trim().length < 3} onClick={() => promote(promoting.row, reason.trim())}>{t('review:waitlist.promote')}</Button>
          </>
        )}>
        <p className="text-muted">{promoting?.conflict?.message}</p>

        {/* Field "Reason for approving anyway". */}
        <Field label={t('review:decide.forceReason')} htmlFor="wl-force" className="mt-4">
          <Input id="wl-force" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('review:decide.forcePlaceholder')} />
        </Field>
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </>
  );
}
