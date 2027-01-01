/**
 * OWNER: Common (shared by all members)
 * FEATURE: Live notifications — header bell + bottom-right toasts (FR-M2-03)
 * API: WS /api/ws · GET /api/notifications/poll?after=<id> · GET /api/notifications?limit=6
 *      POST /api/notifications/:id/read
 * PURPOSE: Every signed-in role (student, provider, admin) sees new notifications
 *          the moment they arrive: a toast appears in the bottom-right corner,
 *          the bell's unread badge updates, and clicking either opens the related
 *          screen.
 *
 * Delivery: a WebSocket to /api/ws (server/src/realtime). The server pushes each
 * new notification and every unread-count change; nothing is polled while the
 * socket is up. One catch-up request runs on load, after each reconnect and when
 * a screen calls refreshNotifications(). If the socket can't connect, it retries
 * with backoff and meanwhile checks once a minute, so notifications still arrive.
 * The full list stays in features/notifications/.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, getFreshAccessToken, socketUrl } from '../api/client.js';
import Icon from '../components/Icon.jsx';
import { cx } from '../components/ui.jsx';
import { usePresence } from '../hooks/usePresence.js';
import { useToast } from '../components/Toaster.jsx';
import { localDigits } from '../lib/format.js';
import { notificationLook, notificationTarget } from './targets.js';
import NotificationItem, { cleanBody, collapse, groupByDay } from './NotificationItem.jsx';






// ============================================================================
// SETTINGS AND SHARED VALUES
// ============================================================================
// Live updates arrive over a WebSocket (/api/ws). These only matter when it is down.
const FALLBACK_POLL_MS = 60_000;
const BURST_MS = 400;
const EVENT = 'alokdaar:notifications-changed';




/** Any screen can ask the bell/pop-ups to re-check right away (after read / read-all). */
// Call it after an action that marks something as read, so the bell is correct at once.
export function refreshNotifications() {
  window.dispatchEvent(new Event(EVENT));
}




const Ctx = createContext({ unread: 0, refresh: () => {} });




export const useLiveNotifications = () => useContext(Ctx);






// ============================================================================
// RECEIVE LIVE NOTIFICATIONS
// ============================================================================
/** Read / unread for every id of a (collapsed) row. */
async function setRead(n, read) {
  let res;
  for (const id of n.ids || [n.id]) res = await api(`/notifications/${id}/${read ? 'read' : 'unread'}`, { method: 'POST' });
  return res;
}




/**
 * Wrap the signed-in shell. New notifications appear in the shared bottom-right
 * toast stack (Toaster.jsx): one card for a single arrival, one summary card for
 * a burst, and nothing while the Notifications page is already open.
 */
export function LiveNotificationsProvider({ role, children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const toast = useToast();
  // Remembered while the page is open (changing one redraws it): unread.
  const [unread, setUnread] = useState(0);
  const cursor = useRef(null);
  const busy = useRef(false);
  const onCenter = useRef(false);
  onCenter.current = location.pathname.startsWith(`/${role}/notifications`);

  const open = useCallback(async (n, target) => {
    try { await api(`/notifications/${n.id}/read`, { method: 'POST' }); } catch { /* still navigate */ }
    refreshNotifications();
    navigate(target || `/${role}/notifications`);
  }, [navigate, role]);

  // Shows one message, or one summary when many arrive together.
  const announce = useCallback((items) => {
    // No pop-up when there is nothing new, or when the notification page is already open.
    if (!items.length || onCenter.current) return;

    if (items.length === 1) {
      // One new notification: show it with its own icon, colour and link.
      const n = items[0];
      const look = notificationLook(n.kind);
      const { text, link, isMeeting } = cleanBody(n.body, n.kind);
      const target = notificationTarget(n, role);

      const toastLink = link
        ? (isMeeting
          ? { label: t('notifications:join'), href: link, icon: 'video' }
          : (!target ? { label: t('actions.open'), href: link, icon: 'link' } : undefined))
        : undefined;

      toast(text || '', look.tone, {
        key: `notification:${n.id}`,
        title: n.title,
        icon: look.icon,
        duration: 8000,
        onClick: () => open(n, target),
        action: target ? { label: t('live.open'), onClick: () => open(n, target) } : undefined,
        link: toastLink,
      });

      return;
    }

    // A burst (several at once) → one summary card instead of a wall of pop-ups.
    toast(t('live.burstBody'), 'info', {
      key: 'notification:burst',
      title: t('live.burst', { count: items.length }),
      icon: 'bell',
      duration: 8000,
      onClick: () => navigate(`/${role}/notifications`),
      action: { label: t('live.viewAll'), onClick: () => navigate(`/${role}/notifications`) },
    });
  }, [toast, open, navigate, role, t]);

  // One catch-up request: unread count + anything newer than the cursor. Runs on
  // load, after every (re)connect (to pick up what arrived while offline), when a
  // screen calls refreshNotifications(), and on a slow timer only while the
  // socket is down.
  // Asks the server once for everything newer than the last one we have.
  const sync = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;

    try {
      const res = await api('/notifications/poll', { query: cursor.current == null ? {} : { after: cursor.current } });
      setUnread(res.unread);
      if (cursor.current != null && res.items?.length) announce(res.items.filter((x) => !x.read_at));
      cursor.current = res.cursor;
    } catch { /* offline / signed out — the socket or next sync catches up */ }
    finally { busy.current = false; }
  }, [announce]);

  // Several pushes in a burst (e.g. a provider deciding many applications)
  // become one summary toast instead of a pile.
  const pending = useRef([]);
  const flushTimer = useRef(null);

  const queue = useCallback((item) => {
    pending.current.push(item);
    clearTimeout(flushTimer.current);

    flushTimer.current = setTimeout(() => {
      const items = pending.current;
      pending.current = [];
      announce(items);
    }, BURST_MS);
  }, [announce]);

  // The socket must not reconnect when these callbacks change identity (route
  // or language change), so the effect reads them through refs.
  const syncRef = useRef(sync);
  const queueRef = useRef(queue);
  syncRef.current = sync;
  queueRef.current = queue;

  // Remembered while the page is open (changing one redraws it): live.
  const [live, setLive] = useState(false);


  // Runs once, when this appears on the screen. The returned function cleans up.
  useEffect(() => {
    const sync = () => syncRef.current();
    const queue = (item) => queueRef.current(item);
    let ws = null;
    let closed = false;
    let attempt = 0;
    let retryTimer = null;
    let fallbackTimer = null;
    let gen = 0;
    let connecting = false;


    const startFallback = () => {
      if (fallbackTimer) return;
      fallbackTimer = setInterval(() => { if (document.visibilityState === 'visible') sync(); }, FALLBACK_POLL_MS);
    };


    const stopFallback = () => { clearInterval(fallbackTimer); fallbackTimer = null; };


    const scheduleReconnect = (fast) => {
      if (closed) return;
      clearTimeout(retryTimer);

      // 1 s, 2 s, 4 s … up to 30 s, with jitter so a server restart isn't
      // hit by every browser at the same moment.
      // Wait longer after every failed try (at most 30 seconds), and a bit random, so that not everyone comes back
      // at once.
      const base = fast ? 250 : Math.min(30_000, 1000 * 2 ** attempt);
      attempt += 1;
      retryTimer = setTimeout(connect, base / 2 + Math.random() * base / 2);
    };


    async function connect() {
      // Do nothing if there is already a connection.
      if (closed || connecting || (ws && ws.readyState <= 1)) return;
      if (typeof WebSocket === 'undefined') { startFallback(); return; }
      clearTimeout(retryTimer);
      retryTimer = null;
      connecting = true;
      const myGen = ++gen;
      let token;

      try {
        // The connection needs a valid login token. Without one, ask every now and then instead.
        token = await getFreshAccessToken();
      } catch {
        if (myGen === gen) connecting = false;

        if (!closed && myGen === gen) {
          startFallback();
          scheduleReconnect();
        }

        return;
      }

      if (closed || myGen !== gen) {
        if (myGen === gen) connecting = false;
        return;
      }

      if (ws) {
        const prev = ws;
        ws = null;
        try { prev.close(1000, 'superseded'); } catch { /* ignore */ }
      }

      // Open the live connection and send the token as the first message.
      const sock = new WebSocket(socketUrl());
      ws = sock;
      connecting = false;

      sock.onopen = () => {
        if (closed || myGen !== gen || ws !== sock) {
          try { sock.close(1000, 'stale'); } catch { /* ignore */ }
          return;
        }

        sock.send(JSON.stringify({ type: 'auth', token }));
      };

      // A message from the server arrived.
      sock.onmessage = (ev) => {
        if (closed || myGen !== gen || ws !== sock) return;
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }

        if (msg.type === 'ready') {
          attempt = 0;
          setLive(true);
          stopFallback();
          sync(); // catch up on anything sent while we were disconnected
        } else if (msg.type === 'notification') {
          setUnread(msg.unread);
          const id = Number(msg.item?.id);

          if (id && (cursor.current == null || id > cursor.current)) {
            cursor.current = id;
            if (!msg.item.read_at) queue(msg.item);
          }
        } else if (msg.type === 'unread') {
          setUnread(msg.unread);
        }
      };

      sock.onclose = (ev) => {
        if (myGen !== gen || ws !== sock) return;
        ws = null;
        setLive(false);
        if (closed) return;
        startFallback();

        // 4001: the access token behind this socket expired — refresh and come
        // straight back. Anything else: back off.
        scheduleReconnect(ev.code === 4001);
      };

      sock.onerror = () => { /* onclose follows */ };
    }


    sync();
    connect();


    // The user came back to this tab, or the internet is back: connect again and refresh the number.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (!ws && !connecting) { attempt = 0; connect(); }
      sync();
    };


    const onOnline = () => { attempt = 0; connect(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener(EVENT, sync);

    return () => {
      closed = true;
      gen += 1;
      connecting = false;
      clearTimeout(retryTimer);
      clearTimeout(flushTimer.current);
      stopFallback();

      if (ws) {
        const cur = ws;
        ws = null;
        cur.close(1000, 'signed out');
      }

      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener(EVENT, sync);
    };
  }, []);

  return <Ctx.Provider value={{ unread, refresh: sync, live }}>{children}</Ctx.Provider>;
}






// ============================================================================
// BELL IN THE HEADER
// CODE SEGMENT 180 - a drop-down panel with a list: open state, click outside to close, load when opened.
// ============================================================================
export function NotificationBell({ role }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { unread } = useLiveNotifications();
  // Remembered while the page is open (changing one redraws it): open, tab, items, ring.
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('all');
  const [items, setItems] = useState(null);
  const [ring, setRing] = useState(false);
  const presence = usePresence(open);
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


  // Runs when the page opens and when location.pathname changes.
  useEffect(() => { setOpen(false); }, [location.pathname]);


  // Runs when the page opens and when open, unread, tab changes: GET /api/notifications. The returned function
  // cleans up.
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    api('/notifications', { query: { limit: 12, unread: tab === 'unread' ? 'true' : undefined } })
      .then((r) => { if (alive) setItems(r.items); })
      .catch(() => { if (alive) setItems([]); });

    // A click outside or the Escape key closes the list.
    const onDoc = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { alive = false; document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open, unread, tab]);

  // Changes one notification in the list on the screen, without loading everything again.
  const patch = (n, read) => setItems((list) => list?.map((x) => ((n.ids || [n.id]).includes(x.id) ? { ...x, read_at: read ? new Date().toISOString() : null } : x)));


  // Click on a notification: mark it as read and open the page that belongs to it.
  const go = async (n) => {
    if (!n.read_at) {
      try { await setRead(n, true); } catch { /* ignore */ }
      refreshNotifications();
    }

    setOpen(false);
    navigate(notificationTarget(n, role) || `/${role}/notifications`);
  };


  // Show the change at once; put it back if the server refuses.
  const toggleRead = async (n) => {
    const read = !n.read_at;
    patch(n, read);
    try { await setRead(n, read); } catch { patch(n, !read); }
    refreshNotifications();
  };

  // Remembered while the page is open (changing one redraws it): marking.
  const [marking, setMarking] = useState(false);


  // Sends POST /api/notifications/read-all to the server.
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



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="true" aria-expanded={open} aria-label={label} title={label}
        className={cx('relative rounded-full p-2 text-forest transition-colors hover:bg-cream', open && 'bg-cream')}>
        <Icon name="bell" className={cx('h-5 w-5 origin-top', ring && 'animate-[bell-ring_1s_ease-in-out]')} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-amber px-1 text-[10px] font-bold text-forest ring-2 ring-surface">
            {/* Two versions: the first if `unread > 99`, otherwise the second. */}
            {unread > 99 ? '99+' : localDigits(unread)}
          </span>
        )}
      </button>

      {/* The part that shows "Notifications". Only if `presence.mounted`. */}
      {presence.mounted && (
        <div className={cx('card fixed inset-x-3 top-[4.25rem] z-40 origin-top overflow-hidden p-0 shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[25rem] sm:origin-top-right', presence.closing ? 'menu-out' : 'menu-in')}>
          {/* The part that shows "Notifications". */}
          <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3.5">
            <p className="flex items-center gap-2 text-base font-semibold">
              {t('nav.notifications')}
              {unread > 0 && <span className="rounded-full bg-amber px-2 py-px text-[11px] font-bold text-forest">{localDigits(unread)}</span>}
            </p>

            {/* Button "Mark all read" and the text around it. */}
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

          {/* The same button repeated for each item of the list below. */}
          <div className="flex gap-1 border-b border-line px-3" role="tablist">
            {['all', 'unread'].map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setItems(null); setTab(k); }}
                className={cx('border-b-2 px-2 pb-2 text-xs font-semibold transition-colors',
                  tab === k ? 'border-forest text-forest' : 'border-transparent text-muted hover:text-forest')}>
                {/* Two versions: the first if `k === 'all'`, otherwise the second. */}
                {k === 'all' ? t('notifications:all') : t('notifications:unread')}
                {k === 'unread' && unread > 0 && <span className="ml-1 text-muted">({localDigits(unread)})</span>}
              </button>
            ))}
          </div>

          {/* One block for every item in `groups`. */}
          <div className="max-h-[calc(100dvh-14rem)] overflow-y-auto overscroll-contain sm:max-h-[min(60vh,28rem)]">
            {items == null && (
              <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-cream" />)}</div>
            )}

            {/* The part that shows "You're all caught up". Only if `items.length === 0`. */}
            {items?.length === 0 && (
              <div className="flex flex-col items-center px-6 py-10 text-center">
                <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sage-soft text-leaf"><Icon name="checkCheck" className="h-6 w-6" /></span>
                <p className="text-sm font-semibold">{t('live.empty')}</p>
                <p className="mt-1 text-xs text-muted">{t('live.emptyBody')}</p>
              </div>
            )}

            {/* One block for every item in `groups`. */}
            {groups.map(([bucket, rows]) => (
              <div key={bucket}>
                <p className="sticky top-0 z-20 bg-surface/95 px-4 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted backdrop-blur">
                  {t(`notifications:day.${bucket}`)}
                </p>

                {/* One block for every item in `rows`. */}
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
