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
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { Banner, EmptyState, ErrorState, Skeleton, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { Button, Card, Chip, PageHeader, cx } from '../../common/components/ui.jsx';
import { formatDateTime, formatNumber } from '../../common/lib/format.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { refreshNotifications, useLiveNotifications } from '../../common/notifications/LiveNotifications.jsx';
import { notificationLook, notificationTarget } from '../../common/notifications/targets.js';

const iconFor = (kind) => notificationLook(kind).icon;

function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx('relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50', checked ? 'bg-leaf' : 'bg-line')}>
        <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
      </button>
    </label>
  );
}

function Preferences() {
  const { t } = useTranslation();
  const toast = useToast();
  const { data, error, loading, setData } = useApi('/notifications/preferences');
  const [saving, setSaving] = useState(null);
  const prefs = data?.preferences;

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

  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">{t('notifications:prefs.title')}</h2>
      <p className="mt-1 text-xs text-muted">{t('notifications:prefs.subtitle')}</p>
      {error && <Banner className="mt-3">{error.message}</Banner>}
      {loading && <div className="mt-3 space-y-3"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>}
      {prefs && (
        <div className="mt-2 divide-y divide-line">
          <Toggle checked label={t('notifications:prefs.inApp')} hint={t('notifications:prefs.inAppHint')} disabled onChange={() => {}} />
          <Toggle checked={prefs.email_enabled} disabled={saving === 'email_enabled'} label={t('notifications:prefs.email')}
            hint={t('notifications:prefs.emailHint')} onChange={(v) => update('email_enabled', v)} />
          <Toggle checked={prefs.sms_enabled} disabled={saving === 'sms_enabled'} label={t('notifications:prefs.sms')}
            hint={t('notifications:prefs.smsHint')} onChange={(v) => update('sms_enabled', v)} />
        </div>
      )}
      <div className="mt-4 rounded-xl bg-cream/70 px-4 py-3 text-xs text-muted">
        <p className="font-semibold text-forest">{t('notifications:prefs.statusTitle')}</p>
        <p className="mt-0.5">{t('notifications:prefs.statusBody')}</p>
      </div>
    </Card>
  );
}

export default function NotificationCenter() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const role = user?.role || 'student';
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const { data, error, loading, reload, setData } = useApi('/notifications', { unread: unreadOnly ? 'true' : '', page, limit: 20 });
  const items = data?.items || [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  // Stay in sync with the header bell (e.g. "Mark all read" there, or a new notification arriving).
  const live = useLiveNotifications();
  useEffect(() => {
    if (data && live.unread !== data.unread) reload();
  }, [live.unread]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = async (n) => {
    if (!n.read_at) {
      try {
        const res = await api(`/notifications/${n.id}/read`, { method: 'POST' });
        setData((d) => d && ({
          ...d,
          unread: res.unread,
          items: d.items.map((x) => (x.id === n.id ? { ...x, read_at: res.read_at } : x)),
        }));
        refreshNotifications();
      } catch { /* opening still works even if marking read fails */ }
    }
    const to = notificationTarget(n, role);
    if (to && to !== `/${role}/notifications`) navigate(to);
  };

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

  return (
    <>
      <PageHeader
        title={t('nav.notifications')}
        subtitle={data ? t('notifications:subtitle', { count: data.unread, n: formatNumber(data.unread) }) : ' '}
        actions={data?.unread > 0 && <Button variant="outline" onClick={readAll}><Icon name="check" /> {t('notifications:markAll')}</Button>}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div>
          <div className="mb-4 flex gap-2">
            <Chip active={!unreadOnly} onClick={() => { setUnreadOnly(false); setPage(1); }}>{t('notifications:all')}</Chip>
            <Chip active={unreadOnly} onClick={() => { setUnreadOnly(true); setPage(1); }}>
              {t('notifications:unread')}{data ? ` (${formatNumber(data.unread)})` : ''}
            </Chip>
          </div>
          {error && <ErrorState error={error} onRetry={reload} />}
          {!error && loading && <SkeletonRows rows={6} />}
          {!error && !loading && items.length === 0 && (
            <EmptyState icon="check" title={unreadOnly ? t('notifications:emptyUnread') : t('notifications:emptyTitle')}
              body={t('notifications:emptyBody')} />
          )}
          {!error && !loading && items.length > 0 && (
            <Card className="divide-y divide-line overflow-hidden">
              {items.map((n) => (
                <button key={n.id} type="button" onClick={() => open(n)}
                  className={cx('flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-cream/60', !n.read_at && 'bg-sage-soft/40')}>
                  <span className={cx('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full', n.read_at ? 'bg-forest/5 text-forest/60' : 'bg-sage text-forest')}>
                    <Icon name={iconFor(n.kind)} className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block text-sm', !n.read_at && 'font-semibold')}>{n.title}</span>
                    {n.body && <span className="mt-0.5 line-clamp-2 block text-xs text-muted">{n.body}</span>}
                    <span className="mt-1 block text-[11px] text-muted">{formatDateTime(n.created_at)}</span>
                  </span>
                  {!n.read_at && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-amber" aria-label={t('notifications:unread')} />}
                </button>
              ))}
            </Card>
          )}
          {pages > 1 && (
            <div className="mt-4 flex justify-end gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('notifications:prev')}</Button>
              <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('actions.next')}</Button>
            </div>
          )}
        </div>
        <Preferences />
      </div>
    </>
  );
}
