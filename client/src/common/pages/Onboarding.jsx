/**
 * OWNER: Common (first-login setup)
 * ROUTE: /student/welcome (full screen; the dashboard sends new students here once)
 * API:   GET /api/me/profile · GET /api/documents · GET /api/documents/:id ·
 *        vault upload (uploadDocument / waitForOcr) · POST /api/me/onboarding
 * PURPOSE: Upload an NID or birth certificate → OCR fills name, date of birth,
 *          parents' names, ID number and district → the student checks and edits
 *          them → district / education → done, with what to do next.
 *          "Do this later" is always there; the dashboard keeps a banner until
 *          setup is finished.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { Button, Card, Field, Input, Logo, Pill, Select, cx } from '../components/ui.jsx';
import { Banner, ErrorState, FullPageSpinner } from '../components/Feedback.jsx';
import Icon from '../components/Icon.jsx';
import LangToggle from '../components/LangToggle.jsx';
import { DISTRICTS, EDUCATION_LEVELS, districtLabel } from '../lib/districts.js';
import { formatNumber } from '../lib/format.js';
import { checkFile, uploadDocument, waitForOcr } from '../../features/vault/vaultUi.jsx';






// ============================================================================
// FIELDS AND HELPERS
// ============================================================================
const ID_KIND = 'birth_certificate'; // the vault slot that takes an NID or a birth certificate
const DETAIL_FIELDS = ['name', 'date_of_birth', 'father_name', 'mother_name', 'id_kind', 'id_number'];
const STUDY_FIELDS = ['district', 'upazila', 'education_level', 'institution'];




/** "NUSRAT JAHAN" → "Nusrat Jahan"; mixed-case and Bangla names are left alone. */
const tidyName = (s) => (s && s === s.toUpperCase() && /[A-Z]/.test(s)
  ? s.toLowerCase().replace(/(^|[\s.'-])\p{L}/gu, (m) => m.toUpperCase())
  : s);




export const skipKey = (userId) => `alokdaar:setup-later:${userId}`;




/** Form values from what OCR read; only fields it actually found. */
// Changes what the OCR found into form values and skips everything it could not read.
function fromOcr(f = {}) {
  const out = {
    name: tidyName(f.full_name),
    date_of_birth: f.date_of_birth,
    father_name: tidyName(f.father_name),
    mother_name: tidyName(f.mother_name),
    id_kind: f.id_kind || (f.nid_no ? 'nid' : f.birth_certificate_no ? 'birth_certificate' : undefined),
    id_number: f.nid_no || f.birth_certificate_no,
    district: f.district,
    upazila: f.upazila,
  };

  return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
}






// ============================================================================
// STEP 1: UPLOAD THE ID
// ============================================================================
/* ── Step 1 · Upload the ID ───────────────────────────────────────────── */
function StepId({ existing, onRead, onNext }) {
  const { t } = useTranslation();
  const input = useRef(null);
  const existingReady = Boolean(existing && existing.status !== 'processing');
  // Remembered while the page is open (changing one redraws it): stage, error, notice, count.
  const [stage, setStage] = useState(existingReady ? 'done' : 'idle'); // idle | uploading | reading | done
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [count, setCount] = useState(existingReady ? Object.keys(fromOcr(existing.ocr_fields)).length : 0);


  const pick = async (file) => {
    setError(null);
    setNotice(null);
    const bad = checkFile(file);
    if (bad) { setError(t(bad)); return; }

    // Try it; if the server refuses, show the message.
    try {
      setStage('uploading');
      const doc = await uploadDocument({ file, kind: ID_KIND, replace: Boolean(existing) || stage === 'done' });
      setStage('reading');
      let read = doc;

      try {
        read = await waitForOcr(doc.id, { tries: 40 });
      } catch (e) {
        // Checks. The function stops here with an error if one fails: OCR_TIMEOUT.
        if (e.code !== 'OCR_TIMEOUT') throw e;
        setNotice(t('onboarding.id.slow'));
      }

      const values = fromOcr(read.ocr_fields);
      setCount(Object.keys(values).length);
      onRead(values);
      setStage('done');
    } catch (e) {
      setError(e.message);
      setStage(existingReady ? 'done' : 'idle');
    }
  };


  const busy = stage === 'uploading' || stage === 'reading';



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Card className="p-6 md:p-8">
      <h1 className="text-2xl font-semibold">{t('onboarding.id.heading')}</h1>
      <p className="mt-2 text-sm text-muted">{t('onboarding.id.body')}</p>

      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only"
        aria-label={t('onboarding.id.choose')} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />

      {/* Button "Choose a photo or PDF". Only if `stage !== 'done'`. */}
      {stage !== 'done' && (
        <button type="button" disabled={busy} onClick={() => input.current?.click()}
          className="mt-6 flex w-full flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-line bg-cream/60 px-6 py-10 text-center transition-colors hover:border-leaf hover:bg-sage-soft/40 disabled:cursor-wait">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sage-soft text-leaf">
            <Icon name={busy ? 'scan' : 'file'} className={cx('h-6 w-6', busy && 'animate-pulse')} />
          </span>
          <span className="font-semibold">{busy ? t(stage === 'reading' ? 'onboarding.id.reading' : 'onboarding.id.uploading') : t('onboarding.id.choose')}</span>
          <span className="text-xs text-muted">{t('onboarding.id.hint')}</span>
        </button>
      )}

      {/* Button "Upload a different file" and the text around it. Only if `stage === 'done'`. */}
      {stage === 'done' && (
        <div className="mt-6 rounded-2xl border border-leaf/30 bg-sage-soft/50 p-5">
          <p className="flex items-start gap-2 text-sm font-medium">
            <Icon name={count ? 'fileCheck' : 'alert'} className={cx('mt-0.5 h-4 w-4 shrink-0', count ? 'text-leaf' : 'text-amber-ink')} />
            {count ? t('onboarding.id.read', { count: formatNumber(count) }) : t('onboarding.id.readNone')}
          </p>
          <button type="button" onClick={() => input.current?.click()} className="mt-3 text-sm text-leaf underline-offset-2 hover:underline">
            {t('onboarding.id.replace')}
          </button>
        </div>
      )}

      {/* Message box. Only if `notice`. */}
      {notice && <Banner tone="warn" icon="clock" className="mt-4" title={notice} />}
      {error && <Banner className="mt-4" title={error} />}

      <p className="mt-5 flex items-center gap-2 text-xs text-muted"><Icon name="lock" className="h-3.5 w-3.5" />{t('onboarding.id.private')}</p>

      {/* Buttons: "I'll type my details instead", "Continue". */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onNext} disabled={busy} className="text-sm text-muted hover:text-forest hover:underline disabled:opacity-50">
          {t('onboarding.id.manual')}
        </button>
        <Button onClick={onNext} disabled={stage !== 'done'}>{t('onboarding.next')} <Icon name="chevronRight" className="h-4 w-4" /></Button>
      </div>
    </Card>
  );
}






// ============================================================================
// STEP 2: CHECK THE DETAILS
// ============================================================================
/* ── Step 2 · Check the details ───────────────────────────────────────── */
function StepDetails({ form, set, fromDoc, onBack, onNext }) {
  const { t } = useTranslation();
  const [errors, setErrors] = useState({});


  const next = (e) => {
    e.preventDefault();
    const errs = {};
    if ((form.name || '').trim().length < 2) errs.name = t('onboarding.details.nameRequired');
    if (form.date_of_birth && !(new Date(form.date_of_birth) < new Date())) errs.date_of_birth = t('onboarding.details.dobFuture');
    if (form.id_number && !/^\d{10,17}$/.test(form.id_number.replace(/\s/g, ''))) errs.id_number = t('onboarding.details.idDigits');
    setErrors(errs);
    if (!Object.keys(errs).length) onNext();
  };


  const label = (f, text) => (
    <span className="flex items-center gap-2">
      {text}
      {fromDoc[f] && fromDoc[f] === form[f] && <Pill tone="good" className="!px-2 !py-0 text-[10px]">{t('onboarding.details.fromDoc')}</Pill>}
    </span>
  );


  // What is shown on the screen: card "Check your details".
  return (
    <Card as="form" onSubmit={next} className="p-6 md:p-8" noValidate>
      <h1 className="text-2xl font-semibold">{t('onboarding.details.heading')}</h1>
      <p className="mt-2 text-sm text-muted">{t('onboarding.details.body')}</p>

      {/* The part that shows "National ID (NID)". */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Field className="sm:col-span-2" htmlFor="ob-name" label={label('name', t('profile.field.name'))} error={errors.name}>
          <Input id="ob-name" autoComplete="name" value={form.name || ''} onChange={set('name')} required />
        </Field>
        <Field htmlFor="ob-dob" label={label('date_of_birth', t('profile.field.date_of_birth'))} error={errors.date_of_birth}>
          <Input id="ob-dob" type="date" max={new Date().toISOString().slice(0, 10)} value={form.date_of_birth || ''} onChange={set('date_of_birth')} />
        </Field>
        <Field htmlFor="ob-kind" label={label('id_kind', t('onboarding.details.idKind'))}>
          {/* Dropdown. */}
          <Select id="ob-kind" value={form.id_kind || ''} onChange={set('id_kind')}>
            <option value="">—</option>
            <option value="nid">{t('onboarding.details.nid')}</option>
            <option value="birth_certificate">{t('onboarding.details.birth_certificate')}</option>
          </Select>
        </Field>
        <Field className="sm:col-span-2" htmlFor="ob-idno" label={label('id_number', t('onboarding.details.idNumber'))}
          hint={t('onboarding.details.idNumberHint')} error={errors.id_number}>
          <Input id="ob-idno" inputMode="numeric" value={form.id_number || ''} onChange={set('id_number')} />
        </Field>
        <Field htmlFor="ob-father" label={label('father_name', t('profile.field.father_name'))}>
          <Input id="ob-father" value={form.father_name || ''} onChange={set('father_name')} />
        </Field>
        <Field htmlFor="ob-mother" label={label('mother_name', t('profile.field.mother_name'))}>
          <Input id="ob-mother" value={form.mother_name || ''} onChange={set('mother_name')} />
        </Field>
      </div>

      {/* Buttons: "Back", "Continue". */}
      <div className="mt-8 flex justify-between gap-3">
        <Button variant="outline" onClick={onBack}><Icon name="chevronLeft" className="h-4 w-4" /> {t('onboarding.back')}</Button>
        <Button type="submit">{t('onboarding.next')} <Icon name="chevronRight" className="h-4 w-4" /></Button>
      </div>
    </Card>
  );
}






// ============================================================================
// STEP 3: HOME AND SCHOOL
// ============================================================================
/* ── Step 3 · Where you live and study ────────────────────────────────── */
function StepStudy({ form, set, fromDoc, onBack, onSubmit, busy, failure }) {
  const { t, i18n } = useTranslation();
  const [errors, setErrors] = useState({});


  const submit = (e) => {
    e.preventDefault();
    const errs = {};
    if (!form.district) errs.district = t('onboarding.required');
    if (!form.education_level) errs.education_level = t('onboarding.required');
    setErrors(errs);
    if (!Object.keys(errs).length) onSubmit();
  };


  const tag = (f) => fromDoc[f] && fromDoc[f] === form[f]
    && <Pill tone="good" className="!px-2 !py-0 text-[10px]">{t('onboarding.details.fromDoc')}</Pill>;


  // What is shown on the screen: card "Where you live and study".
  return (
    <Card as="form" onSubmit={submit} className="p-6 md:p-8" noValidate>
      <h1 className="text-2xl font-semibold">{t('onboarding.study.heading')}</h1>
      <p className="mt-2 text-sm text-muted">{t('onboarding.study.body')}</p>
      {failure && <Banner className="mt-4" title={failure} />}

      {/* Fields: "Education level", "Institution". */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Field htmlFor="ob-district" label={<span className="flex items-center gap-2">{t('profile.field.district')}{tag('district')}</span>} error={errors.district}>
          <Select id="ob-district" value={form.district || ''} onChange={set('district')}>
            <option value="">—</option>
            {DISTRICTS.map((d) => <option key={d.name} value={d.name}>{districtLabel(d.name, i18n.language)}</option>)}
          </Select>
        </Field>
        <Field htmlFor="ob-upazila" label={<span className="flex items-center gap-2">{t('profile.field.upazila')}{tag('upazila')}</span>}>
          <Input id="ob-upazila" value={form.upazila || ''} onChange={set('upazila')} />
        </Field>

        {/* Field "Education level". */}
        <Field htmlFor="ob-level" label={t('profile.field.education_level')} error={errors.education_level}>
          <Select id="ob-level" value={form.education_level || ''} onChange={set('education_level')}>
            <option value="">—</option>
            {EDUCATION_LEVELS.map((l) => <option key={l} value={l}>{t(`discovery:level.${l}`)}</option>)}
          </Select>
        </Field>

        {/* Field "Institution". */}
        <Field htmlFor="ob-inst" label={t('profile.field.institution')}>
          <Input id="ob-inst" autoComplete="organization" value={form.institution || ''} onChange={set('institution')} />
        </Field>
      </div>
      <div className="mt-8 flex justify-between gap-3">
        <Button variant="outline" onClick={onBack} disabled={busy}><Icon name="chevronLeft" className="h-4 w-4" /> {t('onboarding.back')}</Button>
        <Button type="submit" loading={busy}>{t('onboarding.finish')}</Button>
      </div>
    </Card>
  );
}






// ============================================================================
// STEP 4: FINISHED
// ============================================================================
/* ── Step 4 · Done ────────────────────────────────────────────────────── */
function StepDone({ name, approval }) {
  const { t } = useTranslation();

  const next = [
    ['chart', 'records', '/student/records'],
    ['folder', 'vault', '/student/vault'],
    ['search', 'find', '/student/scholarships'],
  ];


  // What is shown on the screen: card "You're all set, …".
  return (
    <Card className="p-6 text-center md:p-10">
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-sage-soft text-leaf">
        <Icon name="checkCheck" className="h-8 w-8" />
      </span>
      <h1 className="mt-5 text-2xl font-semibold">{t('onboarding.done.heading', { name: name.split(' ')[0] })}</h1>
      <p className="mt-2 text-sm text-muted">{t('onboarding.done.body')}</p>

      {/* Message box: "You've already applied for a scholarship, so…". Only if `approval`. */}
      {approval && <Banner tone="info" icon="info" className="mt-4 text-left" title={t('onboarding.done.approval')} />}



      {/* CODE SEGMENT 198 - (list) One list item for every item in `next`. */}
      {/* Also copy from this page: next. */}
      <ul className="mx-auto mt-6 max-w-md space-y-2 text-left">
        {next.map(([icon, key, to]) => (
          <li key={key}>
            <Link to={to} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm font-medium transition-colors hover:border-leaf hover:bg-sage-soft/40">
              <Icon name={icon} className="h-4 w-4 text-leaf" />
              <span className="flex-1">{t(`onboarding.done.${key}`)}</span>
              <Icon name="chevronRight" className="h-4 w-4 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
      {/* END OF COPY (list) */}



      <Button className="mt-8" to="/student">{t('onboarding.done.go')}</Button>
    </Card>
  );
}






// ============================================================================
// THE PAGE THAT SHOWS ONE STEP AT A TIME
// CODE SEGMENT 199 - a form with several steps: one `step` value in state, one component per step, onNext and onBack.
// ============================================================================
export default function Onboarding() {
  const { t } = useTranslation();
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  // Remembered while the page is open (changing one redraws it): step, loadError, ready, existing, form, fromDoc,
  // busy, failure, ….
  const [step, setStep] = useState(0);
  const [loadError, setLoadError] = useState(null);
  const [ready, setReady] = useState(false);
  const [existing, setExisting] = useState(null);
  const [form, setForm] = useState({});
  const [fromDoc, setFromDoc] = useState({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [approval, setApproval] = useState(false);


  // Sends GET /api/me/profile, GET /api/documents, GET /api/documents/{id} to the server.
  const load = async () => {
    setLoadError(null);

    try {
      const [{ profile }, { documents }] = await Promise.all([api('/me/profile'), api('/documents')]);
      if (profile.onboarded_at) { navigate('/student', { replace: true }); return; }
      const idDoc = documents.find((d) => d.kind === ID_KIND);
      let ocrValues = {};

      if (idDoc) {
        const { document } = await api(`/documents/${idDoc.id}`);

        // Always record an existing active ID document (including status === 'processing')
        // so re-uploading sends replace: true instead of failing with 409 DOCUMENT_EXISTS (#38).
        setExisting(document);
        if (document.status !== 'processing') {
          ocrValues = fromOcr(document.ocr_fields);
        }
      }

      const onFile = Object.fromEntries([...DETAIL_FIELDS, ...STUDY_FIELDS].map((f) => [f, profile[f] || '']));

      // What is already on file wins over OCR, except the name typed at sign-up.
      setForm({ ...onFile, ...Object.fromEntries(Object.entries(ocrValues).filter(([f]) => f === 'name' || !onFile[f])) });
      setFromDoc(ocrValues);
      setReady(true);
    } catch (e) {
      setLoadError(e);
    }
  };


  // Runs once, when this appears on the screen.
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));


  const onRead = (values) => {
    setFromDoc(values);
    setForm((f) => ({ ...f, ...values }));
  };


  const later = () => {
    localStorage.setItem(skipKey(user.id), '1');
    navigate('/student', { replace: true });
  };


  // Sends POST /api/me/onboarding to the server.
  const submit = async () => {
    setBusy(true);
    setFailure(null);

    try {
      const body = Object.fromEntries([...DETAIL_FIELDS, ...STUDY_FIELDS]
        .map((f) => [f, typeof form[f] === 'string' ? form[f].trim() : form[f]])
        .filter(([, v]) => v));
      if (body.id_number) body.id_number = body.id_number.replace(/\s/g, '');
      const res = await api('/me/onboarding', { method: 'POST', body });
      setApproval(Boolean(res.request));
      localStorage.removeItem(skipKey(user.id));
      await refreshUser();
      setStep(3);
    } catch (e) {
      if (e.code === 'ALREADY_ONBOARDED') { navigate('/student', { replace: true }); return; }
      setFailure(e.details ? Object.values(e.details).flat().join(' · ') : e.message);
    } finally {
      setBusy(false);
    }
  };


  if (loadError) return <div className="mx-auto max-w-xl p-6"><ErrorState error={loadError} onRetry={load} /></div>;

  // Still loading: show grey placeholders.
  if (!ready) return <FullPageSpinner />;

  const steps = ['id', 'details', 'study', 'done'];



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div className="min-h-screen bg-cream">
      {/* Top part: "Set up your profile". */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-3">
          <Link to="/" aria-label="Alokdaar"><Logo /></Link>
          <p className="hidden flex-1 text-sm font-semibold sm:block">{t('onboarding.title')}</p>
          <span className="flex-1 sm:hidden" />
          <LangToggle />
          {step < 3 && (
            <button type="button" onClick={later} className="text-sm text-muted hover:text-forest hover:underline">{t('onboarding.skip')}</button>
          )}
        </div>



        {/* CODE SEGMENT 200 - (list) One list item for every item in `steps`. */}
        {/* Also copy from this page: steps, step. */}
        <ol className="mx-auto flex max-w-3xl gap-2 px-4 pb-3" aria-label={t('onboarding.title')}>
          {steps.map((s, i) => (
            <li key={s} className="flex flex-1 flex-col gap-1.5" aria-current={i === step ? 'step' : undefined}>
              <span className={cx('h-1.5 rounded-full', i < step ? 'bg-leaf' : i === step ? 'bg-forest' : 'bg-line')} />
              <span className={cx('text-[11px] font-medium', i > step && 'text-muted')}>{t(`onboarding.steps.${s}`)}</span>
            </li>
          ))}
        </ol>
        {/* END OF COPY (list) */}
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        {step === 0 && <StepId existing={existing} onRead={onRead} onNext={() => setStep(1)} />}
        {step === 1 && <StepDetails form={form} set={set} fromDoc={fromDoc} onBack={() => setStep(0)} onNext={() => setStep(2)} />}
        {step === 2 && <StepStudy form={form} set={set} fromDoc={fromDoc} busy={busy} failure={failure} onBack={() => setStep(1)} onSubmit={submit} />}
        {step === 3 && <StepDone name={form.name || user.name} approval={approval} />}
      </main>
    </div>
  );
}
