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






// ============================================================================
// EXAMPLE QUESTIONS
// CODE SEGMENT 240 - a new example question: add it here and its text in the helpdesk locale files.
// ============================================================================
const STARTERS = [
  { key: 'eligible', icon: 'search' },
  { key: 'stipend', icon: 'wallet' },
  { key: 'docRejected', icon: 'file' },
  { key: 'status', icon: 'layers' },
];






// ============================================================================
// SHOW THE ANSWER TEXT
// ============================================================================
/** Safe inline markdown renderer (**bold** and `code`) without dangerouslySetInnerHTML. */
// Makes bold and code by hand. Putting raw HTML in the page would be unsafe.
function RichInline({ text }) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);

  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx} className="font-semibold text-forest">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={idx} className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[12px]">{part.slice(1, -1)}</code>;
    }
    return part;
  });
}




/** Structured, breathable renderer for assistant messages (paragraphs + real bullet & numbered lists). */
function MessageBody({ text, mine, error }) {
  if (mine || error) {
    return <p className={cx('whitespace-pre-line text-[14px] leading-[1.6]', error && 'text-danger')}>{text}</p>;
  }
  const blocks = String(text || '').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);


  // What is shown on the screen: one block for every item in `blocks`.
  return (
    <div className="space-y-2.5 text-[14px] leading-[1.65] text-ink">
      {/* One block for every item in `blocks`. */}
      {blocks.map((block, bi) => {
        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
        const listStart = lines.findIndex((l) => /^(?:[•\-*]|\d+\.)\s+/.test(l));

        if (listStart === -1) {


          // What is shown on the screen: one block for every item in `lines`.
          return (
            <p key={bi}>
              {/* One block for every item in `lines`. */}
              {lines.map((line, li) => (
                <span key={li}>
                  {li > 0 && <br />}
                  <RichInline text={line} />
                </span>
              ))}
            </p>
          );
        }

        const lead = lines.slice(0, listStart);
        const items = lines.slice(listStart);


        // What is shown on the screen.
        return (
          <div key={bi} className="space-y-1.5">
            {lead.length > 0 && (
              <p className="font-medium text-forest">
                <RichInline text={lead.join(' ')} />
              </p>
            )}



            {/* CODE SEGMENT 241 - (list) One list item for every item in `items`. */}
            <ul className="space-y-1.5 pl-0.5">
              {items.map((item, ii) => {
                const numbered = /^(\d+)\.\s+(.*)$/.exec(item);
                const clean = numbered ? numbered[2] : item.replace(/^[•\-*]\s+/, '');


                // What is shown on the screen.
                return (
                  <li key={ii} className="flex items-start gap-2.5">
                    {/* Two versions: the first if `numbered`, otherwise the second. */}
                    {numbered ? (
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cream text-[10px] font-bold text-forest">
                        {numbered[1]}
                      </span>
                    ) : (
                      <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-amber" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1"><RichInline text={clean} /></span>
                  </li>
                );
              })}
            </ul>
            {/* END OF COPY (list) */}
          </div>
        );
      })}
    </div>
  );
}






// ============================================================================
// MESSAGE BUBBLE AND SOURCES
// ============================================================================
function Bubble({ role, children }) {
  const mine = role === 'user';


  // What is shown on the screen.
  return (
    <div className={cx('panel-in flex items-end gap-2.5', mine && 'justify-end')}>
      {!mine && (
        <span className="mb-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber text-forest shadow-sm" aria-hidden>
          <Icon name="sparkles" className="h-3.5 w-3.5" />
        </span>
      )}

      <div className={cx(
        'max-w-[88%] rounded-2xl px-4 py-3 sm:max-w-[78%]',
        mine
          ? 'rounded-br-sm bg-forest text-white shadow-sm'
          : 'rounded-bl-sm border border-line/80 bg-white shadow-[0_1px_2px_rgba(20,30,23,0.04)]',
      )}>
        {children}
      </div>
    </div>
  );
}




/** Compact source pills; clicking one opens a tidy reading card inline. */
function Sources({ sources }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(null);


  // What is shown on the screen: one block for every item in `sources.filter((s) => s.id === open`.
  return (
    <div className="ml-9 space-y-2">
      {/* One button for every item in `sources`. */}
      <div className="flex flex-wrap items-center gap-1.5">
        {sources.map((s) => (
          <button
            key={s.id}
            type="button"
            title={s.description}
            aria-expanded={open === s.id}
            onClick={() => setOpen(open === s.id ? null : s.id)}
            className={cx(
              'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
              open === s.id
                ? 'border-forest bg-forest text-white'
                : 'border-line/80 bg-white text-muted hover:border-sage hover:text-forest',
            )}
          >
            <Icon name="book" className="h-3 w-3 shrink-0" />
            <span className="truncate">{s.title}</span>
          </button>
        ))}
      </div>

      {/* One block for every item in `sources.filter((s) => s.id === open`. */}
      {sources.filter((s) => s.id === open).map((s) => (
        <div key={s.id} className="max-w-xl rounded-xl border border-line bg-white p-4 text-[13px] leading-[1.6] shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold text-forest">{s.title}</p>

            {/* Button "Hide the article". */}
            <button
              type="button"
              onClick={() => setOpen(null)}
              className="rounded-full p-1 text-muted hover:bg-cream hover:text-forest"
              aria-label={t('helpdesk:chat.hideArticle')}
            >
              <Icon name="x" className="h-3.5 w-3.5" />
            </button>
          </div>
          {s.stale && <p className="mt-1 text-xs text-amber-ink">{t('helpdesk:chat.staleArticle')}</p>}
          <p className="mt-2 max-h-56 overflow-y-auto whitespace-pre-line pr-1 text-muted">{s.excerpt}</p>
        </div>
      ))}
    </div>
  );
}






// ============================================================================
// THE CHAT
// CODE SEGMENT 242 - a chat window: list of messages, input at the bottom, scroll down on a new message.
// ============================================================================
/** The chat itself — full page here, and `compact` inside the floating chatbot panel (ChatbotLauncher). */
export function Chat({ onEscalate, compact = false }) {
  const { t, i18n } = useTranslation();
  // Remembered while the page is open (changing one redraws it): messages, text, busy, copiedIdx.
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState(null);
  const endRef = useRef(null);


  // Runs when the page opens and when messages, busy changes.
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, busy]);


  // Sends POST /api/assistant/chat to the server.
  const send = async (raw) => {
    const message = (raw ?? text).trim();
    if (message.length < 2 || busy) return;

    // Send the earlier messages too, so the assistant knows what we were talking about.
    const history = messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
    setMessages((m) => [...m, { role: 'user', content: message }]);
    setText('');
    setBusy(true);

    try {
      // The answer comes with links, sources and follow-up questions.
      const res = await api('/assistant/chat', { method: 'POST', body: { message, history: history.slice(-20), locale: i18n.language === 'bn' ? 'bn' : 'en' } });

      setMessages((m) => [...m, {
        role: 'assistant',
        content: res.reply,
        programs: res.programs,
        sources: res.sources,
        actions: res.actions || [],
        suggestions: res.suggestions || [],
        suggest: res.suggest_ticket,
        provider: res.provider,
        mode: res.mode,
      }]);
    } catch (err) {
      setMessages((m) => [...m, { role: 'assistant', content: err.message, error: true }]);
    } finally {
      setBusy(false);
    }
  };


  // Copies an answer and shows a tick for a moment.
  const copyReply = async (content, idx) => {
    try {
      await navigator.clipboard.writeText(String(content).replace(/\*\*/g, ''));
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx((cur) => (cur === idx ? null : cur)), 1800);
    } catch { /* clipboard unavailable */ }
  };


  const transcript = messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  const firstQuestion = messages.find((m) => m.role === 'user')?.content || '';

  // Follow-up questions are shown only under the newest answer.
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant' && !m.error);
  const followUps = lastAssistant?.suggestions?.slice(0, 3) || [];



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Card className={cx('flex flex-col overflow-hidden', compact ? 'h-full rounded-none border-0 shadow-none' : 'h-[calc(100vh-14.5rem)] min-h-[30rem] border-line/80 shadow-sm')}>
      {/* The part that shows "Alokdaar assistant". Only if `!compact`. */}
      {!compact && (
        <div className="flex items-center justify-between gap-3 border-b border-line/70 bg-white px-5 py-3">
          {/* The part that shows "Alokdaar assistant". */}
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-forest text-amber" aria-hidden>
              <Icon name="sparkles" className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <p className="text-sm font-semibold text-forest">{t('helpdesk:bot.title')}</p>

              {/* The part that shows "Gemini RAG" / "Hybrid OKF". */}
              <p className="flex items-center gap-1.5 text-[11px] text-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
                {lastAssistant?.provider === 'gemini' ? t('helpdesk:chat.modeGemini') : t('helpdesk:chat.modeOkf')}
              </p>
            </div>
          </div>

          {/* Button "Clear chat". Only if `messages.length > 0`. */}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-medium text-muted transition hover:border-sage hover:text-forest"
            >
              <Icon name="refresh" className="h-3.5 w-3.5" />
              {t('helpdesk:chat.clear')}
            </button>
          )}
        </div>
      )}

      {/* One block for every item in `messages`. */}
      <div className="flex-1 space-y-5 overflow-y-auto bg-[#F7F6F1] px-4 py-5 sm:px-6">
        {messages.length === 0 && (
          <div className={cx('mx-auto flex h-full flex-col items-center justify-center text-center', compact ? 'max-w-xs py-4' : 'max-w-lg py-6')}>
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-forest text-amber shadow-sm" aria-hidden>
              <Icon name="sparkles" className="h-5 w-5" />
            </span>
            <p className={cx('mt-3 font-display font-semibold text-forest', compact ? 'text-lg' : 'text-xl')}>
              {t('helpdesk:chat.welcomeTitle')}
            </p>
            <p className="mt-1 max-w-sm text-xs text-muted sm:text-sm">{t('helpdesk:chat.welcomeBodyShort')}</p>

            {/* One button for every item in `STARTERS`. */}
            <div className={cx('mt-5 grid w-full gap-2 text-left', compact ? 'grid-cols-1' : 'sm:grid-cols-2')}>
              {STARTERS.map(({ key, icon }) => {
                const prompt = t(`helpdesk:chat.suggest.${key}`);


                // What is shown on the screen.
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => send(prompt)}
                    className="group flex items-center gap-2.5 rounded-xl border border-line/80 bg-white px-3.5 py-2.5 text-left text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(20,30,23,0.03)] transition hover:border-forest/40 hover:bg-cream/60"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cream text-forest transition group-hover:bg-forest group-hover:text-white">
                      <Icon name={icon} className="h-3.5 w-3.5" />
                    </span>
                    <span className="line-clamp-2 leading-snug">{prompt}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className="group/msg space-y-2">
            {/* Bubble (its own component). */}
            <Bubble role={m.role}>
              <MessageBody text={m.content} mine={m.role === 'user'} error={m.error} />
            </Bubble>

            {/* One button for every item in `m.actions`. Only if `m.actions.length > 0`. */}
            {m.actions?.length > 0 && (
              <div className="ml-9 flex flex-wrap gap-1.5">
                {/* One button for every item in `m.actions`. */}
                {m.actions.map((a) => (
                  <Button key={a.to} size="sm" variant="outline" to={a.to} className="rounded-full border-forest/20 bg-white px-3 py-1 text-xs text-forest hover:border-forest hover:bg-forest hover:text-white">
                    {a.icon && <Icon name={a.icon} className="h-3.5 w-3.5" />}
                    {a.label}
                  </Button>
                ))}
              </div>
            )}

            {m.sources?.length > 0 && <Sources sources={m.sources} />}



            {/* CODE SEGMENT 243 - (list) One card for every item in `m.programs`. Only if `m.programs.length > 0`. */}
            {/* Also copy from this page: compact. */}
            {m.programs?.length > 0 && (
              <div className={cx('ml-9 grid gap-2', !compact && 'sm:grid-cols-2 lg:grid-cols-3')}>
                {/* One card for every item in `m.programs`. */}
                {m.programs.map((p) => (
                  <Card key={p.id} className="border-line/80 bg-white p-3 shadow-[0_1px_2px_rgba(20,30,23,0.04)]">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[13px] font-semibold leading-snug text-forest">{p.title}</p>
                      {typeof p.eligible === 'boolean' && (
                        <Pill tone={p.eligible ? 'ok' : 'warn'}>
                          {/* Two versions: the first if `p.eligible`, otherwise the second. */}
                          {p.eligible ? t('helpdesk:chat.eligibleBadge') : t('helpdesk:chat.notEligibleBadge')}
                        </Pill>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {formatTaka(p.amount_per_student)}

                      {/* Two versions: the first if `p.deadline`, otherwise the second. */}
                      {p.deadline ? ` · ${t('helpdesk:chat.closes', { date: formatDate(p.deadline) })}` : ''}
                      {p.missing_docs > 0 ? ` · ${t('helpdesk:chat.missingDocs', { count: p.missing_docs })}` : ''}
                    </p>
                    <Button size="sm" variant="outline" className="mt-2.5 h-7 rounded-full px-3 text-xs" to={`/student/scholarships/${p.id}`}>
                      {t('actions.view')}
                    </Button>
                  </Card>
                ))}
              </div>
            )}
            {/* END OF COPY (list) */}

            {/* Buttons: "Copied" / "Copy", "Ask a human". Only if `m.role === 'assistant' && !m.error`. */}
            {m.role === 'assistant' && !m.error && (
              <div className="ml-9 flex flex-wrap items-center gap-3 text-[11px] text-muted">
                {m.suggest && <Pill tone="warn">{t('helpdesk:chat.suggestTicket')}</Pill>}

                {/* Button "Copied" / "Copy": runs copyReply(). */}
                <button
                  type="button"
                  onClick={() => copyReply(m.content, i)}
                  className="inline-flex items-center gap-1 font-medium transition hover:text-forest"
                >
                  <Icon name={copiedIdx === i ? 'check' : 'copy'} className="h-3 w-3" />

                  {/* Two versions: the first if `copiedIdx === i`, otherwise the second. */}
                  {copiedIdx === i ? t('helpdesk:chat.copied') : t('helpdesk:chat.copy')}
                </button>
                <button type="button" className="font-medium text-leaf hover:underline" onClick={() => onEscalate(transcript, firstQuestion)}>
                  {t('helpdesk:chat.createTicketShort')}
                </button>
              </div>
            )}
          </div>
        ))}

        {/* Bubble (its own component). Only if `busy`. */}
        {busy && (
          <Bubble role="assistant">
            <span className="flex items-center gap-1.5 py-0.5 text-muted" role="status" aria-label={t('helpdesk:chat.typing')}>
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-forest/60" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-forest/60 [animation-delay:120ms]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-forest/60 [animation-delay:240ms]" />
            </span>
          </Bubble>
        )}
        <div ref={endRef} />
      </div>

      {/* The part that shows "Send". */}
      <div className="border-t border-line/70 bg-white px-3 py-3 sm:px-4">
        {followUps.length > 0 && (
          <div className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {/* One button for every item in `followUps`. */}
            {followUps.map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => send(label)}
                className="shrink-0 rounded-full border border-line bg-[#F7F6F1] px-3 py-1 text-xs font-medium text-forest transition hover:border-forest/40 hover:bg-cream"
              >
                {label}
              </button>
            ))}
          </div>
        )}



        {/* CODE SEGMENT 244 - (form) Form. Sending it runs send(). */}
        {/* Also copy from this page: send, text, setText, busy. */}
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <div className="flex flex-1 items-end rounded-2xl border border-line bg-[#F7F6F1] px-3 py-1.5 transition focus-within:border-forest focus-within:bg-white">
            <textarea
              className="max-h-28 min-h-[32px] w-full resize-none bg-transparent py-1 text-sm text-ink placeholder:text-muted focus:outline-none"
              rows={1}
              value={text}
              maxLength={2000}
              placeholder={t('helpdesk:chat.placeholderShort')}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              aria-label={t('helpdesk:chat.placeholderShort')}
            />
          </div>
          <Button type="submit" loading={busy} disabled={text.trim().length < 2} className="h-[44px] rounded-2xl px-4">
            {t('helpdesk:chat.send')}
          </Button>
        </form>
        {/* END OF COPY (form) */}
      </div>
    </Card>
  );
}






// ============================================================================
// MY TICKETS
// ============================================================================
function MyTickets({ onNew }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState('');

  // Load the data from the server: GET /api/tickets/mine
  const { data, error, loading, reload } = useApi('/tickets/mine', { status, limit: 50 });
  const items = data?.items || [];


  // What is shown on the screen.
  return (
    <>
      {/* Button "New ticket" and the text around it. */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {['', 'open', 'in_progress', 'resolved', 'closed'].map((s) => (
            <Chip key={s || 'all'} active={status === s} onClick={() => setStatus(s)}>{s ? t(`helpdesk:status.${s}`) : t('helpdesk:tickets.all')}</Chip>
          ))}
        </div>
        <Button size="sm" onClick={onNew}><Icon name="plus" /> {t('helpdesk:tickets.new')}</Button>
      </div>

      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={4} />}
      {!error && !loading && items.length === 0 && (
        <EmptyState icon="check" title={t('helpdesk:tickets.emptyTitle')} body={t('helpdesk:tickets.emptyBody')} />
      )}



      {/* CODE SEGMENT 245 - (list) One card for every item in `items`. */}
      {/* Also copy from this page: items. */}
      <div className="space-y-3">
        {items.map((tk) => (
          <Card key={tk.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            {/* The part that shows "Opened …". */}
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

                {/* Two versions: the first if `tk.rating`, otherwise the second. */}
                {tk.rating ? ` · ${'★'.repeat(tk.rating)}` : ''}
              </p>
            </div>
            <Button size="sm" variant={tk.status === 'resolved' && !tk.rating ? 'primary' : 'outline'} to={`/student/assistant/tickets/${tk.id}`}>
              {tk.status === 'resolved' && !tk.rating ? t('helpdesk:tickets.rate') : t('helpdesk:tickets.view')}
            </Button>
          </Card>
        ))}
      </div>
      {/* END OF COPY (list) */}
    </>
  );
}






// ============================================================================
// THE PAGE WITH TWO TABS
// ============================================================================
export default function Assistant() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'tickets' ? 'tickets' : 'chat';
  // Remembered while the page is open (changing one redraws it): escalate.
  const [escalate, setEscalate] = useState(null); // { transcript, subject }


  // What is shown on the screen.
  return (
    <>
      {/* Page title "AI assistant & help desk". */}
      <PageHeader title={t('helpdesk:title')} subtitle={t('helpdesk:subtitle')} />
      <Tabs className="mb-5" value={tab} onChange={(v) => setParams(v === 'tickets' ? { tab: 'tickets' } : {})}
        tabs={[{ value: 'chat', label: t('helpdesk:tabs.chat') }, { value: 'tickets', label: t('helpdesk:tabs.tickets') }]} />
      {tab === 'chat'
        ? <Chat onEscalate={(transcript, subject) => setEscalate({ transcript, subject })} />
        : <MyTickets onNew={() => setEscalate({ transcript: [], subject: '' })} />}



      {/* CODE SEGMENT 246 - (pop-up) Pop-up window. Open when `Boolean(escalate` is true. */}
      {/* Also copy from this page: escalate, setEscalate, toast, navigate. */}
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
      {/* END OF COPY (pop-up) */}
    </>
  );
}
