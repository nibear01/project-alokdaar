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
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { Button, Card, Chip, Field, Input, PageHeader, ProgressBar, Select, StatusPill, Textarea } from '../../common/components/ui.jsx';
import { Banner, EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import { formatDate, formatNumber, formatTaka, pct } from '../../common/lib/format.js';
import { DISTRICTS, EDUCATION_LEVELS } from '../../common/lib/districts.js';
import { useAreaBase } from './shared.jsx';

const DOC_KINDS = ['birth_certificate', 'transcript', 'income_certificate', 'institution_id'];
const ACTIONS = { draft: ['publish'], open: ['pause', 'close'], paused: ['resume', 'close'], closed: [] };

export function ProgrammeList() {
  const { t } = useTranslation();
  const toast = useToast();
  const base = useAreaBase();
  const { user } = useAuth();
  const [status, setStatus] = useState('');
  const { data, error, loading, reload } = useApi('/programs', { mine: user.role === 'provider' ? 'true' : undefined, status: status || undefined, limit: 100 });
  const [confirm, setConfirm] = useState(null); // { program, action }
  const [busy, setBusy] = useState(false);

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
  return (
    <>
      <PageHeader title={t('nav.programmes')} subtitle={t('review:programmes.subtitle')}
        actions={user.role === 'provider' && <Button to={`${base}/programmes/new`}>{t('review:programmes.new')}</Button>} />
      <div className="mb-5 flex flex-wrap gap-2">
        {['', 'draft', 'open', 'paused', 'closed'].map((s) => (
          <Chip key={s || 'all'} active={status === s} onClick={() => setStatus(s)}>{s ? t(`status.${s}`) : t('review:common.all')}</Chip>
        ))}
      </div>
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={4} />}
      {!error && !loading && list.length === 0 && (
        <EmptyState title={t('review:programmes.empty')} action={user.role === 'provider' && <Button to={`${base}/programmes/new`}>{t('review:programmes.new')}</Button>} />
      )}
      <div className="space-y-3">
        {list.map((p) => {
          const filled = p.seats - (p.seats_available ?? p.seats);
          return (
            <Card key={p.id} className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><StatusPill status={p.status} /><span className="text-xs text-muted">{t('review:programmes.deadline', { date: formatDate(p.deadline) })}</span></div>
                <p className="mt-1 text-lg font-semibold">{p.title}</p>
                <p className="text-xs text-muted">{formatTaka(p.amount_per_student)} × {formatNumber(p.seats)} · {p.location_district || t('review:programmes.nationwide')}</p>
              </div>
              <div className="w-full lg:w-56">
                <div className="flex justify-between text-xs"><span>{t('review:programmes.seatsFilled', { n: formatNumber(filled), total: formatNumber(p.seats) })}</span></div>
                <ProgressBar value={pct(filled, p.seats)} className="mt-1" />
                <div className="mt-2 flex justify-between text-xs"><span>{t('review:programmes.raised', { amount: formatTaka(p.fund_raised) })}</span><span className="text-muted">{formatTaka(p.total_fund)}</span></div>
                <ProgressBar value={pct(p.fund_raised, p.total_fund)} tone="amber" className="mt-1" />
              </div>
              <div className="flex flex-wrap gap-2">
                {p.status !== 'draft' && <Button size="sm" to={`${base}/review/${p.id}`}>{t('nav.reviewQueue')}</Button>}
                {p.status === 'draft' && user.role === 'provider' && <Button size="sm" variant="outline" to={`${base}/programmes/${p.id}/edit`}>{t('review:programmes.edit')}</Button>}
                {ACTIONS[p.status].map((a) => (
                  <Button key={a} size="sm" variant={a === 'close' ? 'danger-outline' : 'outline'} onClick={() => setConfirm({ program: p, action: a })}>
                    {t(`review:programmes.action.${a}`)}
                  </Button>
                ))}
              </div>
            </Card>
          );
        })}
      </div>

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
    </>
  );
}

const EMPTY = {
  title: '', description: '', total_fund: '', amount_per_student: '', seats: '', deadline: '',
  location_district: '', education_level: '', min_cgpa: '', max_household_income: '', districts: [], education_levels: [], required_docs: [],
};

export function ProgrammeForm() {
  const { id } = useParams();
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const base = useAreaBase();
  const existing = useApi(id ? `/programs/${id}` : null);
  const [params] = useSearchParams();
  // "Create a campaign for <district>" from the impact map pre-fills the location (FR-IM-01).
  const [form, setForm] = useState(() => ({ ...EMPTY, location_district: params.get('district') || '' }));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);

  useEffect(() => {
    const p = existing.data?.program ?? existing.data;
    if (!p?.id) return;
    const c = p.criteria || {};
    setForm({
      title: p.title, description: p.description || '', total_fund: Number(p.total_fund) || '', amount_per_student: Number(p.amount_per_student) || '',
      seats: p.seats || '', deadline: p.deadline ? p.deadline.slice(0, 10) : '', location_district: p.location_district || '',
      education_level: p.education_level || '', min_cgpa: c.min_cgpa ?? '', max_household_income: c.max_household_income ?? '',
      districts: c.districts || [], education_levels: c.education_levels || [], required_docs: p.required_docs || [],
    });
  }, [existing.data]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggle = (k, v) => setForm((f) => ({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] }));
  const num = (v) => (v === '' || v === null ? undefined : Number(v));

  const save = async (publish) => {
    setBusy(true);
    setFailure(null);
    const criteria = {};
    if (form.min_cgpa !== '') criteria.min_cgpa = Number(form.min_cgpa);
    if (form.max_household_income !== '') criteria.max_household_income = Number(form.max_household_income);
    if (form.districts.length) criteria.districts = form.districts;
    if (form.education_levels.length) criteria.education_levels = form.education_levels;
    const body = {
      title: form.title.trim(), description: form.description.trim(), criteria,
      total_fund: num(form.total_fund) ?? 0, amount_per_student: num(form.amount_per_student) ?? 0, seats: num(form.seats) ?? 0,
      required_docs: form.required_docs, deadline: form.deadline ? new Date(`${form.deadline}T23:59:59`).toISOString() : null,
      location_district: form.location_district || null, education_level: form.education_level || null,
    };
    try {
      const saved = id ? await api(`/programs/${id}`, { method: 'PATCH', body }) : await api('/programs', { method: 'POST', body });
      const pid = id || saved.program?.id || saved.id;
      if (publish) await api(`/programs/${pid}/publish`, { method: 'POST' });
      toast(publish ? t('review:programmes.done.publish') : t('review:programmes.savedDraft'));
      navigate(`${base}/programmes`);
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };

  if (existing.error) return <ErrorState error={existing.error} onRetry={existing.reload} />;
  const details = failure?.details || {};

  return (
    <>
      <PageHeader title={id ? t('review:programmes.editTitle') : t('review:programmes.new')} subtitle={t('review:programmes.formSub')} />
      {failure && <Banner className="mb-5" title={failure.message}>{failure.code}</Banner>}
      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="space-y-4 p-6">
          <h2 className="text-lg font-semibold">{t('review:programmes.basics')}</h2>
          <Field label={t('review:programmes.f.title')} htmlFor="p-title" error={details.title?.[0]}><Input id="p-title" value={form.title} onChange={set('title')} /></Field>
          <Field label={t('review:programmes.f.description')} htmlFor="p-desc"><Textarea id="p-desc" value={form.description} onChange={set('description')} /></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('review:programmes.f.amount')} htmlFor="p-amt"><Input id="p-amt" type="number" min="0" value={form.amount_per_student} onChange={set('amount_per_student')} /></Field>
            <Field label={t('review:programmes.f.seats')} htmlFor="p-seats"><Input id="p-seats" type="number" min="0" value={form.seats} onChange={set('seats')} /></Field>
            <Field label={t('review:programmes.f.fund')} htmlFor="p-fund"><Input id="p-fund" type="number" min="0" value={form.total_fund} onChange={set('total_fund')} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('review:programmes.f.deadline')} htmlFor="p-dl"><Input id="p-dl" type="date" value={form.deadline} onChange={set('deadline')} /></Field>
            <Field label={t('review:programmes.f.district')} htmlFor="p-dist">
              <Select id="p-dist" value={form.location_district} onChange={set('location_district')}>
                <option value="">{t('review:programmes.nationwide')}</option>
                {DISTRICTS.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
              </Select>
            </Field>
            <Field label={t('review:programmes.f.level')} htmlFor="p-lvl">
              <Select id="p-lvl" value={form.education_level} onChange={set('education_level')}>
                <option value="">—</option>
                {EDUCATION_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </Select>
            </Field>
          </div>
        </Card>
        <Card className="space-y-4 p-6">
          <h2 className="text-lg font-semibold">{t('review:programmes.criteria')}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('review:programmes.f.minCgpa')} htmlFor="p-cgpa"><Input id="p-cgpa" type="number" step="0.01" min="0" max="4" value={form.min_cgpa} onChange={set('min_cgpa')} /></Field>
            <Field label={t('review:programmes.f.maxIncome')} htmlFor="p-inc"><Input id="p-inc" type="number" min="0" value={form.max_household_income} onChange={set('max_household_income')} /></Field>
          </div>
          <div>
            <p className="mb-1.5 text-sm font-medium">{t('review:programmes.f.levels')}</p>
            <div className="flex flex-wrap gap-2">{EDUCATION_LEVELS.map((l) => <Chip key={l} active={form.education_levels.includes(l)} onClick={() => toggle('education_levels', l)}>{l}</Chip>)}</div>
          </div>
          <div>
            <p className="mb-1.5 text-sm font-medium">{t('review:programmes.f.docs')}</p>
            <div className="flex flex-wrap gap-2">{DOC_KINDS.map((k) => <Chip key={k} active={form.required_docs.includes(k)} onClick={() => toggle('required_docs', k)}>{t(`review:doc.${k}`)}</Chip>)}</div>
          </div>
          <div>
            <p className="mb-1.5 text-sm font-medium">{t('review:programmes.f.districts')} <span className="font-normal text-muted">({form.districts.length || t('review:programmes.any')})</span></p>
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-line p-2">
              {DISTRICTS.map((d) => <Chip key={d.name} active={form.districts.includes(d.name)} onClick={() => toggle('districts', d.name)}>{d.name}</Chip>)}
            </div>
          </div>
        </Card>
      </div>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="outline" to={`${base}/programmes`}>{t('actions.cancel')}</Button>
        <Button variant="outline" loading={busy} onClick={() => save(false)}>{t('review:programmes.saveDraft')}</Button>
        <Button loading={busy} onClick={() => save(true)}>{t('review:programmes.savePublish')}</Button>
      </div>
    </>
  );
}
