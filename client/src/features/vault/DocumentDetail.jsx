/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑤ Document Vault with OCR Verification
 * FR: FR-DV-02 (OCR compare + student confirm), FR-DV-03 (re-upload), FR-DV-01 (delete)
 * FIGMA: H1-4 OCR result & comparison · H1-6 Document preview · H1-7 Rejected document
 * API: GET /api/documents/:id · POST /api/documents/:id/confirm · DELETE /api/documents/:id
 * PURPOSE: "Check what we read": extracted values beside the student's profile,
 *          one choice per mismatched field (the profile is never silently
 *          rewritten), plus preview, verification history, replace and delete.
 */
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import Dialog from '../../common/components/Dialog.jsx';
import HoldButton from '../../common/components/HoldButton.jsx';
import { Banner, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { Button, Card, Pill, cx } from '../../common/components/ui.jsx';
import { formatDateTime } from '../../common/lib/format.js';
import UploadDialog from './UploadDialog.jsx';
import { DocStatusPill, fieldValue, formatBytes } from './vaultUi.jsx';






// ============================================================================
// HELPERS
// ============================================================================
/** Fields the server actually compares with the profile (services/ocr.js compareToProfile). */
export const COMPARED = ['full_name', 'date_of_birth', 'cgpa', 'institution', 'monthly_income'];




export function eventLabel(t, note) {
  const key = String(note || '').split(':')[0].trim();
  return t(`vault:event.${key}`, { defaultValue: note || '' });
}






// ============================================================================
// SHOW THE FILE
// CODE SEGMENT 307 - show a picture or PDF inside the page.
// ============================================================================
export function FilePreview({ doc }) {
  const { t } = useTranslation();
  const rawUrl = typeof doc.file_url === 'string' ? doc.file_url.trim() : '';
  const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
  const isDev = !safeUrl || safeUrl.includes('dev.alokdaar.local') || safeUrl.includes('example.com');
  const isImage = doc.mime_type?.startsWith('image/');

  if (isDev) {


    // What is shown on the screen.
    return (
      <div className="photo flex aspect-[4/3] items-center justify-center rounded-xl text-center">
        <div className="max-w-[16rem] rounded-xl bg-surface/90 px-4 py-3 text-xs text-muted">
          <Icon name="file" className="mx-auto mb-1 h-5 w-5" />
          {t('vault:detail.devPreview')}
        </div>
      </div>
    );
  }

  const openLink = (
    <a href={safeUrl} target="_blank" rel="noreferrer"
      className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-leaf hover:underline">
      <Icon name="file" className="h-4 w-4" /> {t(isImage ? 'vault:detail.openImage' : 'vault:detail.openPdf')}
    </a>
  );

  if (isImage) {


    // What is shown on the screen.
    return (
      <div>
        <a href={safeUrl} target="_blank" rel="noreferrer" title={t('vault:detail.openImage')}>
          <img src={safeUrl} alt={doc.file_name} className="w-full cursor-zoom-in rounded-xl border border-line object-contain" />
        </a>
        {openLink}
      </div>
    );
  }

  // PDFs render inline (browser viewer); the link opens them full-size in a new tab.
  return (
    <div>
      <iframe src={safeUrl} title={doc.file_name}
        className="h-[28rem] w-full rounded-xl border border-line bg-cream/50" />
      {openLink}
    </div>
  );
}






// ============================================================================
// THE PAGE
// ============================================================================
export default function DocumentDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();

  // Load the data from the server: GET /api/documents/{id}
  const { data, error, loading, reload } = useApi(`/documents/${id}`);
  // Remembered while the page is open (changing one redraws it): choices, saving, saveError, confirmDelete,
  // upload.
  const [choices, setChoices] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [upload, setUpload] = useState(false);


  // Runs when the page opens and when id changes.
  useEffect(() => {
    setChoices({});
    setSaveError(null);
    setConfirmDelete(false);
    setUpload(false);
  }, [id]);

  // Loading failed: show the error and a "try again" button.
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data) return <SkeletonRows rows={6} />;

  const d = data.document;
  const mismatch = d.mismatch || [];
  const mismatchByField = Object.fromEntries(mismatch.map((m) => [m.field, m]));
  const fields = Object.keys(d.ocr_fields || {});
  const needsConfirm = d.status === 'action_required';
  const allChosen = mismatch.every((m) => choices[m.field]);



  // ==========================================================================
  // CONFIRM THE DATA AND DELETE THE FILE
  // ==========================================================================
  const confirm = async () => {
    setSaving(true); setSaveError(null);

    try {
      await api(`/documents/${id}/confirm`, { method: 'POST', body: { resolutions: choices } });
      toast(t('vault:toast.confirmed'));
      reload();
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  };


  // Sends DELETE /api/documents/{id} to the server.
  const remove = async () => {
    setSaving(true);

    try {
      await api(`/documents/${id}`, { method: 'DELETE' });
      toast(t('vault:toast.deleted'));
      navigate('/student/vault');
    } catch (err) {
      setSaveError(err); setConfirmDelete(false); setSaving(false);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      <button type="button" onClick={() => navigate('/student/vault')} className="mb-2 inline-flex min-h-[36px] items-center gap-1 text-sm text-muted hover:text-forest">
        <Icon name="chevronLeft" /> {t('nav.documentVault')}
      </button>

      {/* Block "Check what we read". */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold">{needsConfirm ? t('vault:detail.checkTitle') : t(`vault:kind.${d.kind}`)}</h1>
          <p className="mt-1 text-sm text-muted">
            {needsConfirm ? t('vault:detail.checkSubtitle', { kind: t(`vault:kind.${d.kind}`) }) : `${d.file_name} · ${formatBytes(d.file_size_bytes)}`}
          </p>
        </div>
        <DocStatusPill status={d.status} />
      </div>

      {/* The part that shows "Choose the correct value for each highlighted…". Only if `needsConfirm`. */}
      {needsConfirm && (
        <div className="mb-5 flex items-start gap-4 rounded-2xl border-2 border-danger bg-danger-soft px-5 py-4 text-danger shadow-sm" role="alert">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-danger text-white">
            <Icon name="alert" className="h-6 w-6" strokeWidth={2.5} />
          </span>

          {/* The part that shows "Choose the correct value for each highlighted…". */}
          <div>
            <p className="text-lg font-bold">{t('vault:detail.mismatchBanner', { count: mismatch.length })}</p>
            <p className="mt-0.5 text-sm font-medium text-danger/90">{t('vault:detail.mismatchBannerBody')}</p>
          </div>
        </div>
      )}

      {/* Message box: "Why it was rejected". Only if `d.status === 'rejected'`. */}
      {d.status === 'rejected' && (
        <Banner className="mb-5" title={t('vault:list.rejectedTitle')}
          action={<Button size="sm" onClick={() => setUpload(true)}>{t('vault:list.reupload')}</Button>}>
          {d.reject_reason}
        </Banner>
      )}

      {/* Message box: "Reading your document…". Only if `d.status === 'processing'`. */}
      {d.status === 'processing' && (
        <Banner tone="info" icon="clock" className="mb-5" title={t('vault:upload.reading')}
          action={<Button size="sm" variant="outline" onClick={reload}>{t('actions.retry')}</Button>}>
          {t('vault:detail.processingBody')}
        </Banner>
      )}

      {/* The part that shows "Replace". */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card className="h-fit p-4">
          <div className="mb-3 flex items-center justify-between text-sm">
            <span className="truncate font-medium">{d.file_name}</span>
            <span className="shrink-0 whitespace-nowrap text-xs text-muted">{formatBytes(d.file_size_bytes)}</span>
          </div>
          <FilePreview doc={d} />

          {/* Buttons: "Replace", "Delete". */}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setUpload(true)}><Icon name="refresh" /> {t('vault:list.replace')}</Button>
            <Button size="sm" variant="danger-outline" onClick={() => setConfirmDelete(true)}>{t('vault:detail.delete')}</Button>
          </div>
        </Card>

        {/* The part that shows "Extracted from the document". */}
        <div className="space-y-5">
          <Card className="overflow-hidden">
            <div className="flex justify-between border-b border-line bg-sage-soft/60 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-forest/80">
              <span>{t('vault:detail.extracted')}</span>
              <span>{t('vault:detail.entered')}</span>
            </div>
            {fields.length === 0 && <p className="px-5 py-6 text-sm text-muted">{t('vault:detail.noFields')}</p>}

            {/* One block for every item in `fields`. */}
            {fields.map((f) => {
              const m = mismatchByField[f];


              // What is shown on the screen.
              return (
                <div key={f} className={cx('border-b border-line px-5 py-4 last:border-0', m && !m.resolution && 'border-l-4 border-l-danger bg-danger-soft/50')}>
                  <p className="label-caps">{t(`vault:field.${f}`, { defaultValue: f })}</p>

                  {/* The part that shows "Same as profile" / "Not in your profile". */}
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
                    <p className={cx('font-medium', m && !m.resolution && 'font-semibold text-danger')}>{fieldValue(f, d.ocr_fields[f])}</p>
                    {m ? <Pill tone={m.resolution ? 'neutral' : 'bad'} icon="alert" className={m.resolution ? '' : '!bg-danger px-3 py-1 text-sm font-semibold !text-white'}>{t('vault:detail.mismatch')}</Pill>
                      : COMPARED.includes(f) ? <Pill tone="good" icon="check">{t('vault:detail.match')}</Pill>
                        : <Pill tone="neutral">{t('vault:detail.readOnly')}</Pill>}
                    <p className={cx('text-right text-sm', m && !m.resolution ? 'font-semibold text-danger' : 'text-muted')}>
                      {m ? fieldValue(f, m.profile_value) : COMPARED.includes(f) ? t('vault:detail.sameAsProfile') : t('vault:detail.notInProfile')}
                    </p>
                  </div>

                  {/* The same button repeated for each item of the list below. Only if `m && needsConfirm`. */}
                  {m && needsConfirm && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t(`vault:field.${f}`, { defaultValue: f })}>
                      {/* The same button repeated for each item of this list. */}
                      {['document', 'profile'].map((opt) => (
                        <button key={opt} type="button" role="radio" aria-checked={choices[f] === opt}
                          onClick={() => setChoices((c) => ({ ...c, [f]: opt }))}
                          className={cx('rounded-xl border px-3 py-2.5 text-left text-sm transition-colors',
                            choices[f] === opt ? 'border-leaf bg-sage-soft' : 'border-line bg-surface hover:border-forest/30')}>
                          <span className="block font-medium">{fieldValue(f, opt === 'document' ? m.document_value : m.profile_value)}</span>
                          <span className="text-xs text-muted">{t(`vault:detail.use.${opt}`)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {m?.resolution && <p className="mt-2 text-xs text-muted">{t('vault:detail.resolvedAs', { choice: t(`vault:detail.use.${m.resolution}`) })}</p>}
                </div>
              );
            })}

            {/* Buttons: "Edit my records instead", "Confirm & send for verification". Only if `needsConfirm`. */}
            {needsConfirm && (
              <div className="space-y-3 border-t border-line bg-cream/40 px-5 py-4">
                {saveError && <Banner>{saveError.message}</Banner>}
                {!allChosen && (
                  <p className="flex items-start gap-2 text-sm text-amber-ink">
                    <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
                    {t('vault:detail.chooseLeft', { count: mismatch.filter((m) => !choices[m.field]).length })}
                  </p>
                )}

                {/* Buttons: "Edit my records instead", "Confirm & send for verification". */}
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" to="/student/records">{t('vault:detail.editProfile')}</Button>
                  <Button className="flex-1" loading={saving} disabled={!allChosen} onClick={confirm}>{t('vault:detail.confirm')}</Button>
                </div>
              </div>
            )}
          </Card>

          {/* Card "Verification history". */}
          <Card className="p-5">
            <h2 className="text-lg font-semibold">{t('vault:detail.history')}</h2>



            {/* CODE SEGMENT 308 - (list) One list item for every item in `data.events || []`. */}
            {/* Also copy from this page: data. */}
            <ol className="mt-3 space-y-3">
              {(data.events || []).map((e, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full',
                    e.to_status === 'verified' ? 'bg-leaf' : e.to_status === 'rejected' ? 'bg-danger' : 'bg-amber')} />
                  <div className="min-w-0">
                    <p className="font-medium">{eventLabel(t, e.note)}</p>
                    <p className="text-xs text-muted">{formatDateTime(e.created_at)}{e.actor_name ? ` · ${e.actor_name}` : ''}</p>
                  </div>
                </li>
              ))}
            </ol>
            {/* END OF COPY (list) */}
          </Card>
        </div>
      </div>



      {/* CODE SEGMENT 309 - (pop-up) Pop-up window: "Delete this document?". Open when `confirmDelete` is true. Buttons:
          "Cancel". */}
      {/* Also copy from this page: confirmDelete, setConfirmDelete, saving, remove, d. */}
      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} title={t('vault:detail.deleteTitle')} icon="alert" tone="bad"
        footer={<>
          <Button variant="outline" onClick={() => setConfirmDelete(false)}>{t('actions.cancel')}</Button>
          <HoldButton loading={saving} onConfirm={remove} label={t('vault:detail.delete')} />
        </>}>
        <p className="text-muted">{t('vault:detail.deleteBody', { kind: t(`vault:kind.${d.kind}`) })}</p>
      </Dialog>
      {/* END OF COPY (pop-up) */}

      {/* Pop-up window. Open when `upload` is true. */}
      <UploadDialog open={upload} initialKind={d.kind} forceReplace onClose={() => setUpload(false)}
        onDone={(doc) => { setUpload(false); navigate(`/student/vault/${doc.id}`); }} />
    </>
  );
}
