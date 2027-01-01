/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑥ AI Assistant & Help Desk (FR-AI-01, FR-AI-05)
 * PURPOSE: Floating chatbot button on every student page. Opens the same assistant
 *          chat as /student/assistant in a corner panel (full screen on phones).
 *          The panel stays mounted while closed, so the conversation survives
 *          page changes. Hidden on the assistant page itself.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Icon from '../../common/components/Icon.jsx';
import LiquidChatIcon from './LiquidChatIcon.jsx';
import { useToast } from '../../common/components/Feedback.jsx';
import { cx } from '../../common/components/ui.jsx';
import { Chat } from './Assistant.jsx';
import { CreateTicketDialog, ticketCode } from './helpdeskUi.jsx';






// ============================================================================
// ROUND CHAT BUTTON ON EVERY PAGE
// CODE SEGMENT 247 - a floating button that opens a panel.
// ============================================================================
export default function ChatbotLauncher() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const toast = useToast();
  // Remembered while the page is open (changing one redraws it): open, opened, engaged, escalate, filled.
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false); // mount the chat on first open, then keep it
  const [engaged, setEngaged] = useState(false);
  const [escalate, setEscalate] = useState(null);
  const [filled, setFilled] = useState(false); // liquid reached the top: show the close icon
  const button = useRef(null);
  const onAssistantPage = pathname.startsWith('/student/assistant');


  // Runs when the page opens and when open, escalate changes. The returned function cleans up.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !escalate) { setOpen(false); button.current?.focus(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, escalate]);


  // Runs when the page opens and when open changes. The returned function cleans up.
  useEffect(() => {
    if (!open) { setFilled(false); return undefined; }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => setFilled(true), still ? 0 : 600);
    return () => clearTimeout(timer);
  }, [open]);


  // Runs when the page opens and when onAssistantPage changes.
  useEffect(() => { if (onAssistantPage) setOpen(false); }, [onAssistantPage]);


  // On phones the panel is full screen: after following a link from it (a programme
  // card, an article), close it so the new page is actually visible.
  useEffect(() => {
    if (window.matchMedia('(max-width: 639px)').matches) setOpen(false);
  }, [pathname]);
  if (onAssistantPage) return null;

  const toggle = () => { setOpened(true); setOpen((o) => !o); };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div className="no-print">
      {/* The part that shows "Alokdaar assistant". Only if `opened`. */}
      {opened && (
        <section
          role="dialog"
          aria-label={t('helpdesk:bot.title')}
          aria-hidden={!open}
          className={cx(
            'fixed z-40 flex flex-col overflow-hidden bg-surface shadow-2xl transition duration-200',
            'inset-0 sm:inset-auto sm:bottom-24 sm:right-6 sm:h-[min(600px,calc(100vh-8rem))] sm:w-[400px] sm:rounded-2xl sm:border sm:border-line',
            open ? 'translate-y-0 opacity-100' : 'pointer-events-none invisible translate-y-3 opacity-0',
          )}
        >
          {/* Top part: "Alokdaar assistant". */}
          <header className="flex items-center gap-3 bg-forest px-4 py-3 text-white">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber text-forest">
              <Icon name="sparkles" className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="font-display font-semibold">{t('helpdesk:bot.title')}</p>
              <p className="text-xs text-white/70">{t('helpdesk:bot.subtitle')}</p>
            </div>
            <Link to="/student/assistant" className="rounded-full p-2 hover:bg-white/10" title={t('helpdesk:bot.fullPage')} aria-label={t('helpdesk:bot.fullPage')}>
              <Icon name="layers" className="h-4 w-4" />
            </Link>

            {/* Button "Close the assistant". */}
            <button type="button" onClick={() => setOpen(false)} className="rounded-full p-2 hover:bg-white/10" aria-label={t('helpdesk:bot.close')}>
              <Icon name="x" className="h-4 w-4" />
            </button>
          </header>
          <div className="min-h-0 flex-1">
            <Chat compact onEscalate={(transcript, subject) => setEscalate({ transcript, subject })} />
          </div>
        </section>
      )}

      {/* Button "Close the assistant" / "Open the assistant": runs toggle(). Only on bigger screens. */}
      <button
        ref={button}
        type="button"
        onClick={toggle}
        onPointerEnter={() => setEngaged(true)}
        onPointerLeave={() => setEngaged(false)}
        onFocus={() => setEngaged(true)}
        onBlur={() => setEngaged(false)}
        aria-expanded={open}
        aria-label={open ? t('helpdesk:bot.close') : t('helpdesk:bot.open')}
        title={open ? t('helpdesk:bot.close') : t('helpdesk:bot.open')}
        className={cx(
          'fixed bottom-5 right-5 z-20 h-14 w-14 items-center justify-center rounded-full bg-forest text-white shadow-lg ring-4 ring-sage/40 transition-transform hover:scale-105 focus:outline-none focus-visible:ring-amber sm:bottom-6 sm:right-6',
          open ? 'hidden sm:flex' : 'flex',
        )}
      >
        {/* Two versions: the first if `open && filled`, otherwise the second. */}
        {open && filled ? <Icon name="x" className="h-6 w-6" /> : <LiquidChatIcon open={open} engaged={engaged} className="h-6 w-6" />}
        {!open && !opened && <span className="absolute right-0.5 top-0.5 h-3.5 w-3.5 rounded-full border-2 border-forest bg-amber" aria-hidden />}
      </button>



      {/* CODE SEGMENT 248 - (pop-up) Pop-up window. Open when `Boolean(escalate` is true. */}
      {/* Also copy from this page: escalate, setEscalate, setOpen, toast, navigate. */}
      <CreateTicketDialog
        open={Boolean(escalate)}
        transcript={escalate?.transcript}
        defaultSubject={escalate?.subject || ''}
        onClose={() => setEscalate(null)}
        onCreated={(ticket) => {
          setEscalate(null);
          setOpen(false);
          toast(t('helpdesk:create.created', { code: ticketCode(ticket.id, ticket.created_at) }));
          navigate(`/student/assistant/tickets/${ticket.id}`);
        }}
      />
      {/* END OF COPY (pop-up) */}
    </div>
  );
}
