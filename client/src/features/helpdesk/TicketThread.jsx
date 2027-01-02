/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑥ AI Assistant & Help Desk
 * FR: FR-AI-02 (thread, rating), FR-AI-03 (admin reply / assign / resolve / close)
 * FIGMA: H2-4 Ticket thread + satisfaction rating · H2-6 Admin ticket detail
 * API: GET /api/tickets/:id · POST /api/tickets/:id/messages · POST /api/tickets/:id/rate
 *      POST /api/tickets/:id/assign · POST /api/tickets/:id/status
 * PURPOSE: One thread screen for both sides. Students see public messages,
 *          can reply (which reopens a resolved ticket) and rate after resolve.
 *          Admins also see internal notes and the chat transcript, and can
 *          reply, add internal notes, assign to themselves and change status.
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { Banner, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { Button, Card, Chip, Pill, Tabs, Textarea, cx } from '../../common/components/ui.jsx';
import { formatDateTime } from '../../common/lib/format.js';
import { PriorityPill, STATUSES, TicketStatusPill, ticketCode } from './helpdeskUi.jsx';






// ============================================================================
// READY ANSWERS AND STARS
// COPY ME: a new ready answer for admins: add its key here and the text in the helpdesk locale files.
// ============================================================================
const CANNED = ['received', 'provisional', 'resolved'];




// COPY ME: a 1 to 5 star rating.
function Stars({ value, onChange }) {


  // What is shown on the screen.
  return (
    <div className="flex gap-1" role="radiogroup">
      {/* The same button repeated for each item of this list. */}
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n}`}
          onClick={() => onChange(n)} className={cx('text-3xl leading-none transition-colors', n <= value ? 'text-amber' : 'text-line hover:text-amber/60')}>
          ★
        </button>
      ))}
    </div>
  );
}






// ============================================================================
// ATTACHED FILE
// ============================================================================
/**
 * Vault files open through the document page, which asks for a fresh link each time.
 * Older tickets saved a plain link instead.
 */
function Attachment({ file, admin }) {
  const { t } = useTranslation();
  const pill = 'inline-flex max-w-full items-center gap-1 rounded-full border border-line px-3 py-1 text-xs';
  const label = <><Icon name="file" className="h-3.5 w-3.5 shrink-0" /> <span className="min-w-0 truncate" title={file.name}>{file.name}</span></>;
  if (!file.document_id) {
    return <a href={file.url} target="_blank" rel="noreferrer" className={cx(pill, 'hover:border-forest/30')}>{label}</a>;
  }
  if (!file.available) {
    return <span className={cx(pill, 'text-muted')}>{label} <span className="shrink-0">· {t('helpdesk:thread.fileGone')}</span></span>;
  }


  // What is shown on the screen.
  return (
    <Link to={`${admin ? '/admin/documents' : '/student/vault'}/${file.document_id}`} target="_blank" rel="noreferrer"
      className={cx(pill, 'hover:border-forest/30')}>
      {label}
    </Link>
  );
}






// ============================================================================
// THE CONVERSATION
// COPY ME: a comment thread: list of messages plus a reply box.
// ============================================================================
export default function TicketThread({ admin = false }) {
  const { id } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();

  // Load the data from the server: GET /api/tickets/{id}
  const { data, error, loading, reload } = useApi(`/tickets/${id}`);
  // Remembered while the page is open (changing one redraws it): mode, text, busy, rating, comment,
  // showTranscript, actionError.
  const [mode, setMode] = useState('reply'); // reply | internal
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [showTranscript, setShowTranscript] = useState(false);
  const [actionError, setActionError] = useState(null);


  // Runs when the page opens and when id changes.
  useEffect(() => {
    setMode('reply');
    setText('');
    setRating(0);
    setComment('');
    setShowTranscript(false);
    setActionError(null);
  }, [id]);

  // Loading failed: show the error and a "try again" button.
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data) return <SkeletonRows rows={6} />;

  const tk = data.ticket;
  const back = admin ? '/admin/helpdesk' : '/student/assistant?tab=tickets';
  const closed = tk.status === 'closed';


  const run = async (key, fn, okMsg) => {
    setBusy(key); setActionError(null);

    try {
      await fn();
      if (okMsg) toast(okMsg);
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(null);
    }
  };


  const send = () => run('send', async () => {
    await api(`/tickets/${id}/messages`, { method: 'POST', body: { body: text.trim(), internal: admin && mode === 'internal' } });
    setText('');
  }, admin && mode === 'internal' ? t('helpdesk:thread.noteSaved') : t('helpdesk:thread.sent'));



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      <button type="button" onClick={() => navigate(back)} className="mb-2 inline-flex min-h-[36px] items-center gap-1 text-sm text-muted hover:text-forest">
        <Icon name="chevronLeft" /> {admin ? t('helpdesk:inbox.title') : t('helpdesk:tabs.tickets')}
      </button>

      {/* Filter buttons: one for each choice. */}
      <div className={cx('grid gap-5', admin && 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]')}>
        <div className="space-y-4">
          {/* Card that shows "Opened …". */}
          <Card className="p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-muted">{ticketCode(tk.id, tk.created_at)}</span>
              <TicketStatusPill status={tk.status} />
              <Pill>{t(`helpdesk:category.${tk.category}`)}</Pill>
              <PriorityPill priority={tk.priority} />
            </div>
            <h1 className="mt-2 text-2xl font-semibold">{tk.subject}</h1>

            {/* The part that shows "Opened …". */}
            <p className="mt-1 text-xs text-muted">
              {t('helpdesk:thread.opened', { date: formatDateTime(tk.created_at) })}
              {tk.resolved_at ? ` · ${t('helpdesk:thread.resolvedOn', { date: formatDateTime(tk.resolved_at) })}` : ''}
              {admin ? ` · ${tk.user_name}` : ''}
            </p>

            {/* Button "Hide the assistant chat" and the text around it. Only if `tk.chat_transcript.length > 0`. */}
            {tk.chat_transcript?.length > 0 && (
              <div className="mt-3">
                <button type="button" className="text-xs font-semibold text-leaf hover:underline" onClick={() => setShowTranscript((v) => !v)}>
                  {showTranscript ? t('helpdesk:thread.hideTranscript') : t('helpdesk:thread.showTranscript', { count: tk.chat_transcript.length })}
                </button>

                {/* One block for every item in `tk.chat_transcript`. Only if `showTranscript`. */}
                {showTranscript && (
                  <div className="mt-2 space-y-1.5 rounded-xl bg-cream/70 p-3 text-xs">
                    {tk.chat_transcript.map((m, i) => (
                      <p key={i}><span className="font-semibold">{m.role === 'user' ? t('helpdesk:thread.student') : t('helpdesk:thread.assistant')}:</span> {m.content}</p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>

          {/* One block for every item in `data.messages`. */}
          {data.messages.map((m) => {
            const staff = m.author_role === 'admin';


            // What is shown on the screen.
            return (
              <div key={m.id} className={cx('flex gap-3', staff && !m.internal && 'sm:pl-8')}>
                <span className={cx('mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                  m.internal ? 'bg-amber-soft text-amber-ink' : staff ? 'bg-leaf text-white' : 'bg-sage text-forest')}>
                  {(m.author_name || '?').slice(0, 1)}
                </span>

                <Card className={cx('min-w-0 flex-1 p-4', m.internal ? 'border-amber/40 bg-amber-soft/40' : staff && 'border-leaf/20 bg-sage-soft/40')}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold">
                      {m.author_name}{staff ? ` · ${t('helpdesk:thread.helpDesk')}` : ''}
                      {m.internal && <Pill tone="warn" className="ml-2">{t('helpdesk:thread.internal')}</Pill>}
                    </p>
                    <p className="text-xs text-muted">{formatDateTime(m.created_at)}</p>
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-sm">{m.body}</p>

                  {/* One block for every item in `m.attachments`. Only if `m.attachments.length > 0`. */}
                  {m.attachments?.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {m.attachments.map((a, i) => <Attachment key={i} file={a} admin={admin} />)}
                    </div>
                  )}
                </Card>
              </div>
            );
          })}

          {/* Card "How did we do?". */}
          {!admin && (tk.status === 'resolved' || tk.status === 'closed') && !tk.rating && (
            <Card className="border-amber/40 bg-amber-soft/30 p-5">
              <h2 className="text-lg font-semibold">{t('helpdesk:thread.rateTitle')}</h2>
              <p className="mt-1 text-sm text-muted">{t('helpdesk:thread.rateBody')}</p>
              <div className="mt-3"><Stars value={rating} onChange={setRating} /></div>
              <Textarea className="mt-3 min-h-[72px]" value={comment} maxLength={1000} placeholder={t('helpdesk:thread.rateComment')} onChange={(e) => setComment(e.target.value)} />

              {/* COPY ME tickets 5/5 (page): send the rating and the comment. run() shows a message and reloads. */}
              {/* Button "Submit rating": runs run(). */}
              <Button className="mt-3" disabled={!rating} loading={busy === 'rate'}
                onClick={() => run('rate', () => api(`/tickets/${id}/rate`, { method: 'POST', body: { rating, ...(comment.trim() ? { comment: comment.trim() } : {}) } }), t('helpdesk:thread.rated'))}>
                {t('helpdesk:thread.submitRating')}
              </Button>
            </Card>
          )}
          {tk.rating && (
            <p className="text-sm text-muted">{t('helpdesk:thread.ratedAs')} <span className="text-amber">{'★'.repeat(tk.rating)}</span>{tk.rating_comment ? ` — “${tk.rating_comment}”` : ''}</p>
          )}

          {/* Two versions: the first if `closed`, otherwise the second. */}
          {closed ? (
            <Banner tone="info" icon="info">{t('helpdesk:thread.closedNote')}</Banner>
          ) : (
            <Card className="overflow-hidden">
              {/* Tabs: the chosen one is kept in `mode`. Only if `admin`. */}
              {admin && (
                <Tabs className="px-4 pt-3" value={mode} onChange={setMode}
                  tabs={[{ value: 'reply', label: t('helpdesk:thread.replyTab') }, { value: 'internal', label: t('helpdesk:thread.noteTab') }]} />
              )}

              {/* The part that shows "Save note" / "Send reply". */}
              <div className="space-y-3 p-4">
                {admin && mode === 'reply' && (
                  <div className="flex flex-wrap gap-2">
                    {CANNED.map((c) => <Chip key={c} onClick={() => setText(t(`helpdesk:canned.${c}`))}>{t(`helpdesk:cannedLabel.${c}`)}</Chip>)}
                  </div>
                )}

                {/* Textarea (its own component). */}
                <Textarea className={cx('min-h-[96px]', mode === 'internal' && 'bg-amber-soft/30')} value={text} maxLength={5000}
                  placeholder={mode === 'internal' ? t('helpdesk:thread.notePlaceholder') : t('helpdesk:thread.replyPlaceholder')}
                  onChange={(e) => setText(e.target.value)} />
                {!admin && tk.status === 'resolved' && <p className="text-xs text-muted">{t('helpdesk:thread.reopenNote')}</p>}
                <div className="flex justify-end">
                  {/* Button "Save note" / "Send reply": runs send(). */}
                  <Button loading={busy === 'send'} disabled={!text.trim()} onClick={send}>
                    {mode === 'internal' ? t('helpdesk:thread.saveNote') : t('helpdesk:thread.send')}
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {/* Message box. Only if `actionError`. */}
          {actionError && <Banner>{actionError.message}</Banner>}
        </div>

        {/* The part that shows "Manage". Only if `admin`. */}
        {admin && (
          <div className="space-y-4">
            {/* Card "Manage". */}
            <Card className="p-5">
              <h2 className="text-lg font-semibold">{t('helpdesk:thread.manage')}</h2>

              {/* The part that shows "Assignee". */}
              <div className="mt-3 space-y-3 text-sm">
                <div className="flex justify-between gap-2"><span className="text-muted">{t('helpdesk:thread.assignee')}</span>
                  <span className="font-medium">{tk.assignee_name || t('helpdesk:inbox.unassigned')}</span></div>
                <Button size="sm" variant="outline" className="w-full" loading={busy === 'assign'}
                  onClick={() => run('assign', () => api(`/tickets/${id}/assign`, { method: 'POST', body: {} }), t('helpdesk:thread.assigned'))}>
                  {t('helpdesk:thread.assignMe')}
                </Button>

                {/* The part that shows "Status". */}
                <div>
                  <p className="label-caps mb-1.5">{t('helpdesk:thread.status')}</p>

                  {/* One button for every item in `STATUSES`. */}
                  <div className="flex flex-wrap gap-2">
                    {STATUSES.map((s) => (
                      <Chip key={s} active={tk.status === s}
                        onClick={() => tk.status !== s && run(`status-${s}`, () => api(`/tickets/${id}/status`, { method: 'POST', body: { status: s } }), t('helpdesk:thread.statusChanged', { status: t(`helpdesk:status.${s}`) }))}>
                        {t(`helpdesk:status.${s}`)}
                      </Chip>
                    ))}
                  </div>
                </div>
              </div>
            </Card>

            {/* Card "Requester". */}
            <Card className="p-5 text-sm">
              <h2 className="text-lg font-semibold">{t('helpdesk:thread.requester')}</h2>
              <p className="mt-2 font-medium">{tk.user_name}</p>
              <p className="text-xs text-muted">{tk.user_email} · {tk.user_role}</p>
              {tk.rating && <p className="mt-3">{t('helpdesk:thread.ratedAs')} <span className="text-amber">{'★'.repeat(tk.rating)}</span></p>}
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
