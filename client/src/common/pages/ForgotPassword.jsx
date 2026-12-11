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
import { Button, Card, Field, Input, Logo, PasswordInput } from '../components/ui.jsx';
import { Banner } from '../components/Feedback.jsx';
import LangToggle from '../components/LangToggle.jsx';

export default function ForgotPassword() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState(location.state?.email || '');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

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

  const sendCode = (e) => {
    e?.preventDefault();
    run(async () => {
      await api('/auth/forgot-password', { method: 'POST', body: { email: email.trim().toLowerCase() } });
      setStep('reset');
    });
  };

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

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-sage px-4 py-10">
      <div className="mb-6 flex w-full max-w-md items-center justify-between">
        <Link to="/"><Logo /></Link>
        <LangToggle />
      </div>
      <Card className="w-full max-w-md p-8">
        <h1 className="text-2xl font-semibold">{t('forgot.title')}</h1>
        <p className="mt-1 text-sm text-muted">
          {step === 'email' ? t('forgot.subtitle') : t('forgot.codeSent', { email: email.trim() })}
        </p>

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
            {error && <Banner title={t('forgot.failed')}>{error.message}</Banner>}
            <Field label={t('forgot.code')} htmlFor="otp">
              <Input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" required autoFocus
                className="tracking-[0.4em]" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} />
            </Field>
            <Field label={t('forgot.newPassword')} htmlFor="password" hint={t('forgot.passwordHint')}>
              <PasswordInput id="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Field label={t('forgot.confirmPassword')} htmlFor="confirm">
              <PasswordInput id="confirm" autoComplete="new-password" minLength={8} required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </Field>
            <Button type="submit" className="w-full" loading={busy}>{t('forgot.submit')}</Button>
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
      </Card>
    </div>
  );
}
