/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: Multi-channel Notification Center
 * FR: FR-M2-03 (in-app center, read state, channel preferences)
 * FIGMA: shared shell "Notifications" (student sidebar)
 * API: GET /api/notifications · POST /api/notifications/:id/read · POST /api/notifications/read-all
 *      GET /api/notifications/preferences · PUT /api/notifications/preferences
 * PURPOSE: Everything Alokdaar told the student (decisions, interviews,
 *          document checks, payments, tickets) with unread state, deep links to
 *          the related screen, and email / SMS toggles (in-app is always on).
 * NOTE: Also mounted for providers and admins; deep links and icons come from
 *       common/notifications/targets.js so the header bell, the top-of-screen
 *       pop-ups and this page agree. (Extended by Naved Abrar Nibir, 22201025.)
 */
import { useEffect, useId, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { Banner, EmptyState, ErrorState, Skeleton, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import Switch from '../../common/components/Switch.jsx';
import { Button, Card, PageHeader, cx } from '../../common/components/ui.jsx';
import { formatNumber } from '../../common/lib/format.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { refreshNotifications, useLiveNotifications } from '../../common/notifications/LiveNotifications.jsx';
import { notificationTarget } from '../../common/notifications/targets.js';
import NotificationItem, { CATEGORIES, collapse, groupByDay } from '../../common/notifications/NotificationItem.jsx';






// ============================================================================
// MARK AS READ
// ============================================================================
const PAGE = 20;




/** Mark every id of a (collapsed) row read or unread; returns the server's unread count. */
export async function setRead(n, read) {
  let res;
  for (const id of n.ids || [n.id]) {
    res = await api(`/notifications/${id}/${read ? 'read' : 'unread'}`, { method: 'POST' });
  }
  return res;
}






// ============================================================================
// ON/OFF ROW
// ============================================================================
function Toggle({ checked, onChange, label, hint, disabled }) {
  const labelId = useId();


  // What is shown on the screen.
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <span id={labelId} className="cursor-pointer" onClick={() => !disabled && onChange(!checked)}>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <Switch checked={checked} onChange={onChange} disabled={disabled} labelledBy={labelId} className="mt-0.5" />
    </div>
  );
}






// ============================================================================
// EMAIL AND SMS SETTINGS
// COPY ME: a settings card: change it on screen at once, and put it back if saving fails.
// ============================================================================
function Preferences({ role }) {
  const { t } = useTranslation();
  const toast = useToast();

  // Load the data from the server: GET /api/notifications/preferences
  const { data, error, loading, setData } = useApi('/notifications/preferences');
  const [saving, setSaving] = useState(null);
  const prefs = data?.preferences;


  // COPY ME notifications 5/5 (page): save one switch. The switches are the <Toggle> lines lower in this card.
  // Sends PUT /api/notifications/preferences to the server.
  const update = async (key, value) => {
    setSaving(key);
    const before = prefs;
    setData({ preferences: { ...prefs, [key]: value } });

    try {
      const res = await api('/notifications/preferences', { method: 'PUT', body: { [key]: value } });
      setData({ preferences: res.preferences });
      toast(t('notifications:prefs.saved'));
    } catch (err) {
      setData({ preferences: before });
      toast(err.message, 'bad');
    } finally {
      setSaving(null);
    }
  };


  // What is shown on the screen: card "How we reach you".
  return (
    <Card id="preferences" className="scroll-mt-24 p-5">
      <div className="flex items-center gap-2">
        <Icon name="settings" className="h-4 w-4 text-leaf" />
        <h2 className="text-lg font-semibold">{t('notifications:prefs.title')}</h2>
      </div>
      <p className="mt-1 text-xs text-muted">{t('notifications:prefs.subtitle')}</p>

      {/* Message box. */}
      {error && <Banner className="mt-3">{error.message}</Banner>}
      {loading && <div className="mt-3 space-y-3"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>}

      {prefs && (
        <div className="mt-2 divide-y divide-line">
          <Toggle checked label={t('notifications:prefs.inApp')} hint={t('notifications:prefs.inAppHint')} disabled onChange={() => {}} />

          {/* Toggle (its own component). */}
          <Toggle checked={prefs.email_enabled} disabled={saving === 'email_enabled'} label={t('notifications:prefs.email')}
            hint={t('notifications:prefs.emailHint')} onChange={(v) => update('email_enabled', v)} />
          <Toggle checked={prefs.sms_enabled} disabled={saving === 'sms_enabled'} label={t('notifications:prefs.sms')}
            hint={t('notifications:prefs.smsHint')} onChange={(v) => update('sms_enabled', v)} />
          {/* PRACTICE 1 (5 of 6): the switch. The words (6 of 6) are weeklySummary and weeklySummaryHint in en.json and bn.json. */}
          {/* <Toggle checked={prefs.weeklysummary_enabled} disabled={saving === 'weeklysummary_enabled'} label={t('notifications:prefs.weeklySummary')}
            hint={t('notifications:prefs.weeklySummaryHint')} onChange={(v) => update('weeklysummary_enabled', v)} /> */}
        </div>
      )}

      {/* The part that shows "Check status by SMS". Only if `role === 'student'`. */}
      {role === 'student' && (
        <div className="mt-4 flex gap-3 rounded-xl bg-cream/70 px-4 py-3 text-xs text-muted">
          <Icon name="chat" className="mt-0.5 h-4 w-4 shrink-0 text-leaf" />
          <div>
            <p className="font-semibold text-forest">{t('notifications:prefs.statusTitle')}</p>
            <p className="mt-0.5">{t('notifications:prefs.statusBody')}</p>
          </div>
        </div>
      )}
    </Card>
  );
}






// ============================================================================
// THE PAGE
// ============================================================================
export default function NotificationCenter() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const role = user?.role || 'student';
  const unreadLabelId = useId();
  // Remembered while the page is open (changing one redraws it): unreadOnly, category, limit.
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [category, setCategory] = useState('');
  const [limit, setLimit] = useState(PAGE);

  // Load the data from the server: GET /api/notifications
  const { data, error, loading, reload, setData } = useApi('/notifications', {
    unread: unreadOnly ? 'true' : undefined, category: category || undefined, limit,
  });
  const items = data?.items || [];
  const byCat = data?.unread_by_category || {};
  const groups = groupByDay(collapse(items));
  const hasMore = data ? items.length < data.total && limit < 100 : false; // API caps limit at 100

  // Stay in sync with the header bell (e.g. "Mark all read" there, or a new notification arriving).
  const live = useLiveNotifications();


  // Runs when the page opens and when live.unread changes.
  useEffect(() => {
    if (data && live.unread !== data.unread) reload();
  }, [live.unread]); // eslint-disable-line react-hooks/exhaustive-deps

  // The bell's gear links to #preferences.
  const location = useLocation();


  // Runs when the page opens and when location.hash changes.
  useEffect(() => {
    if (location.hash === '#preferences') document.getElementById('preferences')?.scrollIntoView({ behavior: 'smooth' });
  }, [location.hash]);



  // ==========================================================================
  // FILTERS AND ACTIONS
  // ==========================================================================
  const pick = (next) => { setCategory(next); setLimit(PAGE); };


  const patch = (n, read) => setData((d) => d && ({
    ...d,
    items: d.items.map((x) => ((n.ids || [n.id]).includes(x.id) ? { ...x, read_at: read ? new Date().toISOString() : null } : x)),
  }));


  const toggleRead = async (n) => {
    const read = !n.read_at;
    patch(n, read);

    // Try it; if the server refuses, show the message.
    try {
      await setRead(n, read);
      reload();
      refreshNotifications();
    } catch (err) {
      patch(n, !read);
      toast(err.message, 'bad');
    }
  };


  const open = async (n) => {
    if (!n.read_at) {
      patch(n, true);
      try { await setRead(n, true); refreshNotifications(); } catch { /* opening still works */ }
    }

    const to = notificationTarget(n, role);
    if (to && to !== `/${role}/notifications`) navigate(to);
  };


  // Sends POST /api/notifications/read-all to the server, then loads the list again.
  const readAll = async () => {
    try {
      await api('/notifications/read-all', { method: 'POST' });
      toast(t('notifications:allRead'));
      reload();
      refreshNotifications();
    } catch (err) {
      toast(err.message, 'bad');
    }
  };


  const unread = data?.unread ?? 0;


  const chip = (key, label, icon, count) => (
    <button key={key || 'all'} type="button" onClick={() => pick(key)} aria-pressed={category === key}
      className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
        category === key ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-forest hover:border-leaf/50')}>
      {icon && <Icon name={icon} className="h-3.5 w-3.5" />}
      {label}
      {count > 0 && (
        <span className={cx('min-w-[18px] rounded-full px-1 text-center text-xs font-bold',
          category === key ? 'bg-amber text-forest' : 'bg-amber/25 text-amber-ink')}>{formatNumber(count)}</span>
      )}
    </button>
  );



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Notifications", with the button "Mark all as read" beside it. */}
      <PageHeader
        title={t('nav.notifications')}
        subtitle={data ? (unread ? t('notifications:subtitle', { count: unread, n: formatNumber(unread) }) : t('notifications:caughtUp')) : ' '}
        actions={unread > 0 && <Button variant="outline" onClick={readAll}><Icon name="checkCheck" /> {t('notifications:markAll')}</Button>}
      />

      {/* The part that shows "Unread only". */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          {/* One block for every item in `CATEGORIES`. */}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {chip('', t('notifications:all'), null, unread)}
            {CATEGORIES.map(([key, icon]) => chip(key, t(`notifications:cat.${key}`), icon, byCat[key] || 0))}

            {/* The part that shows "Unread only". */}
            <div className="ml-auto flex items-center gap-2 text-xs font-medium text-muted">
              <Switch
                checked={unreadOnly}
                onChange={(next) => { setUnreadOnly(next); setLimit(PAGE); }}
                labelledBy={unreadLabelId}
              />
              <span id={unreadLabelId} className="cursor-pointer" onClick={() => { setUnreadOnly((v) => !v); setLimit(PAGE); }}>
                {t('notifications:unreadOnly')}
              </span>
            </div>
          </div>

          {/* Loading failed: show the error and a "try again" button. */}
          {error && <ErrorState error={error} onRetry={reload} />}
          {!error && loading && !data && <SkeletonRows rows={6} />}

          {/* Nothing to show: "You're all caught up" / "Nothing in this category yet" / "No notifications yet". */}
          {!error && data && items.length === 0 && (
            <EmptyState icon={unreadOnly ? 'checkCheck' : 'bellOff'}
              title={unreadOnly ? t('notifications:emptyUnread') : category ? t('notifications:emptyCategory') : t('notifications:emptyTitle')}
              body={unreadOnly ? t('notifications:emptyUnreadBody') : t('notifications:emptyBody')}
              action={(unreadOnly || category) && <Button variant="outline" onClick={() => { setUnreadOnly(false); pick(''); }}>{t('notifications:showAll')}</Button>} />
          )}

          {/* One block for every item in `groups`. */}
          <div className={cx('space-y-5 transition-opacity', loading && data && 'opacity-60')}>
            {groups.map(([bucket, rows]) => (
              <section key={bucket}>
                <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted">{t(`notifications:day.${bucket}`)}</h2>
                <Card className="overflow-hidden p-0">
                  {/* One block for every item in `rows`. */}
                  <ul className="divide-y divide-line">
                    {rows.map((n) => <NotificationItem key={n.id} n={n} onOpen={open} onToggleRead={toggleRead} />)}
                  </ul>
                </Card>
              </section>
            ))}
          </div>

          {hasMore && (
            <div className="mt-5 text-center">
              <Button variant="outline" loading={loading} onClick={() => setLimit((l) => l + PAGE)}>{t('notifications:showMore')}</Button>
            </div>
          )}
        </div>
        <div className="space-y-5 lg:sticky lg:top-20 lg:self-start">
          <Preferences role={role} />
        </div>
      </div>
    </>
  );
}
