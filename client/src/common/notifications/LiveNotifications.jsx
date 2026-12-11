/**
 * OWNER: Common (shared by all members)
 * FEATURE: Live notifications — header bell + top-of-screen pop-ups (FR-M2-03)
 * API: GET /api/notifications/poll?after=<id> · GET /api/notifications?limit=6
 *      POST /api/notifications/:id/read
 * PURPOSE: Every signed-in role (student, provider, admin) sees new notifications
 *          the moment they arrive: a banner slides down at the top of the screen,
 *          the bell's unread badge updates, and clicking either opens the related
 *          screen. Polls every 20 s while the tab is visible, immediately when the
 *          tab regains focus, and whenever a screen calls refreshNotifications()
 *          (e.g. after "mark all read"). The full list stays in features/notifications/.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import Icon from '../components/Icon.jsx';
import { cx } from '../components/ui.jsx';
import { localDigits } from '../lib/format.js';
import { notificationLook, notificationTarget } from './targets.js';
import NotificationItem, { TONES, cleanBody, collapse, groupByDay } from './NotificationItem.jsx';

const POLL_MS = 20_000;
const POPUP_MS = 8_000;
const MAX_POPUPS = 3;
const EVENT = 'alokdaar:notifications-changed';

/** Any screen can ask the bell/pop-ups to re-check right away (after read / read-all). */
export function refreshNotifications() {
  window.dispatchEvent(new Event(EVENT));
}

const Ctx = createContext({ unread: 0, refresh: () => {} });
export const useLiveNotifications = () => useContext(Ctx);

const ACCENT = { good: 'bg-leaf', bad: 'bg-danger', warn: 'bg-amber', info: 'bg-info' };

/** Read / unread for every id of a (collapsed) row. */
async function setRead(n, read) {
  let res;
  for (const id of n.ids || [n.id]) res = await api(`/notifications/${id}/${read ? 'read' : 'unread'}`, { method: 'POST' });
  return res;
}

function Popup({ n, role, onClose, onOpen }) {
  const { t } = useTranslation();
  const look = notificationLook(n.kind);
  const { text, link } = cleanBody(n.body);
  const [shown, setShown] = useState(false);
  const [paused, setPaused] = useState(false);
  const left = useRef(POPUP_MS);
  const started = useRef(0);

  useEffect(() => { const id = requestAnimationFrame(() => setShown(true)); return () => cancelAnimationFrame(id); }, []);
  // Countdown that pauses while hovered (the bar below shows the time left).
  useEffect(() => {
    if (paused) return undefined;
    started.current = Date.now();
    const id = setTimeout(onClose, left.current);
    return () => { clearTimeout(id); left.current -= Date.now() - started.current; };
  }, [paused, onClose]);

  const target = notificationTarget(n, role);
  return (
    <div
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={cx(
        'pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-2xl border border-line bg-surface py-3.5 pl-5 pr-3 shadow-xl ring-1 ring-forest/5 transition-all duration-300',
        shown ? 'translate-y-0 scale-100 opacity-100' : '-translate-y-6 scale-95 opacity-0',
      )}
    >
      <span className={cx('absolute inset-y-0 left-0 w-1.5', ACCENT[look.tone])} aria-hidden />
      <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', TONES[look.tone])}>
        <Icon name={look.icon} className="h-[18px] w-[18px]" />
      </span>
      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(n, target)}>
        <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-leaf">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber" /> {t('live.new')}
        </span>
        <span className="mt-0.5 block text-sm font-semibold leading-snug text-forest">{n.title}</span>
        {text && <span className="mt-0.5 line-clamp-2 block text-xs text-muted">{text}</span>}
        <span className="mt-2 flex items-center gap-2">
          {target && <span className="rounded-full bg-cream px-2.5 py-1 text-[11px] font-semibold text-forest">{t('live.open')} →</span>}
          {link && (
            <a href={link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 rounded-full bg-forest px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-forest/90">
              <Icon name="video" className="h-3 w-3" /> {t('notifications:join')}
            </a>
          )}
        </span>
      </button>
      <button type="button" onClick={onClose} className="rounded-full p-1 text-muted hover:bg-cream hover:text-forest" aria-label={t('live.dismiss')}>
        <Icon name="x" className="h-4 w-4" />
      </button>
      <span className={cx('toast-countdown absolute bottom-0 left-0 h-1 w-full origin-left opacity-60', ACCENT[look.tone])}
        style={{ animationDuration: `${POPUP_MS}ms`, animationPlayState: paused ? 'paused' : 'running' }} aria-hidden />
    </div>
  );
}

/** Wrap the signed-in shell. Renders the pop-up stack at the top of the viewport. */
export function LiveNotificationsProvider({ role, children }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [unread, setUnread] = useState(0);
  const [popups, setPopups] = useState([]);
  const cursor = useRef(null);
  const busy = useRef(false);

  const poll = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const res = await api('/notifications/poll', { query: cursor.current == null ? {} : { after: cursor.current } });
      setUnread(res.unread);
      if (cursor.current != null && res.items?.length) {
        setPopups((list) => [...list, ...res.items.filter((x) => !x.read_at)].slice(-MAX_POPUPS));
      }
      cursor.current = res.cursor;
    } catch { /* offline / signed out — try again next tick */ }
    finally { busy.current = false; }
  }, []);

  useEffect(() => {
    poll();
    const tick = setInterval(() => { if (document.visibilityState === 'visible') poll(); }, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') poll(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener(EVENT, poll);
    return () => {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener(EVENT, poll);
    };
  }, [poll]);

  const close = useCallback((id) => setPopups((list) => list.filter((x) => x.id !== id)), []);
  const open = async (n, target) => {
    close(n.id);
    try { await api(`/notifications/${n.id}/read`, { method: 'POST' }); } catch { /* still navigate */ }
    refreshNotifications();
    navigate(target || `/${role}/notifications`);
  };

  return (
    <Ctx.Provider value={{ unread, refresh: poll }}>
      {children}
      {createPortal(
        <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] mx-auto flex w-[min(28rem,calc(100vw-1.5rem))] flex-col gap-2"
          aria-live="polite" aria-label={t('live.region')}>
          {popups.map((n) => (
            <Popup key={n.id} n={n} role={role} onClose={() => close(n.id)} onOpen={open} />
          ))}
        </div>,
        document.body,
      )}
    </Ctx.Provider>
  );
}

/** Header bell: unread badge (gently rings when something new arrives) + a panel of the latest. */
export function NotificationBell({ role }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { unread } = useLiveNotifications();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('all');
  const [items, setItems] = useState(null);
  const [ring, setRing] = useState(false);
  const prevUnread = useRef(unread);
  const box = useRef(null);

  // Wiggle the bell when the unread count goes up.
  useEffect(() => {
    if (unread > prevUnread.current) {
      setRing(true);
      const id = setTimeout(() => setRing(false), 1200);
      prevUnread.current = unread;
      return () => clearTimeout(id);
    }
    prevUnread.current = unread;
    return undefined;
  }, [unread]);

  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    api('/notifications', { query: { limit: 12, unread: tab === 'unread' ? 'true' : undefined } })
      .then((r) => { if (alive) setItems(r.items); })
      .catch(() => { if (alive) setItems([]); });
    const onDoc = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { alive = false; document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open, unread, tab]);

  const patch = (n, read) => setItems((list) => list?.map((x) => ((n.ids || [n.id]).includes(x.id) ? { ...x, read_at: read ? new Date().toISOString() : null } : x)));

  const go = async (n) => {
    if (!n.read_at) {
      try { await setRead(n, true); } catch { /* ignore */ }
      refreshNotifications();
    }
    setOpen(false);
    navigate(notificationTarget(n, role) || `/${role}/notifications`);
  };

  const toggleRead = async (n) => {
    const read = !n.read_at;
    patch(n, read);
    try { await setRead(n, read); } catch { patch(n, !read); }
    refreshNotifications();
  };

  const [marking, setMarking] = useState(false);
  const markAllRead = async () => {
    setMarking(true);
    try {
      await api('/notifications/read-all', { method: 'POST' });
      setItems((list) => (tab === 'unread' ? [] : list?.map((n) => (n.read_at ? n : { ...n, read_at: new Date().toISOString() }))));
      refreshNotifications(); // badge + the Notifications page (if open) update
    } catch { /* leave as is; the next poll shows the real state */ }
    finally { setMarking(false); }
  };

  const label = unread > 0 ? t('live.bellUnread', { count: unread }) : t('nav.notifications');
  const groups = items ? groupByDay(collapse(items)) : [];
  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="true" aria-expanded={open} aria-label={label} title={label}
        className={cx('relative rounded-full p-2 text-forest transition-colors hover:bg-cream', open && 'bg-cream')}>
        <Icon name="bell" className={cx('h-5 w-5 origin-top', ring && 'animate-[bell-ring_1s_ease-in-out]')} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-amber px-1 text-[10px] font-bold text-forest ring-2 ring-surface">
            {unread > 99 ? '99+' : localDigits(unread)}
          </span>
        )}
      </button>
      {open && (
        <div className="card absolute right-0 z-40 mt-2 w-[min(25rem,calc(100vw-2rem))] origin-top-right animate-[pop-in_160ms_ease-out] overflow-hidden p-0 shadow-xl">
          <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3.5">
            <p className="flex items-center gap-2 text-base font-semibold">
              {t('nav.notifications')}
              {unread > 0 && <span className="rounded-full bg-amber px-2 py-px text-[11px] font-bold text-forest">{localDigits(unread)}</span>}
            </p>
            <span className="flex items-center gap-1">
              {unread > 0 && (
                <button type="button" onClick={markAllRead} disabled={marking} title={t('live.markAll')}
                  className="flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-leaf hover:bg-cream disabled:opacity-50">
                  <Icon name="checkCheck" className="h-4 w-4" /> {t('live.markAll')}
                </button>
              )}
              <Link to={`/${role}/notifications#preferences`} title={t('live.settings')} aria-label={t('live.settings')}
                className="rounded-full p-1.5 text-muted hover:bg-cream hover:text-forest">
                <Icon name="settings" className="h-4 w-4" />
              </Link>
            </span>
          </div>
          <div className="flex gap-1 border-b border-line px-3" role="tablist">
            {['all', 'unread'].map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setItems(null); setTab(k); }}
                className={cx('border-b-2 px-2 pb-2 text-xs font-semibold transition-colors',
                  tab === k ? 'border-forest text-forest' : 'border-transparent text-muted hover:text-forest')}>
                {k === 'all' ? t('notifications:all') : t('notifications:unread')}
                {k === 'unread' && unread > 0 && <span className="ml-1 text-muted">({localDigits(unread)})</span>}
              </button>
            ))}
          </div>
          <div className="max-h-[min(60vh,28rem)] overflow-y-auto">
            {items == null && (
              <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-cream" />)}</div>
            )}
            {items?.length === 0 && (
              <div className="flex flex-col items-center px-6 py-10 text-center">
                <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sage-soft text-leaf"><Icon name="checkCheck" className="h-6 w-6" /></span>
                <p className="text-sm font-semibold">{t('live.empty')}</p>
                <p className="mt-1 text-xs text-muted">{t('live.emptyBody')}</p>
              </div>
            )}
            {groups.map(([bucket, rows]) => (
              <div key={bucket}>
                <p className="sticky top-0 z-20 bg-surface/95 px-4 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted backdrop-blur">
                  {t(`notifications:day.${bucket}`)}
                </p>
                <ul className="divide-y divide-line/70">
                  {rows.map((n) => <NotificationItem key={n.id} n={n} compact onOpen={go} onToggleRead={toggleRead} />)}
                </ul>
              </div>
            ))}
          </div>
          <Link to={`/${role}/notifications`} className="flex items-center justify-center gap-1 border-t border-line px-4 py-2.5 text-sm font-semibold text-leaf hover:bg-cream/60">
            {t('live.viewAll')} <Icon name="chevronRight" className="h-4 w-4" />
          </Link>
        </div>
      )}
    </div>
  );
}
