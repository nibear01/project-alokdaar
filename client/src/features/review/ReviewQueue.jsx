/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ③ Application Review & Smart Selection
 * FR: FR-RS-01 (ranked queue: CGPA / attendance / need, colour-coded breakdown bar,
 *     total score, status, tabs/filters, bulk shortlist/reject, duplicate-aid badge)
 * FIGMA: N1-1 Review queue (desktop table + mobile stacked cards)
 * API: GET /api/programs/:id/applications · POST /api/programs/:id/bulk-decide
 * PURPOSE: The provider's ranked list of applicants for one programme.
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, Chip, Field, PageHeader, Pill, SearchInput, StatusPill, Tabs, Textarea, cx } from '../../common/components/ui.jsx';
import { Banner, EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import Icon from '../../common/components/Icon.jsx';
import { displayName, formatNumber } from '../../common/lib/format.js';
import { formatGrade } from '../../common/lib/grades.js';
import { ProgrammeSelect, ScoreBar, scoreParts, useAreaBase, useProgrammes } from './shared.jsx';

const PAGE = 25;
const TABS = [
  ['all', {}],
  ['submitted', { status: 'submitted' }],
  ['under_review', { status: 'under_review' }],
  ['shortlisted', { status: 'shortlisted' }],
  ['waitlisted', { status: 'waitlisted' }],
  ['approved', { status: 'approved' }],
  ['rejected', { status: 'rejected' }],
  ['conflicts', { duplicate: 'true' }],
];
export const REJECT_CHIPS = ['income', 'catchment', 'cgpa', 'documents'];

/** No programme in the URL → pick the first open one. */
export function ReviewQueueIndex() {
  const { t } = useTranslation();
  const base = useAreaBase();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useProgrammes();
  const list = (data?.programs || []).filter((p) => p.status !== 'draft');
  const firstId = (list.find((p) => p.status === 'open') || list[0])?.id;
  useEffect(() => {
    if (firstId) navigate(`${base}/review/${firstId}`, { replace: true });
  }, [firstId, base, navigate]);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || list.length) return <SkeletonRows rows={6} />;
  return <EmptyState title={t('review:queue.noProgrammes')} action={<Button to={`${base}/programmes`}>{t('nav.programmes')}</Button>} />;
}

export default function ReviewQueue() {
  const { programId } = useParams();
  const { t } = useTranslation();
  const toast = useToast();
  const base = useAreaBase();
  const navigate = useNavigate();
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState([]);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const filters = TABS.find(([k]) => k === tab)[1];
  const { data, error, loading, reload } = useApi(`/programs/${programId}/applications`, { ...filters, search: query || undefined, page, limit: PAGE, sort: 'rank' });
  const program = useApi(`/programs/${programId}`);
  const p = program.data?.program ?? program.data;

  useEffect(() => { setSelected([]); setPage(1); }, [tab, query, programId]);
  useEffect(() => { setSelected([]); }, [page]);

  const rows = data?.applications || [];
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const toggleAll = () => setSelected((s) => (s.length === rows.length ? [] : rows.map((r) => Number(r.id))));

  const bulk = async (decision) => {
    setBusy(true);
    try {
      const res = await api(`/programs/${programId}/bulk-decide`, {
        method: 'POST',
        body: { application_ids: selected, decision, ...(decision === 'reject' ? { remarks: remarks.trim() } : {}) },
      });
      setResult(res);
      toast(t('review:queue.bulkDone', { updated: formatNumber(res.counts.updated), skipped: formatNumber(res.counts.skipped) }));
      setSelected([]);
      setRejectOpen(false);
      setRemarks('');
      reload();
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  const escapeCsvCell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };

  const exportShortlist = async () => {
    try {
      const all = [];
      let pNum = 1;
      let total = Infinity;
      while (all.length < total && pNum <= 50) {
        // eslint-disable-next-line no-await-in-loop
        const res = await api(`/programs/${programId}/applications`, {
          query: { status: 'shortlisted', page: pNum, limit: 100, sort: 'rank' },
        });
        const batch = res.applications || [];
        all.push(...batch);
        total = Number(res.total ?? all.length);
        if (batch.length < 100) break;
        pNum += 1;
      }
      const lines = [['rank', 'name', 'email', 'score', 'merit', 'need', 'attendance'].join(',')].concat(
        all.map((a) => {
          const [m, n, at] = scoreParts(a.breakdown);
          return [a.rank, displayName(a.student.name), a.student.email, Number(a.score).toFixed(1), m.points, n.points, at.points]
            .map(escapeCsvCell)
            .join(',');
        }),
      );
      const url = URL.createObjectURL(new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `shortlist-programme-${programId}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(err.message, 'bad');
    }
  };

  return (
    <>
      <PageHeader
        title={t('nav.reviewQueue')}
        subtitle={data && p ? t('review:queue.subtitle', { total: formatNumber(data.total), seats: formatNumber(p.seats_available ?? p.seats) }) : ' '}
        actions={(
          <>
            <ProgrammeSelect value={programId} onChange={(id) => id && navigate(`${base}/review/${id}`)} />
            <Button variant="outline" size="sm" to={`${base}/review/${programId}/weights`}><Icon name="sliders" /> {t('review:queue.weights')}</Button>
            <Button variant="outline" size="sm" to={`${base}/review/${programId}/waitlist`}>{t('review:queue.waitlist')}</Button>
            <Button size="sm" onClick={exportShortlist}><Icon name="download" /> {t('review:queue.export')}</Button>
          </>
        )}
      />

      <Tabs className="mb-4" value={tab} onChange={setTab}
        tabs={TABS.map(([k]) => ({ value: k, label: k === 'conflicts' ? `⚠ ${t('review:queue.conflicts')}` : k === 'all' ? t('review:common.all') : t(`status.${k}`), count: k === tab && data ? formatNumber(data.total) : undefined }))} />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={(e) => { e.preventDefault(); setQuery(search.trim()); }} className="w-full max-w-xs">
          <SearchInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('review:queue.search')} aria-label={t('review:queue.search')} />
        </form>
        {query && <Chip active onClick={() => { setSearch(''); setQuery(''); }}>{query} <Icon name="x" className="h-3 w-3" /></Chip>}
        {selected.length > 0 && (
        <div className="ml-auto flex animate-[pop-in_140ms_ease-out] items-center gap-2 rounded-full bg-sage-soft py-1 pl-4 pr-1">
          <span className="text-sm font-medium">{t('review:queue.selected', { n: formatNumber(selected.length) })}</span>
          <Button size="sm" variant="outline" disabled={!selected.length} loading={busy && !rejectOpen} onClick={() => bulk('shortlist')}>{t('review:queue.bulkShortlist')}</Button>
          <Button size="sm" variant="danger-outline" disabled={!selected.length} onClick={() => setRejectOpen(true)}>{t('review:queue.bulkReject')}</Button>
        </div>
        )}
      </div>

      {result?.skipped?.length > 0 && (
        <Banner tone="warn" className="mb-4" title={t('review:queue.skippedTitle', { n: formatNumber(result.skipped.length) })}
          action={<button type="button" onClick={() => setResult(null)} aria-label={t('actions.close')}><Icon name="x" /></button>}>
          {result.skipped.map((s) => `#${s.id}: ${s.message || s.reason}`).join(' · ')}
        </Banner>
      )}

      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && !data && <SkeletonRows rows={6} />}
      {!error && data && rows.length === 0 && <EmptyState icon="user" title={t('review:queue.empty')} body={t('review:queue.emptyBody')} action={<Button variant="outline" to={`${base}/programmes`}>{t('nav.programmes')}</Button>} />}

      {rows.length > 0 && (
        <>
          {/* Desktop table */}
          <Card className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-sage-soft/70">
                <tr className="label-caps text-left">
                  <th className="w-10 py-3 pl-4"><input type="checkbox" aria-label={t('review:queue.selectAll')} checked={selected.length === rows.length} onChange={toggleAll} className="h-4 w-4 accent-leaf" /></th>
                  <th>{t('review:queue.col.rank')}</th><th>{t('review:queue.col.applicant')}</th><th>{t('review:queue.col.cgpa')}</th>
                  <th>{t('review:queue.col.attendance')}</th><th>{t('review:queue.col.need')}</th><th>{t('review:queue.col.breakdown')}</th>
                  <th>{t('review:queue.col.total')}</th><th>{t('review:queue.col.status')}</th><th />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((a) => {
                  const [merit, need, att] = scoreParts(a.breakdown);
                  const rawAtt = a.breakdown?.attendance;
                  const hasAtt = rawAtt?.attendance_pct != null || (rawAtt?.attendance_pct === undefined && rawAtt?.normalized != null);
                  const id = Number(a.id);
                  return (
                    <tr key={a.id} className={cx(selected.includes(id) && 'bg-cream/60')}>
                      <td className="py-3 pl-4"><input type="checkbox" checked={selected.includes(id)} onChange={() => toggle(id)} aria-label={displayName(a.student.name)} className="h-4 w-4 accent-leaf" /></td>
                      <td className="font-semibold">{a.rank != null ? `#${formatNumber(a.rank)}` : '—'}</td>
                      <td>
                        <Link to={`${base}/applicants/${a.id}`} className="font-semibold hover:underline">{displayName(a.student.name)}</Link>
                        <p className="text-xs text-muted">{a.student.email}</p>
                        {a.duplicate_aid && <Pill tone="warn" icon="alert" className="mt-1">{t('review:queue.duplicate')}</Pill>}
                      </td>
                      <td>{formatGrade(a.breakdown?.merit?.cgpa, a.breakdown?.merit?.grade_scale)}</td>
                      <td>{hasAtt && att.normalized != null ? `${formatNumber(att.normalized)}%` : '—'}</td>
                      <td>{formatNumber(Math.round(need.normalized))}</td>
                      <td className="pr-4"><ScoreBar breakdown={a.breakdown} /></td>
                      <td className="font-display text-base font-semibold">{formatNumber(Number(a.score || 0), 1)}</td>
                      <td>{a.duplicate_aid && ['submitted', 'under_review', 'shortlisted'].includes(a.status) ? <Pill tone="warn">{t('review:queue.needsCheck')}</Pill> : <StatusPill status={a.status} />}</td>
                      <td className="pr-4 text-right"><Button size="sm" variant={merit && a.rank === 1 ? 'primary' : 'outline'} to={`${base}/applicants/${a.id}`}>{t('actions.open')}</Button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          {/* Mobile stacked cards (N1-1 mobile) */}
          <div className="space-y-3 md:hidden">
            {rows.map((a) => {
              const id = Number(a.id);
              return (
                <Card key={a.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <input type="checkbox" checked={selected.includes(id)} onChange={() => toggle(id)} aria-label={displayName(a.student.name)} className="mt-1.5 h-4 w-4 accent-leaf" />
                    <span className="font-display text-xl font-semibold">{a.rank != null ? `#${formatNumber(a.rank)}` : '—'}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{displayName(a.student.name)}</p>
                      <p className="truncate text-xs text-muted">{a.student.email}</p>
                    </div>
                    <Pill tone="good">{formatNumber(Number(a.score || 0), 1)}</Pill>
                  </div>
                  <ScoreBar breakdown={a.breakdown} className="mt-3" />
                  {a.duplicate_aid && <Pill tone="warn" icon="alert" className="mt-2">{t('review:queue.duplicate')}</Pill>}
                  <div className="mt-3 flex items-center justify-between"><StatusPill status={a.status} /><Button size="sm" to={`${base}/applicants/${a.id}`}>{t('actions.open')}</Button></div>
                </Card>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between text-sm text-muted">
            <span>{t('review:queue.showing', { n: formatNumber(rows.length), total: formatNumber(data.total) })}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((x) => x - 1)}><Icon name="chevronLeft" className="h-3.5 w-3.5" /></Button>
              <span className="self-center">{formatNumber(page)} / {formatNumber(pages)}</span>
              <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((x) => x + 1)}><Icon name="chevronRight" className="h-3.5 w-3.5" /></Button>
            </div>
          </div>
        </>
      )}

      <Dialog open={rejectOpen} onClose={() => setRejectOpen(false)} icon="alert" tone="bad"
        title={t('review:queue.bulkRejectTitle', { n: formatNumber(selected.length) })}
        footer={(
          <>
            <Button variant="outline" onClick={() => setRejectOpen(false)}>{t('actions.cancel')}</Button>
            <Button variant="danger" loading={busy} disabled={remarks.trim().length < 3} onClick={() => bulk('reject')}>{t('review:queue.bulkReject')}</Button>
          </>
        )}>
        <Field label={<>{t('review:decide.remarks')} <span className="text-danger">· {t('review:decide.required')}</span></>} htmlFor="bulk-remarks"
          error={remarks && remarks.trim().length < 3 ? t('review:decide.remarksRequired') : null}>
          <Textarea id="bulk-remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} className="min-h-[90px]" />
        </Field>
        <div className="mt-3 flex flex-wrap gap-2">
          {REJECT_CHIPS.map((c) => <Chip key={c} onClick={() => setRemarks(t(`review:decide.chip.${c}`))}>{t(`review:decide.chipLabel.${c}`)}</Chip>)}
        </div>
      </Dialog>
    </>
  );
}
