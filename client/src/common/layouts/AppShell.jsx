/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Signed-in app shell (Figma C2 student/admin + provider sidebars,
 *          DESIGN §2.2–2.4). Top-left hamburger button toggles the full
 *          dark-green sidebar on desktop (≥1024px) and a slide-over drawer
 *          below 1024px.
 *          The nav lists every member's screens; the screens themselves live in
 *          features/<feature>/.
 */
import { Fragment, Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext.jsx';
import { Logo, cx } from '../components/ui.jsx';
import GlobalSearch from '../components/GlobalSearch.jsx';
import Icon from '../components/Icon.jsx';
import LangToggle from '../components/LangToggle.jsx';
import { useMenuKeys } from '../hooks/useMenuKeys.js';
import { usePresence } from '../hooks/usePresence.js';
import ErrorBoundary from '../components/ErrorBoundary.jsx';
import { PageSpinner } from '../components/Feedback.jsx';
import { LiveNotificationsProvider, NotificationBell, useLiveNotifications } from '../notifications/LiveNotifications.jsx';
import { displayName, initials } from '../lib/format.js';
import ChatbotLauncher from '../../features/helpdesk/ChatbotLauncher.jsx'; // ⑥ floating assistant (students)






// ============================================================================
// SIDE MENU FOR EACH ROLE
// CODE SEGMENT 172 - a new page in the menu: add one line to the right role here, an icon in NAV_ICONS and the text in
//          nav.* of the common locale files.
// ============================================================================
/** Sidebar entries per role. Target screens live in features/<feature>/ (owner in each file header). */
const NAV = {
  // Student menu. `section` starts a new group with a small title.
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
  // Provider menu.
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
  // Donor menu.
  donor: [
    { to: '/donor/donations', key: 'myDonations' },
    { to: '/donor/my-impact', key: 'myImpact' },
    { to: '/donate', key: 'donateNow', section: 'giving' },
    { to: '/donor/notifications', key: 'notifications', section: 'more' },
  ],
  // Admin menu.
  admin: [
    { to: '/admin', key: 'overview', end: true },
    { to: '/admin/documents', key: 'documentVerification', section: 'queues' },
    { to: '/admin/helpdesk', key: 'helpDesk' },
    { to: '/admin/knowledge', key: 'helpArticles' },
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
  helpArticles: 'book',
  analytics: 'chart',
  providers: 'users',
  ledger: 'link',
  disbursements: 'wallet',
  myScholarships: 'wallet',
  myImpact: 'chart',
  donateNow: 'handHeart',
  myGiving: 'heart',
};






// ============================================================================
// SMALL HELPERS
// ============================================================================
/** Desktop sidebar open/closed preference remembered per browser. */
const SIDEBAR_KEY = 'alokdaar:sidebar-open';
const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';




function roleSuffix(role, t) {
  if (role === 'provider') return t('shell.roleProvider');
  if (role === 'admin') return t('shell.roleAdmin');
  if (role === 'donor') return t('shell.roleDonor');
  return undefined;
}






// ============================================================================
// THE SIDE MENU
// ============================================================================
function Sidebar({ role, onNavigate, onClose }) {
  const { t } = useTranslation();
  const suffix = roleSuffix(role, t);
  const { unread } = useLiveNotifications(); // same live count as the header bell


  // What is shown on the screen.
  return (
    <div className="flex h-full flex-col bg-forest px-4 py-5 text-white">
      <div className="flex items-center justify-between gap-2 px-2">
        <Link to="/" onClick={onNavigate} aria-label="Alokdaar">
          <Logo dark suffix={suffix} />
        </Link>

        {/* Button "Close menu": runs onClose(). Only on small screens (phones). Only if `onClose`. */}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t('nav.close')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white lg:hidden"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation links. */}
      <nav className="sidebar-scroll -mr-2 mt-5 flex flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden pr-2 [@media(min-height:860px)]:mt-7" aria-label={t('nav.mainAria')}>
        {NAV[role].map((item) => (
          <Fragment key={item.to}>
            {item.section && (
              <p className="mb-1 mt-3 px-3 text-xs font-semibold uppercase tracking-[0.1em] text-white/60 [@media(min-height:860px)]:mt-5">
                {t(`nav.section.${item.section}`)}
              </p>
            )}

            {/* Nav Link (its own component). */}
            <NavLink
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) => cx(
                'relative flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors [@media(min-height:860px)]:py-2.5',
                isActive ? 'bg-sage font-semibold text-forest' : 'text-white/80 hover:bg-white/5 hover:text-white',
              )}
            >
              {({ isActive }) => (
                <>
                  <Icon name={NAV_ICONS[item.key] || 'grid'} className={cx('h-[18px] w-[18px] shrink-0', isActive ? 'text-leaf' : 'text-amber/90')} />
                  <span className="flex-1">{t(`nav.${item.key}`)}</span>

                  {item.key === 'notifications' && unread > 0 && (
                    <span
                      className={cx(
                        'flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold',
                        isActive ? 'bg-forest text-white' : 'bg-amber text-forest',
                      )}
                      aria-label={t('live.bellUnread', { count: unread })}
                    >
                      {/* Two versions: the first if `unread > 99`, otherwise the second. */}
                      {unread > 99 ? '99+' : unread}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          </Fragment>
        ))}
      </nav>

      {/* No room for this in the top bar on phones. */}
      {onClose && <LangToggle dark className="mt-3 self-start sm:hidden" />}
    </div>
  );
}






// ============================================================================
// PAGE FRAME: HEADER, SIDE MENU, CONTENT
// ============================================================================
export default function AppShell({ role }) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const suffix = roleSuffix(role, t);
  // Remembered while the page is open (changing one redraws it): drawer, menu, isDesktop, sidebarOpen.
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() => (
    typeof window !== 'undefined' ? window.matchMedia(DESKTOP_MEDIA_QUERY).matches : true
  ));
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_KEY) !== '0'; } catch { return true; }
  });


  // Runs once, when this appears on the screen. The returned function cleans up.
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_MEDIA_QUERY);


    const onChange = (e) => {
      setIsDesktop(e.matches);
      if (e.matches) setDrawer(false);
    };


    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const navOpen = isDesktop ? sidebarOpen : drawer;


  // On a computer: hide or show the side menu and remember the choice. On a phone: slide it in or out.
  const toggleNav = () => {
    if (isDesktop) {
      setSidebarOpen((open) => {
        const next = !open;
        try { localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0'); } catch {}
        return next;
      });
    } else {
      setDrawer((open) => !open);
    }
  };


  // Runs when the page opens and when location.pathname changes.
  useEffect(() => { setDrawer(false); setMenu(false); }, [location.pathname]);


  // Mobile drawer closes on Escape.
  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setDrawer(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawer]);

  // Account menu closes on a click/tap anywhere outside it, or Escape (same as the bell
  // and the "…" menus).
  const menuBox = useRef(null);


  // Runs when the page opens and when menu changes. The returned function cleans up.
  useEffect(() => {
    if (!menu) return undefined;
    const onDoc = (e) => { if (menuBox.current && !menuBox.current.contains(e.target)) setMenu(false); };
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, [menu]);

  const menuPanel = useRef(null);
  const menuPresence = usePresence(menu);

  useMenuKeys(menu, menuPanel, (restoreFocus) => {
    setMenu(false);
    if (restoreFocus) menuBox.current?.querySelector('button')?.focus();
  });



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <LiveNotificationsProvider role={role}>
    <div className={cx(
      'min-h-screen transition-[grid-template-columns] duration-200 ease-out lg:grid',
      sidebarOpen ? 'lg:grid-cols-[232px_1fr]' : 'lg:grid-cols-[0px_1fr]',
    )}>
      {/* Side column. Only on bigger screens. */}
      <aside
        id="app-sidebar"
        aria-hidden={!sidebarOpen}
        className={cx(
          'no-print hidden overflow-hidden bg-forest transition-[opacity,visibility] duration-200 lg:block',
          sidebarOpen ? 'visible opacity-100' : 'pointer-events-none invisible opacity-0',
        )}
      >
        <div className="sticky top-0 h-screen w-[232px]">
          <Sidebar role={role} />
        </div>
      </aside>

      {/* Shown: only on small screens (phones). */}
      <div
        id="app-sidebar-drawer"
        className={cx(
          'no-print fixed inset-0 z-50 transition-[visibility] duration-200 lg:hidden',
          drawer ? 'visible' : 'pointer-events-none invisible',
        )}
        role="dialog"
        aria-modal={drawer || undefined}
        aria-hidden={!drawer}
        aria-label={t('nav.menu')}
      >
        <div
          className={cx(
            'absolute inset-0 bg-forest/50 transition-opacity duration-200',
            drawer ? 'opacity-100' : 'opacity-0',
          )}
          onClick={() => setDrawer(false)}
        />

        <div
          className={cx(
            'absolute inset-y-0 left-0 w-64 shadow-xl transition-transform duration-200 ease-out',
            drawer ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <Sidebar role={role} onNavigate={() => setDrawer(false)} onClose={() => setDrawer(false)} />
        </div>
      </div>

      <div className="flex min-w-0 flex-col">
        {/* Top part. */}
        <header className="no-print sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-surface px-4 py-3 md:px-8">
          <button
            type="button"
            onClick={toggleNav}
            aria-expanded={navOpen}
            aria-controls={isDesktop ? 'app-sidebar' : 'app-sidebar-drawer'}
            aria-label={navOpen ? (isDesktop ? t('nav.hideMenu') : t('nav.close')) : t('nav.menu')}
            title={navOpen ? (isDesktop ? t('nav.hideMenu') : t('nav.close')) : t('nav.menu')}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-control bg-surface text-forest transition-colors hover:bg-cream"
          >
            <Icon name="menu" className="h-5 w-5" />
          </button>

          {/* Shown: only on small screens (phones). */}
          <Link
            to="/"
            aria-label={t('nav.homeAria')}
            className={cx('shrink-0', sidebarOpen && 'lg:hidden')}
          >
            <Logo suffix={suffix && <span className="hidden sm:inline">{suffix}</span>} size={28} />
          </Link>
          {location.pathname !== '/student/scholarships' && (
            <GlobalSearch role={role} nav={NAV[role]} navIcons={NAV_ICONS} />
          )}

          <div className="ml-auto flex items-center gap-3">
            {/* Shown: only on bigger screens. */}
            <LangToggle className="hidden sm:inline-flex" />
            <NotificationBell role={role} />

            <div className="relative" ref={menuBox}>
              <button type="button" onClick={() => setMenu((m) => !m)} className="flex items-center gap-2" aria-haspopup="menu" aria-expanded={menu} title={user?.email}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sage text-xs font-semibold">{initials(user?.name)}</span>
                <span className="hidden text-left text-xs leading-tight md:block">
                  <span className="block font-semibold">{displayName(user?.name)}</span>
                  <span className="text-muted">{t(`shell.role_${user?.role}`, { defaultValue: '' })}</span>
                </span>
              </button>

              {/* Button "Sign out" and the text around it. Only if `menuPresence.mounted`. */}
              {menuPresence.mounted && (
                <div role="menu" ref={menuPanel} className={cx('card absolute right-0 mt-2 w-56 origin-top-right p-1 shadow-lg', menuPresence.closing ? 'menu-out' : 'menu-in')}>
                  <p className="truncate border-b border-line px-3 pb-2 pt-1.5 text-xs text-muted">{user?.email}</p>
                  <Link role="menuitem" to={`/${role}/profile`} onClick={() => setMenu(false)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-cream">
                    <Icon name="user" /> {t('nav.myProfile')}
                  </Link>

                  {/* Button "Sign out": runs logout(). */}
                  <button type="button" role="menuitem" onClick={async () => { await logout(); navigate('/'); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-cream">
                    <Icon name="logout" /> {t('nav.signOut')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className={cx('flex-1 px-4 py-6 md:px-8 md:py-8', role === 'student' && 'pb-24 md:pb-24')}>
          {/* Error Boundary (its own component). */}
          <ErrorBoundary resetKey={location.pathname}>
            <Suspense fallback={<PageSpinner />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
        {role === 'student' && <ChatbotLauncher />}
      </div>
    </div>
    </LiveNotificationsProvider>
  );
}
