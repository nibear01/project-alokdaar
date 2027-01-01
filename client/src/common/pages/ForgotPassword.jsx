/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Forgot password — step 1 emails a 6-digit code, step 2 takes the
 *          code + a new password. Uses /auth/forgot-password and
 *          /auth/reset-password; on success goes back to /login with a banner.
 */
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { Button, Field, Input, PasswordInput } from '../components/ui.jsx';
import { Banner } from '../components/Feedback.jsx';
import AuthLayout from '../layouts/AuthLayout.jsx';






// ============================================================================
// FORGOT PASSWORD (STEP 1: EMAIL, STEP 2: CODE AND NEW PASSWORD)
// CODE SEGMENT 188 - a two-step form on one page.
// ============================================================================
export default function ForgotPassword() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  // Remembered while the page is open (changing one redraws it): step, email, otp, password, confirm, error, busy.
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState(location.state?.email || '');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);


  // Shared by both steps: shows the busy state, runs the request and shows the error if it fails.
  const run = async (fn) => {
    setBusy(true);
    setError(null);

    try {
      await fn();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };


  // Sends POST /api/auth/forgot-password to the server.
  const sendCode = (e) => {
    e?.preventDefault();

    run(async () => {
      await api('/auth/forgot-password', { method: 'POST', body: { email: email.trim().toLowerCase() } });
      setStep('reset');
    });
  };


  // Sends POST /api/auth/reset-password to the server.
  const reset = (e) => {
    e.preventDefault();

    if (password !== confirm) {
      setError({ message: t('forgot.mismatch') });
      return;
    }

    run(async () => {
      const addr = email.trim().toLowerCase();
      await api('/auth/reset-password', { method: 'POST', body: { email: addr, otp: otp.trim(), password } });
      navigate('/login', { replace: true, state: { email: addr, passwordReset: true } });
    });
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <AuthLayout>
        <h1 className="text-2xl font-semibold">{t('forgot.title')}</h1>
        <p className="mt-1 text-sm text-muted">
          {/* Two versions: the first if `step === 'email'`, otherwise the second. */}
          {step === 'email' ? t('forgot.subtitle') : t('forgot.codeSent', { email: email.trim() })}
        </p>

        {/* Two versions: the first if `step === 'email'`, otherwise the second. */}
        {step === 'email' ? (
          <form onSubmit={sendCode} className="mt-6 space-y-4">
            {error && <Banner title={t('forgot.failed')}>{error.message}</Banner>}
            <Field label={t('login.email')} htmlFor="email">
              <Input id="email" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Button type="submit" className="w-full" loading={busy}>{t('forgot.sendCode')}</Button>
          </form>
        ) : (
          <form onSubmit={reset} className="mt-6 space-y-4">
            {/* Message box: "Couldn't reset password". */}
            {error && <Banner title={t('forgot.failed')}>{error.message}</Banner>}
            <Field label={t('forgot.code')} htmlFor="otp">
              <Input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" required autoFocus
                className="tracking-[0.4em]" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} />
            </Field>

            {/* Field "New password". */}
            <Field label={t('forgot.newPassword')} htmlFor="password" hint={t('forgot.passwordHint')}>
              <PasswordInput id="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Field label={t('forgot.confirmPassword')} htmlFor="confirm">
              <PasswordInput id="confirm" autoComplete="new-password" minLength={8} required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </Field>
            <Button type="submit" className="w-full" loading={busy}>{t('forgot.submit')}</Button>

            {/* Buttons: "Use a different email", "Resend code". */}
            <div className="flex justify-between text-sm">
              <button type="button" className="text-muted hover:text-forest hover:underline" onClick={() => { setStep('email'); setError(null); }}>
                {t('forgot.changeEmail')}
              </button>
              <button type="button" className="font-semibold text-forest hover:underline" onClick={() => sendCode()} disabled={busy}>
                {t('forgot.resend')}
              </button>
            </div>
          </form>
        )}

        <p className="mt-5 text-center text-sm text-muted">
          <Link to="/login" className="font-semibold text-forest hover:underline">{t('forgot.backToLogin')}</Link>
        </p>
    </AuthLayout>
  );
}
