/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑥ AI Assistant & Help Desk
 * FR: FR-AI-02/03 (shared pieces)
 * FIGMA: H2-2..H2-6 (shared pieces)
 * API: POST /api/tickets · GET /api/documents (attach from vault)
 * PURPOSE: Ticket status / priority pills, ticket codes, and the create-ticket
 *          dialog used both from the assistant ("Not the answer?") and from
 *          My tickets. Escalating from chat carries the transcript along.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import Dialog from '../../common/components/Dialog.jsx';
import { Banner } from '../../common/components/Feedback.jsx';
import { Button, Chip, Field, Input, Pill, Select, Textarea } from '../../common/components/ui.jsx';






// ============================================================================
// LISTS AND COLOURS
// CODE SEGMENT 262 - a new ticket category: add it here, in the zod enums in server tickets/routes.js and in the
//          helpdesk locale files. Check that the tickets table allows the new value.
// ============================================================================
export const CATEGORIES = ['documents', 'payments', 'applications', 'account', 'other'];
export const STATUSES = ['open', 'in_progress', 'resolved', 'closed'];

const STATUS_TONE = { open: 'warn', in_progress: 'info', resolved: 'good', closed: 'neutral' };
const PRIORITY_TONE = { low: 'neutral', normal: 'neutral', high: 'bad' };






// ============================================================================
// LABELS
// ============================================================================
export function TicketStatusPill({ status }) {
  const { t } = useTranslation();
  return <Pill tone={STATUS_TONE[status] || 'neutral'} dot>{t(`helpdesk:status.${status}`, { defaultValue: status })}</Pill>;
}




export function PriorityPill({ priority }) {
  const { t } = useTranslation();
  return <Pill tone={PRIORITY_TONE[priority] || 'neutral'}>{t(`helpdesk:priority.${priority}`, { defaultValue: priority })}</Pill>;
}




export const ticketCode = (id, date) => `TKT-${new Date(date || Date.now()).getFullYear()}-${String(id).padStart(5, '0')}`;






// ============================================================================
// POP-UP: NEW TICKET
// CODE SEGMENT 263 - a pop-up form with a drop-down, a title, a text and attachments.
// ============================================================================
export function CreateTicketDialog({ open, onClose, transcript, defaultSubject = '', onCreated }) {
  const { t } = useTranslation();
  // Remembered while the page is open (changing one redraws it): category, priority, subject, body, docs,
  // attached, busy, error.
  const [category, setCategory] = useState('documents');
  const [priority, setPriority] = useState('normal');
  const [subject, setSubject] = useState(defaultSubject);
  const [body, setBody] = useState('');
  const [docs, setDocs] = useState([]);
  const [attached, setAttached] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);


  // Runs when the page opens and when open, defaultSubject changes: GET /api/documents.
  useEffect(() => {
    if (!open) return;
    setSubject(defaultSubject.slice(0, 200)); setBody(''); setAttached([]); setError(null);
    api('/documents').then((r) => setDocs(r.documents || [])).catch(() => setDocs([]));
  }, [open, defaultSubject]);

  const toggleDoc = (d) => setAttached((a) => (a.some((x) => x.id === d.id) ? a.filter((x) => x.id !== d.id) : [...a, d].slice(0, 5)));


  // Sends POST /api/tickets to the server.
  const submit = async () => {
    setBusy(true); setError(null);

    try {
      const { ticket } = await api('/tickets', {
        method: 'POST',
        body: {
          category, priority, subject: subject.trim(), body: body.trim(),
          ...(transcript?.length ? { chat_transcript: transcript.slice(-40) } : {}),
          ...(attached.length ? {
            attachments: attached.map((d) => ({ document_id: Number(d.id) })),
          } : {}),
        },
      });

      onCreated?.(ticket);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };


  const valid = subject.trim().length >= 5 && body.trim().length >= 10;



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Dialog open={open} onClose={onClose} title={t('helpdesk:create.title')} icon="info" size="lg"
      footer={<>
        <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>
        <Button loading={busy} disabled={!valid} onClick={submit}>{t('helpdesk:create.submit')}</Button>
      </>}>
      <p className="-mt-2 mb-4 text-muted">{t('helpdesk:create.subtitle')}</p>

      {/* Message box: "Your chat is attached". Only if `transcript.length > 0`. */}
      {transcript?.length > 0 && (
        <Banner tone="good" icon="check" className="mb-4" title={t('helpdesk:create.transcriptTitle')}>
          {t('helpdesk:create.transcriptBody', { count: transcript.length })}
        </Banner>
      )}

      {/* Fields: "Category", "Priority", "Subject", "Description", "Attach from your document vault". */}
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <Field label={t('helpdesk:create.category')} htmlFor="tk-cat">
            <Select id="tk-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{t(`helpdesk:category.${c}`)}</option>)}
            </Select>
          </Field>

          {/* Field "Priority". */}
          <Field label={t('helpdesk:create.priority')} htmlFor="tk-pri">
            <Select id="tk-pri" value={priority} onChange={(e) => setPriority(e.target.value)}>
              {['low', 'normal', 'high'].map((p) => <option key={p} value={p}>{t(`helpdesk:priority.${p}`)}</option>)}
            </Select>
          </Field>
        </div>

        {/* Field "Subject". */}
        <Field label={t('helpdesk:create.subject')} htmlFor="tk-sub" hint={t('helpdesk:create.subjectHint')}>
          <Input id="tk-sub" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label={t('helpdesk:create.description')} htmlFor="tk-body" hint={t('helpdesk:create.descriptionHint', { n: body.trim().length })}>
          <Textarea id="tk-body" value={body} maxLength={5000} onChange={(e) => setBody(e.target.value)} />
        </Field>

        {/* Field "Attach from your document vault". Only if `docs.length > 0`. */}
        {docs.length > 0 && (
          <Field label={t('helpdesk:create.attach')} hint={t('helpdesk:create.attachHint')}>
            {/* One button for every item in `docs`. */}
            <div className="flex flex-wrap gap-2">
              {docs.map((d) => (
                <Chip key={d.id} active={attached.some((x) => x.id === d.id)} onClick={() => toggleDoc(d)}>
                  {d.file_name}
                </Chip>
              ))}
            </div>
          </Field>
        )}

        {/* Message box. */}
        {error && <Banner>{error.message}</Banner>}
      </div>
    </Dialog>
  );
}
