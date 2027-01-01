/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Account sign-up (student or provider). Not a Figma lab screen (auth
 *          screens are excluded from the lab — RULES §1); styled like Login and
 *          the verify-email code page (components/AuthForm.jsx).
 * API: POST /api/auth/register → a 6-digit code is emailed (or, in dev without
 *      email configured, printed in the API server's terminal) → /verify-email.
 *      Admin accounts cannot sign up; they are seeded.
 */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { Button, cx } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { AuthField, AuthFooter, AuthHeader, AuthInput, AuthPassword } from '../components/AuthForm.jsx';
import { Banner } from '../components/Feedback.jsx';
import AuthLayout from '../layouts/AuthLayout.jsx';






// ============================================================================
// SIGN-UP FORM
// CODE SEGMENT 210 - a new sign-up field: add it to form in useState, to validate(), and copy one field in the JSX.
// ============================================================================
const ROLES = ['student', 'provider', 'donor'];




export default function Register() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  // Remembered while the page is open (changing one redraws it): form, errors, failure, busy, shake.
  const [form, setForm] = useState({ role: 'student', name: '', email: '', phone: '', password: '' });
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));


  // Quick check in the browser. The server checks everything again, because this can be skipped.
  const validate = () => {
    const e = {};
    if (form.name.trim().length < 2) e.name = t('register.err.name');
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = t('register.err.email');
    if (form.phone && !/^[\d+\-() ]{7,20}$/.test(form.phone.trim())) e.phone = t('register.err.phone');
    if (form.password.length < 8) e.password = t('register.err.password');
    return e;
  };


  // Sends POST /api/auth/register to the server.
  const onSubmit = async (ev) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) { setShake((k) => k + 1); return; }
    setBusy(true);
    setFailure(null);

    // Try it; if the server refuses, show the message.
    try {
      const email = form.email.trim().toLowerCase();

      await api('/auth/register', {
        method: 'POST',
        body: {
          name: form.name.trim(),
          email,
          password: form.password,
          role: form.role,
          locale: i18n.language === 'bn' ? 'bn' : 'en',
          ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        },
      });

      navigate(`/verify-email?email=${encodeURIComponent(email)}`, {
        replace: true,
        state: { password: form.password },
      });
    } catch (err) {
      // Map server field errors (VALIDATION_ERROR details) onto the form.
      if (err.details) setErrors(Object.fromEntries(Object.entries(err.details).map(([k, v]) => [k, v?.[0]])));
      setFailure(err);
      if (err.details || err.code === 'EMAIL_TAKEN') setShake((k) => k + 1);
    } finally {
      setBusy(false);
    }
  };


  const taken = failure?.code === 'EMAIL_TAKEN';
  const invalid = taken || Object.values(errors).some(Boolean);


  // Editing a field clears its red state.
  const edit = (k) => (e) => {
    set(k)(e);
    if (errors[k]) setErrors((x) => ({ ...x, [k]: null }));
    if (k === 'email' && taken) setFailure(null);
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <AuthLayout>
      <AuthHeader title={t('register.title')} subtitle={t('register.subtitle')} />



      {/* CODE SEGMENT 211 - (form) Form. Fields: "Organisation name" / "Full name", "Email", "Phone (optional)",
          "Password". Sending it runs onSubmit(). */}
      {/* Also copy from this page: onSubmit, failure, taken, form, set, shake, invalid, errors, edit, busy. */}
      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        {failure && !taken && (
          <Banner title={failure.message}>{failure.code === 'RATE_LIMITED' && t('register.rateLimited')}</Banner>
        )}

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">{t('register.iam')}</legend>

          {/* One block for every item in `ROLES`. */}
          <div className="grid grid-cols-3 gap-2">
            {ROLES.map((r) => (
              <label key={r} className={cx('cursor-pointer rounded-2xl border-2 p-3 text-sm transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-leaf/15',
                form.role === r ? 'border-leaf bg-sage-soft' : 'border-line hover:border-forest/30')}>
                <input type="radio" name="role" value={r} checked={form.role === r} onChange={set('role')} className="sr-only" />
                <span className="block font-semibold">{t(`register.role.${r}`)}</span>
                <span className="block text-xs text-muted">{t(`register.roleHint.${r}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {/* Fields: "Organisation name" / "Full name", "Email", "Phone (optional)", "Password". */}
        <div key={shake} className={cx('space-y-4', invalid && shake && 'otp-shake')}>
          <AuthField label={form.role === 'provider' ? t('register.orgName') : t('register.name')} htmlFor="r-name" error={errors.name}>
            <AuthInput id="r-name" autoComplete={form.role === 'provider' ? 'organization' : 'name'} invalid={Boolean(errors.name)} value={form.name} onChange={edit('name')} />
          </AuthField>

          {/* Field "Email". */}
          <AuthField label={t('login.email')} htmlFor="r-email" hint={t('register.emailHint')}
            error={taken ? (
              <span>
                {t('register.taken')}{' '}
                <Link to="/login" state={{ email: form.email.trim().toLowerCase() }} className="underline">{t('register.signInInstead')}</Link>
              </span>
            ) : errors.email}>
            <AuthInput id="r-email" type="email" autoComplete="email" invalid={taken || Boolean(errors.email)} value={form.email} onChange={edit('email')} />
          </AuthField>

          {/* Field "Phone (optional)". */}
          <AuthField label={t('register.phone')} htmlFor="r-phone" error={errors.phone} hint={t('register.phoneHint')}>
            <AuthInput id="r-phone" type="tel" autoComplete="tel" placeholder="+8801XXXXXXXXX" invalid={Boolean(errors.phone)} value={form.phone} onChange={edit('phone')} />
          </AuthField>
          <AuthField label={t('login.password')} htmlFor="r-pass" error={errors.password} hint={form.password.length >= 8 ? undefined : t('register.passwordHint')}>
            <AuthPassword id="r-pass" autoComplete="new-password" invalid={Boolean(errors.password)} value={form.password} onChange={edit('password')} />
          </AuthField>

          {/* The part that shows "Length requirement met (8+ characters)". Only if `form.password.length >= 8`. */}
          {form.password.length >= 8 && (
            <p className="-mt-2 flex items-center gap-1.5 text-xs font-medium text-leaf" role="status">
              <Icon name="check" className="h-3.5 w-3.5" />
              {t('register.passwordRuleMet')}
            </p>
          )}
        </div>

        <Button type="submit" className="w-full" loading={busy}>{t('register.submit')}</Button>
      </form>
      {/* END OF COPY (form) */}

      {/* Auth Footer (its own component). */}
      <AuthFooter>
        <span className="text-muted">{t('register.haveAccount')}</span>{' '}
        <Link to="/login" className="font-semibold text-leaf underline-offset-2 hover:underline">{t('login.submit')}</Link>
      </AuthFooter>
    </AuthLayout>
  );
}
