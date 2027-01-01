/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Public shell (Figma C1 / DESIGN §2.1) — top bar with nav, language
 *          toggle, Sign in / Apply now, and the dark footer. Used by Landing and
 *          the public donation pages.
 */
import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { homeFor, useAuth } from '../auth/AuthContext.jsx';
import { Button, Logo, cx } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import LangToggle from '../components/LangToggle.jsx';
import ErrorBoundary from '../components/ErrorBoundary.jsx';
import { PageSpinner } from '../components/Feedback.jsx';






// ============================================================================
// FOOTER LINKS FOR EACH ROLE
// ============================================================================
function donorFooterLinks(role) {
  if (role === 'donor') return { impact: '/donor/my-impact', receipts: '/donor/donations' };
  if (role === 'provider') return { impact: '/provider/my-impact', receipts: '/provider/my-giving' };
  if (role === 'admin') return { impact: '/admin/my-impact', receipts: '/admin/my-giving' };
  if (role === 'student') return { impact: '/student/my-impact', receipts: '/student/donations' };
  return { impact: '/login', receipts: '/login' };
}






// ============================================================================
// FRAME OF THE PUBLIC PAGES: HEADER, CONTENT, FOOTER
// ============================================================================
export default function PublicLayout() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);


  // Scroll to hash anchors (e.g. /#impact) even when navigating from another route (#107).
  useEffect(() => {
    if (!location.hash) return undefined;
    const id = location.hash.slice(1);


    const tryScroll = () => {
      const el = document.getElementById(id);

      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return true;
      }

      return false;
    };


    if (tryScroll()) return undefined;
    let tries = 0;

    const timer = setInterval(() => {
      tries += 1;
      if (tryScroll() || tries >= 15) clearInterval(timer);
    }, 60);

    return () => clearInterval(timer);
  }, [location.pathname, location.hash]);



  // CODE SEGMENT 174 - a new link in the top menu: add one line to this list.
  const links = [
    { to: '/student/scholarships', label: t('nav.scholarships') },
    { to: '/donate', label: t('nav.donate') },
    { to: '/#impact', label: t('nav.impactMap') },
    { to: '/provider', label: t('nav.forProviders') },
  ];

  const donorLinks = donorFooterLinks(user?.role);


  const handleNavClick = (to) => () => {
    setOpen(false);
    if (to === '/#impact' && location.pathname === '/' && location.hash === '#impact') {
      document.getElementById('impact')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div className="flex min-h-screen flex-col">
      {/* Top part. */}
      <header className="no-print sticky top-0 z-40 border-b border-white/10 bg-[#141E17]/95 text-white backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3 md:px-8 lg:gap-6">
          <Link to="/" aria-label={t('nav.homeAria')} className="shrink-0"><Logo dark /></Link>

          {/* Navigation links. Only on bigger screens. */}
          <nav
            className="hidden flex-1 justify-center lg:flex"
            aria-label={t('nav.primaryAria')}
          >
            {/* One block for every item in `links`. */}
            <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] p-1 text-sm">
              {links.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  onClick={handleNavClick(l.to)}
                  className={({ isActive }) => cx(
                    'rounded-full px-3.5 py-1.5 text-[13px] transition-colors',
                    isActive && l.to !== '/#impact'
                      ? 'bg-white/15 font-semibold text-white'
                      : 'text-white/75 hover:bg-white/[0.08] hover:text-amber-soft',
                  )}
                >
                  {l.label}
                </NavLink>
              ))}
            </div>
          </nav>

          {/* Buttons: "Dashboard", "Sign in", "Apply now". */}
          <div className="ml-auto flex items-center gap-2 lg:ml-0">
            <LangToggle dark className="hidden sm:inline-flex" />

            {/* Two versions: the first if `user`, otherwise the second. */}
            {user ? (
              <Button size="sm" variant="amber" to={homeFor(user.role)}>{t('nav.dashboard')}</Button>
            ) : (
              <>
                {/* Button "Sign in". Only on bigger screens. */}
                <Button
                  size="sm"
                  variant="ghost"
                  to="/login"
                  className="hidden border border-white/20 text-white hover:border-white/40 hover:bg-white/10 sm:inline-flex"
                >
                  {t('nav.signIn')}
                </Button>
                <Button size="sm" variant="amber" to="/register">{t('nav.applyNow')}</Button>
              </>
            )}

            {/* Button "Open menu". Only on small screens (phones). */}
            <button
              type="button"
              className="rounded-full p-2 text-white/85 hover:bg-white/10 lg:hidden"
              onClick={() => setOpen((o) => !o)}
              aria-label={t('nav.menu')}
              aria-expanded={open}
            >
              <Icon name={open ? 'x' : 'menu'} className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Navigation links. Only on small screens (phones). Only if `open`. */}
        {open && (
          <nav className="border-t border-white/10 bg-forest-2 px-4 py-3 text-white/90 lg:hidden">
            {links.map((l) => (
              <Link key={l.to} to={l.to} onClick={handleNavClick(l.to)} className="block rounded-lg px-2 py-2.5 text-sm hover:bg-white/10">
                {l.label}
              </Link>
            ))}

            <div className="mt-2 flex items-center gap-2 border-t border-white/10 pt-3">
              <LangToggle dark />

              {/* Button "Sign in". Only if `!user`. */}
              {!user && (
                <Button
                  size="sm"
                  variant="ghost"
                  to="/login"
                  className="border border-white/20 text-white hover:bg-white/10"
                >
                  {t('nav.signIn')}
                </Button>
              )}
            </div>
          </nav>
        )}
      </header>

      <main id="main-content" className="flex-1" tabIndex={-1}>
        {/* Error Boundary (its own component). */}
        <ErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={<PageSpinner />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* Bottom part: "House 42, Road 11, Banani, Dhaka 1213". */}
      <footer className="no-print bg-forest-2 text-white/80">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 md:grid-cols-[1.4fr_1fr_1fr_1.4fr] md:px-8">
          <div>
            <Logo dark />
            <p className="mt-3 text-xs leading-relaxed">{t('footer.address')}<br />{t('footer.contact')}</p>
          </div>

          {/* The part that shows "Students". */}
          <div className="text-xs">
            <p className="mb-2 font-semibold text-white">{t('footer.students')}</p>
            <Link className="block py-1 hover:text-white" to="/student/scholarships">{t('nav.findScholarships')}</Link>
            <Link className="block py-1 hover:text-white" to="/student/vault">{t('nav.documentVault')}</Link>
            <Link className="block py-1 hover:text-white" to="/student/applications">{t('nav.myApplications')}</Link>
          </div>

          {/* The part that shows "Donors". */}
          <div className="text-xs">
            <p className="mb-2 font-semibold text-white">{t('footer.donors')}</p>
            <Link className="block py-1 hover:text-white" to="/donate">{t('footer.campaigns')}</Link>
            <Link className="block py-1 hover:text-white" to={donorLinks.impact}>{t('nav.myImpact')}</Link>
            <Link className="block py-1 hover:text-white" to={donorLinks.receipts}>{t('footer.receipts')}</Link>
          </div>

          {/* The part that shows "Need help?". */}
          <div className="text-xs">
            <p className="mb-2 font-semibold text-white">{t('footer.helpTitle')}</p>
            <p className="leading-relaxed text-white/75">{t('footer.helpBody')}</p>

            {/* The part that shows "Visit Help & FAQ". Only if `!user || user.role === 'student'`. */}
            {(!user || user.role === 'student') && (
              <Link className="mt-2 inline-flex items-center gap-1.5 py-1 font-medium text-amber hover:underline" to="/student/assistant">
                <Icon name="chat" className="h-3.5 w-3.5" />
                {t('footer.helpLink')}
              </Link>
            )}
            <a className="block py-1 text-white/80 hover:text-white" href="mailto:support@alokdaar.org">
              support@alokdaar.org
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
