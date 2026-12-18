/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Signed-in app shell (Figma C2 student/admin + provider sidebars,
 *          DESIGN §2.2–2.4). Dark-green sidebar ≥1024px (collapsible to an icon
 *          rail), slide-in drawer below.
 *          The nav lists every member's screens; the screens themselves live in
 *          features/<feature>/.
 */
import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext.jsx';
import { Logo, cx } from '../components/ui.jsx';
import BrandMark from '../components/BrandMark.jsx';
import GlobalSearch from '../components/GlobalSearch.jsx';
import Icon from '../components/Icon.jsx';
import LangToggle from '../components/LangToggle.jsx';
import { LiveNotificationsProvider, NotificationBell, useLiveNotifications } from '../notifications/LiveNotifications.jsx';
import { displayName, initials } from '../lib/format.js';
import ChatbotLauncher from '../../features/helpdesk/ChatbotLauncher.jsx'; // ⑥ floating assistant (students)

/** Sidebar entries per role. Target screens live in features/<feature>/ (owner in each file header). */
const NAV = {
  student: [
    { to: '/student', key: 'dashboard', end: true },
    { to: '/student/scholarships', key: 'findScholarships', section: 'scholarships' },
    { to: '/student/bookmarks', key: 'bookmarked' },
    { to: '/student/applications', key: 'myApplications' },
    { to: '/student/payments', key: 'myScholarships' },
    { to: '/student/interviews', key: 'interviews' },
    { to: '/student/records', key: 'myRecords', section: 'profile' },
    { to: '/student/vault', key: 'documentVault' },
    { to: '/student/donations', key: 'myDonations', section: 'more' },
    { to: '/student/notifications', key: 'notifications' },
    { to: '/student/assistant', key: 'aiAssistant' },
  ],
  provider: [
    { to: '/provider', key: 'dashboard', end: true },
    { to: '/provider/programmes', key: 'programmes', section: 'selection' },
    { to: '/provider/review', key: 'reviewQueue' },
    { to: '/provider/interviews', key: 'interviews' },
    { to: '/provider/renewals', key: 'renewals' },
    { to: '/provider/disbursements', key: 'disbursements', section: 'funding' },
    { to: '/provider/donations', key: 'donations' },
    { to: '/provider/impact', key: 'impactMap' },
    { to: '/provider/analytics', key: 'analytics' },
    { to: '/provider/dropout', key: 'dropoutRisk' },
    { to: '/provider/my-giving', key: 'myGiving', section: 'more' },
    { to: '/provider/notifications', key: 'notifications' },
  ],
  donor: [
    { to: '/donor/donations', key: 'myDonations' },
    { to: '/donor/my-impact', key: 'myImpact' },
    { to: '/donate', key: 'donateNow', section: 'giving' },
    { to: '/donor/notifications', key: 'notifications', section: 'more' },
  ],
  admin: [
    { to: '/admin', key: 'overview', end: true },
    { to: '/admin/documents', key: 'documentVerification', section: 'queues' },
    { to: '/admin/helpdesk', key: 'helpDesk' },
    { to: '/admin/profile-requests', key: 'profileRequests' },
    { to: '/admin/programmes', key: 'programmes', section: 'platform' },
    { to: '/admin/review', key: 'reviewQueue' },
    { to: '/admin/impact', key: 'impactMap' },
    { to: '/admin/analytics', key: 'analytics' },
    { to: '/admin/disbursements', key: 'disbursements' },
    { to: '/admin/donations', key: 'donations' },
    { to: '/admin/dropout', key: 'dropoutRisk' },
    { to: '/admin/my-giving', key: 'myGiving', section: 'more' },
    { to: '/admin/notifications', key: 'notifications' },
  ],
};

/** One icon per nav key (common/components/Icon.jsx) so each destination is recognisable at a glance. */
const NAV_ICONS = {
  profileRequests: 'user',
  dashboard: 'home',
  overview: 'home',
  findScholarships: 'search',
  bookmarked: 'bookmark',
  myApplications: 'clipboard',
  interviews: 'video',
  myRecords: 'graduation',
  documentVault: 'folder',
  myDonations: 'heart',
  notifications: 'bell',
  renewals: 'refresh',
  aiAssistant: 'sparkles',
  programmes: 'layers',
  reviewQueue: 'list',
  donations: 'handHeart',
  impactMap: 'map',
  dropoutRisk: 'trendingDown',
  documentVerification: 'fileCheck',
  helpDesk: 'lifebuoy',
  analytics: 'chart',
  providers: 'users',
  ledger: 'link',
  disbursements: 'wallet',
  myScholarships: 'wallet',
  myImpact: 'chart',
  donateNow: 'handHeart',
  myGiving: 'heart',
};

/** Desktop sidebar can shrink to an icon rail; the choice is remembered per browser. */
const COLLAPSE_KEY = 'alokdaar:sidebar-collapsed';

function Sidebar({ role, onNavigate, collapsed = false, onToggle }) {
  const { t } = useTranslation();
  const suffix = role === 'provider' ? t('shell.roleProvider') : role === 'admin' ? t('shell.roleAdmin') : role === 'donor' ? t('shell.roleDonor') : undefined;
  const { unread } = useLiveNotifications(); // same live count as the header bell
  return (
    <div className={cx('flex h-full flex-col bg-forest py-5 text-white', collapsed ? 'px-3' : 'px-4')}>
      <Link to="/" className={cx(collapsed ? 'flex justify-center' : 'px-2')} onClick={onNavigate} aria-label="Alokdaar">
        {collapsed ? <BrandMark size={30} onDark /> : <Logo dark suffix={suffix} />}
      </Link>
      <nav className="sidebar-scroll -mr-2 mt-5 flex flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden pr-2 [@media(min-height:860px)]:mt-7" aria-label="Main">
        {NAV[role].map((item) => (
          <Fragment key={item.to}>
          {item.section && (collapsed
            ? <hr className="mx-2 my-2 border-white/10 [@media(min-height:860px)]:my-3" />
            : <p className="mb-1 mt-3 px-3 text-[10px] [@media(min-height:860px)]:mt-5 font-semibold uppercase tracking-[0.14em] text-white/40">{t(`nav.section.${item.section}`)}</p>
          )}
          <NavLink
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            title={collapsed ? t(`nav.${item.key}`) : undefined}
            aria-label={collapsed ? t(`nav.${item.key}`) : undefined}
            className={({ isActive }) => cx(
              'relative flex shrink-0 items-center gap-3 rounded-xl py-2 text-sm transition-colors [@media(min-height:860px)]:py-2.5',
              collapsed ? 'justify-center px-0' : 'px-3',
              isActive ? 'bg-sage font-semibold text-forest' : 'text-white/80 hover:bg-white/5 hover:text-white',
            )}
          >
            {({ isActive }) => (
              <>
                <Icon name={NAV_ICONS[item.key] || 'grid'} className={cx('h-[18px] w-[18px] shrink-0', isActive ? 'text-leaf' : 'text-amber/90')} />
                {!collapsed && <span className="flex-1">{t(`nav.${item.key}`)}</span>}
                {collapsed && item.key === 'notifications' && unread > 0 && (
                  <span className="absolute right-2.5 top-2 h-2 w-2 rounded-full bg-amber" aria-label={t('live.bellUnread', { count: unread })} />
                )}
                {!collapsed && item.key === 'notifications' && unread > 0 && (
                  <span className={cx('flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold',
                    isActive ? 'bg-forest text-white' : 'bg-amber text-forest')}
                    aria-label={t('live.bellUnread', { count: unread })}>
                    {unread > 99 ? '99+' : unread}
                  </span>
                )}
              </>
            )}
          </NavLink>
          </Fragment>
        ))}
      </nav>
      {onToggle && (
        <button type="button" onClick={onToggle} aria-expanded={!collapsed}
          title={collapsed ? t('nav.expand') : t('nav.collapse')}
          className={cx('mt-3 flex items-center gap-3 rounded-xl py-2.5 text-sm text-white/60 transition-colors hover:bg-white/5 hover:text-white',
            collapsed ? 'justify-center px-0' : 'px-3')}>
          <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} className="h-[18px] w-[18px] shrink-0" />
          {collapsed ? <span className="sr-only">{t('nav.expand')}</span> : <span>{t('nav.collapse')}</span>}
        </button>
      )}
    </div>
  );
}

export default function AppShell({ role }) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');
  const toggleCollapsed = () => setCollapsed((c) => {
    localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
    return !c;
  });

  useEffect(() => { setDrawer(false); setMenu(false); }, [location.pathname]);

  // Account menu closes on a click/tap anywhere outside it, or Escape (same as the bell
  // and the "…" menus).
  const menuBox = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    const onDoc = (e) => { if (menuBox.current && !menuBox.current.contains(e.target)) setMenu(false); };
    const onKey = (e) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('pointerdown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [menu]);

  return (
    <LiveNotificationsProvider role={role}>
    <div className={cx('min-h-screen transition-[grid-template-columns] duration-200 lg:grid',
      collapsed ? 'lg:grid-cols-[72px_1fr]' : 'lg:grid-cols-[232px_1fr]')}>
      <aside className="no-print hidden bg-forest lg:block">
        <div className="sticky top-0 h-screen"><Sidebar role={role} collapsed={collapsed} onToggle={toggleCollapsed} /></div>
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-forest/50" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-64"><Sidebar role={role} onNavigate={() => setDrawer(false)} /></div>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="no-print sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-surface px-4 py-3 md:px-8">
          <button type="button" className="rounded-full p-2 lg:hidden" onClick={() => setDrawer(true)} aria-label={t('nav.menu')}>
            <Icon name="menu" className="h-5 w-5" />
          </button>
          <GlobalSearch role={role} nav={NAV[role]} navIcons={NAV_ICONS} />
          <div className="ml-auto flex items-center gap-3">
            <LangToggle />
            <NotificationBell role={role} />
            <div className="relative" ref={menuBox}>
              <button type="button" onClick={() => setMenu((m) => !m)} className="flex items-center gap-2" aria-haspopup="menu" aria-expanded={menu} title={user?.email}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sage text-xs font-semibold">{initials(user?.name)}</span>
                <span className="hidden text-left text-xs leading-tight md:block">
                  <span className="block font-semibold">{displayName(user?.name)}</span>
                  <span className="text-muted">{t(`shell.role_${user?.role}`, { defaultValue: '' })}</span>
                </span>
              </button>
              {menu && (
                <div role="menu" className="card absolute right-0 mt-2 w-56 p-1">
                  <p className="truncate border-b border-line px-3 pb-2 pt-1.5 text-xs text-muted">{user?.email}</p>
                  <Link role="menuitem" to={`/${role}/profile`} onClick={() => setMenu(false)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-cream">
                    <Icon name="user" /> {t('nav.myProfile')}
                  </Link>
                  <button type="button" role="menuitem" onClick={async () => { await logout(); navigate('/'); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-cream">
                    <Icon name="logout" /> {t('nav.signOut')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className={cx('flex-1 px-4 py-6 md:px-8 md:py-8', role === 'student' && 'pb-24 md:pb-24')}>
          <Outlet />
        </main>
        {role === 'student' && <ChatbotLauncher />}
      </div>
    </div>
    </LiveNotificationsProvider>
  );
}
