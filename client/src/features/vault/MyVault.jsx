/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑤ Document Vault with OCR Verification
 * FR: FR-DV-04 (vault list), FR-DV-03 (status pipeline + re-upload), FR-DV-06 (mobile)
 * FIGMA: H1-1 My documents · H1-7 Rejected document (inline reason + re-upload)
 * API: GET /api/documents
 * PURPOSE: One card per document kind with its status, the "N of 4 verified"
 *          progress, and the next action for each card (upload, check what we
 *          read, re-upload after rejection, view).
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { Banner, ErrorState, SkeletonCards, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { Button, Card, PageHeader, Pill, ProgressBar, StatCard } from '../../common/components/ui.jsx';
import { formatDate, formatNumber } from '../../common/lib/format.js';
import UploadDialog from './UploadDialog.jsx';
import { DocStatusPill, KINDS, formatBytes } from './vaultUi.jsx';






// ============================================================================
// MY DOCUMENTS
// CODE SEGMENT 310 - a page with a fixed list of slots, each empty or filled.
// ============================================================================
export default function MyVault() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();

  // Load the data from the server: GET /api/documents
  const { data, error, loading, reload } = useApi('/documents');
  const [upload, setUpload] = useState(null); // { kind?, replace? }

  const byKind = Object.fromEntries((data?.documents || []).map((d) => [d.kind, d]));
  const verified = data?.progress?.verified ?? 0;
  const inReview = (data?.documents || []).filter((d) => ['pending', 'processing'].includes(d.status)).length;
  const needsYou = (data?.documents || []).filter((d) => ['action_required', 'rejected'].includes(d.status)).length;


  const onDone = (doc) => {
    setUpload(null);
    reload();

    if (doc.status === 'action_required') {
      const count = (doc.mismatch || []).length;
      toast(t('vault:toast.mismatchBody', { kind: t(`vault:kind.${doc.kind}`) }), 'bad',
        { title: t('vault:toast.mismatchTitle', { count }), duration: 8000 });
      navigate(`/student/vault/${doc.id}`);
    } else {
      toast(t('vault:toast.uploaded', { kind: t(`vault:kind.${doc.kind}`) }));
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Document vault", with the button "Upload document" beside it. */}
      <PageHeader
        title={t('nav.documentVault')}
        subtitle={t('vault:list.subtitle')}
        actions={<Button onClick={() => setUpload({})}><Icon name="plus" /> {t('vault:list.upload')}</Button>}
      />

      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonCards count={4} className="grid gap-5 sm:grid-cols-2" />}

      {/* The main content (shown when the data is here). Only if `!error && !loading && data`. */}
      {!error && !loading && data && (
        <>
          {/* CODE SEGMENT 311 - (number cards) Number cards: "Documents verified", "In review", "Needs your attention". */}
          {/* Also copy from this page: verified, inReview, needsYou. */}
          <div className="mb-5 grid gap-4 sm:grid-cols-3">
            <StatCard label={t('vault:list.verified')} value={`${formatNumber(verified)} / ${formatNumber(KINDS.length)}`}>
              <ProgressBar className="mt-3" value={(verified / KINDS.length) * 100} />
            </StatCard>
            <StatCard label={t('vault:list.inReview')} value={formatNumber(inReview)} hint={t('vault:list.inReviewHint')} />

            {/* Number card "Needs your attention". */}
            <StatCard label={t('vault:list.needsYou')} value={formatNumber(needsYou)}
              hint={needsYou ? t('vault:list.needsYouHint') : t('vault:list.allGood')} hintTone={needsYou ? 'warn' : 'good'} />
          </div>
          {/* END OF COPY (number cards) */}

          {data.documents.length === 0 && (
            <Banner tone="info" icon="info" className="mb-5" title={t('vault:list.emptyTitle')}>
              {t('vault:list.emptyBody')}
            </Banner>
          )}

          {/* One block for every item in `KINDS`. */}
          <div className="grid gap-5 sm:grid-cols-2">
            {KINDS.map((kind) => {
              const d = byKind[kind];

              if (!d) {


                // What is shown on the screen: button "Upload now" and the text around it.
                return (
                  <div key={kind} className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-line bg-cream/40 px-5 py-8 text-center">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sage-soft text-leaf"><Icon name="file" className="h-5 w-5" /></div>
                    <p className="mt-3 font-semibold">{t(`vault:kind.${kind}`)}</p>
                    <p className="mt-1 text-xs text-muted">{t('vault:list.notUploaded')}</p>
                    <Button className="mt-4" size="sm" variant="amber" onClick={() => setUpload({ kind })}>{t('vault:list.uploadNow')}</Button>
                  </div>
                );
              }

              const mismatches = d.mismatch?.length || 0;


              // What is shown on the screen: card that shows "uploaded …".
              return (
                <Card key={kind} className={d.status === 'rejected' ? 'border-danger/30 p-5' : d.status === 'action_required' ? 'border-amber/40 p-5' : 'p-5'}>
                  {/* The part that shows "uploaded …". */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-display text-lg font-semibold">{t(`vault:kind.${kind}`)}</p>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {d.file_name} · {formatBytes(d.file_size_bytes)} · {t('vault:list.uploadedOn', { date: formatDate(d.created_at) })}
                      </p>
                    </div>
                    <DocStatusPill status={d.status} />
                  </div>

                  {/* Message box: "Tell us which value is correct before it goes…". Only if `d.status ===
                      'action_required'`. */}
                  {d.status === 'action_required' && (
                    <Banner tone="warn" className="mt-4" title={t('vault:list.mismatchTitle', { count: mismatches })}>
                      {t('vault:list.mismatchBody')}
                    </Banner>
                  )}

                  {/* Message box: "Why it was rejected". Only if `d.status === 'rejected'`. */}
                  {d.status === 'rejected' && (
                    <Banner className="mt-4" title={t('vault:list.rejectedTitle')}>{d.reject_reason}</Banner>
                  )}
                  {d.status === 'pending' && <p className="mt-4 text-sm text-amber-ink">{t('vault:list.pendingNote')}</p>}
                  {d.status === 'verified' && (
                    <p className="mt-4 flex items-center gap-1.5 text-sm text-leaf">
                      <Icon name="shield" className="h-4 w-4" /> {t('vault:list.verifiedNote', { date: formatDate(d.reviewed_at) })}
                    </p>
                  )}

                  {/* Buttons: "Check what we read", "Re-upload", "View", "Replace". */}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {d.status === 'action_required' && <Button size="sm" to={`/student/vault/${d.id}`}>{t('vault:list.checkRead')}</Button>}
                    {d.status === 'rejected' && <Button size="sm" onClick={() => setUpload({ kind, replace: true })}>{t('vault:list.reupload')}</Button>}
                    <Button size="sm" variant="outline" to={`/student/vault/${d.id}`}>{t('actions.view')}</Button>
                    {d.status !== 'rejected' && (
                      <Button size="sm" variant="ghost" onClick={() => setUpload({ kind, replace: true })}>{t('vault:list.replace')}</Button>
                    )}
                    {mismatches > 0 && d.status !== 'action_required' && <Pill tone="warn">{t('vault:list.resolvedMismatch')}</Pill>}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}



      {/* CODE SEGMENT 312 - (pop-up) Pop-up window. Open when `Boolean(upload` is true. */}
      {/* Also copy from this page: upload, setUpload, onDone. */}
      <UploadDialog
        open={Boolean(upload)}
        initialKind={upload?.kind}
        forceReplace={Boolean(upload?.replace)}
        onClose={() => setUpload(null)}
        onDone={onDone}
      />
      {/* END OF COPY (pop-up) */}
    </>
  );
}
