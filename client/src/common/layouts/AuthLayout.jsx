/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Shared frame for the sign-in screens (login, register, forgot password,
 *          verify email): an animated 2D Bangladesh scene drawn in code fills the
 *          page (layouts/AuthScene.jsx), with the logo, the tagline and the form card
 *          centred on top. A soft cream glow behind the card keeps the form calm.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card, Logo, cx } from '../components/ui.jsx';
import LangToggle from '../components/LangToggle.jsx';
import AuthScene from './AuthScene.jsx';






// ============================================================================
// FRAME OF THE LOGIN PAGES
// ============================================================================
/** Wrap a sign-in screen's card content. */
export default function AuthLayout({ children, wide = false }) {
  const { t } = useTranslation();


  // What is shown on the screen.
  return (
    <div className="relative min-h-screen overflow-hidden bg-cream">
      <AuthScene />

      {/* Calm halo so the scene never competes with the form. */}
      <div className="pointer-events-none absolute left-1/2 top-[42%] h-[720px] w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(246,243,234,0.95)_0%,rgba(246,243,234,0.75)_45%,rgba(246,243,234,0)_70%)]" aria-hidden="true" />

      {/* The part that shows "Education aid,". */}
      <div className="relative z-10 flex min-h-screen flex-col items-center px-4 pb-40 pt-6 sm:pb-52">
        <div className="flex w-full max-w-5xl items-center justify-between">
          <Link to="/"><Logo /></Link>
          <LangToggle />
        </div>

        <p className="mt-8 text-center font-display text-xl font-bold tracking-tight text-forest sm:text-2xl">
          {t('authShell.headline1')}{' '}
          <span className="bg-gradient-to-r from-leaf to-amber-ink bg-clip-text text-transparent">{t('authShell.headline2')}</span>
        </p>

        <Card className={cx('auth-enter mt-5 w-full p-7 shadow-[0_30px_60px_-30px_rgba(31,42,34,0.35)] sm:p-8', wide ? 'max-w-lg' : 'max-w-md')}>
          {children}
        </Card>
      </div>
    </div>
  );
}
