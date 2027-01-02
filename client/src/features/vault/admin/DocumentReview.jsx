/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑤ Document Vault with OCR Verification
 * FR: FR-DV-05 (admin verify / reject with reason)
 * FIGMA: H1-9 Admin document review
 * API: GET /api/documents/:id · POST /api/documents/:id/verify · POST /api/documents/:id/reject
 *      GET /api/documents/queue (next item)
 * PURPOSE: The scan beside every OCR field and the student's stored value,
 *          the student's own mismatch choices, the full history, and the
 *          decision: verify, or reject with a required reason (≥ 5 chars, quick
 *          reason chips). After deciding, jumps to the next item in the queue.
 */
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../../common/api/client.js';
import { useApi } from '../../../common/api/useApi.js';
import { Banner, ErrorState, SkeletonRows, useToast } from '../../../common/components/Feedback.jsx';
import Icon from '../../../common/components/Icon.jsx';
import { Button, Card, Chip, Field, Pill, Textarea, cx } from '../../../common/components/ui.jsx';
import { formatDateTime } from '../../../common/lib/format.js';
import { FilePreview, eventLabel } from '../DocumentDetail.jsx';
import { DocStatusPill, fieldValue, formatBytes } from '../vaultUi.jsx';






// ============================================================================
// SETTINGS
// ============================================================================
const PROFILE_KEY = { full_name: 'name', date_of_birth: 'date_of_birth', cgpa: 'cgpa', institution: 'institution', monthly_income: 'monthly_income' };



// COPY ME: a new ready reason for rejecting: add its key here and the text in the vault locale files.
const QUICK = ['blurry', 'wrongDoc', 'expired', 'incomeMismatch', 'cropped'];






// ============================================================================
// ADMIN: CHECK ONE DOCUMENT
// ============================================================================
export default function DocumentReview() {
  const { id } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();

  // Load the data from the server: GET /api/documents/{id}
  const { data, error, loading, reload } = useApi(`/documents/${id}`);
  // Remembered while the page is open (changing one redraws it): reason, busy, actionError.
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);


  // Runs when the page opens and when id changes.
  useEffect(() => {
    setReason('');
    setActionError(null);
    setBusy(null);
  }, [id]);

  // Loading failed: show the error and a "try again" button.
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data) return <SkeletonRows rows={6} />;

  const d = data.document;
  const p = data.profile || {};
  const mismatchByField = Object.fromEntries((d.mismatch || []).map((m) => [m.field, m]));
  const fields = Object.keys(d.ocr_fields || {});
  const decidable = ['pending', 'action_required'].includes(d.status) && !d.superseded_at && !d.deleted_at;



  // ==========================================================================
  // DECIDE AND GO TO THE NEXT ONE
  // ==========================================================================
  const goNext = async () => {
    try {
      const q = await api('/documents/queue', { query: { limit: 5 } });
      const next = q.items.find((x) => String(x.id) !== String(id));
      navigate(next ? `/admin/documents/${next.id}` : '/admin/documents');
    } catch {
      navigate('/admin/documents');
    }
  };



  // COPY ME: verify / reject on a detail page.
  // COPY ME documents 5/5 (page): send the decision. The reason box and the buttons are lower, under "Verify document".
  const decide = async (kind) => {
    setBusy(kind); setActionError(null);

    try {
      if (kind === 'verify') await api(`/documents/${id}/verify`, { method: 'POST' });
      else await api(`/documents/${id}/reject`, { method: 'POST', body: { reason: reason.trim() } });
      toast(t(kind === 'verify' ? 'vault:review.verifiedToast' : 'vault:review.rejectedToast'));
      setReason('');
      await goNext();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(null);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Buttons: "Verification queue", "Next in queue". */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => navigate('/admin/documents')} className="inline-flex min-h-[36px] items-center gap-1 text-sm text-muted hover:text-forest">
          <Icon name="chevronLeft" /> {t('vault:queue.title')}
        </button>
        <Button size="sm" variant="outline" onClick={goNext}>{t('vault:review.skip')} <Icon name="chevronRight" /></Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        <Card className="h-fit p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="min-w-0"><p className="truncate font-semibold">{d.file_name}</p>
              <p className="text-xs text-muted">{formatBytes(d.file_size_bytes)} · {formatDateTime(d.created_at)} · OCR: {d.ocr_provider || '—'}</p></div>
            <DocStatusPill status={d.status} />
          </div>
          <FilePreview doc={d} />
        </Card>

        {/* The part that shows "Document". */}
        <div className="space-y-5">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-sage text-sm font-bold text-forest">{(d.student_name || '?').slice(0, 1)}</div>
              <div className="min-w-0"><p className="font-display text-lg font-semibold">{d.student_name}</p>
                <p className="truncate text-xs text-muted">{d.student_email}{p.cgpa ? ` · CGPA ${fieldValue('cgpa', p.cgpa)}` : ''}</p></div>
            </div>
            <p className="mt-3 text-sm"><span className="label-caps">{t('vault:review.kind')}</span> {t(`vault:kind.${d.kind}`)}</p>
          </Card>

          {/* One block for every item in `fields`. */}
          <Card className="overflow-hidden">
            <div className="grid grid-cols-[1fr_auto_1fr] gap-3 border-b border-line bg-sage-soft/60 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-forest/80">
              <span>{t('vault:detail.extracted')}</span><span /><span className="text-right">{t('vault:review.profile')}</span>
            </div>
            {fields.length === 0 && <p className="px-5 py-6 text-sm text-muted">{t('vault:detail.noFields')}</p>}

            {fields.map((f) => {
              const m = mismatchByField[f];
              const profileVal = m ? m.profile_value : p[PROFILE_KEY[f]];


              // What is shown on the screen.
              return (
                <div key={f} className={cx('border-b border-line px-5 py-3 last:border-0', m && 'bg-amber-soft/40')}>
                  <p className="label-caps">{t(`vault:field.${f}`, { defaultValue: f })}</p>
                  <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm">
                    <span className={cx('font-medium', m && 'text-amber-ink')}>{fieldValue(f, d.ocr_fields[f])}</span>
                    {m ? <Icon name="alert" className="h-4 w-4 text-amber-ink" />
                      : PROFILE_KEY[f] ? <Icon name="check" className="h-4 w-4 text-leaf" /> : <Icon name="minus" className="h-4 w-4 text-muted" />}
                    <span className={cx('text-right', m ? 'text-amber-ink' : 'text-muted')}>{PROFILE_KEY[f] || m ? fieldValue(f, profileVal) : '—'}</span>
                  </div>
                  {m?.resolution && (
                    <p className="mt-1.5 text-xs text-muted">{t('vault:review.studentChose', { choice: t(`vault:detail.use.${m.resolution}`) })}</p>
                  )}
                </div>
              );
            })}
          </Card>

          {/* Card "Decision". */}
          <Card className="p-5">
            <h2 className="text-lg font-semibold">{t('vault:review.decision')}</h2>
            {!decidable && <p className="mt-2 text-sm text-muted">{t('vault:review.alreadyDecided', { status: t(`vault:status.${d.status}`) })}</p>}
            {d.status === 'action_required' && decidable && (
              <Banner tone="warn" className="mt-3">{t('vault:review.awaitingStudent')}</Banner>
            )}

            {/* Buttons: "Verify document", "Reject with reason". Only if `decidable`. */}
            {decidable && (
              <div className="mt-3 space-y-3">
                <Button className="w-full bg-leaf hover:bg-leaf/90" loading={busy === 'verify'} disabled={Boolean(busy)} onClick={() => decide('verify')}>
                  <Icon name="check" /> {t('vault:review.verify')}
                </Button>

                {/* Field "Rejection reason". */}
                <Field label={t('vault:review.reason')} hint={t('vault:review.reasonHint')} htmlFor="reject-reason">
                  <Textarea id="reject-reason" className="min-h-[88px]" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('vault:review.reasonPlaceholder')} />
                </Field>
                <div className="flex flex-wrap gap-2">
                  {QUICK.map((q) => <Chip key={q} onClick={() => setReason(t(`vault:review.quick.${q}`))}>{t(`vault:review.quickLabel.${q}`)}</Chip>)}
                </div>

                {/* Button "Reject with reason": runs decide(). */}
                <Button className="w-full" variant="danger-outline" loading={busy === 'reject'} disabled={Boolean(busy) || reason.trim().length < 5} onClick={() => decide('reject')}>
                  {t('vault:review.reject')}
                </Button>
              </div>
            )}

            {/* Message box. Only if `actionError`. */}
            {actionError && <Banner className="mt-3">{actionError.message}</Banner>}
          </Card>

          {/* Card "Verification history". */}
          <Card className="p-5">
            <h2 className="text-lg font-semibold">{t('vault:detail.history')}</h2>



            {/* COPY ME (list): One list item for every item in `data.events || []`. */}
            {/* Also copy from this page: data. */}
            <ol className="mt-3 space-y-2.5">
              {(data.events || []).map((e, i) => (
                <li key={i} className="text-sm">
                  <span className="font-medium">{eventLabel(t, e.note)}</span>
                  <span className="text-xs text-muted"> · {formatDateTime(e.created_at)}{e.actor_name ? ` · ${e.actor_name}` : ''}</span>
                  {String(e.note || '').includes(':') && <p className="font-mono text-[11px] text-muted">{e.note}</p>}
                </li>
              ))}
            </ol>
            {/* END OF COPY (list) */}



            {d.reject_reason && <Pill tone="bad" className="mt-3">{d.reject_reason}</Pill>}
          </Card>
        </div>
      </div>
    </>
  );
}
