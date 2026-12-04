/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Email verification after sign-up — enter the 6-digit code, resend it
 *          (60s cooldown), then continue to sign in with the email pre-filled.
 *          Also reached from Login when the server answers EMAIL_NOT_VERIFIED.
 * API: POST /api/auth/verify-otp { email, otp } · POST /api/auth/resend-otp { email }
 *      Codes expire after 10 minutes; 5 wrong attempts lock the code (OTP_LOCKED).
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { Button, Card, Field, Input, Logo } from '../components/ui.jsx';
import { Banner } from '../components/Feedback.jsx';
import LangToggle from '../components/LangToggle.jsx';
import { localDigits } from '../lib/format.js';

const COOLDOWN = 60;

export default function VerifyEmail() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get('email') || '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(params.get('resent') ? COOLDOWN : 0);
  const [failure, setFailure] = useState(null);
  const [notice, setNotice] = useState(null);
  const codeRef = useRef(null);

  useEffect(() => { codeRef.current?.focus(); }, []);
  useEffect(() => {
    if (!cooldown) return undefined;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const verify = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) { setFailure({ message: t('verify.err.format') }); return; }
    setBusy(true);
    setFailure(null);
    try {
      await api('/auth/verify-otp', { method: 'POST', body: { email: email.trim().toLowerCase(), otp: code } });
      navigate('/login', { replace: true, state: { email: email.trim().toLowerCase(), verified: true } });
    } catch (err) {
      if (err.code === 'ALREADY_VERIFIED') navigate('/login', { replace: true, state: { email: email.trim().toLowerCase(), verified: true } });
      else setFailure(err);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setResending(true);
    setFailure(null);
    setNotice(null);
    try {
      await api('/auth/resend-otp', { method: 'POST', body: { email: email.trim().toLowerCase() } });
      setNotice(t('verify.resent'));
      setCode('');
      setCooldown(COOLDOWN);
    } catch (err) {
      if (err.code === 'ALREADY_VERIFIED') navigate('/login', { replace: true, state: { email: email.trim().toLowerCase(), verified: true } });
      else setFailure(err);
    } finally {
      setResending(false);
    }
  };

  // Turn the server's codes into guidance the user can act on.
  const hint = {
    OTP_EXPIRED: t('verify.err.expired'),
    OTP_INVALID: t('verify.err.invalid'),
    OTP_LOCKED: t('verify.err.locked'),
    OTP_NOT_FOUND: t('verify.err.notFound'),
    USER_NOT_FOUND: t('verify.err.noUser'),
  }[failure?.code];

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-sage px-4 py-10">
      <div className="mb-6 flex w-full max-w-md items-center justify-between">
        <Link to="/"><Logo /></Link>
        <LangToggle />
      </div>
      <Card className="w-full max-w-md p-8">
        <h1 className="text-2xl font-semibold">{t('verify.title')}</h1>
        <p className="mt-1 text-sm text-muted">{email ? t('verify.subtitle', { email }) : t('verify.subtitleNoEmail')}</p>

        <form onSubmit={verify} className="mt-6 space-y-4" noValidate>
          {failure && <Banner title={failure.message}>{hint}</Banner>}
          {notice && <Banner tone="good" icon="check">{notice}</Banner>}

          {!params.get('email') && (
            <Field label={t('login.email')} htmlFor="v-email">
              <Input id="v-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
          )}
          <Field label={t('verify.code')} htmlFor="v-code" hint={t('verify.codeHint')}>
            <Input
              id="v-code" ref={codeRef} inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="text-center font-mono text-2xl tracking-[0.5em]" placeholder="••••••"
            />
          </Field>
          <Button type="submit" className="w-full" loading={busy} disabled={code.length !== 6 || !email}>{t('verify.submit')}</Button>
        </form>

        <div className="mt-5 flex items-center justify-between text-sm">
          <span className="text-muted">{t('verify.noCode')}</span>
          <Button variant="ghost" size="sm" disabled={!email || cooldown > 0} loading={resending} onClick={resend}>
            {cooldown > 0 ? t('verify.resendIn', { s: localDigits(cooldown) }) : t('verify.resend')}
          </Button>
        </div>

        {import.meta.env.DEV && (
          <p className="mt-5 rounded-xl border border-dashed border-line p-3 text-[11px] text-muted">{t('verify.devHint')}</p>
        )}
        <p className="mt-5 text-center text-sm text-muted">
          <Link to="/register" className="hover:underline">{t('verify.wrongEmail')}</Link>
        </p>
      </Card>
    </div>
  );
}
