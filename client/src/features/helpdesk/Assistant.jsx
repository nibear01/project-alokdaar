/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑥ AI Assistant & Help Desk
 * FR: FR-AI-01 (assistant with live data, suggest-before-ticket), FR-AI-02 (escalate), FR-AI-05 (mobile)
 * FIGMA: H2-1 AI assistant chat (EN + বাংলা) · H2-2 Escalate to ticket · H2-3 My tickets
 * API: POST /api/assistant/chat · GET /api/tickets/mine · POST /api/tickets
 * PURPOSE: Chat that answers from the help knowledge bundle (OKF articles),
 *          open programmes and the student's own account (in the current UI
 *          language), shows the help articles it used and programme cards inside
 *          answers, and offers "Not the answer? Create a ticket" with the
 *          conversation attached. Second tab lists the student's tickets.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { Button, Card, Chip, PageHeader, Pill, Tabs, cx } from '../../common/components/ui.jsx';
import { formatDate, formatDateTime, formatTaka } from '../../common/lib/format.js';
import { CreateTicketDialog, PriorityPill, TicketStatusPill, ticketCode } from './helpdeskUi.jsx';

const SUGGESTIONS = ['stipend', 'docRejected', 'status', 'needScore'];

function Bubble({ role, children }) {
  const mine = role === 'user';
  return (
    <div className={cx('flex gap-2.5', mine && 'justify-end')}>
      {!mine && <span className="mt-1 h-8 w-8 shrink-0 rounded-full bg-amber" aria-hidden />}
      <div className={cx('max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[75%]',
        mine ? 'rounded-br-md bg-forest text-white' : 'rounded-bl-md border border-line bg-surface')}>
        {children}
      </div>
    </div>
  );
}

/** The help articles an answer came from; each expands to show its text. */
function Sources({ sources }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(null);
  return (
    <div className="ml-10 space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t('helpdesk:chat.sources')}</p>
      <div className="flex flex-wrap gap-2">
        {sources.map((s) => (
          <button
            key={s.id}
            type="button"
            title={s.description}
            aria-expanded={open === s.id}
            onClick={() => setOpen(open === s.id ? null : s.id)}
            className={cx('inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition',
              open === s.id ? 'border-forest bg-forest text-white' : 'border-line bg-surface hover:border-sage')}
          >
            <Icon name="file" className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{s.title}</span>
          </button>
        ))}
      </div>
      {sources.filter((s) => s.id === open).map((s) => (
        <div key={s.id} className="rounded-xl border border-line bg-surface px-4 py-3 text-sm leading-relaxed">
          <p className="font-semibold">{s.title}</p>
          {s.stale && <p className="mt-1 text-xs text-amber-ink">{t('helpdesk:chat.staleArticle')}</p>}
          <p className="mt-1.5 whitespace-pre-line text-muted">{s.excerpt}</p>
          <button type="button" className="mt-2 text-xs font-semibold text-leaf hover:underline" onClick={() => setOpen(null)}>
            {t('helpdesk:chat.hideArticle')}
          </button>
        </div>
      ))}
    </div>
  );
}

/** The chat itself — full page here, and `compact` inside the floating chatbot panel (ChatbotLauncher). */
export function Chat({ onEscalate, compact = false }) {
  const { t, i18n } = useTranslation();
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, busy]);

  const send = async (raw) => {
    const message = (raw ?? text).trim();
    if (message.length < 2 || busy) return;
    const history = messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
    setMessages((m) => [...m, { role: 'user', content: message }]);
    setText('');
    setBusy(true);
    try {
      const res = await api('/assistant/chat', { method: 'POST', body: { message, history: history.slice(-20), locale: i18n.language === 'bn' ? 'bn' : 'en' } });
      setMessages((m) => [...m, { role: 'assistant', content: res.reply, programs: res.programs, sources: res.sources, suggest: res.suggest_ticket, provider: res.provider }]);
    } catch (err) {
      setMessages((m) => [...m, { role: 'assistant', content: err.message, error: true }]);
    } finally {
      setBusy(false);
    }
  };

  const transcript = messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  const firstQuestion = messages.find((m) => m.role === 'user')?.content || '';

  return (
    <Card className={cx('flex flex-col overflow-hidden', compact ? 'h-full rounded-none border-0 shadow-none' : 'h-[calc(100vh-15rem)] min-h-[28rem]')}>
      <div className="flex-1 space-y-4 overflow-y-auto bg-cream/40 px-4 py-5 sm:px-6">
        {messages.length === 0 && (
          <div className="mx-auto max-w-md py-6 text-center">
            <span className="mx-auto block h-12 w-12 rounded-full bg-amber" aria-hidden />
            <p className="mt-3 font-display text-xl font-semibold">{t('helpdesk:chat.welcomeTitle')}</p>
            <p className="mt-1 text-sm text-muted">{t('helpdesk:chat.welcomeBody')}</p>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className="space-y-2">
            <Bubble role={m.role}>
              <p className={cx('whitespace-pre-line', m.error && 'text-danger')}>{m.content}</p>
              {m.provider === 'okf' && i === messages.length - 1 && (
                <p className="mt-2 text-[11px] text-muted">{t('helpdesk:chat.devNote')}</p>
              )}
            </Bubble>
            {m.sources?.length > 0 && <Sources sources={m.sources} />}
            {m.programs?.length > 0 && (
              <div className={cx('ml-10 grid gap-2', !compact && 'sm:grid-cols-2 lg:grid-cols-3')}>
                {m.programs.map((p) => (
                  <Card key={p.id} className="p-3">
                    <p className="text-sm font-semibold leading-snug">{p.title}</p>
                    <p className="mt-1 text-xs text-muted">
                      {formatTaka(p.amount_per_student)}{p.deadline ? ` · ${t('helpdesk:chat.closes', { date: formatDate(p.deadline) })}` : ''}
                    </p>
                    <Button size="sm" variant="outline" className="mt-2" to={`/student/scholarships/${p.id}`}>{t('actions.view')}</Button>
                  </Card>
                ))}
              </div>
            )}
            {m.role === 'assistant' && !m.error && (
              <div className="ml-10 flex flex-wrap items-center gap-2 text-xs text-muted">
                {m.suggest && <Pill tone="warn">{t('helpdesk:chat.suggestTicket')}</Pill>}
                <button type="button" className="font-semibold text-leaf hover:underline" onClick={() => onEscalate(transcript, firstQuestion)}>
                  {t('helpdesk:chat.notAnswer')}
                </button>
              </div>
            )}
          </div>
        ))}
        {busy && (
          <Bubble role="assistant">
            <span className="flex items-center gap-1.5 text-muted" role="status">
              <span className="h-2 w-2 animate-bounce rounded-full bg-sage" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-sage [animation-delay:120ms]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-sage [animation-delay:240ms]" />
              <span className="ml-1 text-xs">{t('helpdesk:chat.typing')}</span>
            </span>
          </Bubble>
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-line bg-surface px-3 py-3 sm:px-4">
        <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
          {SUGGESTIONS.map((s) => (
            <Chip key={s} onClick={() => send(t(`helpdesk:chat.suggest.${s}`))}>{t(`helpdesk:chat.suggest.${s}`)}</Chip>
          ))}
        </div>
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <textarea
            className="input max-h-32 min-h-[44px] flex-1 resize-none rounded-2xl py-2.5"
            rows={1}
            value={text}
            maxLength={2000}
            placeholder={t('helpdesk:chat.placeholder')}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            aria-label={t('helpdesk:chat.placeholder')}
          />
          <Button type="submit" loading={busy} disabled={text.trim().length < 2}>{t('helpdesk:chat.send')}</Button>
        </form>
        <p className="mt-2 text-center text-[11px] text-muted">{t('helpdesk:chat.disclaimer')}</p>
      </div>
    </Card>
  );
}

function MyTickets({ onNew }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState('');
  const { data, error, loading, reload } = useApi('/tickets/mine', { status, limit: 50 });
  const items = data?.items || [];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {['', 'open', 'in_progress', 'resolved', 'closed'].map((s) => (
            <Chip key={s || 'all'} active={status === s} onClick={() => setStatus(s)}>{s ? t(`helpdesk:status.${s}`) : t('helpdesk:tickets.all')}</Chip>
          ))}
        </div>
        <Button size="sm" onClick={onNew}><Icon name="plus" /> {t('helpdesk:tickets.new')}</Button>
      </div>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={4} />}
      {!error && !loading && items.length === 0 && (
        <EmptyState icon="check" title={t('helpdesk:tickets.emptyTitle')} body={t('helpdesk:tickets.emptyBody')} />
      )}
      <div className="space-y-3">
        {items.map((tk) => (
          <Card key={tk.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted">{ticketCode(tk.id, tk.created_at)}</span>
                <TicketStatusPill status={tk.status} />
                <Pill>{t(`helpdesk:category.${tk.category}`)}</Pill>
                {tk.priority === 'high' && <PriorityPill priority="high" />}
              </div>
              <p className="mt-1.5 font-semibold">{tk.subject}</p>
              <p className="mt-0.5 text-xs text-muted">
                {t('helpdesk:tickets.created', { date: formatDateTime(tk.created_at) })}
                {tk.rating ? ` · ${'★'.repeat(tk.rating)}` : ''}
              </p>
            </div>
            <Button size="sm" variant={tk.status === 'resolved' && !tk.rating ? 'primary' : 'outline'} to={`/student/assistant/tickets/${tk.id}`}>
              {tk.status === 'resolved' && !tk.rating ? t('helpdesk:tickets.rate') : t('helpdesk:tickets.view')}
            </Button>
          </Card>
        ))}
      </div>
    </>
  );
}

export default function Assistant() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'tickets' ? 'tickets' : 'chat';
  const [escalate, setEscalate] = useState(null); // { transcript, subject }

  return (
    <>
      <PageHeader title={t('helpdesk:title')} subtitle={t('helpdesk:subtitle')} />
      <Tabs className="mb-5" value={tab} onChange={(v) => setParams(v === 'tickets' ? { tab: 'tickets' } : {})}
        tabs={[{ value: 'chat', label: t('helpdesk:tabs.chat') }, { value: 'tickets', label: t('helpdesk:tabs.tickets') }]} />
      {tab === 'chat'
        ? <Chat onEscalate={(transcript, subject) => setEscalate({ transcript, subject })} />
        : <MyTickets onNew={() => setEscalate({ transcript: [], subject: '' })} />}
      <CreateTicketDialog
        open={Boolean(escalate)}
        transcript={escalate?.transcript}
        defaultSubject={escalate?.subject || ''}
        onClose={() => setEscalate(null)}
        onCreated={(ticket) => {
          setEscalate(null);
          toast(t('helpdesk:create.created', { code: ticketCode(ticket.id, ticket.created_at) }));
          navigate(`/student/assistant/tickets/${ticket.id}`);
        }}
      />
    </>
  );
}
