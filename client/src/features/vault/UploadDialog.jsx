/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑤ Document Vault with OCR Verification
 * FR: FR-DV-01 (upload / replace), FR-DV-02 (OCR), FR-DV-06 (error states)
 * FIGMA: H1-2 Upload drawer · H1-3 "Reading your document…" · H1-5 Upload errors
 * API: POST /api/documents/upload-sign · POST /api/documents · GET /api/documents/:id
 * PURPOSE: Pick kind + file, check it client-side, upload, then show the OCR
 *          "reading" state until the server decides pending / action_required.
 *          409 DOCUMENT_EXISTS turns into an explicit "Replace" confirmation.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Dialog from '../../common/components/Dialog.jsx';
import { Banner, errorText } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import ProgressButton from '../../common/components/ProgressButton.jsx';
import { Button, Field, Select, cx } from '../../common/components/ui.jsx';
import { KINDS, checkFile, formatBytes, uploadDocument, waitForOcr } from './vaultUi.jsx';






// ============================================================================
// PROGRESS WHILE UPLOADING
// ============================================================================
const STAGES = ['signing', 'uploading', 'registering', 'reading'];




/** Step-based progress bar: each stage fills its share; the current one pulses. */
function UploadProgress({ stage, className }) {
  const { t } = useTranslation();
  const index = Math.max(0, STAGES.indexOf(stage));
  const pct = Math.round(((index + 0.5) / STAGES.length) * 100);


  // What is shown on the screen.
  return (
    <div className={cx('rounded-xl border border-line bg-cream/50 px-4 py-3', className)} role="progressbar"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={t(`vault:upload.progress.${STAGES[index]}`)}>
      <div className="mb-2 flex items-center justify-between text-sm font-semibold">
        <span>{t(`vault:upload.progress.${STAGES[index]}`)}…</span>
        <span className="text-xs text-muted">{index + 1} / {STAGES.length}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-line/70">
        <div className="bar-flow h-full rounded-full bg-leaf transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}






// ============================================================================
// UPLOAD POP-UP
// CODE SEGMENT 313 - a file upload with drag and drop, checks and progress.
// ============================================================================
export default function UploadDialog({ open, onClose, initialKind, forceReplace = false, onDone }) {
  const { t } = useTranslation();
  // Remembered while the page is open (changing one redraws it): kind, file, dragging.
  const [kind, setKind] = useState(initialKind || KINDS[0]);
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const uploadedRef = useRef(null); // storage ref from an attempt that hit DOCUMENT_EXISTS
  // Remembered while the page is open (changing one redraws it): stage, error, needsReplace.
  const [stage, setStage] = useState('idle'); // idle | signing | uploading | registering | reading
  const [error, setError] = useState(null);
  const [needsReplace, setNeedsReplace] = useState(false);
  const inputRef = useRef(null);


  // Runs when the page opens and when open, initialKind changes.
  useEffect(() => {
    if (open) {
      setKind(initialKind || KINDS[0]);
      setFile(null); setError(null); setStage('idle'); setNeedsReplace(false); uploadedRef.current = null;
    }
  }, [open, initialKind]);

  const busy = stage !== 'idle';
  const stageIdx = Math.max(0, STAGES.indexOf(stage));
  const uploadProgress = busy ? (stageIdx + 0.5) / STAGES.length : null;



  // ==========================================================================
  // CHOOSE AND SEND THE FILE
  // ==========================================================================
  const pick = (f) => {
    setFile(f || null);
    setNeedsReplace(false);
    uploadedRef.current = null;
    const problem = f ? checkFile(f) : null;
    setError(problem ? { message: t(problem) } : null);
  };


  const submit = async (replace = forceReplace) => {
    const problem = checkFile(file);
    if (problem) { setError({ message: t(problem) }); return; }
    setError(null);

    // Try it; if the server refuses, show the message.
    try {
      const doc = await uploadDocument({ file, kind, replace, onStage: setStage, ref: uploadedRef.current });
      uploadedRef.current = null;
      setStage('reading');
      const settled = await waitForOcr(doc.id);
      onDone?.(settled);
    } catch (err) {
      setStage('idle');
      if (err.code === 'DOCUMENT_EXISTS') { uploadedRef.current = err.uploadedRef || null; setNeedsReplace(true); return; }
      setError(err);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      title={stage === 'reading' ? t('vault:upload.readingTitle') : t('vault:upload.title')}
      icon={stage === 'reading' ? 'file' : 'plus'}
      size="lg"
      footer={stage === 'reading' ? null : (
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>{t('actions.cancel')}</Button>

          {/* Two versions: the first if `needsReplace`, otherwise the second. */}
          {needsReplace ? (
            <ProgressButton
              variant="amber"
              state={busy ? 'working' : 'idle'}
              progress={uploadProgress}
              showPct={false}
              label={t('vault:upload.replaceConfirm')}
              workingLabel={t(`vault:upload.progress.${STAGES[stageIdx]}`)}
              onClick={() => submit(true)}
            />
          ) : (
            <ProgressButton
              variant="primary"
              state={busy ? 'working' : 'idle'}
              progress={uploadProgress}
              showPct={false}
              label={t('vault:upload.submit')}
              workingLabel={t(`vault:upload.progress.${STAGES[stageIdx]}`)}
              onClick={() => submit()}
              disabled={!file}
            />
          )}
        </>
      )}
    >
      {/* Two versions: the first if `stage === 'reading'`, otherwise the second. */}
      {stage === 'reading' ? (
        <div className="flex flex-col items-center py-6 text-center" role="status">
          <span className="h-12 w-12 animate-spin rounded-full border-4 border-leaf border-r-transparent" />
          <p className="mt-5 font-semibold">{t('vault:upload.reading')}</p>
          <p className="mt-1 max-w-sm text-sm text-muted">{t('vault:upload.readingBody', { name: file?.name })}</p>
          <UploadProgress stage="reading" className="mt-5 w-full max-w-sm text-left" />

          {/* The part that shows "File uploaded". */}
          <ul className="mt-5 space-y-1.5 text-left text-xs text-muted">
            <li className="flex items-center gap-2"><Icon name="check" className="h-3.5 w-3.5 text-leaf" /> {t('vault:upload.step.uploaded')}</li>
            <li className="flex items-center gap-2"><span className="h-3.5 w-3.5 animate-pulse rounded-full bg-amber" /> {t('vault:upload.step.extract')}</li>
            <li className="flex items-center gap-2"><span className="h-3.5 w-3.5 rounded-full border border-line" /> {t('vault:upload.step.compare')}</li>
          </ul>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Field "Document type". */}
          <Field label={t('vault:upload.kind')} htmlFor="vault-kind">
            <Select id="vault-kind" value={kind} disabled={busy || Boolean(initialKind)} onChange={(e) => { setKind(e.target.value); setNeedsReplace(false); uploadedRef.current = null; }}>
              {KINDS.map((k) => <option key={k} value={k}>{t(`vault:kind.${k}`)}</option>)}
            </Select>
          </Field>

          {/* The part that shows "Release to upload" / "Drop your file here or click to browse". */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => !busy && inputRef.current?.click()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files?.[0]); }}
            className={cx(
              'flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors',
              dragging ? 'border-leaf bg-sage-soft' : 'border-line bg-cream/50 hover:border-leaf/50',
            )}
          >
            <Icon name="file" className="h-7 w-7 text-leaf" />
            <p className="mt-2 text-sm font-semibold">{dragging ? t('vault:upload.drop') : t('vault:upload.dropHere')}</p>
            <p className="mt-0.5 text-xs text-muted">{t('vault:upload.hint')}</p>
            <input ref={inputRef} type="file" accept={'.pdf,.jpg,.jpeg,.png,.webp'} className="hidden"
              onChange={(e) => pick(e.target.files?.[0])} />
          </div>

          {file && (
            <div className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5">
              <Icon name="file" className="h-5 w-5 shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-xs text-muted">{formatBytes(file.size)}</p>
              </div>
              {!busy && <button type="button" className="rounded-full p-1 text-muted hover:bg-forest/5" onClick={() => pick(null)} aria-label={t('actions.cancel')}><Icon name="x" /></button>}
            </div>
          )}

          {/* Message box: "You already have a … in your vault". Only if `needsReplace`. */}
          {needsReplace && (
            <Banner tone="warn" title={t('vault:upload.existsTitle', { kind: t(`vault:kind.${kind}`) })}>
              {t('vault:upload.existsBody')}
            </Banner>
          )}

          {/* Message box: "Upload failed". */}
          {error && (
            <Banner title={t('vault:upload.failed')}>
              {errorText(error, t)}

              {/* The part that shows "Details for support". Only if `error.code && error.code !== 'UNKNOWN'`. */}
              {error.code && error.code !== 'UNKNOWN' && (
                <details className="mt-1 text-xs">
                  <summary className="cursor-pointer opacity-80">{t('states.supportDetails')}</summary>
                  <code className="font-mono text-xs">{error.code}</code>
                </details>
              )}
            </Banner>
          )}
          <p className="text-xs text-muted">{t('vault:upload.privacy')}</p>
        </div>
      )}
    </Dialog>
  );
}
