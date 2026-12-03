/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Account sign-up (student or provider). Not a Figma lab screen (auth
 *          screens are excluded from the lab — RULES §1); styled like Login.
 * API: POST /api/auth/register → a 6-digit code is emailed (or, in dev without
 *      SendGrid, printed in the API server's terminal) → /verify-email.
 *      Admin accounts cannot sign up; they are seeded.
 */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { Button, Card, Field, Input, Logo, cx } from '../components/ui.jsx';
import { Banner } from '../components/Feedback.jsx';
import LangToggle from '../components/LangToggle.jsx';

const ROLES = ['student', 'provider'];

export default function Register() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [form, setForm] = useState({ role: 'student', name: '', email: '', phone: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const validate = () => {
    const e = {};
    if (form.name.trim().length < 2) e.name = t('register.err.name');
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = t('register.err.email');
    if (form.phone && !/^[\d+\-() ]{7,20}$/.test(form.phone.trim())) e.phone = t('register.err.phone');
    if (form.password.length < 8) e.password = t('register.err.password');
    if (form.confirm !== form.password) e.confirm = t('register.err.confirm');
    return e;
  };

  const onSubmit = async (ev) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setFailure(null);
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
      navigate(`/verify-email?email=${encodeURIComponent(email)}`, { replace: true });
    } catch (err) {
      // Map server field errors (VALIDATION_ERROR details) onto the form.
      if (err.details) setErrors(Object.fromEntries(Object.entries(err.details).map(([k, v]) => [k, v?.[0]])));
      setFailure(err);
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
        <h1 className="text-2xl font-semibold">{t('register.title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('register.subtitle')}</p>

        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          {failure && (
            <Banner title={failure.code === 'EMAIL_TAKEN' ? t('register.taken') : failure.message}>
              {failure.code === 'EMAIL_TAKEN' && <Link to="/login" state={{ email: form.email.trim().toLowerCase() }} className="font-semibold underline">{t('register.signInInstead')}</Link>}
              {failure.code === 'RATE_LIMITED' && t('register.rateLimited')}
            </Banner>
          )}

          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t('register.iam')}</legend>
            <div className="grid grid-cols-2 gap-2">
              {ROLES.map((r) => (
                <label key={r} className={cx('cursor-pointer rounded-xl border p-3 text-sm transition-colors',
                  form.role === r ? 'border-leaf bg-sage-soft' : 'border-line hover:border-forest/30')}>
                  <input type="radio" name="role" value={r} checked={form.role === r} onChange={set('role')} className="sr-only" />
                  <span className="block font-semibold">{t(`register.role.${r}`)}</span>
                  <span className="block text-xs text-muted">{t(`register.roleHint.${r}`)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <Field label={form.role === 'provider' ? t('register.orgName') : t('register.name')} htmlFor="r-name" error={errors.name}>
            <Input id="r-name" autoComplete={form.role === 'provider' ? 'organization' : 'name'} value={form.name} onChange={set('name')} />
          </Field>
          <Field label={t('login.email')} htmlFor="r-email" error={errors.email} hint={t('register.emailHint')}>
            <Input id="r-email" type="email" autoComplete="email" value={form.email} onChange={set('email')} />
          </Field>
          <Field label={t('register.phone')} htmlFor="r-phone" error={errors.phone} hint={t('register.phoneHint')}>
            <Input id="r-phone" type="tel" autoComplete="tel" placeholder="+8801XXXXXXXXX" value={form.phone} onChange={set('phone')} />
          </Field>
          <Field label={t('login.password')} htmlFor="r-pass" error={errors.password} hint={t('register.passwordHint')}>
            <Input id="r-pass" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
          </Field>
          <Field label={t('register.confirm')} htmlFor="r-confirm" error={errors.confirm}>
            <Input id="r-confirm" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
          </Field>

          <Button type="submit" className="w-full" loading={busy}>{t('register.submit')}</Button>
        </form>

        <p className="mt-6 text-center text-sm text-muted">
          {t('register.haveAccount')} <Link to="/login" className="font-semibold text-forest hover:underline">{t('login.submit')}</Link>
        </p>
      </Card>
    </div>
  );
}
