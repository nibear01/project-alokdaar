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
import { formatDateTime } from '../lib/format.js';
import { notificationLook, notificationTarget } from './targets.js';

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

const TONES = {
  good: 'bg-leaf/15 text-leaf',
  bad: 'bg-danger/10 text-danger',
  warn: 'bg-amber/20 text-forest',
  info: 'bg-sage text-forest',
};

function Popup({ n, role, onClose, onOpen }) {
  const { t } = useTranslation();
  const look = notificationLook(n.kind);
  const [shown, setShown] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => { const id = requestAnimationFrame(() => setShown(true)); return () => cancelAnimationFrame(id); }, []);
  useEffect(() => {
    if (paused) return undefined;
    const id = setTimeout(onClose, POPUP_MS);
    return () => clearTimeout(id);
  }, [paused, onClose]);

  const target = notificationTarget(n, role);
  return (
    <div
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={cx(
        'pointer-events-auto flex w-full items-start gap-3 rounded-2xl border border-line bg-surface p-3.5 shadow-lg ring-1 ring-forest/5 transition-all duration-300',
        shown ? 'translate-y-0 opacity-100' : '-translate-y-6 opacity-0',
      )}
    >
      <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', TONES[look.tone])}>
        <Icon name={look.icon} className="h-4 w-4" />
      </span>
      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(n, target)}>
        <span className="block text-sm font-semibold text-forest">{n.title}</span>
        {n.body && <span className="mt-0.5 line-clamp-2 block text-xs text-muted">{n.body}</span>}
        {target && <span className="mt-1 inline-block text-[11px] font-semibold text-leaf">{t('live.open')} →</span>}
      </button>
      <button type="button" onClick={onClose} className="rounded-full p-1 text-muted hover:bg-cream hover:text-forest" aria-label={t('live.dismiss')}>
        <Icon name="x" className="h-4 w-4" />
      </button>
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

/** Header bell: unread badge + a dropdown of the latest six. */
export function NotificationBell({ role }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { unread } = useLiveNotifications();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null);
  const box = useRef(null);

  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    api('/notifications', { query: { limit: 6 } })
      .then((r) => { if (alive) setItems(r.items); })
      .catch(() => { if (alive) setItems([]); });
    const onDoc = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { alive = false; document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open, unread]);

  const go = async (n) => {
    if (!n.read_at) {
      try { await api(`/notifications/${n.id}/read`, { method: 'POST' }); } catch { /* ignore */ }
      refreshNotifications();
    }
    navigate(notificationTarget(n, role) || `/${role}/notifications`);
  };

  const [marking, setMarking] = useState(false);
  const markAllRead = async () => {
    setMarking(true);
    try {
      await api('/notifications/read-all', { method: 'POST' });
      setItems((list) => list?.map((n) => (n.read_at ? n : { ...n, read_at: new Date().toISOString() })));
      refreshNotifications(); // badge + the Notifications page (if open) update
    } catch { /* leave as is; the next poll shows the real state */ }
    finally { setMarking(false); }
  };

  const label = unread > 0 ? t('live.bellUnread', { count: unread }) : t('nav.notifications');
  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="true" aria-expanded={open} aria-label={label} title={label}
        className="relative rounded-full p-2 text-forest hover:bg-cream">
        <Icon name="bell" className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-amber px-1 text-[10px] font-bold text-forest ring-2 ring-surface">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="card absolute right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden p-0">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-sm font-semibold">{t('nav.notifications')}</p>
            {unread > 0 && (
              <span className="flex items-center gap-3">
                <span className="text-xs text-muted">{t('live.unreadCount', { count: unread })}</span>
                <button type="button" onClick={markAllRead} disabled={marking}
                  className="flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-leaf hover:bg-cream disabled:opacity-50">
                  <Icon name="check" className="h-3.5 w-3.5" /> {t('live.markAll')}
                </button>
              </span>
            )}
          </div>
          <div className="max-h-[60vh] divide-y divide-line overflow-y-auto">
            {items == null && <p className="px-4 py-6 text-center text-xs text-muted">{t('live.loading')}</p>}
            {items?.length === 0 && <p className="px-4 py-6 text-center text-xs text-muted">{t('live.empty')}</p>}
            {items?.map((n) => {
              const look = notificationLook(n.kind);
              return (
                <button key={n.id} type="button" onClick={() => go(n)}
                  className={cx('flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-cream/60', !n.read_at && 'bg-sage-soft/40')}>
                  <span className={cx('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full', TONES[look.tone])}>
                    <Icon name={look.icon} className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block truncate text-sm', !n.read_at && 'font-semibold')}>{n.title}</span>
                    <span className="block text-[11px] text-muted">{formatDateTime(n.created_at)}</span>
                  </span>
                  {!n.read_at && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-amber" />}
                </button>
              );
            })}
          </div>
          <Link to={`/${role}/notifications`} className="block border-t border-line px-4 py-2.5 text-center text-sm font-semibold text-leaf hover:bg-cream/60">
            {t('live.viewAll')}
          </Link>
        </div>
      )}
    </div>
  );
}
