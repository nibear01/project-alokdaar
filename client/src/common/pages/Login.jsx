/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Sign-in page so the app is usable end to end. NOTE: not a Figma lab
 *          screen (login screens are excluded from the lab — RULES §1); kept
 *          deliberately plain. Lists the seeded demo accounts in development.
 *          Links to sign-up; an unverified account is sent to /verify-email.
 */
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { homeFor, useAuth } from '../auth/AuthContext.jsx';
import { Button, Card, Field, Input, Logo, PasswordInput } from '../components/ui.jsx';
import { Banner } from '../components/Feedback.jsx';
import LangToggle from '../components/LangToggle.jsx';

const DEMO = [
  { role: 'student', email: 'student@alokdaar.local' },
  { role: 'provider', email: 'provider@alokdaar.local' },
  { role: 'admin', email: 'admin@alokdaar.local' },
];
const DEMO_PASSWORD = 'Alokdaar123!dev';

export default function Login() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email || '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const justVerified = Boolean(location.state?.verified);
  const justReset = Boolean(location.state?.passwordReset);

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
        navigate(`/verify-email?email=${encodeURIComponent(addr)}&resent=1`);
        return;
      }
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-sage px-4 py-10">
      <div className="mb-6 flex w-full max-w-md items-center justify-between">
        <Link to="/"><Logo /></Link>
        <LangToggle />
      </div>
      <Card className="w-full max-w-md p-8">
        <h1 className="text-2xl font-semibold">{t('login.title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('login.subtitle')}</p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          {justVerified && !error && <Banner tone="good" icon="check" title={t('login.verifiedTitle')}>{t('login.verifiedBody')}</Banner>}
          {justReset && !error && <Banner tone="good" icon="check" title={t('forgot.doneTitle')}>{t('forgot.doneBody')}</Banner>}
          {error && <Banner title={t('login.failed')}>{error.message}</Banner>}
          <Field label={t('login.email')} htmlFor="email">
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label={t('login.password')} htmlFor="password">
            <PasswordInput id="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <div className="mt-1.5 flex justify-end">
              <Link to="/forgot-password" state={{ email: email.trim() }} className="text-xs font-semibold text-forest hover:underline">
                {t('login.forgot')}
              </Link>
            </div>
          </Field>
          <Button type="submit" className="w-full" loading={busy}>{t('login.submit')}</Button>
        </form>
        <p className="mt-5 text-center text-sm text-muted">
          {t('login.noAccount')} <Link to="/register" className="font-semibold text-forest hover:underline">{t('login.createAccount')}</Link>
        </p>

        {import.meta.env.DEV && (
          <div className="mt-6 rounded-xl border border-dashed border-line p-4">
            <p className="text-xs font-semibold">{t('login.demoTitle')}</p>
            <p className="text-[11px] text-muted">{t('login.demoHint')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {DEMO.map((d) => (
                <button key={d.role} type="button" onClick={() => { setEmail(d.email); setPassword(DEMO_PASSWORD); }}
                  className="rounded-full border border-line px-3 py-1 text-xs capitalize hover:border-forest/40">
                  {d.role}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
