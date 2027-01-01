/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Sign-in page so the app is usable end to end. NOTE: not a Figma lab
 *          screen (login screens are excluded from the lab — RULES §1). Framed by
 *          layouts/AuthLayout.jsx. Lists the seeded demo accounts in development.
 *          Links to sign-up; an unverified account is sent to /verify-email.
 *          Styled like the verify-email code page (components/AuthForm.jsx).
 */
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { homeFor, useAuth } from '../auth/AuthContext.jsx';
import { Button, cx } from '../components/ui.jsx';
import { AuthField, AuthFooter, AuthHeader, AuthInput, AuthPassword } from '../components/AuthForm.jsx';
import { Banner } from '../components/Feedback.jsx';
import AuthLayout from '../layouts/AuthLayout.jsx';






// ============================================================================
// DEMO ACCOUNTS FOR THE LOGIN PAGE
// ============================================================================
const DEMO = [
  { role: 'student', email: 'student@alokdaar.local' },
  { role: 'provider', email: 'provider@alokdaar.local' },
  { role: 'admin', email: 'admin@alokdaar.local' },
];
const DEMO_PASSWORD = 'Alokdaar123!dev';






// ============================================================================
// LOGIN FORM
// CODE SEGMENT 195 - a simple form page: state for each field, onSubmit with e.preventDefault(), try / catch / finally.
// ============================================================================
export default function Login() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Remembered while the page is open (changing one redraws it): email, password, error, busy, shake.
  const [email, setEmail] = useState(location.state?.email || '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);
  const justVerified = Boolean(location.state?.verified);
  const justReset = Boolean(location.state?.passwordReset);


  // Sends POST /api/auth/resend-otp to the server.
  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const user = await login(email, password);
      navigate(location.state?.from || homeFor(user.role), { replace: true });
    } catch (err) {
      if (err.code === 'EMAIL_NOT_VERIFIED') {
        // Send a fresh code and continue on the verify page.
        const addr = email.trim().toLowerCase();
        await api('/auth/resend-otp', { method: 'POST', body: { email: addr } }).catch(() => {});
        navigate(`/verify-email?email=${encodeURIComponent(addr)}&resent=1`, {
          state: { password },
        });
        return;
      }

      setError(err);
      if (err.code === 'INVALID_CREDENTIALS') setShake((k) => k + 1);
    } finally {
      setBusy(false);
    }
  };


  // A wrong email/password turns the card red like the code page; other errors stay a banner.
  // True only for a wrong email or password. Then the whole card turns red.
  const wrong = error?.code === 'INVALID_CREDENTIALS';
  const edit = (setter) => (e) => { setter(e.target.value); if (wrong) setError(null); };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <AuthLayout>
      <AuthHeader title={wrong ? t('login.failed') : t('login.title')} subtitle={t('login.subtitle')} invalid={wrong} />



      {/* CODE SEGMENT 196 - (form) Form. Fields: "Email", "Password". Sending it runs onSubmit(). */}
      {/* Also copy from this page: onSubmit, justVerified, error, justReset, wrong, shake, email, edit, setEmail,
          password, setPassword, busy. */}
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        {justVerified && !error && <Banner tone="good" icon="check" title={t('login.verifiedTitle')}>{t('login.verifiedBody')}</Banner>}
        {justReset && !error && <Banner tone="good" icon="check" title={t('forgot.doneTitle')}>{t('forgot.doneBody')}</Banner>}
        {error && !wrong && <Banner title={t('login.failed')}>{error.message}</Banner>}

        {/* Fields: "Email", "Password". */}
        <div key={shake} className={cx('space-y-4', wrong && 'otp-shake')}>
          <AuthField label={t('login.email')} htmlFor="email">
            <AuthInput id="email" type="email" autoComplete="email" required invalid={wrong} value={email} onChange={edit(setEmail)} />
          </AuthField>

          {/* Field "Password". */}
          <AuthField label={t('login.password')} htmlFor="password" error={wrong ? t('login.wrong') : null}
            extra={(
              <Link to="/forgot-password" state={{ email: email.trim() }} className="text-xs font-semibold text-leaf hover:underline">
                {t('login.forgot')}
              </Link>
            )}>
            <AuthPassword id="password" autoComplete="current-password" required invalid={wrong} value={password} onChange={edit(setPassword)} />
          </AuthField>
        </div>
        <Button type="submit" className="w-full" loading={busy}>{wrong ? t('login.tryAgain') : t('login.submit')}</Button>
      </form>
      {/* END OF COPY (form) */}

      {/* The part that shows "Demo accounts (development)". Only if `import.meta.env.DEV`. */}
      {import.meta.env.DEV && (
        <div className="mt-6 rounded-2xl border-2 border-dashed border-line p-4">
          <p className="text-xs font-semibold">{t('login.demoTitle')}</p>
          <p className="text-[11px] text-muted">{t('login.demoHint')}</p>

          {/* One button for every item in `DEMO`. */}
          <div className="mt-3 flex flex-wrap gap-2">
            {DEMO.map((d) => (
              <button key={d.role} type="button" onClick={() => { setEmail(d.email); setPassword(DEMO_PASSWORD); setError(null); }}
                className="rounded-full border border-line px-3 py-1 text-xs capitalize hover:border-forest/40">
                {d.role}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Auth Footer (its own component). */}
      <AuthFooter>
        <span className="text-muted">{t('login.noAccount')}</span>{' '}
        <Link to="/register" className="font-semibold text-leaf underline-offset-2 hover:underline">{t('login.createAccount')}</Link>
      </AuthFooter>
    </AuthLayout>
  );
}
