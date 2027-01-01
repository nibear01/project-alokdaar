/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: FR-M1-02 Scholarship Program Management (supports ③ Review & Smart Selection)
 * API: GET/POST /api/programs · PATCH /api/programs/:id (drafts only) ·
 *      POST /api/programs/:id/publish|pause|resume|close
 * PURPOSE: Programme list with lifecycle actions (draft → open → paused →
 *          closed; auto-close runs server-side) and a create / edit-draft form
 *          with eligibility criteria, seats, funds, required documents.
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { Button, Card, Chip, Field, Input, PageHeader, ProgressBar, Select, StatusPill, Textarea, cx } from '../../common/components/ui.jsx';
import MoreMenu from '../../common/components/MoreMenu.jsx';
import { Banner, EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import Icon from '../../common/components/Icon.jsx';
import { APP_TIME_ZONE, formatDate, formatNumber, formatTaka, pct } from '../../common/lib/format.js';
import { DISTRICTS, EDUCATION_LEVELS } from '../../common/lib/districts.js';
import { admittedGroups } from '../../common/lib/grades.js';
import { useAreaBase } from './shared.jsx';






// ============================================================================
// HELPERS
// ============================================================================
/** YYYY-MM-DD in Bangladesh time (Asia/Dhaka) — avoids UTC off-by-one shifts west of UTC. */
function dhakaDateString(value) {
  if (!value) return '';
  return new Date(value).toLocaleDateString('en-CA', { timeZone: APP_TIME_ZONE });
}




/** amount per student × seats, or '' while either is empty. */
// Total fund = amount per student x seats. Empty when one of them is empty.
function calcTotal(amount, seats) {
  if (amount === '' || amount == null || seats === '' || seats == null) return '';
  return Math.round(Number(amount) * Number(seats) * 100) / 100;
}




// ACTIONS: buttons shown per status; keep it in step with TRANSITIONS in server programs/service.js.
const DOC_KINDS = ['birth_certificate', 'transcript', 'income_certificate', 'institution_id'];
const ACTIONS = { draft: ['publish'], open: ['pause', 'close'], paused: ['resume', 'close'], closed: [] };
const ACTION_ICONS = { pause: 'pause', resume: 'play', close: 'lock' };






// ============================================================================
// LIST OF PROGRAMMES
// CODE SEGMENT 281 - a list where each row has one main button and a three-dots menu.
// ============================================================================
// useApi(path, query) loads data and reloads when the query changes; api(path, { method, body }) is for changes.
// LIVE-EDIT show another field on the card: use {p.<column>} below (the column must be in COLS in repository.js).
export function ProgrammeList() {
  const { t } = useTranslation();
  const toast = useToast();
  const base = useAreaBase();
  const { user } = useAuth();
  // Remembered while the page is open (changing one redraws it): status.
  const [status, setStatus] = useState('');

  // Load the data from the server: GET /api/programs
  const { data, error, loading, reload } = useApi('/programs', { mine: user.role === 'provider' ? 'true' : undefined, status: status || undefined, limit: 100 });
  // Remembered while the page is open (changing one redraws it): confirm, busy.
  const [confirm, setConfirm] = useState(null); // { program, action }
  const [busy, setBusy] = useState(false);


  // Sends POST /api/programs/{id}/{action} to the server, then loads the list again.
  const run = async () => {
    setBusy(true);

    try {
      await api(`/programs/${confirm.program.id}/${confirm.action}`, { method: 'POST' });
      toast(t(`review:programmes.done.${confirm.action}`));
      setConfirm(null);
      reload();
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      setBusy(false);
    }
  };


  const list = data?.programs || [];



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Programmes", with the button "New programme" beside it. */}
      <PageHeader title={t('nav.programmes')} subtitle={t('review:programmes.subtitle')}
        actions={user.role === 'provider' && <Button to={`${base}/programmes/new`}>{t('review:programmes.new')}</Button>} />
      <div className="mb-5 flex flex-wrap gap-2">
        {['', 'draft', 'open', 'paused', 'closed'].map((s) => (
          <Chip key={s || 'all'} active={status === s} onClick={() => setStatus(s)}>{s ? t(`status.${s}`) : t('review:common.all')}</Chip>
        ))}
      </div>

      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={4} />}
      {!error && !loading && list.length === 0 && (
        <EmptyState title={t('review:programmes.empty')} action={user.role === 'provider' && <Button to={`${base}/programmes/new`}>{t('review:programmes.new')}</Button>} />
      )}



      {/* CODE SEGMENT 282 - (list) One card for every item in `list`. */}
      {/* Also copy from this page: list, user, base, setConfirm. */}
      <div className="space-y-3">
        {list.map((p) => {
          // Whole row opens the review queue; a draft opens its editor (providers only).
          const rowHref = (x) => (x.status === 'draft'
            ? (user.role === 'provider' ? `${base}/programmes/${x.id}/edit` : null)
            : `${base}/review/${x.id}`);


          const filled = p.seats - (p.seats_available ?? p.seats);


          // What is shown on the screen: card that shows "Deadline …".
          return (
            <Card key={p.id} className={cx('relative flex flex-col gap-4 p-5 lg:flex-row lg:items-center', rowHref(p) && 'cursor-pointer transition-shadow hover:border-sage hover:shadow-md')}>
              {/* The part that shows "Deadline …". */}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><StatusPill status={p.status} /><span className="text-xs text-muted">{t('review:programmes.deadline', { date: formatDate(p.deadline) })}</span></div>

                {/* The title link stretches over the whole card (after:inset-0), so the
                    row is clickable; buttons sit above it (relative z-10). */}
                {rowHref(p)
                  ? <Link to={rowHref(p)} className="mt-1 block text-lg font-semibold after:absolute after:inset-0 after:rounded-2xl after:content-['']">{p.title}</Link>
                  : <p className="mt-1 text-lg font-semibold">{p.title}</p>}
                <p className="text-xs text-muted">{formatTaka(p.amount_per_student)} × {formatNumber(p.seats)} · {p.location_district || t('review:programmes.nationwide')}</p>
              </div>
              <div className="w-full lg:w-56">
                <div className="flex justify-between text-xs"><span>{t('review:programmes.seatsFilled', { n: formatNumber(filled), total: formatNumber(p.seats) })}</span></div>
                <ProgressBar value={pct(filled, p.seats)} className="mt-1" />
                <div className="mt-2 flex justify-between text-xs"><span>{t('review:programmes.raised', { amount: formatTaka(p.fund_raised) })}</span><span className="text-muted">{formatTaka(p.total_fund)}</span></div>
                <ProgressBar value={pct(p.fund_raised, p.total_fund)} tone="amber" className="mt-1" />
              </div>

              {/* One main action per row; the rest live in the ⋯ menu. */}
              <div className="relative z-10 flex items-center gap-2">
                {p.status === 'draft'
                  ? <Button size="sm" onClick={() => setConfirm({ program: p, action: 'publish' })}>{t('review:programmes.action.publish')}</Button>
                  : <Button size="sm" variant={p.status === 'closed' ? 'outline' : 'primary'} to={`${base}/review/${p.id}`}>{t('nav.reviewQueue')}</Button>}

                {/* More Menu (its own component). */}
                <MoreMenu items={[
                  p.status !== 'closed' && user.role === 'provider' && { label: t('review:programmes.edit'), icon: 'sliders', to: `${base}/programmes/${p.id}/edit` },
                  ...ACTIONS[p.status].filter((a) => a !== 'publish').map((a) => ({
                    label: t(`review:programmes.action.${a}`),
                    icon: ACTION_ICONS[a],
                    danger: a === 'close',
                    onClick: () => setConfirm({ program: p, action: a }),
                  })),
                ]} />
              </div>
            </Card>
          );
        })}
      </div>
      {/* END OF COPY (list) */}



      {/* CODE SEGMENT 283 - (pop-up) Pop-up window. Open when `Boolean(confirm` is true. Buttons: "Cancel". */}
      {/* Also copy from this page: confirm, setConfirm, busy, run. */}
      <Dialog open={Boolean(confirm)} onClose={() => setConfirm(null)} icon={confirm?.action === 'close' ? 'alert' : 'info'} tone={confirm?.action === 'close' ? 'bad' : 'neutral'}
        title={confirm ? t(`review:programmes.confirm.${confirm.action}`, { title: confirm.program.title }) : ''}
        footer={(
          <>
            <Button variant="outline" onClick={() => setConfirm(null)}>{t('actions.cancel')}</Button>
            <Button variant={confirm?.action === 'close' ? 'danger' : 'primary'} loading={busy} onClick={run}>{confirm && t(`review:programmes.action.${confirm.action}`)}</Button>
          </>
        )}>
        <p className="text-muted">{confirm && t(`review:programmes.confirmBody.${confirm.action}`)}</p>
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </>
  );
}






// ============================================================================
// CREATE AND EDIT FORM
// CODE SEGMENT 284 - a new programme field: add it to EMPTY, to the form filling below, to save() and as an input, then
//          on the server: programs/schemas.js, programs/repository.js and a migration.
// ============================================================================
// LIVE-EDIT new form field: add it here, in the useEffect that fills the form, in body inside save(), and as a <Field> in the JSX.
const EMPTY = {
  title: '', description: '', total_fund: '', amount_per_student: '', seats: '', deadline: '',
  location_district: '', education_level: '', min_cgpa: '', min_gpa: '', renewal_min_cgpa: '', renewal_min_gpa: '', max_household_income: '', districts: [], education_levels: [], required_docs: [],
};




export function ProgrammeForm() {
  const { id } = useParams();
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const base = useAreaBase();

  // Load the data from the server: GET /api/programs/{id}
  const existing = useApi(id ? `/programs/${id}` : null);
  const [params] = useSearchParams();
  // "Create a campaign for <district>" from the impact map pre-fills the location (FR-IM-01).
  const [form, setForm] = useState(() => ({ ...EMPTY, location_district: params.get('district') || '' }));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [origDeadline, setOrigDeadline] = useState('');
  // If POST /programs succeeds before /publish fails, keep the created draft id so retries PATCH + publish it.
  const [createdId, setCreatedId] = useState(null);


  // Runs when the page opens and when id changes.
  useEffect(() => {
    setCreatedId(null);
  }, [id]);

  const effectiveId = id || createdId;

  // Published programmes stay editable within guard rails enforced by the API (programs/service.js).
  const program = existing.data?.program ?? existing.data;
  const live = Boolean(id && program?.id && program.status !== 'draft');
  const closed = program?.status === 'closed';
  const approved = program ? Number(program.seats) - Number(program.seats_available ?? program.seats) : 0;
  const disbursed = Number(program?.fund_disbursed || 0);
  const amountLocked = live && approved > 0;

  // Earliest selectable deadline = today in Asia/Dhaka. A programme starts when it is created/published,
  // so its deadline can never be before that day. The API enforces the same rule.
  const today = dhakaDateString(new Date());
  const [deadlineError, setDeadlineError] = useState(null);


  // Runs when the page opens and when existing.data changes.
  useEffect(() => {
    const p = existing.data?.program ?? existing.data;
    if (!p?.id) return;
    const c = p.criteria || {};
    const dl = dhakaDateString(p.deadline);

    setForm({
      title: p.title, description: p.description || '', total_fund: Number(p.total_fund) || '', amount_per_student: Number(p.amount_per_student) || '',
      seats: p.seats || '', deadline: dl, location_district: p.location_district || '',
      education_level: p.education_level || '', min_cgpa: c.min_cgpa ?? '', min_gpa: c.min_gpa ?? '',
      renewal_min_cgpa: c.renewal_min_cgpa ?? '', renewal_min_gpa: c.renewal_min_gpa ?? '', max_household_income: c.max_household_income ?? '',
      districts: c.districts || [], education_levels: c.education_levels || [], required_docs: p.required_docs || [],
    });

    setOrigDeadline(dl);
  }, [existing.data]);



  // ==========================================================================
  // CHANGE THE FORM
  // ==========================================================================
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // Grade thresholds follow the eligible levels: CGPA (out of 4) for diploma/undergraduate/
  // postgraduate, GPA (out of 5) for SSC/HSC, both when both groups (or "any level") are admitted.
  const groups = admittedGroups(form.education_levels);
  const [gradeError, setGradeError] = useState(null);


  // Total fund is derived: amount per student × seats. Typing either one recalculates it.
  const setFunding = (k) => (e) => setForm((f) => {
    const next = { ...f, [k]: e.target.value };
    return { ...next, total_fund: calcTotal(next.amount_per_student, next.seats) };
  });


  const calculatedTotal = calcTotal(form.amount_per_student, form.seats);

  // Older programmes may store a total that differs from amount × seats — keep it until the provider
  // changes amount/seats or presses Recalculate, so opening the form never changes money silently.
  const fundMismatch = calculatedTotal !== '' && form.total_fund !== '' && Number(form.total_fund) !== calculatedTotal;
  const toggle = (k, v) => setForm((f) => ({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] }));
  const num = (v) => (v === '' || v === null ? undefined : Number(v));



  // ==========================================================================
  // CHECK AND SAVE
  // ==========================================================================
  // Order: browser checks → POST (new) or PATCH (existing) → optional publish → toast and go back to the list.
  // The browser checks are for convenience only; the server repeats the important ones because a client can be bypassed.
  const save = async (publish) => {
    setDeadlineError(null);

    // Typed-in past dates bypass the picker's min — catch them before calling the API.
    if (form.deadline && form.deadline !== origDeadline && form.deadline < today) {
      setDeadlineError(t('review:programmes.deadlineTooEarly', { date: formatDate(today) }));
      return;
    }

    if (publish && !form.deadline) {
      setDeadlineError(t('review:programmes.deadlineRequired'));
      return;
    }

    // Early checks — the API enforces the same rules (lib/grades.js) so they can't be bypassed.
    setGradeError(null);
    const wantsCgpa = groups.tertiary && form.min_cgpa !== '';
    const wantsGpa = groups.school && form.min_gpa !== '';
    if (wantsCgpa && (Number(form.min_cgpa) < 0 || Number(form.min_cgpa) > 4)) { setGradeError({ field: 'cgpa', msg: t('review:programmes.cgpaRange') }); return; }
    if (wantsGpa && (Number(form.min_gpa) < 0 || Number(form.min_gpa) > 5)) { setGradeError({ field: 'gpa', msg: t('review:programmes.gpaRange') }); return; }

    // FR-M1-03 renewal minimums (same scales; empty = keep the eligibility minimum)
    const wantsRenewCgpa = groups.tertiary && form.renewal_min_cgpa !== '';
    const wantsRenewGpa = groups.school && form.renewal_min_gpa !== '';
    if (wantsRenewCgpa && (Number(form.renewal_min_cgpa) < 0 || Number(form.renewal_min_cgpa) > 4)) { setGradeError({ field: 'rcgpa', msg: t('review:programmes.cgpaRange') }); return; }
    if (wantsRenewGpa && (Number(form.renewal_min_gpa) < 0 || Number(form.renewal_min_gpa) > 5)) { setGradeError({ field: 'rgpa', msg: t('review:programmes.gpaRange') }); return; }

    if (groups.school && groups.tertiary && wantsCgpa !== wantsGpa) {
      setGradeError({ field: wantsCgpa ? 'gpa' : 'cgpa', msg: t(wantsCgpa ? 'review:programmes.needGpaToo' : 'review:programmes.needCgpaToo') });
      return;
    }

    setBusy(true);
    setFailure(null);
    const criteria = {};

    // Only the thresholds that apply to the admitted levels are sent.
    if (wantsCgpa) criteria.min_cgpa = Number(form.min_cgpa);
    if (wantsGpa) criteria.min_gpa = Number(form.min_gpa);
    if (wantsRenewCgpa) criteria.renewal_min_cgpa = Number(form.renewal_min_cgpa);
    if (wantsRenewGpa) criteria.renewal_min_gpa = Number(form.renewal_min_gpa);
    if (form.max_household_income !== '') criteria.max_household_income = Number(form.max_household_income);
    if (form.districts.length) criteria.districts = form.districts;
    if (form.education_levels.length) criteria.education_levels = form.education_levels;

    const body = {
      title: form.title.trim(), description: form.description.trim(), criteria,
      total_fund: num(form.total_fund) ?? 0, amount_per_student: num(form.amount_per_student) ?? 0, seats: num(form.seats) ?? 0,
      required_docs: form.required_docs,
      deadline: effectiveId && form.deadline === origDeadline ? undefined : form.deadline ? new Date(`${form.deadline}T23:59:59+06:00`).toISOString() : null,
      location_district: form.location_district || null, education_level: form.education_level || null,
    };

    // Try it; if the server refuses, show the message.
    try {
      const saved = effectiveId
        ? await api(`/programs/${effectiveId}`, { method: 'PATCH', body })
        : await api('/programs', { method: 'POST', body });
      const pid = effectiveId || saved.program?.id || saved.id;
      if (!effectiveId && pid) setCreatedId(pid);
      if (publish) await api(`/programs/${pid}/publish`, { method: 'POST' });
      toast(publish ? t('review:programmes.done.publish') : live ? t('review:programmes.savedLive') : t('review:programmes.savedDraft'));
      navigate(`${base}/programmes`);
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };


  // Loading failed: show the error and a "try again" button.
  if (existing.error) return <ErrorState error={existing.error} onRetry={existing.reload} />;
  const details = failure?.details || {};
  const ruleError = (code) => (failure?.code === code ? failure.message : null);



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "New programme" / "Edit programme" / "Edit programme draft". */}
      <PageHeader
        title={!id ? t('review:programmes.new') : live ? t('review:programmes.editLiveTitle') : t('review:programmes.editTitle')}
        subtitle={live ? program.title : t('review:programmes.formSub')}
        actions={live && <StatusPill status={program.status} />}
      />

      {/* Message box: "This programme is closed". Only if `closed`. */}
      {closed && <Banner tone="warn" icon="info" className="mb-5" title={t('review:programmes.closedTitle')}>{t('review:programmes.closedBody')}</Banner>}
      {live && !closed && (
        <Banner tone="info" icon="info" className="mb-5" title={t('review:programmes.liveTitle')}>
          {t('review:programmes.liveBody', { approved, disbursed: formatTaka(disbursed) })}
        </Banner>
      )}

      {/* Message box. */}
      {failure && <Banner className="mb-5" title={failure.message}>{failure.code}</Banner>}

      <div className="grid gap-5 xl:grid-cols-2">
        {/* Card "Basics". */}
        <Card className="space-y-4 p-6">
          <h2 className="text-lg font-semibold">{t('review:programmes.basics')}</h2>
          <Field label={t('review:programmes.f.title')} htmlFor="p-title" error={details.title?.[0]}><Input id="p-title" value={form.title} onChange={set('title')} /></Field>
          <Field label={t('review:programmes.f.description')} htmlFor="p-desc"><Textarea id="p-desc" value={form.description} onChange={set('description')} /></Field>

          {/* Fields: "Amount per student (৳)", "Seats", "Total fund (৳)". */}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('review:programmes.f.amount')} htmlFor="p-amt" error={ruleError('AMOUNT_LOCKED')} hint={amountLocked ? t('review:programmes.amountLocked', { n: approved }) : null}>
              <Input id="p-amt" type="number" min="0" value={form.amount_per_student} onChange={setFunding('amount_per_student')} disabled={amountLocked || closed} />
            </Field>
            <Field label={t('review:programmes.f.seats')} htmlFor="p-seats" error={ruleError('SEATS_BELOW_COMMITTED')} hint={live && approved > 0 ? t('review:programmes.minSeats', { n: approved }) : null}>
              <Input id="p-seats" type="number" min={live ? approved : 0} value={form.seats} onChange={setFunding('seats')} disabled={closed} />
            </Field>

            {/* Field "Total fund (৳)". */}
            <Field label={t('review:programmes.f.fund')} htmlFor="p-fund" error={ruleError('FUND_BELOW_DISBURSED')}
              hint={fundMismatch ? null : calculatedTotal !== ''
                ? [t('review:programmes.fundFormula', { amount: formatTaka(form.amount_per_student), seats: formatNumber(form.seats) }), live && disbursed > 0 ? t('review:programmes.minFund', { amount: formatTaka(disbursed) }) : null].filter(Boolean).join(' ')
                : t('review:programmes.fundAuto')}>
              <Input id="p-fund" type="text" readOnly tabIndex={-1} aria-readonly="true"
                value={form.total_fund === '' ? '' : formatTaka(form.total_fund)}
                className="cursor-default bg-cream/70 font-semibold" disabled={closed} />

              {/* The part that shows "Saved total … doesn't match amount × seats (…).". Only if `fundMismatch &&
                  !closed`. */}
              {fundMismatch && !closed && (
                <p className="mt-1 text-xs text-amber-ink">
                  {t('review:programmes.fundMismatch', { saved: formatTaka(form.total_fund), calc: formatTaka(calculatedTotal) })}{' '}
                  <button type="button" className="font-semibold underline" onClick={() => setForm((f) => ({ ...f, total_fund: calculatedTotal }))}>{t('review:programmes.recalculate')}</button>
                </p>
              )}
            </Field>
          </div>

          {/* Fields: "Deadline", "Location district", "Education level". */}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('review:programmes.f.deadline')} htmlFor="p-dl"
              error={deadlineError || ruleError('DEADLINE_IN_PAST') || ruleError('DEADLINE_PAST')}
              hint={closed ? null : t('review:programmes.deadlineHint', { date: formatDate(today) })}>
              <Input id="p-dl" type="date" min={today} value={form.deadline}
                onChange={(e) => { setDeadlineError(null); set('deadline')(e); }} disabled={closed} />
            </Field>

            {/* Field "Location district". */}
            <Field label={t('review:programmes.f.district')} htmlFor="p-dist">
              <Select id="p-dist" value={form.location_district} onChange={set('location_district')}>
                <option value="">{t('review:programmes.nationwide')}</option>
                {DISTRICTS.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
              </Select>
            </Field>

            {/* Field "Education level". */}
            <Field label={t('review:programmes.f.level')} htmlFor="p-lvl">
              <Select id="p-lvl" value={form.education_level} onChange={set('education_level')}>
                <option value="">—</option>
                {EDUCATION_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </Select>
            </Field>
          </div>
        </Card>

        {/* Card "Eligibility & documents". */}
        <Card className="space-y-4 p-6">
          <h2 className="text-lg font-semibold">{t('review:programmes.criteria')}</h2>
          {live && !closed && <p className="text-xs text-amber-ink">{t('review:programmes.criteriaLiveNote')}</p>}
          <Field label={t('review:programmes.f.maxIncome')} htmlFor="p-inc"><Input id="p-inc" type="number" min="0" value={form.max_household_income} onChange={set('max_household_income')} /></Field>
          <div>
            <p className="mb-1.5 text-sm font-medium">{t('review:programmes.f.levels')}</p>

            {/* One button for every item in `EDUCATION_LEVELS`. */}
            <div className="flex flex-wrap gap-2">{EDUCATION_LEVELS.map((l) => <Chip key={l} active={form.education_levels.includes(l)} onClick={() => toggle('education_levels', l)}>{l}</Chip>)}</div>
            {!form.education_levels.length && <p className="mt-1 text-xs text-muted">{t('review:programmes.anyLevelNote')}</p>}
          </div>

          {/* Fields: "Minimum CGPA (out of 4)", "Minimum GPA (out of 5)". */}
          <div className="grid gap-4 sm:grid-cols-2">
            {groups.tertiary && (
              <Field label={t('review:programmes.f.minCgpa')} htmlFor="p-cgpa"
                error={gradeError?.field === 'cgpa' ? gradeError.msg : null}
                hint={t('review:programmes.cgpaHint')}>
                <Input id="p-cgpa" type="number" step="0.01" min="0" max="4" value={form.min_cgpa} onChange={(e) => { setGradeError(null); set('min_cgpa')(e); }} />
              </Field>
            )}

            {/* Field "Minimum GPA (out of 5)". Only if `groups.school`. */}
            {groups.school && (
              <Field label={t('review:programmes.f.minGpa')} htmlFor="p-gpa"
                error={gradeError?.field === 'gpa' ? gradeError.msg : null}
                hint={t('review:programmes.gpaHint')}>
                <Input id="p-gpa" type="number" step="0.01" min="0" max="5" value={form.min_gpa} onChange={(e) => { setGradeError(null); set('min_gpa')(e); }} />
              </Field>
            )}
          </div>

          {/* FR-M1-03: grade a scholar must keep each semester; below it the next installment is held */}
          <div className="rounded-xl border border-line bg-cream/50 p-4">
            <p className="flex items-center gap-1.5 text-sm font-medium"><Icon name="refresh" className="h-4 w-4 text-leaf" />{t('review:programmes.renewalTitle')}</p>
            <p className="mt-0.5 text-xs text-muted">{t('review:programmes.renewalHint')}</p>

            {/* Fields: "Renewal minimum CGPA (out of 4)", "Renewal minimum GPA (out of 5)". */}
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {groups.tertiary && (
                <Field label={t('review:programmes.f.renewalCgpa')} htmlFor="p-rcgpa" error={gradeError?.field === 'rcgpa' ? gradeError.msg : null}
                  hint={t('review:programmes.renewalDefault', { v: form.min_cgpa === '' ? '—' : form.min_cgpa })}>
                  <Input id="p-rcgpa" type="number" step="0.01" min="0" max="4" value={form.renewal_min_cgpa} onChange={(e) => { setGradeError(null); set('renewal_min_cgpa')(e); }} />
                </Field>
              )}

              {/* Field "Renewal minimum GPA (out of 5)". Only if `groups.school`. */}
              {groups.school && (
                <Field label={t('review:programmes.f.renewalGpa')} htmlFor="p-rgpa" error={gradeError?.field === 'rgpa' ? gradeError.msg : null}
                  hint={t('review:programmes.renewalDefault', { v: form.min_gpa === '' ? '—' : form.min_gpa })}>
                  <Input id="p-rgpa" type="number" step="0.01" min="0" max="5" value={form.renewal_min_gpa} onChange={(e) => { setGradeError(null); set('renewal_min_gpa')(e); }} />
                </Field>
              )}
            </div>
          </div>
          {ruleError('GRADE_CRITERIA_INVALID') && <p className="flex items-center gap-1 text-xs text-danger" role="alert">{ruleError('GRADE_CRITERIA_INVALID')}</p>}

          {/* The part that shows "Required documents". */}
          <div>
            <p className="mb-1.5 text-sm font-medium">{t('review:programmes.f.docs')}</p>
            <div className="flex flex-wrap gap-2">{DOC_KINDS.map((k) => <Chip key={k} active={form.required_docs.includes(k)} onClick={() => toggle('required_docs', k)}>{t(`review:doc.${k}`)}</Chip>)}</div>
          </div>

          {/* The part that shows "Eligible districts". */}
          <div>
            <p className="mb-1.5 text-sm font-medium">{t('review:programmes.f.districts')} <span className="font-normal text-muted">({form.districts.length || t('review:programmes.any')})</span></p>
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-line p-2">
              {DISTRICTS.map((d) => <Chip key={d.name} active={form.districts.includes(d.name)} onClick={() => toggle('districts', d.name)}>{d.name}</Chip>)}
            </div>
          </div>
        </Card>
      </div>

      {/* Buttons: "Cancel", "Save changes", "Save draft", "Save & publish". */}
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="outline" to={`${base}/programmes`}>{t('actions.cancel')}</Button>

        {/* Two versions: the first if `live`, otherwise the second. */}
        {live ? (
          <Button loading={busy} disabled={closed} onClick={() => save(false)}>{t('review:programmes.saveChanges')}</Button>
        ) : (
          <>
            <Button variant="outline" loading={busy} onClick={() => save(false)}>{t('review:programmes.saveDraft')}</Button>
            <Button loading={busy} onClick={() => save(true)}>{t('review:programmes.savePublish')}</Button>
          </>
        )}
      </div>
    </>
  );
}
