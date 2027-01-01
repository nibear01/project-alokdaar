/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Email verification after sign-up — enter the 6-digit code in six
 *          boxes (typing, paste and phone autofill all work; the code is sent as
 *          soon as the sixth digit is in), resend it (60s cooldown), then continue
 *          to sign in with the email pre-filled. A wrong or expired code turns the
 *          boxes red, shakes them once and says how many tries are left.
 *          Also reached from Login when the server answers EMAIL_NOT_VERIFIED.
 * API: POST /api/auth/verify-otp { email, otp } · POST /api/auth/resend-otp { email }
 *      Codes expire after 10 minutes; 5 wrong attempts lock the code (OTP_LOCKED).
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { Button, Field, Input, cx } from '../components/ui.jsx';
import { AuthPassword } from '../components/AuthForm.jsx';
import { Banner } from '../components/Feedback.jsx';
import AuthLayout from '../layouts/AuthLayout.jsx';
import { localDigits } from '../lib/format.js';






// ============================================================================
// SETTINGS
// ============================================================================
const COOLDOWN = 60;
const LENGTH = 6;
const EMPTY = Array(LENGTH).fill('');






// ============================================================================
// SIX BOXES FOR THE CODE
// CODE SEGMENT 212 - any code input: <CodeBoxes digits={digits} onChange={setDigits} />.
// ============================================================================
/** Six single-digit boxes that behave like one field. */
function CodeBoxes({ digits, onChange, invalid, disabled, shakeKey }) {
  const { t } = useTranslation();
  const refs = useRef([]);
  const focus = (i) => refs.current[Math.max(0, Math.min(LENGTH - 1, i))]?.focus();


  // Runs once, when this appears on the screen.
  useEffect(() => { focus(0); }, []);


  // After a wrong code, put the cursor back in the first box ready for a new try.
  useEffect(() => { if (shakeKey) focus(0); }, [shakeKey]);


  // Typing one digit fills this box; a pasted or autofilled code fills from here on.
  const fill = (i, raw) => {
    const incoming = raw.replace(/\D/g, '');
    if (!incoming) return;
    const next = [...digits];
    incoming.slice(0, LENGTH - i).split('').forEach((d, k) => { next[i + k] = d; });
    onChange(next);
    focus(i + incoming.length);
  };


  const onKeyDown = (i) => (e) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const next = [...digits];
      if (next[i]) next[i] = '';
      else if (i > 0) { next[i - 1] = ''; focus(i - 1); }
      onChange(next);
    } else if (e.key === 'ArrowLeft') { e.preventDefault(); focus(i - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); focus(i + 1); }
  };


  // What is shown on the screen: one block for every item in `digits`.
  return (
    <div key={shakeKey} className={cx('flex justify-center gap-2 sm:gap-3', invalid && 'otp-shake')}
      role="group" aria-label={t('verify.code')}>
      {/* One block for every item in `digits`. */}
      {digits.map((d, i) => (
        <input
          // eslint-disable-next-line react/no-array-index-key
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          id={i === 0 ? 'v-code' : undefined}
          value={d}
          disabled={disabled}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={t('verify.digit', { n: localDigits(i + 1) })}
          aria-invalid={invalid || undefined}
          onChange={(e) => {
            // Typing over a filled box gives "old+new": keep only the new digit.
            const v = e.target.value;
            fill(i, d && v.length === 2 ? (v[0] === d ? v[1] : v[0]) : v);
          }}
          onPaste={(e) => { e.preventDefault(); fill(i, e.clipboardData.getData('text')); }}
          onKeyDown={onKeyDown(i)}
          onFocus={(e) => e.target.select()}
          className={cx(
            'aspect-square w-full max-w-[3.5rem] rounded-xl border-2 sm:rounded-2xl bg-surface text-center font-display text-2xl font-semibold caret-leaf outline-none transition-colors sm:text-3xl',
            'focus:ring-4 disabled:opacity-60',
            invalid
              ? 'border-danger bg-danger-soft/40 text-danger focus:border-danger focus:ring-danger/15'
              : cx(d ? 'border-forest/40' : 'border-line', 'text-forest focus:border-leaf focus:ring-leaf/15'),
          )}
        />
      ))}
    </div>
  );
}






// ============================================================================
// VERIFY EMAIL PAGE
// ============================================================================
export default function VerifyEmail() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  // Remembered while the page is open (changing one redraws it): email, password.
  const [email, setEmail] = useState(params.get('email') || '');
  const [password, setPassword] = useState(location.state?.password || '');
  const needPasswordField = !location.state?.password;
  // Remembered while the page is open (changing one redraws it): digits, busy, resending, cooldown, failure,
  // notice, shakeKey.
  const [digits, setDigits] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(params.get('resent') ? COOLDOWN : 0);
  const [failure, setFailure] = useState(null);
  const [notice, setNotice] = useState(null);
  const [shakeKey, setShakeKey] = useState(0);
  const code = digits.join('');


  // Runs when the page opens and when cooldown changes. The returned function cleans up.
  useEffect(() => {
    if (!cooldown) return undefined;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const toLogin = () => navigate('/login', { replace: true, state: { email: email.trim().toLowerCase(), verified: true } });


  // Sends POST /api/auth/verify-otp to the server.
  const verify = async (otp = code) => {
    if (!/^\d{6}$/.test(otp)) { setFailure({ message: t('verify.err.format'), code: 'FORMAT' }); return; }
    if (!password) { setFailure({ message: t('verify.err.password'), code: 'FORMAT' }); return; }
    if (busy) return;
    setBusy(true);
    setFailure(null);

    // Try it; if the server refuses, show the message.
    try {
      await api('/auth/verify-otp', { method: 'POST', body: { email: email.trim().toLowerCase(), otp, password } });
      toLogin();
    } catch (err) {
      if (err.code === 'ALREADY_VERIFIED') toLogin();
      else {
        setFailure(err);
        if (err.code === 'OTP_INVALID' || err.code === 'OTP_EXPIRED') setShakeKey((k) => k + 1);
      }
    } finally {
      setBusy(false);
    }
  };


  // Editing after a wrong code clears the red state; the sixth digit sends it when password is present.
  const onDigits = (next) => {
    setDigits(next);
    if (failure) setFailure(null);
    if (next.every(Boolean) && email && password) verify(next.join(''));
  };


  // Sends POST /api/auth/resend-otp to the server.
  const resend = async () => {
    setResending(true);
    setFailure(null);
    setNotice(null);

    try {
      await api('/auth/resend-otp', { method: 'POST', body: { email: email.trim().toLowerCase() } });
      setNotice(t('verify.resent'));
      setDigits(EMPTY);
      setShakeKey((k) => k + 1); // refocus the first box
      setCooldown(COOLDOWN);
    } catch (err) {
      if (err.code === 'ALREADY_VERIFIED') toLogin();
      else setFailure(err);
    } finally {
      setResending(false);
    }
  };


  const invalid = failure?.code === 'OTP_INVALID' || failure?.code === 'OTP_EXPIRED';
  const left = failure?.details?.attempts_left;

  const inlineError = failure?.code === 'OTP_EXPIRED'
    ? t('verify.err.expired')
    : failure?.code === 'OTP_INVALID'
      ? (typeof left === 'number'
        ? (left > 0 ? t('verify.wrong', { count: left, n: localDigits(left) }) : t('verify.err.locked'))
        : t('verify.err.invalid'))
      : failure?.code === 'FORMAT' ? failure.message : null;

  // Problems the boxes can't show (locked, no account…) stay in a banner.
  const hint = {
    OTP_LOCKED: t('verify.err.locked'),
    OTP_NOT_FOUND: t('verify.err.notFound'),
    USER_NOT_FOUND: t('verify.err.noUser'),
  }[failure?.code];

  const banner = failure && !invalid && failure.code !== 'FORMAT';



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <AuthLayout>
      {/* Block "Invalid code" / "Verify your email". */}
      <div className="text-center">
        <h1 className={cx('font-display text-2xl font-semibold transition-colors', invalid && 'text-danger')}>
          {invalid ? t('verify.invalidTitle') : t('verify.title')}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {/* Two versions: the first if `email`, otherwise the second. */}
          {email ? t('verify.sentTo', { email }) : t('verify.subtitleNoEmail')}
        </p>
      </div>



      {/* CODE SEGMENT 213 - (form) Form. Fields: "Email", "Password". Sending it runs verify(). */}
      {/* Also copy from this page: verify, banner, failure, hint, notice, params, email, setEmail,
          needPasswordField, invalid, password, setPassword, …. */}
      <form onSubmit={(e) => { e.preventDefault(); verify(); }} className="mt-6 space-y-5" noValidate>
        {banner && <Banner title={failure.message}>{hint}</Banner>}
        {notice && <Banner tone="good" icon="check">{notice}</Banner>}

        {!params.get('email') && (
          <Field label={t('login.email')} htmlFor="v-email">
            <Input id="v-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
        )}

        {/* Field "Password". Only if `needPasswordField`. */}
        {needPasswordField && (
          <Field label={t('login.password')} htmlFor="v-password" hint={t('verify.passwordHint')} error={invalid ? ' ' : undefined}>
            {/* Auth Password (its own component). */}
            <AuthPassword
              id="v-password"
              autoComplete="current-password"
              invalid={invalid}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (failure) setFailure(null);
              }}
            />
          </Field>
        )}

        <CodeBoxes digits={digits} onChange={onDigits} invalid={invalid} disabled={busy} shakeKey={shakeKey} />

        <p className={cx('min-h-[1.25rem] text-center text-sm', inlineError ? 'font-medium text-danger' : 'text-muted')} role={inlineError ? 'alert' : undefined}>
          {inlineError || t('verify.codeHint')}
        </p>

        <Button type="submit" className="w-full" loading={busy} disabled={code.length !== LENGTH || !email || !password}>
          {/* Two versions: the first if `invalid`, otherwise the second. */}
          {invalid ? t('verify.tryAgain') : t('verify.submit')}
        </Button>
      </form>
      {/* END OF COPY (form) */}

      {/* The part that shows "Didn't get it?". */}
      <div className="-mx-7 mt-6 border-t border-line px-7 pt-5 sm:-mx-8 sm:px-8">
        <p className="flex flex-wrap items-center justify-center gap-x-1 text-sm">
          <span className="text-muted">{t('verify.noCode')}</span>
          <button type="button" onClick={resend} disabled={!email || cooldown > 0 || resending}
            className="font-semibold text-leaf underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline">
            {/* Two versions: the first if `cooldown > 0`, otherwise the second. */}
            {cooldown > 0 ? t('verify.resendIn', { s: localDigits(cooldown) }) : t('verify.resend')}
          </button>
        </p>
        {import.meta.env.DEV && (
          <p className="mt-4 rounded-xl border border-dashed border-line p-3 text-xs text-muted">{t('verify.devHint')}</p>
        )}
        <p className="mt-4 text-center text-sm text-muted">
          <Link to="/register" className="hover:underline">{t('verify.wrongEmail')}</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
