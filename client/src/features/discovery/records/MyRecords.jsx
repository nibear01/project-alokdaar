/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * DRILL 8
 *   "In household information, let the student also save how many children in the
 *   family go to school. It's optional, and it can't be negative."
 *   lines   654, 697, 734, 861
 *   before  records/routes.js
 *   after   discovery/locales: en.json + bn.json
 *
 * MOCK 3 (drill 11 in my notes)
 *   "If the monthly household income is more than ৳100,000, the student must write
 *   where it comes from. Otherwise, the source stays optional."
 *   line    719
 *   before  records/routes.js
 *   after   discovery/locales: en.json + bn.json
 *
 * DRILL 15
 *   "In household information, the student types the income source. Change the text
 *   box into a dropdown with fixed choices."
 *   lines   649, 866
 *   before  nothing, start here
 *   after   discovery/locales: en.json + bn.json
 *
 * If I add lines, these numbers move. Then search for the name, like:  DRILL 8 (1
 */

/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: FR-M1-03 Academic & Household Records (+ scholarship renewal)
 * API: GET/PUT /api/me/profile · GET /api/me/records · GET /api/me/renewals
 *      POST/PUT/DELETE /api/me/academic[/:id] · POST/PUT/DELETE /api/me/household[/:id]
 * PURPOSE: The data the eligibility engine, need score, dropout risk and the
 *          provider's trend chart read: profile (district, level, institution),
 *          term-wise academic results and household snapshots. Students add, edit
 *          and delete their own records (admins/providers can't — the API is
 *          student-only) and every change is kept in the change history.
 *          Renewal: uploading the newest semester's result while holding a
 *          scholarship sends it to the provider for renewal and locks that result;
 *          below the programme's renewal minimum the next installment is held.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * form                                      what is typed in the boxes: form.cgpa, form.earners ...
 * editing                                   the record being edited (null = adding a new one)
 * rows                                      the saved records
 * toDelete                                  the record in the "delete?" pop-up (null = closed)
 * busy                                      true = waiting for the server
 * failure                                   the error the server sent back
 * set('name')                               saves what is typed in one box into form
 * startEdit(r)                              fills the boxes when Edit is pressed. r = that record
 * submit()                                  runs when Save is pressed. body = what is sent to the server
 * term                                      year and season together, like 2026-fall (results only)
 * scale                                     4 or 5: the highest grade possible (results only)
 * sorted                                    the results, newest first
 * latest                                    the newest household record
 * EMPTY_TERM, EMPTY_HH                      the empty forms: results, household
 * ProfileCard, AcademicCard, HouseholdCard  the three parts of the page. Each has its OWN form and busy
 */

import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../common/api/client.js';
import { useApi } from '../../../common/api/useApi.js';
import { Button, Card, Field, Input, PageHeader, Pill, Select, cx } from '../../../common/components/ui.jsx';
import { Banner, ErrorState, SkeletonRows, useToast } from '../../../common/components/Feedback.jsx';
import Dialog from '../../../common/components/Dialog.jsx';
import Icon from '../../../common/components/Icon.jsx';
import { formatDate, formatDateTime, formatTaka, localDigits } from '../../../common/lib/format.js';
import { DISTRICTS, EDUCATION_LEVELS, districtLabel } from '../../../common/lib/districts.js';
import { formatGrade, gradeName, scaleForLevel } from '../../../common/lib/grades.js';
import { SEASONS, compareTerms, formatTerm, splitTerm } from '../../../common/lib/terms.js';










// ============================================================================
// HELPERS
// ============================================================================
// One label per locked result, across all its scholarships: a hold matters most, then a pending decision.
const RENEWAL_LOOK = [['on_hold', 'bad'], ['pending', 'info'], ['renewed', 'good'], ['terminated', 'neutral']];










const renewalLook = (statuses = []) => RENEWAL_LOOK.find(([s]) => statuses.includes(s)) || ['pending', 'info'];










function formatFailureDetails(details) {
  if (!details || typeof details !== 'object') return null;



  const msgs = Object.values(details)
    // Only lists hold messages (zod field errors); single values are ids like renewal_id.
    .flatMap((v) => (Array.isArray(v) ? v : []))
    .filter(Boolean);



  return msgs.length ? msgs.join(' · ') : null;
}










// ============================================================================
// PROFILE CARD
// ============================================================================
function ProfileCard({ profile, onSaved }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();



  // Remembered while the page is open (changing one redraws it): form, busy, failure.
  const [form, setForm] = useState({ district: '', upazila: '', education_level: '', institution: '' });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);



  // Runs when the page opens and when profile changes.
  useEffect(() => {
    setForm({
      district: profile.district || '', upazila: profile.upazila || '',
      education_level: profile.education_level || '', institution: profile.institution || '',
    });
  }, [profile]);



  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));



  // Sends POST /api/me/profile/requests to the server.
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFailure(null);



    try {
      // Only send what changed. Empty fields fill at once; changes to values
      // already on file go to an admin for approval (My profile shows the status).
      const body = Object.fromEntries(Object.entries(form)
        .filter(([k, v]) => v.trim() !== (profile[k] || ''))
        .map(([k, v]) => [k, v.trim()]));
      if (!Object.keys(body).length) return;
      const res = await api('/me/profile/requests', { method: 'POST', body });
      toast(res.request ? t('profile.req.sent') : t('discovery:records.saved'));
      onSaved();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };



  // What is shown on the screen: card "Profile".
  return (
    <Card as="form" onSubmit={save} className="p-6">
      <h2 className="text-lg font-semibold">{t('discovery:records.profile')}</h2>
      {failure && <Banner className="mt-3" title={failure.message}>{formatFailureDetails(failure.details)}</Banner>}
      <p className="mt-1 text-xs text-muted">{t('profile.req.recordsNote')}</p>



      {/* Fields: "District", "Upazila", "Education level", "Institution". */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label={t('discovery:records.district')} htmlFor="r-dist">
          <Select id="r-dist" value={form.district} onChange={set('district')}>
            <option value="">—</option>
            {DISTRICTS.map((d) => <option key={d.name} value={d.name}>{districtLabel(d.name, i18n.language)}</option>)}
          </Select>
        </Field>



        {/* Field "Upazila". */}
        <Field label={t('discovery:records.upazila')} htmlFor="r-upa"><Input id="r-upa" value={form.upazila} onChange={set('upazila')} /></Field>
        <Field label={t('discovery:records.level')} htmlFor="r-level">
          <Select id="r-level" value={form.education_level} onChange={set('education_level')}>
            <option value="">—</option>
            {EDUCATION_LEVELS.map((l) => <option key={l} value={l}>{t(`discovery:level.${l}`)}</option>)}
          </Select>
        </Field>



        {/* Field "Institution". */}
        <Field label={t('discovery:records.institution')} htmlFor="r-inst"><Input id="r-inst" value={form.institution} onChange={set('institution')} /></Field>
      </div>
      <div className="mt-4 flex justify-end"><Button type="submit" loading={busy}>{t('actions.save')}</Button></div>
    </Card>
  );
}



/* ── Renewal status (student view of their active scholarships) ───────── */

// ============================================================================
// RENEWAL STATUS CARD
// ============================================================================
const RENEWAL_TONE = { pending: 'warn', on_hold: 'bad', renewed: 'good', terminated: 'neutral' };










function RenewalCard({ scholarships }) {
  const { t } = useTranslation();
  if (!scholarships?.length) return null;



  // What is shown on the screen: card "Scholarship renewal".
  return (
    <Card className="p-6 xl:col-span-2">
      {/* Block "Scholarship renewal". */}
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage text-forest"><Icon name="graduation" className="h-5 w-5" /></span>
        <div>
          <h2 className="text-lg font-semibold">{t('discovery:renewal.title')}</h2>
          <p className="mt-0.5 text-xs text-muted">{t('discovery:renewal.subtitle')}</p>
        </div>
      </div>



      {/* CODE SEGMENT 45 - (list) One list item for every item in `scholarships`. */}
      {/* Also copy from this page: scholarships. */}
      <ul className="mt-4 divide-y divide-line">
        {scholarships.map((s) => {
          const latest = s.latest;
          const min = [s.threshold.cgpa != null && `CGPA ≥ ${Number(s.threshold.cgpa).toFixed(2)}`, s.threshold.gpa != null && `GPA ≥ ${Number(s.threshold.gpa).toFixed(2)}`].filter(Boolean).join(' · ');



          // What is shown on the screen.
          return (
            <li key={s.application_id} className="grid gap-2 py-3 sm:grid-cols-[1.4fr_1fr_1.2fr] sm:items-center">
              <div>
                <p className="font-medium">{s.program_title}</p>
                <p className="text-xs text-muted">{min ? t('discovery:renewal.keep', { min }) : t('discovery:renewal.noMin')}</p>
              </div>



              <div className="text-sm">
                {/* Two versions: the first if `latest`, otherwise the second. */}
                {latest ? (
                  <>
                    <Pill tone={RENEWAL_TONE[latest.status]} dot>{t(`discovery:renewal.status.${latest.status}`)}</Pill>
                    <p className="mt-1 text-xs text-muted">{formatTerm(latest.term)} · {formatGrade(latest.grade, latest.grade_scale)}</p>
                  </>
                ) : <p className="text-xs text-muted">{t('discovery:renewal.none')}</p>}
              </div>



              <div className="text-xs">
                {/* Two versions: the first if `s.next_installment`, otherwise the second. */}
                {s.next_installment ? (
                  (s.next_installment.on_hold || s.has_active_hold || latest?.status === 'on_hold') ? (
                    <p className="flex items-start gap-1.5 text-danger"><Icon name="alert" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      {t('discovery:renewal.nextHeld', { seq: s.next_installment.seq, amount: formatTaka(s.next_installment.amount) })}</p>
                  ) : (
                    <p className="text-muted">{t('discovery:renewal.nextDue', { seq: s.next_installment.seq, amount: formatTaka(s.next_installment.amount), date: formatDate(s.next_installment.due_date) })}</p>
                  )
                ) : <p className="text-muted">{t('discovery:renewal.noInstallments')}</p>}
                {latest?.decision_note && <p className="mt-1 text-muted">“{latest.decision_note}”</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {/* END OF COPY (list) */}
    </Card>
  );
}



/* ── Delete confirmation (shared by both cards) ─────────────────────────── */

// ============================================================================
// DELETE POP-UP
// CODE SEGMENT 46 - a "Delete this?" pop-up for any list.
// ============================================================================
function ConfirmDelete({ target, onCancel, onConfirm, busy }) {
  const { t } = useTranslation();



  // What is shown on the screen: pop-up window: "Delete this record?". Open when `Boolean(target` is true.
  // Buttons: "Cancel", "Delete".
  return (
    <Dialog open={Boolean(target)} onClose={onCancel} title={t('discovery:records.deleteTitle')} icon="alert" tone="bad"
      footer={<>
        <Button variant="outline" onClick={onCancel}>{t('actions.cancel', { defaultValue: 'Cancel' })}</Button>
        <Button variant="danger" loading={busy} onClick={onConfirm}>{t('discovery:records.delete')}</Button>
      </>}>
      <p className="text-sm">{target?.label}</p>
      <p className="mt-2 text-xs text-muted">{t('discovery:records.deleteBody')}</p>
    </Dialog>
  );
}



/* ── Academic terms ─────────────────────────────────────────────────────── */

// ============================================================================
// ACADEMIC RESULTS: LIST, ADD, EDIT, DELETE
// ============================================================================
const thisYear = new Date().getFullYear();
// No future terms: the server rejects them (records/routes.js termField), so the picker
// stops at this year and, for this year, at the current season.
const YEARS = Array.from({ length: 10 }, (_, i) => String(thisYear - i));
const thisMonth = new Date().getMonth();
const CURRENT_SEASON_INDEX = thisMonth < 4 ? 0 : thisMonth < 8 ? 1 : 2;










const seasonsFor = (year) => (Number(year) >= thisYear ? SEASONS.slice(0, CURRENT_SEASON_INDEX + 1) : SEASONS);










const EMPTY_TERM = { year: String(thisYear), season: '', cgpa: '', attendance_pct: '', institution: '' };










// CODE SEGMENT 47 - a complete add / edit / delete card. The same form is used for add and edit: `editing` is empty
//          when adding and holds the row when editing.
/**
 * The grade scale comes from the education level (SSC/HSC → GPA out of 5, otherwise
 * CGPA out of 4); the server decides and enforces it, this only labels the input.
 * Results sent for renewal come back `locked` and can no longer be edited or deleted.
 */
function AcademicCard({ rows, level, hasScholarship, onSaved }) {
  const { t } = useTranslation();
  const toast = useToast();



  // Remembered while the page is open (changing one redraws it): form, editing, busy, failure, toDelete, deleting.
  const [form, setForm] = useState(EMPTY_TERM);
  const [editing, setEditing] = useState(null); // record being edited, or null = adding
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);



  const set = (k) => (e) => {
    const val = e.target.value;



    setForm((f) => {
      const next = { ...f, [k]: val };
      if (k === 'year' && next.season && !seasonsFor(val).includes(next.season)) {
        next.season = '';
      }
      return next;
    });
  };



  // Calculated again only when rows changes.
  const sorted = useMemo(() => [...rows].sort(compareTerms).reverse(), [rows]); // newest first
  const scale = editing ? Number(editing.grade_scale) : scaleForLevel(level);
  const term = form.year && form.season ? `${form.year}-${form.season}` : '';



  const startEdit = (r) => {
    const { year, season } = splitTerm(r.term);
    setEditing(r);
    setFailure(null);
    setForm({ year, season, cgpa: r.cgpa ?? '', attendance_pct: r.attendance_pct ?? '', institution: r.institution || '' });
  };



  const cancelEdit = () => { setEditing(null); setForm(EMPTY_TERM); setFailure(null); };



  // Sends PUT /api/me/academic/{id}, POST /api/me/academic to the server.
  const submit = async (e) => {
    e.preventDefault();
    if (!term) { setFailure({ message: t('discovery:records.pickTerm') }); return; }
    setBusy(true);
    setFailure(null);



    const body = {
      term, cgpa: form.cgpa === '' ? null : Number(form.cgpa),
      attendance_pct: form.attendance_pct === '' ? null : Number(form.attendance_pct),
      institution: String(form.institution).trim() || null,
    };



    // Try it; if the server refuses, show the message.
    try {
      if (editing) {
        const res = await api(`/me/academic/${editing.id}`, { method: 'PUT', body });
        const held = res.renewals?.some((r) => r.status === 'on_hold');
        toast(res.renewals?.length
          ? t(held ? 'discovery:records.sentForRenewalHeld' : 'discovery:records.sentForRenewal', { count: res.renewals.length })
          : t('discovery:records.termUpdated'), held ? 'bad' : undefined);
      } else {
        const res = await api('/me/academic', { method: 'POST', body });
        const held = res.renewals?.some((r) => r.status === 'on_hold');
        toast(res.renewals?.length
          ? t(held ? 'discovery:records.sentForRenewalHeld' : 'discovery:records.sentForRenewal', { count: res.renewals.length })
          : t('discovery:records.termSaved'), held ? 'bad' : undefined);
      }



      cancelEdit();
      onSaved();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };



  // Sends DELETE /api/me/academic/{id} to the server.
  const confirmDelete = async () => {
    setDeleting(true);



    try {
      await api(`/me/academic/${toDelete.id}`, { method: 'DELETE' });
      toast(t('discovery:records.deleted'));
      if (editing?.id === toDelete.id) cancelEdit();
      setToDelete(null);
      onSaved();
    } catch (err) {
      toast(err.message, 'bad');
      setToDelete(null);
    } finally {
      setDeleting(false);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Card className="p-6">
      <h2 className="text-lg font-semibold">{t('discovery:records.academic')}</h2>
      <p className="mt-1 text-xs text-muted">{t(hasScholarship ? 'discovery:records.academicHintRenewal' : 'discovery:records.academicHint')}</p>



      {/* CODE SEGMENT 48 - (table) Table with the columns "Term", "GPA / CGPA", "Attendance %", "Institution", "Actions". */}
      {/* Also copy from this page: sorted, editing, startEdit, term, setToDelete. */}
      <div className="mt-4 overflow-x-auto">
        <table className="stack-table w-full min-w-[520px] text-sm">
          <thead><tr className="label-caps text-left">
            <th className="py-2">{t('discovery:records.term')}</th><th>{t('discovery:records.gradeCol')}</th>
            <th>{t('discovery:records.attendance')}</th><th>{t('discovery:records.institution')}</th><th className="text-right">{t('discovery:records.actions')}</th>
          </tr></thead>



          {/* One table row for every item in `sorted`. */}
          <tbody className="divide-y divide-line">
            {sorted.map((r) => (
              <tr key={r.id} className={cx(editing?.id === r.id && 'bg-sage-soft/50')}>
                <td className="py-2 font-medium">{formatTerm(r.term)}</td>
                <td data-label={t('discovery:records.gradeCol')}>{formatGrade(r.cgpa, r.grade_scale)}</td>
                <td data-label={t('discovery:records.attendance')}>{r.attendance_pct != null ? `${localDigits(Number(r.attendance_pct))}%` : '—'}</td>
                <td className="text-muted" data-label={t('discovery:records.institution')}>{r.institution || '—'}</td>



                {/* Buttons: "Edit", "Delete". */}
                <td className="py-1.5 text-right">
                  {r.locked ? (() => {
                    const [s, tone] = renewalLook(r.renewal_statuses);
                    return <Pill tone={tone} icon="lock" className="ml-auto">{t(`discovery:records.renewalStatus.${s}`)}</Pill>;
                  })() : (
                    <span className="inline-flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => startEdit(r)} aria-label={t('discovery:records.editTerm', { term: formatTerm(r.term) })}>{t('discovery:records.edit')}</Button>



                      {/* Button "Delete". */}
                      <Button size="sm" variant="ghost" className="text-danger" onClick={() => setToDelete({ id: r.id, label: `${formatTerm(r.term)} · ${formatGrade(r.cgpa, r.grade_scale)}` })}
                        aria-label={t('discovery:records.deleteTerm', { term: formatTerm(r.term) })}>{t('discovery:records.delete')}</Button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {sorted.length === 0 && <tr><td colSpan={5} className="py-4 text-muted">{t('discovery:records.noTerms')}</td></tr>}
          </tbody>
        </table>
      </div>
      {/* END OF COPY (table) */}



      {sorted.some((r) => r.locked) && <p className="mt-2 text-xs text-muted">{t('discovery:records.lockedHint')}</p>}



      {/* CODE SEGMENT 49 - (form) Form. Fields: "Year", "Semester", "… (out of …)", "Attendance %", "Institution". Sending
          it runs submit(). */}
      {/* Also copy from this page: submit, editing, term, failure, form, set, scale, hasScholarship, cancelEdit,
          busy. */}
      <form onSubmit={submit} className="mt-5 border-t border-line pt-5">
        <p className="mb-3 text-sm font-semibold">{editing ? t('discovery:records.editingTerm', { term: editing.term }) : t('discovery:records.addTermTitle')}</p>
        {failure && <Banner className="mb-3" title={failure.message}>{formatFailureDetails(failure.details)}</Banner>}



        {/* Fields: "Year", "Semester", "… (out of …)", "Attendance %", "Institution". */}
        <div className="grid gap-3 sm:grid-cols-[110px_130px_110px_110px_1.4fr] sm:items-end">
          <Field label={t('discovery:records.year')} htmlFor="a-year">
            <Select id="a-year" value={form.year} onChange={set('year')}>
              {[...new Set([form.year, ...YEARS])].filter(Boolean).map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
          </Field>



          {/* Field "Semester". */}
          <Field label={t('discovery:records.season')} htmlFor="a-season">
            <Select id="a-season" value={form.season} onChange={set('season')} required>
              <option value="">—</option>
              {seasonsFor(form.year).map((s) => <option key={s} value={s}>{t(`discovery:records.seasons.${s}`)}</option>)}
            </Select>
          </Field>



          {/* Field "… (out of …)". */}
          <Field label={t('discovery:records.gradeLabel', { name: gradeName(scale), scale })} htmlFor="a-cgpa">
            <Input id="a-cgpa" type="number" step="0.01" min="0" max={scale} value={form.cgpa} onChange={set('cgpa')} />
          </Field>
          <Field label={t('discovery:records.attendance')} htmlFor="a-att"><Input id="a-att" type="number" min="0" max="100" value={form.attendance_pct} onChange={set('attendance_pct')} /></Field>
          <Field label={t('discovery:records.institution')} htmlFor="a-inst"><Input id="a-inst" value={form.institution} onChange={set('institution')} /></Field>
        </div>



        {/* Buttons: "Cancel", "Save changes" / "Add term". */}
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          {!editing && hasScholarship && <p className="mr-auto text-xs text-muted">{t('discovery:records.renewalWarning')}</p>}
          {editing && <Button variant="outline" onClick={cancelEdit}>{t('actions.cancel', { defaultValue: 'Cancel' })}</Button>}
          <Button type="submit" loading={busy}>{editing ? t('discovery:records.saveChanges') : t('discovery:records.addTerm')}</Button>
        </div>
      </form>
      {/* END OF COPY (form) */}



      <ConfirmDelete target={toDelete} busy={deleting} onCancel={() => setToDelete(null)} onConfirm={confirmDelete} />
    </Card>
  );
}



/* ── Household snapshots ───────────────────────────────────────────────── */

// ============================================================================
// HOUSEHOLD: LIST, ADD, EDIT, DELETE
// ============================================================================



// DRILL 15 (1 of 2): the choices in the dropdown. Uncomment the line below.
// const SOURCES = ['Job', 'Farming', 'Business', 'Daily labour', 'Money from abroad', 'Other'];



// DRILL 8 (6 of 10): the empty form. Swap with the line below.
// Also (10 of 10): in ../locales/en.json and bn.json, add this under "earners" in "records":
//   "school_children": "Children in school",
//   "school_children": "স্কুলে পড়া সন্তান",
// const EMPTY_HH = { family_size: '', earners: '', school_children: '', monthly_income: '', source: '' };

const EMPTY_HH = { family_size: '', earners: '', monthly_income: '', source: '' };










// CODE SEGMENT 50 - the simplest add / edit / delete card in the project. Start from this one, together with the
//          household routes in server/src/modules/records/routes.js.
function HouseholdCard({ rows, onSaved }) {
  const { t } = useTranslation();
  const toast = useToast();
  const latest = rows[0];



  // Remembered while the page is open (changing one redraws it): form, editing, busy, failure, toDelete, deleting.
  const [form, setForm] = useState(EMPTY_HH);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));



  const startEdit = (r) => {
    setEditing(r);
    setFailure(null);



    // DRILL 8 (7 of 10): fill the form when editing. Swap with the line below.
    // setForm({ family_size: r.family_size, earners: r.earners, school_children: r.school_children || '', monthly_income: Number(r.monthly_income), source: r.source || '' });
    setForm({ family_size: r.family_size, earners: r.earners, monthly_income: Number(r.monthly_income), source: r.source || '' });



  };



  // The form stays hidden until asked for (or when there is nothing on file yet).
  const [adding, setAdding] = useState(false);
  const cancelEdit = () => { setEditing(null); setAdding(false); setForm(EMPTY_HH); setFailure(null); };



  const submit = async (e) => {
    e.preventDefault();
    if (Number(form.earners || 0) > Number(form.family_size)) { setFailure({ message: t('discovery:records.earnersTooMany') }); return; }



    // MOCK 3 (3 of 3): income above 100,000 needs a source, the error on the page. Uncomment the line below.
    // if (Number(form.monthly_income) > 100000 && !form.source.trim()) { setFailure({ message: t('discovery:records.incomeSourceRequired') }); return; }



    setBusy(true);
    setFailure(null);



    const body = {
      family_size: Number(form.family_size), earners: Number(form.earners || 0),



      // DRILL 8 (8 of 10): send the field to the server. Uncomment the line below.
      // school_children: Number(form.school_children),



      monthly_income: Number(form.monthly_income), source: String(form.source).trim() || null,
    };



    // Try it; if the server refuses, show the message.
    try {
      await api(editing ? `/me/household/${editing.id}` : '/me/household', { method: editing ? 'PUT' : 'POST', body });
      toast(t(editing ? 'discovery:records.householdUpdated' : 'discovery:records.householdSaved'));
      cancelEdit();
      onSaved();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };



  // Sends DELETE /api/me/household/{id} to the server.
  const confirmDelete = async () => {
    setDeleting(true);



    try {
      await api(`/me/household/${toDelete.id}`, { method: 'DELETE' });
      toast(t('discovery:records.deleted'));
      if (editing?.id === toDelete.id) cancelEdit();
      setToDelete(null);
      onSaved();
    } catch (err) {
      toast(err.message, 'bad');
      setToDelete(null);
    } finally {
      setDeleting(false);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Card className="p-6">
      <h2 className="text-lg font-semibold">{t('discovery:records.household')}</h2>



      {/* The part that shows "Monthly household income (৳)". Only if `latest`. */}
      {latest && (
        <div className="mt-4 grid gap-3 sm:grid-cols-3 rounded-xl bg-cream p-4 text-sm">
          <div><p className="label-caps">{t('discovery:records.income')}</p><p className="mt-1 font-semibold">{formatTaka(latest.monthly_income)}</p></div>
          <div><p className="label-caps">{t('discovery:records.familySize')}</p><p className="mt-1 font-semibold">{latest.family_size}</p></div>
          <div><p className="label-caps">{t('discovery:records.earners')}</p><p className="mt-1 font-semibold">{latest.earners}</p></div>
        </div>
      )}



      {/* Buttons: "Edit", "Delete". Only if `rows.length > 0`. */}
      {rows.length > 0 && (
        <details className="mt-3 text-sm" open={Boolean(editing)}>
          <summary className="cursor-pointer text-xs text-muted">{t('discovery:records.history', { count: rows.length })}</summary>



          {/* CODE SEGMENT 51 - (list) One list item for every item in `rows`. */}
          {/* Also copy from this page: rows, editing, startEdit, setToDelete. */}
          <ul className="mt-2 divide-y divide-line">
            {rows.map((r, i) => (
              <li key={r.id} className={cx('flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs', editing?.id === r.id && 'bg-sage-soft/50')}>
                <span>{formatDate(r.created_at)}{i === 0 && <Pill tone="good" className="ml-2">{t('discovery:records.current')}</Pill>}</span>



                {/* Buttons: "Edit", "Delete". */}
                <span className="flex items-center gap-1">
                  <span className="mr-2">{formatTaka(r.monthly_income)} · {r.family_size}/{r.earners}{r.source ? ` · ${r.source}` : ''}</span>
                  <Button size="sm" variant="ghost" onClick={() => startEdit(r)}>{t('discovery:records.edit')}</Button>
                  <Button size="sm" variant="ghost" className="text-danger"
                    onClick={() => setToDelete({ id: r.id, label: `${formatDate(r.created_at)} · ${formatTaka(r.monthly_income)} · ${r.family_size}/${r.earners}` })}>
                    {t('discovery:records.delete')}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
          {/* END OF COPY (list) */}
        </details>
      )}



      {/* Button "Update household details". Only if `!(editing || adding || !latest`. */}
      {!(editing || adding || !latest) && (
        <Button variant="outline" size="sm" className="mt-4" onClick={() => setAdding(true)}>
          <Icon name="plus" className="h-3.5 w-3.5" /> {t('discovery:records.updateHousehold')}
        </Button>
      )}



      {/* CODE SEGMENT 52 - (form) Form. Fields: "Monthly household income (৳)", "Family members", "Earning members",
          "Source / note". Sending it runs submit(). Only if `editing || adding || !latest`. */}
      {/* Also copy from this page: editing, adding, latest, submit, failure, form, set, cancelEdit, busy. */}
      {(editing || adding || !latest) && (
      <form onSubmit={submit} className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-2">
        <p className="text-sm font-semibold sm:col-span-2">{editing ? t('discovery:records.editingSnapshot', { date: formatDate(editing.created_at) }) : t('discovery:records.addSnapshotTitle')}</p>
        {failure && <Banner className="sm:col-span-2" title={failure.message}>{formatFailureDetails(failure.details)}</Banner>}
        <Field label={t('discovery:records.income')} htmlFor="h-inc"><Input id="h-inc" type="number" min="0" required value={form.monthly_income} onChange={set('monthly_income')} /></Field>



        {/* Field "Family members". */}
        <Field label={t('discovery:records.familySize')} htmlFor="h-fam"><Input id="h-fam" type="number" min="1" required value={form.family_size} onChange={set('family_size')} /></Field>
        <Field label={t('discovery:records.earners')} htmlFor="h-earn"><Input id="h-earn" type="number" min="0" value={form.earners} onChange={set('earners')} /></Field>



        {/* DRILL 8 (9 of 10): the input box. Uncomment the line below. To also show the number, copy the "earners" line above the list. */}
        {/* <Field label={t('discovery:records.school_children')} htmlFor="h-chn"><Input id="h-chn" type="number" min="0" value={form.school_children} onChange={set('school_children')} /></Field> */}



        {/* DRILL 15 (2 of 2): the dropdown. The words are sourcePick and sources in en.json and bn.json.
            To switch it on: delete these two lines and the last line of this comment, and delete the <Field> line under it.
        <Field label={t('discovery:records.source')} htmlFor="h-src">
          <Select id="h-src" value={form.source} onChange={set('source')}>
            <option value="">{t('discovery:records.sourcePick')}</option>
            {form.source && !SOURCES.includes(form.source) && <option value={form.source}>{form.source}</option>}
            {SOURCES.map((s) => <option key={s} value={s}>{t(`discovery:records.sources.${s}`)}</option>)}
          </Select>
        </Field>
        */}
        <Field label={t('discovery:records.source')} htmlFor="h-src"><Input id="h-src" value={form.source} onChange={set('source')} /></Field>
        <div className="flex justify-end gap-2 sm:col-span-2">
          {(editing || (adding && latest)) && <Button variant="outline" onClick={cancelEdit}>{t('actions.cancel', { defaultValue: 'Cancel' })}</Button>}
          <Button type="submit" loading={busy}>{editing ? t('discovery:records.saveChanges') : t('discovery:records.addSnapshot')}</Button>
        </div>
      </form>
      )}
      {/* END OF COPY (form) */}



      <ConfirmDelete target={toDelete} busy={deleting} onCancel={() => setToDelete(null)} onConfirm={confirmDelete} />
    </Card>
  );
}



/* ── Change history (every add / edit / delete is kept) ─────────────────── */

// ============================================================================
// CHANGE HISTORY
// ============================================================================
function describe(entry, t) {
  const v = entry.after || entry.before || {};
  if (entry.record_type === 'academic') return `${formatTerm(v.term)} · ${formatGrade(v.cgpa, v.grade_scale)}${v.attendance_pct != null ? ` · ${localDigits(Number(v.attendance_pct))}%` : ''}`;
  return `${formatTaka(v.monthly_income)} · ${t('discovery:records.membersEarners', { members: v.family_size, earners: v.earners })}`;
}










// CODE SEGMENT 53 - show a history list for anything.
function HistoryCard({ history }) {
  const { t } = useTranslation();
  if (!history?.length) return null;
  const tone = { create: 'good', update: 'info', delete: 'bad' };



  // What is shown on the screen: card that shows "Change history (…)".
  return (
    <Card className="p-6 xl:col-span-2">
      {/* The part that shows "Change history (…)". */}
      <details>
        <summary className="cursor-pointer text-lg font-semibold">{t('discovery:records.changeHistory', { count: history.length })}</summary>
        <p className="mt-1 text-xs text-muted">{t('discovery:records.changeHistoryHint')}</p>



        {/* CODE SEGMENT 54 - (list) One list item for every item in `history`. */}
        {/* Also copy from this page: history, tone. */}
        <ul className="mt-3 divide-y divide-line text-sm">
          {history.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <Pill tone={tone[h.action]}>{t(`discovery:records.action.${h.action}`)}</Pill>
              <span className="text-xs text-muted">{t(`discovery:records.type.${h.record_type}`)}</span>
              <span className="min-w-0 flex-1">
                {/* Two versions: the first if `h.action === 'update'`, otherwise the second. */}
                {h.action === 'update'
                  ? <><span className="text-muted line-through">{describe({ ...h, after: null }, t)}</span> → {describe({ ...h, before: null }, t)}</>
                  : describe(h, t)}
              </span>
              <span className="text-xs text-muted">{formatDateTime(h.created_at)}</span>
            </li>
          ))}
        </ul>
        {/* END OF COPY (list) */}
      </details>
    </Card>
  );
}










// ============================================================================
// THE PAGE
// ============================================================================
export default function MyRecords() {
  const { t } = useTranslation();



  // Load the data from the server: GET /api/me/profile
  const profile = useApi('/me/profile');



  // Load the data from the server: GET /api/me/records
  const records = useApi('/me/records');



  // Load the data from the server: GET /api/me/renewals
  const renewals = useApi('/me/renewals');



  // One change can affect all three parts, so they are all loaded again.
  const reloadAll = () => { profile.reload(); records.reload(); renewals.reload(); };
  const scholarships = (renewals.data?.scholarships || []).filter((s) => s.latest?.status !== 'terminated');



  // Loading failed: show the error and a "try again" button.
  if (profile.error || records.error) return <ErrorState error={profile.error || records.error} onRetry={reloadAll} />;



  // What is shown on the screen.
  return (
    <>
      {/* Page title "My records". */}
      <PageHeader title={t('nav.myRecords')} subtitle={t('discovery:records.subtitle')} />



      {(!profile.data || !records.data) ? <SkeletonRows rows={6} /> : (
        <div className="grid gap-5 xl:grid-cols-2">
          <RenewalCard scholarships={scholarships} />
          <ProfileCard profile={profile.data.profile} onSaved={reloadAll} />
          <HouseholdCard rows={records.data.household} onSaved={reloadAll} />
          <div className="xl:col-span-2">
            {/* Academic Card (its own component). */}
            <AcademicCard rows={records.data.academic} level={profile.data.profile.education_level}
              hasScholarship={scholarships.length > 0} onSaved={reloadAll} />
          </div>
          <HistoryCard history={records.data.history} />
        </div>
      )}
    </>
  );
}
