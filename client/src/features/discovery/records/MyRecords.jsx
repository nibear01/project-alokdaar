/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: FR-M1-03 Academic & Household Records (+ renewal)
 * API: GET/PUT /api/me/profile · GET /api/me/records · POST /api/me/academic ·
 *      POST /api/me/household
 * PURPOSE: The data the eligibility engine and ranking read: profile (district,
 *          level, institution), academic terms (CGPA + attendance history) and
 *          household snapshots. Uploading a new term notifies providers of
 *          approved scholarships (renewal CGPA hold, handled server-side).
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../common/api/client.js';
import { useApi } from '../../../common/api/useApi.js';
import { Button, Card, Field, Input, PageHeader, Select } from '../../../common/components/ui.jsx';
import { Banner, ErrorState, SkeletonRows, useToast } from '../../../common/components/Feedback.jsx';
import { formatDate, formatTaka } from '../../../common/lib/format.js';
import { DISTRICTS, EDUCATION_LEVELS, districtLabel } from '../../../common/lib/districts.js';
import { formatGrade, gradeName, scaleForLevel } from '../../../common/lib/grades.js';

function ProfileCard({ profile, onSaved }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [form, setForm] = useState({ district: '', upazila: '', education_level: '', institution: '' });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  useEffect(() => {
    setForm({
      district: profile.district || '', upazila: profile.upazila || '',
      education_level: profile.education_level || '', institution: profile.institution || '',
    });
  }, [profile]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFailure(null);
    try {
      const body = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim() || null]));
      await api('/me/profile', { method: 'PUT', body });
      toast(t('discovery:records.saved'));
      onSaved();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card as="form" onSubmit={save} className="p-6">
      <h2 className="text-lg font-semibold">{t('discovery:records.profile')}</h2>
      {failure && <Banner className="mt-3" title={failure.message} />}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label={t('discovery:records.district')} htmlFor="r-dist">
          <Select id="r-dist" value={form.district} onChange={set('district')}>
            <option value="">—</option>
            {DISTRICTS.map((d) => <option key={d.name} value={d.name}>{districtLabel(d.name, i18n.language)}</option>)}
          </Select>
        </Field>
        <Field label={t('discovery:records.upazila')} htmlFor="r-upa"><Input id="r-upa" value={form.upazila} onChange={set('upazila')} /></Field>
        <Field label={t('discovery:records.level')} htmlFor="r-level">
          <Select id="r-level" value={form.education_level} onChange={set('education_level')}>
            <option value="">—</option>
            {EDUCATION_LEVELS.map((l) => <option key={l} value={l}>{t(`discovery:level.${l}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('discovery:records.institution')} htmlFor="r-inst"><Input id="r-inst" value={form.institution} onChange={set('institution')} /></Field>
      </div>
      <div className="mt-4 flex justify-end"><Button type="submit" loading={busy}>{t('actions.save')}</Button></div>
    </Card>
  );
}

/**
 * Academic terms. The grade scale comes from the education level (SSC/HSC → GPA out of 5,
 * otherwise CGPA out of 4); the server decides and enforces it, this only labels the input.
 */
function AcademicCard({ rows, level, onSaved }) {
  const scale = scaleForLevel(level);
  const { t } = useTranslation();
  const toast = useToast();
  const [form, setForm] = useState({ term: '', cgpa: '', attendance_pct: '', institution: '' });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const sorted = [...rows].sort((a, b) => String(b.term).localeCompare(String(a.term)));

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFailure(null);
    try {
      await api('/me/academic', { method: 'POST', body: {
        term: form.term.trim(), cgpa: form.cgpa === '' ? null : Number(form.cgpa),
        attendance_pct: form.attendance_pct === '' ? null : Number(form.attendance_pct),
        institution: form.institution.trim() || null,
      } });
      toast(t('discovery:records.termSaved'));
      setForm({ term: '', cgpa: '', attendance_pct: '', institution: '' });
      onSaved();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-6">
      <h2 className="text-lg font-semibold">{t('discovery:records.academic')}</h2>
      <p className="mt-1 text-xs text-muted">{t('discovery:records.academicHint')}</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="label-caps text-left"><th className="py-2">{t('discovery:records.term')}</th><th>{t('discovery:records.gradeCol')}</th><th>{t('discovery:records.attendance')}</th><th>{t('discovery:records.institution')}</th></tr></thead>
          <tbody className="divide-y divide-line">
            {sorted.map((r) => (
              <tr key={r.id}><td className="py-2 font-medium">{r.term}</td><td>{formatGrade(r.cgpa, r.grade_scale)}</td><td>{r.attendance_pct != null ? `${Number(r.attendance_pct)}%` : '—'}</td><td className="text-muted">{r.institution || '—'}</td></tr>
            ))}
            {sorted.length === 0 && <tr><td colSpan={4} className="py-4 text-muted">{t('discovery:records.noTerms')}</td></tr>}
          </tbody>
        </table>
      </div>
      <form onSubmit={add} className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-[1fr_100px_120px_1.4fr_auto] sm:items-end">
        {failure && <Banner className="sm:col-span-5" title={failure.message} />}
        <Field label={t('discovery:records.term')} htmlFor="a-term"><Input id="a-term" required value={form.term} onChange={set('term')} placeholder="2026-fall" /></Field>
        <Field label={t('discovery:records.gradeLabel', { name: gradeName(scale), scale })} htmlFor="a-cgpa"><Input id="a-cgpa" type="number" step="0.01" min="0" max={scale} value={form.cgpa} onChange={set('cgpa')} /></Field>
        <Field label={t('discovery:records.attendance')} htmlFor="a-att"><Input id="a-att" type="number" min="0" max="100" value={form.attendance_pct} onChange={set('attendance_pct')} /></Field>
        <Field label={t('discovery:records.institution')} htmlFor="a-inst"><Input id="a-inst" value={form.institution} onChange={set('institution')} /></Field>
        <Button type="submit" loading={busy}>{t('discovery:records.addTerm')}</Button>
      </form>
    </Card>
  );
}

function HouseholdCard({ rows, onSaved }) {
  const { t } = useTranslation();
  const toast = useToast();
  const latest = rows[0];
  const [form, setForm] = useState({ family_size: '', earners: '', monthly_income: '', source: '' });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFailure(null);
    try {
      await api('/me/household', { method: 'POST', body: {
        family_size: Number(form.family_size), earners: Number(form.earners || 0),
        monthly_income: Number(form.monthly_income), source: form.source.trim() || null,
      } });
      toast(t('discovery:records.householdSaved'));
      setForm({ family_size: '', earners: '', monthly_income: '', source: '' });
      onSaved();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-6">
      <h2 className="text-lg font-semibold">{t('discovery:records.household')}</h2>
      {latest && (
        <div className="mt-4 grid grid-cols-3 gap-3 rounded-xl bg-cream p-4 text-sm">
          <div><p className="label-caps">{t('discovery:records.income')}</p><p className="mt-1 font-semibold">{formatTaka(latest.monthly_income)}</p></div>
          <div><p className="label-caps">{t('discovery:records.familySize')}</p><p className="mt-1 font-semibold">{latest.family_size}</p></div>
          <div><p className="label-caps">{t('discovery:records.earners')}</p><p className="mt-1 font-semibold">{latest.earners}</p></div>
        </div>
      )}
      {rows.length > 1 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs text-muted">{t('discovery:records.history', { count: rows.length })}</summary>
          <ul className="mt-2 divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="flex justify-between py-1.5 text-xs">
                <span>{formatDate(r.created_at)}</span><span>{formatTaka(r.monthly_income)} · {r.family_size}/{r.earners}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <form onSubmit={add} className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-2">
        {failure && <Banner className="sm:col-span-2" title={failure.message} />}
        <Field label={t('discovery:records.income')} htmlFor="h-inc"><Input id="h-inc" type="number" min="0" required value={form.monthly_income} onChange={set('monthly_income')} /></Field>
        <Field label={t('discovery:records.familySize')} htmlFor="h-fam"><Input id="h-fam" type="number" min="1" required value={form.family_size} onChange={set('family_size')} /></Field>
        <Field label={t('discovery:records.earners')} htmlFor="h-earn"><Input id="h-earn" type="number" min="0" value={form.earners} onChange={set('earners')} /></Field>
        <Field label={t('discovery:records.source')} htmlFor="h-src"><Input id="h-src" value={form.source} onChange={set('source')} /></Field>
        <div className="sm:col-span-2 flex justify-end"><Button type="submit" loading={busy}>{t('discovery:records.addSnapshot')}</Button></div>
      </form>
    </Card>
  );
}

export default function MyRecords() {
  const { t } = useTranslation();
  const profile = useApi('/me/profile');
  const records = useApi('/me/records');
  const reloadAll = () => { profile.reload(); records.reload(); };

  if (profile.error || records.error) return <ErrorState error={profile.error || records.error} onRetry={reloadAll} />;
  return (
    <>
      <PageHeader title={t('nav.myRecords')} subtitle={t('discovery:records.subtitle')} />
      {(!profile.data || !records.data) ? <SkeletonRows rows={6} /> : (
        <div className="grid gap-5 xl:grid-cols-2">
          <ProfileCard profile={profile.data.profile} onSaved={reloadAll} />
          <HouseholdCard rows={records.data.household} onSaved={reloadAll} />
          <div className="xl:col-span-2"><AcademicCard rows={records.data.academic} level={profile.data.profile.education_level} onSaved={reloadAll} /></div>
        </div>
      )}
    </>
  );
}
