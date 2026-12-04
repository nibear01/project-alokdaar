/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Public shell (Figma C1 / DESIGN §2.1) — top bar with nav, language
 *          toggle, Sign in / Apply now, and the dark footer. Used by Landing and
 *          the public donation pages.
 */
import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { homeFor, useAuth } from '../auth/AuthContext.jsx';
import { Button, Logo, cx } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import LangToggle from '../components/LangToggle.jsx';

export default function PublicLayout() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  const links = [
    { to: '/student/scholarships', label: t('nav.scholarships') },
    { to: '/donate', label: t('nav.donate') },
    { to: '/#impact', label: t('nav.impactMap') },
    { to: '/provider', label: t('nav.forProviders') },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <header className="no-print sticky top-0 z-40 border-b border-line/60 bg-cream/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3 md:px-8">
          <Link to="/" aria-label="Alokdaar home"><Logo /></Link>
          <nav className="hidden flex-1 justify-center gap-6 text-sm md:flex">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} className={({ isActive }) => cx('hover:text-leaf', isActive && l.to !== '/#impact' ? 'font-semibold' : 'text-forest/80')}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 md:ml-0">
            <LangToggle className="hidden sm:inline-flex" />
            {user ? (
              <Button size="sm" to={homeFor(user.role)}>{t('nav.dashboard')}</Button>
            ) : (
              <>
                <Button size="sm" variant="outline" to="/login" className="hidden sm:inline-flex">{t('nav.signIn')}</Button>
                <Button size="sm" to="/register">{t('nav.applyNow')}</Button>
              </>
            )}
            <button type="button" className="rounded-full p-2 md:hidden" onClick={() => setOpen((o) => !o)} aria-label={t('nav.menu')} aria-expanded={open}>
              <Icon name={open ? 'x' : 'menu'} className="h-5 w-5" />
            </button>
          </div>
        </div>
        {open && (
          <nav className="border-t border-line bg-cream px-4 py-3 md:hidden">
            {links.map((l) => (
              <Link key={l.to} to={l.to} onClick={() => setOpen(false)} className="block py-2 text-sm">{l.label}</Link>
            ))}
            <div className="flex items-center gap-2 pt-2">
              <LangToggle />
              {!user && <Button size="sm" variant="outline" to="/login">{t('nav.signIn')}</Button>}
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="no-print bg-forest-2 text-white/80">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 md:grid-cols-[1.4fr_1fr_1fr_1.4fr] md:px-8">
          <div>
            <Logo dark />
            <p className="mt-3 text-xs leading-relaxed">{t('footer.address')}<br />{t('footer.contact')}</p>
          </div>
          <div className="text-xs">
            <p className="mb-2 font-semibold text-white">{t('footer.students')}</p>
            <Link className="block py-1 hover:text-white" to="/student/scholarships">{t('nav.findScholarships')}</Link>
            <Link className="block py-1 hover:text-white" to="/student/vault">{t('nav.documentVault')}</Link>
            <Link className="block py-1 hover:text-white" to="/student/applications">{t('nav.myApplications')}</Link>
          </div>
          <div className="text-xs">
            <p className="mb-2 font-semibold text-white">{t('footer.donors')}</p>
            <Link className="block py-1 hover:text-white" to="/donate">{t('footer.campaigns')}</Link>
            <Link className="block py-1 hover:text-white" to="/student/my-impact">{t('nav.myImpact')}</Link>
            <Link className="block py-1 hover:text-white" to="/student/donations">{t('footer.receipts')}</Link>
          </div>
          <form className="text-xs" onSubmit={(e) => e.preventDefault()}>
            <p className="mb-2 font-semibold text-white">{t('footer.stayInLight')}</p>
            <div className="flex items-center rounded-full bg-white p-1">
              <input type="email" aria-label={t('footer.emailPlaceholder')} placeholder={t('footer.emailPlaceholder')} className="min-w-0 flex-1 bg-transparent px-3 text-forest outline-none" />
              <button type="submit" className="h-7 w-7 rounded-full bg-forest" aria-label={t('footer.subscribe')} />
            </div>
          </form>
        </div>
      </footer>
    </div>
  );
}
