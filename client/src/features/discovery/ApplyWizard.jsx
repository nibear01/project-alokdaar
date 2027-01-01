/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ① Scholarship Discovery & Application
 * FR: FR-DA-04 (4-step wizard + confirm dialog + success screen), FR-M1-03 (records in step 1)
 * FIGMA: R1-4 Step 1 Confirm details · R1-5 Step 2 Attach documents ·
 *        R1-6 Step 3 Personal statement · R1-7 Step 4 Review & submit (+ confirm) ·
 *        R1-8 Application sent
 * API: GET /api/discovery/programs/:id · POST /api/discovery/applications (draft)
 *      GET/PATCH /api/discovery/applications/:id (autosave) · POST …/:id/submit ·
 *      DELETE …/:id (discard draft) · GET /api/me/profile · PUT /api/me/profile ·
 *      POST /api/me/academic · POST /api/me/household
 * PURPOSE: Full-screen guided application. A server-side draft is created on
 *          entry so the statement autosaves; submit re-checks everything on the
 *          server and any refusal (missing docs, short statement…) is shown verbatim.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * programId             the scholarship's id, from the page address
 * step                  which step is open (0 = the first one)
 * state                 everything loaded: state.program, state.app, state.profile, state.error
 * program               the scholarship
 * app                   the student's application (a draft until it is submitted)
 * profile               the student's details
 * form                  step 1: what is typed in the boxes (form.district, ...)
 * locked                step 1: which details are already saved and cannot be changed here
 * missing               step 2: how many documents are missing. Step 4: the list of them
 * text, words           step 3: the statement being typed, and its number of words
 * tooShort, tooLong     step 3: true = under 50 words, or over 500
 * blocked               step 4: true = it cannot be submitted yet
 * confirm               step 4: a true / false value the submit step remembers
 * MIN_WORDS, MAX_WORDS  the word limits, 50 and 500. The server has its own check too
 * submit()              runs when the student submits
 * discardDraft()        runs when the student deletes the draft
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { Button, Card, Field, Input, Logo, Pill, Select, Textarea, cx } from '../../common/components/ui.jsx';
import { Banner, ErrorState, FullPageSpinner, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import HoldButton from '../../common/components/HoldButton.jsx';
import Icon from '../../common/components/Icon.jsx';
import LangToggle from '../../common/components/LangToggle.jsx';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { appCode, displayName, formatDate, formatNumber, formatTaka, formatTime } from '../../common/lib/format.js';
import { DISTRICTS, EDUCATION_LEVELS, districtLabel } from '../../common/lib/districts.js';
import { failReason } from './shared.jsx';
import { formatGrade, gradeName, scaleForLevel } from '../../common/lib/grades.js';
import { formatTerm } from '../../common/lib/terms.js';










// ============================================================================
// SETTINGS AND HELPERS
// ============================================================================
const MIN_WORDS = 50;
const MAX_WORDS = 500;










const countWords = (s) => (s || '').trim().split(/\s+/).filter(Boolean).length;










// React runs effects twice in development. Sharing one promise stops two drafts from being made.
const draftInit = new Map(); // programId → in-flight wizard init promise
const PROFILE_KEYS = ['district', 'upazila', 'education_level', 'institution'];










const numVal = (v) => (v === '' || v === null || v === undefined ? null : Number(v));










const numChanged = (next, prev) => numVal(next) !== numVal(prev);










// ============================================================================
// STEP 1: CONFIRM THE DETAILS
// ============================================================================
/* ── Step 1 · Confirm details ─────────────────────────────────────────── */
function StepDetails({ profile, onSaved }) {
  const { t, i18n } = useTranslation();
  const a = profile.academic || {};
  const h = profile.household || {};
  const locked = Object.fromEntries(PROFILE_KEYS.map((k) => [k, Boolean(String(profile[k] ?? '').trim())]));
  const hasLocked = Object.values(locked).some(Boolean);



  // A result sent for renewal is locked server-side, so it is shown read-only here.
  const academicLocked = Boolean(a.locked);



  // Remembered while the page is open (changing one redraws it): initial, form, errors, busy, failure.
  const [initial] = useState(() => ({
    institution: profile.institution || a.institution || '',
    education_level: profile.education_level || '',
    district: profile.district || '',
    upazila: profile.upazila || '',
    term: a.term || '',
    cgpa: a.cgpa ?? '',
    attendance_pct: a.attendance_pct ?? '',
    family_size: h.family_size ?? '',
    earners: h.earners ?? '',
    monthly_income: h.monthly_income ?? '',
  }));
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));



  // Sends PUT /api/me/profile, POST /api/me/academic, POST /api/me/household to the server.
  const save = async () => {
    const errs = {};
    if (!form.district) errs.district = t('discovery:wizard.required');
    if (!form.education_level) errs.education_level = t('discovery:wizard.required');



    // SSC/HSC → GPA out of 5, others → CGPA out of 4 (the server enforces the same cap).
    const maxGrade = scaleForLevel(form.education_level);
    if (form.cgpa === '' || Number(form.cgpa) < 0 || Number(form.cgpa) > maxGrade) {
      errs.cgpa = t('discovery:wizard.gradeRange', { name: gradeName(maxGrade), max: maxGrade });
    }
    if (!form.term) errs.term = t('discovery:wizard.required');
    if (form.monthly_income === '' || Number(form.monthly_income) < 0) errs.monthly_income = t('discovery:wizard.required');
    if (!form.family_size || Number(form.family_size) < 1) errs.family_size = t('discovery:wizard.required');
    setErrors(errs);
    if (Object.keys(errs).length) return;



    setBusy(true);
    setFailure(null);



    // Try it; if the server refuses, show the message.
    try {
      // Only send newly filled profile fields; already-populated fields are locked and require an admin change request.
      const profilePatch = {};



      for (const k of PROFILE_KEYS) {
        if (locked[k]) continue;
        const nextVal = String(form[k] ?? '').trim();
        const prevVal = String(profile[k] ?? '').trim();
        if (nextVal !== prevVal && nextVal !== '') {
          profilePatch[k] = nextVal;
        }
      }



      if (Object.keys(profilePatch).length > 0) {
        await api('/me/profile', { method: 'PUT', body: profilePatch });
      }
      const instVal = String(form.institution ?? '').trim() || null;



      // Compare with what the form started with: the institution is prefilled from the profile,
      // which may be spelled differently from the term result, and that alone is not an edit.
      // Save the result only if the student changed something.
      const academicChanged = !academicLocked && (
        numChanged(form.cgpa, initial.cgpa) ||
        numChanged(form.attendance_pct, initial.attendance_pct) ||
        form.term !== initial.term ||
        instVal !== (String(initial.institution).trim() || null));



      if (academicChanged) {
        await api('/me/academic', { method: 'POST', body: {
          term: form.term, cgpa: Number(form.cgpa),
          attendance_pct: form.attendance_pct === '' ? null : Number(form.attendance_pct),
          institution: instVal,
        } });
      }



      // The same for the household details.
      const householdChanged =
        numChanged(form.monthly_income, h.monthly_income) ||
        numChanged(form.family_size, h.family_size) ||
        numChanged(form.earners, h.earners);



      if (householdChanged) {
        await api('/me/household', { method: 'POST', body: {
          family_size: Number(form.family_size), earners: Number(form.earners || 0),
          monthly_income: Number(form.monthly_income), source: 'Application wizard',
        } });
      }



      await onSaved();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      <h1 className="text-3xl font-semibold md:text-4xl">{t('discovery:wizard.s1.title')}</h1>
      <p className="mt-2 text-sm text-muted">{t('discovery:wizard.s1.sub')}</p>



      {/* Message box. */}
      {failure && (
        <Banner
          className="mt-4"
          title={failure.message}
          action={failure.code === 'NEEDS_APPROVAL' ? (
            <Button size="sm" variant="outline" to="/student/profile">{t('discovery:wizard.s1.requestChange')}</Button>
          ) : undefined}
        />
      )}



      {/* Message box: "Profile fields already on file are locked so…". Only if `hasLocked`. */}
      {hasLocked && (
        <Banner
          tone="info"
          className="mt-4"
          action={<Button size="sm" variant="outline" to="/student/profile">{t('discovery:wizard.s1.requestChange')}</Button>}
        >
          {t('discovery:wizard.s1.lockedNote')}
        </Banner>
      )}



      {/* Card "Academic record". */}
      <Card className="mt-6 p-6">
        <h2 className="text-lg font-semibold">{t('discovery:wizard.s1.academic')}</h2>



        {/* Message box: "Your latest result (…) was sent for renewal, so…". Only if `academicLocked`. */}
        {academicLocked && (
          <Banner tone="info" icon="lock" className="mt-3"
            action={<Button size="sm" variant="outline" to="/student/records">{t('discovery:wizard.s1.openRecords')}</Button>}>
            {t('discovery:wizard.s1.academicLocked', { term: formatTerm(a.term) })}
          </Banner>
        )}



        {/* Fields: "Institution", "Education level", "… (out of …)", "Term", "Attendance %". */}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label={t('discovery:records.institution')} htmlFor="w-inst">
            <Input id="w-inst" value={form.institution} onChange={set('institution')} disabled={locked.institution} />
          </Field>



          {/* Field "Education level". */}
          <Field label={t('discovery:records.level')} htmlFor="w-level" error={errors.education_level}>
            <Select id="w-level" value={form.education_level} onChange={set('education_level')} disabled={locked.education_level}>
              <option value="">—</option>
              {EDUCATION_LEVELS.map((l) => <option key={l} value={l}>{t(`discovery:level.${l}`)}</option>)}
            </Select>
          </Field>



          {/* Field "… (out of …)". */}
          <Field label={t('discovery:records.gradeLabel', { name: gradeName(scaleForLevel(form.education_level)), scale: scaleForLevel(form.education_level) })}
            htmlFor="w-cgpa" error={errors.cgpa} hint={t('discovery:wizard.gradeHint')}>
            <Input id="w-cgpa" type="number" step="0.01" min="0" max={scaleForLevel(form.education_level)} value={form.cgpa} onChange={set('cgpa')} disabled={academicLocked} />
          </Field>
          <Field label={t('discovery:records.term')} htmlFor="w-term" error={errors.term}><Input id="w-term" value={form.term} onChange={set('term')} placeholder="2026-spring" disabled={academicLocked} /></Field>



          {/* Field "Attendance %". */}
          <Field label={t('discovery:records.attendance')} htmlFor="w-att"><Input id="w-att" type="number" min="0" max="100" value={form.attendance_pct} onChange={set('attendance_pct')} disabled={academicLocked} /></Field>
        </div>
      </Card>



      {/* Card "Household". */}
      <Card className="mt-5 p-6">
        <h2 className="text-lg font-semibold">{t('discovery:wizard.s1.household')}</h2>



        {/* Fields: "Monthly household income (৳)", "Family members", "Earning members", "District", "Upazila". */}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label={t('discovery:records.income')} htmlFor="w-inc" error={errors.monthly_income}>
            <Input id="w-inc" type="number" min="0" value={form.monthly_income} onChange={set('monthly_income')} />
          </Field>
          <Field label={t('discovery:records.familySize')} htmlFor="w-fam" error={errors.family_size}>
            <Input id="w-fam" type="number" min="1" value={form.family_size} onChange={set('family_size')} />
          </Field>



          {/* Field "Earning members". */}
          <Field label={t('discovery:records.earners')} htmlFor="w-earn"><Input id="w-earn" type="number" min="0" value={form.earners} onChange={set('earners')} /></Field>
          <Field label={t('discovery:records.district')} htmlFor="w-dist" error={errors.district}>
            <Select id="w-dist" value={form.district} onChange={set('district')} disabled={locked.district}>
              <option value="">—</option>
              {DISTRICTS.map((d) => <option key={d.name} value={d.name}>{districtLabel(d.name, i18n.language)}</option>)}
            </Select>
          </Field>



          {/* Field "Upazila". */}
          <Field label={t('discovery:records.upazila')} htmlFor="w-upa">
            <Input id="w-upa" value={form.upazila} onChange={set('upazila')} disabled={locked.upazila} />
          </Field>
        </div>
      </Card>



      <div className="mt-6 flex justify-end">
        <Button onClick={save} loading={busy}>{t('discovery:wizard.saveContinue')} <Icon name="chevronRight" className="h-3.5 w-3.5" /></Button>
      </div>
    </>
  );
}










// ============================================================================
// STEP 2: DOCUMENTS
// CODE SEGMENT 17 - a checklist with "done" and "missing" rows.
// ============================================================================
/* ── Step 2 · Attach documents (pulled from the vault — RULES §2) ─────── */
function StepDocuments({ eligibility, onRefresh, onBack, onNext }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const docs = eligibility.required_docs;
  const missing = eligibility.missing_docs.length;



  // What is shown on the screen.
  return (
    <>
      <h1 className="text-3xl font-semibold md:text-4xl">{t('discovery:wizard.s2.title')}</h1>
      <p className="mt-2 text-sm text-muted">{t('discovery:wizard.s2.sub')}</p>



      {/* Message box: "Upload them in your Document Vault, then come…". Only if `missing > 0`. */}
      {missing > 0 && (
        <Banner tone="warn" className="mt-5" title={t('discovery:wizard.s2.missingTitle', { count: missing, n: formatNumber(missing) })}
          action={<Button size="sm" variant="outline" to="/student/vault">{t('discovery:detail.openVault')}</Button>}>
          {t('discovery:wizard.s2.missingBody')}
        </Banner>
      )}



      {/* One block for every item in `docs`. */}
      <Card className="mt-5 divide-y divide-line">
        {docs.length === 0 && <p className="p-5 text-sm text-muted">{t('discovery:wizard.s2.none')}</p>}



        {docs.map((d) => (
          <div key={d.kind} className="flex items-center gap-4 p-5">
            <span className={cx('flex h-9 w-9 items-center justify-center rounded-full', d.in_vault ? 'bg-sage-soft text-leaf' : 'bg-amber-soft text-amber-ink')}>
              <Icon name={d.in_vault ? 'check' : 'file'} />
            </span>



            {/* The part that shows "Will be attached from your vault" / "Not in your vault yet". */}
            <div className="flex-1">
              <p className="font-medium">{t(`discovery:doc.${d.kind}`, { defaultValue: d.kind })}</p>
              <p className="text-xs text-muted">{d.in_vault ? t('discovery:wizard.s2.attached') : t('discovery:wizard.s2.notInVault')}</p>
            </div>
            {d.in_vault ? <Pill tone="good" icon="check">{t('discovery:detail.inVault')}</Pill> : <Button size="sm" variant="outline" to="/student/vault">{t('discovery:wizard.s2.upload')}</Button>}
          </div>
        ))}
      </Card>



      {/* Buttons: "Back", "Re-check vault", "Next". */}
      <div className="mt-6 flex flex-wrap justify-between gap-2">
        <Button variant="outline" onClick={onBack}><Icon name="chevronLeft" className="h-3.5 w-3.5" /> {t('actions.back')}</Button>



        {/* Buttons: "Re-check vault", "Next". */}
        <div className="flex gap-2">
          <Button variant="outline" loading={busy} onClick={async () => { setBusy(true); await onRefresh(); setBusy(false); }}>
            <Icon name="refresh" className="h-3.5 w-3.5" /> {t('discovery:wizard.s2.recheck')}
          </Button>
          <Button onClick={onNext}>{t('actions.next')} <Icon name="chevronRight" className="h-3.5 w-3.5" /></Button>
        </div>
      </div>
    </>
  );
}










// ============================================================================
// STEP 3: STATEMENT WITH AUTOSAVE
// ============================================================================
/* ── Step 3 · Personal statement (counter + durable autosave + tips) ──── */
const draftStorageKey = (userId, appId) => `alokdaar:stmt:${userId || 'anon'}:${appId}`;










// CODE SEGMENT 18 - autosave: wait a moment after the last key, then save. A copy also stays in this browser.
function StepStatement({ userId, app, onSaved, onStatusChange, onBack, onNext, flushRef }) {
  const { t } = useTranslation();
  const storageKey = draftStorageKey(userId, app.id);



  // Remembered while the page is open (changing one redraws it): text, state.
  const [text, setText] = useState(() => {
    try {
      const local = localStorage.getItem(storageKey);
      if (local != null && local !== (app.statement || '') && local.length > 0) return local;
    } catch { /* ignore */ }



    return app.statement || '';
  });
  const [state, setState] = useState({ saving: false, savedAt: null, error: null, dirty: text !== (app.statement || '') });
  const textRef = useRef(text);
  const savedServerRef = useRef(app.statement || '');
  const timer = useRef(null);
  const words = countWords(text);
  const tooShort = words < MIN_WORDS;
  const tooLong = words > MAX_WORDS;



  // Runs when the page opens and when text changes.
  useEffect(() => { textRef.current = text; }, [text]);



  // Runs when the page opens and when state, onStatusChange changes.
  useEffect(() => {
    // Tells the page above what to show: saving, not saved, saved, or error.
    if (!onStatusChange) return;



    if (state.saving) onStatusChange({ kind: 'saving' });
    else if (state.error) onStatusChange({ kind: 'error' });
    else if (state.dirty) onStatusChange({ kind: 'unsaved' });
    else if (state.savedAt) onStatusChange({ kind: 'saved', at: state.savedAt });
    else onStatusChange({ kind: 'idle' });
  }, [state, onStatusChange]);



  // Saves the statement on the server. The browser keeps a copy until that has worked.
  const persist = useCallback(async (value) => {
    if (value === savedServerRef.current) {
      try { localStorage.removeItem(storageKey); } catch { /* ignore */ }
      setState((s) => ({ ...s, saving: false, dirty: false, error: null }));
      return true;
    }



    setState((s) => ({ ...s, saving: true, error: null }));



    try {
      const saved = await api(`/discovery/applications/${app.id}`, { method: 'PATCH', body: { statement: value } });
      savedServerRef.current = value;
      try { localStorage.removeItem(storageKey); } catch { /* ignore */ }
      const at = saved.autosaved_at || new Date().toISOString();
      setState({ saving: false, savedAt: at, error: null, dirty: textRef.current !== value });
      onSaved(value);
      return true;
    } catch (err) {
      setState((s) => ({ ...s, saving: false, error: err, dirty: true }));
      return false;
    }
  }, [app.id, onSaved, storageKey]);



  // Saves now instead of waiting. Called before leaving the step.
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (textRef.current !== savedServerRef.current) {
      return persist(textRef.current);
    }
    return true;
  }, [persist]);



  // Runs when the page opens and when flush, flushRef changes. The returned function cleans up.
  useEffect(() => {
    if (flushRef) flushRef.current = flush;
    return () => { if (flushRef) flushRef.current = null; };
  }, [flush, flushRef]);



  // Warn before closing/reloading tab with unsaved statement edits (UX-04).
  useEffect(() => {
    if (!state.dirty) return undefined;



    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };



    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [state.dirty]);



  // Flush on unmount as best-effort so navigating away never drops typed text.
  useEffect(() => () => {
    clearTimeout(timer.current);



    if (textRef.current !== savedServerRef.current) {
      api(`/discovery/applications/${app.id}`, { method: 'PATCH', body: { statement: textRef.current } })
        .then(() => { try { localStorage.removeItem(storageKey); } catch { /* ignore */ } })
        .catch(() => { /* local backup remains in localStorage */ });
    }
  }, [app.id, storageKey]);



  // Text restored from this device goes to the server too, without waiting for an edit.
  useEffect(() => {
    if (textRef.current === savedServerRef.current) return undefined;
    const restore = setTimeout(() => persist(textRef.current), 1200);
    return () => clearTimeout(restore);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);



  const onChange = (e) => {
    const value = e.target.value;



    // Keep the text in the browser at once, and send it to the server 1.2 seconds after the last key.
    setText(value);
    textRef.current = value;
    try { localStorage.setItem(storageKey, value); } catch { /* ignore */ }
    setState((s) => ({ ...s, dirty: value !== savedServerRef.current, error: null }));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => persist(value), 1200);
  };



  // Previous and next step: save first. "Next" stays here if saving failed.
  const back = async () => {
    await flush();
    onBack();
  };



  const next = async () => {
    const ok = await flush();
    if (!ok) return;
    onNext();
  };



  // The small text that says whether the statement is saved.
  const statusText = state.saving
    ? t('discovery:wizard.s3.saving')
    : state.error
      ? t('discovery:wizard.s3.saveFailed')
      : state.dirty
        ? t('discovery:wizard.s3.unsaved')
        : state.savedAt
          ? t('discovery:wizard.s3.saved', { time: formatTime(state.savedAt) })
          : '';



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
      {/* Block "Your personal statement". */}
      <div>
        <h1 className="text-3xl font-semibold md:text-4xl">{t('discovery:wizard.s3.title')}</h1>
        <p className="mt-2 text-sm text-muted">{t('discovery:wizard.s3.sub')}</p>



        {/* Card that shows "Your personal statement". */}
        <Card className="mt-5 p-5">
          <label htmlFor="statement" className="sr-only">{t('discovery:wizard.s3.title')}</label>
          <Textarea id="statement" value={text} onChange={onChange} className="min-h-[280px] border-0 p-0 focus:ring-0" placeholder={t('discovery:wizard.s3.placeholder')} aria-describedby="statement-meta" />



          <div id="statement-meta" className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs">
            <span className={cx(tooShort || tooLong ? 'text-danger' : 'text-leaf')}>
              {t('discovery:wizard.s3.words', { n: formatNumber(words), min: formatNumber(MIN_WORDS), max: formatNumber(MAX_WORDS) })}
            </span>
            <span className={cx(state.error ? 'font-medium text-danger' : state.dirty ? 'font-medium text-amber-ink' : 'text-muted')} aria-live="polite">
              {statusText}
            </span>
          </div>
        </Card>



        {/* Message box: "Add at least … more words before you continue.". Only if `tooShort && words > 0`. */}
        {tooShort && words > 0 && <Banner tone="warn" className="mt-3">{t('discovery:wizard.s3.tooShort', { n: formatNumber(MIN_WORDS - words) })}</Banner>}
        {tooLong && <Banner className="mt-3">{t('discovery:wizard.s3.tooLong', { max: formatNumber(MAX_WORDS) })}</Banner>}
        <div className="mt-6 flex justify-between">
          <Button variant="outline" onClick={back}><Icon name="chevronLeft" className="h-3.5 w-3.5" /> {t('actions.back')}</Button>
          <Button onClick={next} loading={state.saving} disabled={tooShort || tooLong}>{t('actions.next')} <Icon name="chevronRight" className="h-3.5 w-3.5" /></Button>
        </div>
      </div>



      {/* Card that shows "Tips for a strong statement". */}
      <Card className="h-fit bg-sage-soft/60 p-5">
        <p className="font-semibold">{t('discovery:wizard.s3.tipsTitle')}</p>
        <ul className="mt-3 list-disc space-y-2 pl-4 text-sm text-forest/80">
          {[1, 2, 3, 4].map((n) => <li key={n}>{t(`discovery:wizard.s3.tip${n}`)}</li>)}
        </ul>
      </Card>
    </div>
  );
}










// ============================================================================
// STEP 4: CHECK AND SUBMIT
// ============================================================================
/* ── Step 4 · Review & submit ─────────────────────────────────────────── */
function StepReview({ program, profile, app, eligibility, onBack, onEdit, onSubmitted }) {
  const { t, i18n } = useTranslation();



  // Remembered while the page is open (changing one redraws it): confirm, busy, failure.
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const words = countWords(app.statement);
  const missing = eligibility.missing_docs;
  const blocked = missing.length > 0 || words < MIN_WORDS || words > MAX_WORDS || !eligibility.eligible;



  // Sends POST /api/discovery/applications/{id}/submit to the server.
  const submit = async () => {
    setBusy(true);
    setFailure(null);



    try {
      const result = await api(`/discovery/applications/${app.id}/submit`, { method: 'POST' });
      setConfirm(false);
      onSubmitted(result);
    } catch (err) {
      setConfirm(false);
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };



  const Section = ({ title, step, children }) => (
    <Card className="p-5">
      {/* The part that shows "Edit". */}
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        <button type="button" onClick={() => onEdit(step)} className="text-xs font-medium text-leaf hover:underline">{t('discovery:wizard.s4.edit')}</button>
      </div>
      <div className="mt-3 text-sm">{children}</div>
    </Card>
  );



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      <h1 className="text-3xl font-semibold md:text-4xl">{t('discovery:wizard.s4.title')}</h1>
      <p className="mt-2 text-sm text-muted">{t('discovery:wizard.s4.sub')}</p>



      {/* Message box: "Required documents are missing from your vault.…". */}
      {failure && (
        <Banner className="mt-5" title={failure.message}>
          {failure.code === 'DOCUMENTS_MISSING' && t('discovery:wizard.s4.docsHint')}
          {failure.code === 'NOT_ELIGIBLE' && (failure.details?.checks || []).map((c) => failReason(c, t, i18n.language)).join(' · ')}
        </Banner>
      )}



      <div className="mt-5 space-y-4">
        {/* Block "Details". */}
        <Section title={t('discovery:wizard.s4.details')} step={0}>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {/* The same block repeated for each item of this list. */}
            {[
              [t('discovery:records.institution'), profile.institution || '—'],
              [t('discovery:records.level'), profile.education_level ? t(`discovery:level.${profile.education_level}`) : '—'],
              [t('discovery:records.gradeCol'), formatGrade(profile.academic?.cgpa, profile.academic?.grade_scale)],
              [t('discovery:records.income'), profile.household ? formatTaka(profile.household.monthly_income) : '—'],
              [t('discovery:records.district'), profile.district ? districtLabel(profile.district, i18n.language) : '—'],
              [t('discovery:records.familySize'), profile.household?.family_size ?? '—'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 border-b border-line/60 py-1"><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>
            ))}
          </dl>
        </Section>



        {/* Block "Documents". */}
        <Section title={t('discovery:wizard.s4.documents')} step={1}>
          <div className="flex flex-wrap gap-2">
            {eligibility.required_docs.map((d) => (
              <Pill key={d.kind} tone={d.in_vault ? 'good' : 'bad'} icon={d.in_vault ? 'check' : 'x'}>{t(`discovery:doc.${d.kind}`, { defaultValue: d.kind })}</Pill>
            ))}
            {eligibility.required_docs.length === 0 && <span className="text-muted">{t('discovery:wizard.s2.none')}</span>}
          </div>
        </Section>



        {/* Block "Personal statement". */}
        <Section title={t('discovery:wizard.s4.statement')} step={2}>
          <p className="line-clamp-4 whitespace-pre-line text-forest/80">{app.statement || '—'}</p>
          <p className="mt-2 text-xs text-muted">{t('discovery:wizard.s3.words', { n: formatNumber(words), min: formatNumber(MIN_WORDS), max: formatNumber(MAX_WORDS) })}</p>
        </Section>
      </div>



      {/* Message box: "You no longer meet the criteria for this…" / "Required documents are missing from your
          vault.…" / "Please keep it under … words." / "Add at least … more words before you continue.". Only if
          `blocked && !failure`. */}
      {blocked && !failure && (
        <Banner tone="warn" className="mt-4">
          {/* Checked from top to bottom: `!eligibility.eligible` → `missing.length` → `words > MAX_WORDS` →
              otherwise the last one. */}
          {!eligibility.eligible
            ? t('discovery:wizard.s4.notEligible')
            : missing.length
              ? t('discovery:wizard.s4.docsHint')
              : words > MAX_WORDS
                ? t('discovery:wizard.s3.tooLong', { max: formatNumber(MAX_WORDS) })
                : t('discovery:wizard.s3.tooShort', { n: formatNumber(MIN_WORDS - words) })}
        </Banner>
      )}



      {/* Buttons: "Back", "Submit application". */}
      <div className="mt-6 flex justify-between">
        <Button variant="outline" onClick={onBack}><Icon name="chevronLeft" className="h-3.5 w-3.5" /> {t('actions.back')}</Button>
        <Button variant="amber" disabled={blocked} onClick={() => setConfirm(true)}>{t('discovery:wizard.s4.submit')}</Button>
      </div>



      {/* CODE SEGMENT 19 - (pop-up) Pop-up window: "Submit this application?". Open when `confirm` is true. Buttons: "Keep
          editing", "Yes, submit". */}
      {/* Also copy from this page: confirm, setConfirm, busy, submit, program. */}
      <Dialog open={confirm} onClose={() => setConfirm(false)} title={t('discovery:wizard.s4.confirmTitle')} icon="info"
        footer={(
          <>
            <Button variant="outline" onClick={() => setConfirm(false)}>{t('discovery:wizard.s4.keepEditing')}</Button>
            <Button variant="primary" loading={busy} onClick={submit}>{t('discovery:wizard.s4.yesSubmit')}</Button>
          </>
        )}>
        <p className="text-muted">{t('discovery:wizard.s4.confirmBody', { program: program.title, date: formatDate(program.deadline) })}</p>
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </>
  );
}










// ============================================================================
// SUCCESS PAGE
// ============================================================================
/* ── Success (R1-8) ───────────────────────────────────────────────────── */
function Success({ program, app }) {
  const { t } = useTranslation();
  const toast = useToast();
  const code = appCode(app.id, app.submitted_at);



  const copy = async () => {
    try { await navigator.clipboard.writeText(code); toast(t('actions.copied')); } catch { /* clipboard blocked — the id is visible on screen */ }
  };



  // What is shown on the screen: buttons: "Copy", "Track application", "Find more scholarships".
  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-sage px-4 py-10">
      {/* Card "Application sent". */}
      <Card className="w-full max-w-lg p-8 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-sage-soft text-leaf"><Icon name="check" className="h-7 w-7" strokeWidth={3} /></div>
        <h1 className="mt-5 text-4xl font-bold">{t('discovery:wizard.success.title')}<span className="text-amber">.</span></h1>
        <p className="mt-3 text-muted">{t('discovery:wizard.success.body', { provider: displayName(program.provider_name), program: program.title })}</p>



        {/* Button "Copy" and the text around it. */}
        <div className="mx-auto mt-5 flex w-fit items-center gap-4 rounded-xl border border-line bg-cream px-4 py-2 text-left">
          <div>
            <p className="label-caps">{t('discovery:wizard.success.appId')}</p>
            <p className="font-mono text-sm">{code}</p>
          </div>
          <Button size="sm" variant="outline" onClick={copy}>{t('actions.copy')}</Button>
        </div>



        {/* Buttons: "Track application", "Find more scholarships". */}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button to={`/student/applications/${app.id}`}>{t('discovery:wizard.success.track')}</Button>
          <Button variant="outline" to="/student/scholarships">{t('discovery:wizard.success.more')}</Button>
        </div>
        <p className="mt-5 text-xs text-muted">{t('discovery:wizard.success.note')}</p>
      </Card>
    </div>
  );
}










// ============================================================================
// THE FRAME AROUND THE STEPS
// CODE SEGMENT 20 - a new step: write a StepX component, add it to `steps`, and show it for its number below.
// ============================================================================
/* ── Wizard frame ─────────────────────────────────────────────────────── */
export default function ApplyWizard() {
  const { programId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, i18n } = useTranslation();



  // Remembered while the page is open (changing one redraws it): step, state, discard, saveStatus.
  const [step, setStep] = useState(0);
  const [state, setState] = useState({ loading: true, error: null, program: null, app: null, profile: null, submitted: null });
  const [discard, setDiscard] = useState(false);
  const [saveStatus, setSaveStatus] = useState({ kind: 'idle' });
  const flushRef = useRef(null);



  const loadProgram = useCallback(async () => {
    const [{ program }, { profile }] = await Promise.all([
      api(`/discovery/programs/${programId}`),
      api('/me/profile'),
    ]);



    return { program, profile };
  }, [programId]);



  // Runs when the page opens and when programId, loadProgram, navigate changes: GET
  // /api/discovery/applications/{application_id}. The returned function cleans up.
  useEffect(() => {
    let alive = true;



    // One shared promise per programme so StrictMode's double effect (dev) or a
    // fast re-mount never creates two drafts.
    // Opens the student's draft, or makes a new one. The map prevents two drafts when this runs twice.
    if (!draftInit.has(programId)) {
      draftInit.set(programId, (async () => {
        const { program, profile } = await loadProgram();



        if (program.application_id) {
          if (program.application_status !== 'draft') return { redirect: program.application_id };
          const { application } = await api(`/discovery/applications/${program.application_id}`);
          return { program, profile, app: application };
        }



        const created = await api('/discovery/applications', { method: 'POST', body: { program_id: Number(programId) } });
        return { program, profile, app: created.application ?? created };
      })().finally(() => setTimeout(() => draftInit.delete(programId), 1000)));
    }



    draftInit.get(programId)
      .then((r) => {
        if (!alive) return;
        if (r.redirect) navigate(`/student/applications/${r.redirect}`, { replace: true });
        else setState({ loading: false, error: null, submitted: null, ...r });
      })
      .catch((err) => alive && setState((s) => ({ ...s, loading: false, error: err })));



    return () => { alive = false; };
  }, [programId, loadProgram, navigate]);



  const refresh = useCallback(async () => {
    const { program, profile } = await loadProgram();
    setState((s) => ({ ...s, program, profile }));
  }, [loadProgram]);



  const onStatementSaved = useCallback((statement) => {
    setState((s) => ({ ...s, app: { ...s.app, statement } }));
  }, []);



  // Leave the wizard, but save the statement first.
  const exitWizard = async () => {
    if (flushRef.current) await flushRef.current();
    navigate(`/student/scholarships/${programId}`);
  };



  // Sends DELETE /api/discovery/applications/{id} to the server.
  const discardDraft = async () => {
    try { localStorage.removeItem(draftStorageKey(user?.id, state.app.id)); } catch { /* ignore */ }
    await api(`/discovery/applications/${state.app.id}`, { method: 'DELETE' }).catch(() => {});
    navigate(`/student/scholarships/${programId}`);
  };



  // Still loading: show grey placeholders.
  if (state.loading) return <FullPageSpinner />;



  if (state.error) {



    // What is shown on the screen: button "Back".
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        {/* Loading failed: show the error and a "try again" button. */}
        <ErrorState error={state.error}>
          <Button variant="outline" to={`/student/scholarships/${programId}`}>{t('actions.back')}</Button>
        </ErrorState>
      </div>
    );
  }



  if (state.submitted) return <Success program={state.program} app={state.submitted} />;



  const { program, profile, app } = state;



  const steps = [
    [t('discovery:wizard.step1'), t('discovery:wizard.step1Sub')],
    [t('discovery:wizard.step2'), t('discovery:wizard.step2Sub')],
    [t('discovery:wizard.step3'), t('discovery:wizard.step3Sub')],
    [t('discovery:wizard.step4'), t('discovery:wizard.step4Sub')],
  ];



  // The save message at the top of the page.
  const headerStatus = saveStatus.kind === 'saving'
    ? t('discovery:wizard.s3.saving')
    : saveStatus.kind === 'error'
      ? t('discovery:wizard.s3.saveFailed')
      : saveStatus.kind === 'unsaved'
        ? t('discovery:wizard.s3.unsaved')
        : saveStatus.kind === 'saved'
          ? t('discovery:wizard.s3.saved', { time: formatTime(saveStatus.at) })
          : step === 0
            ? t('discovery:wizard.savesOnContinue')
            : '';



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div className="min-h-screen bg-cream">
      {/* Top part: "Exit". */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:flex-nowrap sm:gap-4">
          <Button variant="outline" size="sm" onClick={exitWizard}><Icon name="chevronLeft" className="h-3.5 w-3.5" /> {t('discovery:wizard.exit')}</Button>



          {/* Phones: the title gets its own line under the buttons. */}
          <div className="order-last min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-0">
            <p className="truncate text-sm font-semibold">{program.title}</p>
            <p className="truncate text-xs text-muted">
              {displayName(program.provider_name)}{headerStatus ? ` · ${headerStatus}` : ''}
            </p>
          </div>
          <button type="button" onClick={() => setDiscard(true)} className="ml-auto min-h-[32px] shrink-0 whitespace-nowrap text-xs text-danger hover:underline sm:ml-0">{t('discovery:wizard.discard')}</button>
          <LangToggle />



          {/* Shown: only on bigger screens. */}
          <Link to="/" className="hidden md:block" aria-label="Alokdaar"><Logo /></Link>
        </div>



        {/* CODE SEGMENT 21 - (list) One list item for every item in `steps`. */}
        {/* Also copy from this page: steps, step. */}
        <ol className="mx-auto flex max-w-5xl gap-2 overflow-x-auto px-4 pb-3" aria-label={t('discovery:wizard.progress')}>
          {steps.map(([label, sub], i) => (
            <li key={label} className={cx('flex items-center gap-2 sm:min-w-[150px] sm:flex-1', i === step && 'min-w-0 flex-1')} aria-current={i === step ? 'step' : undefined}>
              <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                i < step ? 'bg-leaf text-white' : i === step ? 'step-current bg-forest text-white' : 'bg-line text-muted')}>
                {/* Two versions: the first if `i < step`, otherwise the second. */}
                {i < step ? <Icon name="check" className="h-3 w-3" strokeWidth={3} /> : formatNumber(i + 1)}
              </span>



              {/* Phones: only the current step shows its name, so all four fit. */}
              <span className={cx('leading-tight', i !== step && 'sr-only sm:not-sr-only')}>
                <span className={cx('block text-xs font-medium', i > step && 'text-muted')}>{label}</span>
                <span className="block text-[10px] text-muted">{sub}</span>
              </span>
            </li>
          ))}
        </ol>
        {/* END OF COPY (list) */}
      </header>



      <main className="mx-auto max-w-3xl px-4 py-8">
        {/* Message box: "You don't meet every criterion right now". */}
        {!program.eligibility.eligible && step > 0 && (
          <Banner className="mb-5" title={t('discovery:wizard.noLongerEligible')}>
            {program.eligibility.checks.filter((c) => !c.pass).map((c) => failReason(c, t, i18n.language)).join(' · ')}
          </Banner>
        )}
        {step === 0 && <StepDetails profile={profile} onSaved={async () => { await refresh(); setStep(1); }} />}
        {step === 1 && <StepDocuments eligibility={program.eligibility} onRefresh={refresh} onBack={() => setStep(0)} onNext={() => setStep(2)} />}



        {/* Step Statement (its own component). Only if `step === 2`. */}
        {step === 2 && (
          <StepStatement
            userId={user?.id}
            app={app}
            flushRef={flushRef}
            onSaved={onStatementSaved}
            onStatusChange={setSaveStatus}
            onBack={() => setStep(1)}
            onNext={() => setStep(3)}
          />
        )}



        {/* Step Review (its own component). Only if `step === 3`. */}
        {step === 3 && (
          <StepReview program={program} profile={profile} app={app} eligibility={program.eligibility}
            onBack={() => setStep(2)} onEdit={setStep}
            onSubmitted={(res) => setState((s) => ({ ...s, submitted: { ...s.app, ...(res.application ?? res) } }))} />
        )}
      </main>



      {/* CODE SEGMENT 22 - (pop-up) Pop-up window: "Discard this draft?". Open when `discard` is true. Buttons: "Cancel". */}
      {/* Also copy from this page: discard, setDiscard, discardDraft. */}
      <Dialog open={discard} onClose={() => setDiscard(false)} title={t('discovery:wizard.discardTitle')} icon="alert" tone="bad"
        footer={(
          <>
            <Button variant="outline" onClick={() => setDiscard(false)}>{t('actions.cancel')}</Button>
            <HoldButton onConfirm={discardDraft} label={t('discovery:wizard.discard')} />
          </>
        )}>
        <p className="text-muted">{t('discovery:wizard.discardBody')}</p>
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </div>
  );
}
