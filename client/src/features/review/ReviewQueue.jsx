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
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, Chip, Field, PageHeader, Pill, SearchInput, StatusPill, Tabs, Textarea, cx } from '../../common/components/ui.jsx';
import { Banner, EmptyState, ErrorState, SkeletonRows, errorText, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import Icon from '../../common/components/Icon.jsx';
import { holdDecision } from './pendingDecisions.js';
import ProgressButton from '../../common/components/ProgressButton.jsx';
import SkeletonHandoff from '../../common/components/SkeletonHandoff.jsx';
import { displayName, formatNumber } from '../../common/lib/format.js';
import { formatGrade } from '../../common/lib/grades.js';
import { ProgrammeSelect, ScoreBar, scoreParts, useAreaBase, useProgrammes } from './shared.jsx';






// ============================================================================
// SETTINGS
// ============================================================================
// LIVE-EDIT rows per page: change PAGE (the server allows at most 100).
// LIVE-EDIT new tab: add [key, { filter }] to TABS; its label comes from status.<key> in the locales.
// LIVE-EDIT new quick reject reason: add a key to REJECT_CHIPS and to review:decide.chip.* and chipLabel.* in both locales.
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






// ============================================================================
// OPEN THE FIRST PROGRAMME
// ============================================================================
/** No programme in the URL → pick the first open one. */
export function ReviewQueueIndex() {
  const { t } = useTranslation();
  const base = useAreaBase();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useProgrammes();
  const list = (data?.programs || []).filter((p) => p.status !== 'draft');
  const firstId = (list.find((p) => p.status === 'open') || list[0])?.id;


  // Runs when the page opens and when firstId, base, navigate changes.
  useEffect(() => {
    if (firstId) navigate(`${base}/review/${firstId}`, { replace: true });
  }, [firstId, base, navigate]);

  // Loading failed: show the error and a "try again" button.
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || list.length) return <SkeletonRows rows={6} />;
  return <EmptyState title={t('review:queue.noProgrammes')} action={<Button to={`${base}/programmes`}>{t('nav.programmes')}</Button>} />;
}






// ============================================================================
// THE REVIEW QUEUE
// CODE SEGMENT 286 - a table with tabs, search, pages, tick boxes and one action for all chosen rows.
// ============================================================================
export default function ReviewQueue() {
  const { programId } = useParams();
  const { t } = useTranslation();
  const toast = useToast();
  const base = useAreaBase();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const validTab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'all';
  const urlQ = params.get('q') || '';
  const urlPage = Math.max(1, Number(params.get('page')) || 1);

  // Remembered while the page is open (changing one redraws it): tab, search, query, page, selected, rejectOpen,
  // shortlistOpen, remarks, ….
  const [tab, setTabState] = useState(validTab);
  const [search, setSearch] = useState(urlQ);
  const [query, setQueryState] = useState(urlQ);
  const [page, setPageState] = useState(urlPage);
  const [selected, setSelected] = useState([]);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [shortlistOpen, setShortlistOpen] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [exportState, setExportState] = useState('idle');
  const [exportProgress, setExportProgress] = useState(null);
  const [result, setResult] = useState(null);



  // ==========================================================================
  // TAB, SEARCH AND PAGE (KEPT IN THE URL)
  // ==========================================================================
  // Keeps the tab, search and page in the address bar, so the back button and shared links work.
  const syncUrl = (nextTab, nextQ, nextPage) => {
    const next = new URLSearchParams();
    if (nextTab && nextTab !== 'all') next.set('tab', nextTab);
    if (nextQ) next.set('q', nextQ);
    if (nextPage > 1) next.set('page', String(nextPage));
    setParams(next, { replace: true });
  };


  // A new tab or search always starts again at page 1.
  const setTab = (nextTab) => {
    setTabState(nextTab);
    setPageState(1);
    syncUrl(nextTab, query, 1);
  };


  const setQuery = (nextQ) => {
    setQueryState(nextQ);
    setPageState(1);
    syncUrl(tab, nextQ, 1);
  };


  const setPage = (next) => {
    setPageState(next);
    syncUrl(tab, query, next);
  };


  const filters = TABS.find(([k]) => k === tab)[1];

  // Load the data from the server: GET /api/programs/{programId}/applications
  const { data, error, loading, reload } = useApi(`/programs/${programId}/applications`, { ...filters, search: query || undefined, page, limit: PAGE, sort: 'rank' });

  // Load the data from the server: GET /api/programs/{programId}
  const program = useApi(`/programs/${programId}`);
  const p = program.data?.program ?? program.data;


  // Runs when the page opens and when tab, query, programId, page changes.
  useEffect(() => { setSelected([]); }, [tab, query, programId, page]);



  // ==========================================================================
  // CHOOSE ROWS
  // ==========================================================================
  const rows = data?.applications || [];
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));



  // CODE SEGMENT 287 - a "select all" tick box.
  const toggleAll = () => setSelected((s) => (s.length === rows.length ? [] : rows.map((r) => Number(r.id))));

  const selectedNames = rows.filter((r) => selected.includes(Number(r.id))).map((r) => displayName(r.student.name));



  // ==========================================================================
  // ACTIONS FOR THE CHOSEN ROWS
  // CODE SEGMENT 288 - one request for many chosen rows.
  // ==========================================================================
  // The server handles each applicant separately, so some can be skipped: res.counts has updated and skipped.
  const bulk = async (decision, ids = selected) => {
    setBusy(true);

    try {
      const res = await api(`/programs/${programId}/bulk-decide`, {
        method: 'POST',
        body: { application_ids: ids, decision, ...(decision === 'reject' ? { remarks: remarks.trim() } : {}) },
      });

      setResult(res);
      toast(t('review:queue.bulkDone', { updated: formatNumber(res.counts.updated), skipped: formatNumber(res.counts.skipped) }));

      if (decision === 'reject') {
        setSelected([]);
        setRejectOpen(false);
        setRemarks('');
      }

      reload();
    } catch (err) {
      toast(errorText(err, t), 'bad');
    } finally {
      setBusy(false);
    }
  };


  // UX-20: Bulk shortlist confirmation + 6s Undo window matching other decisions.
  const queueBulkShortlist = () => {
    const ids = [...selected];
    const count = ids.length;
    setShortlistOpen(false);
    setSelected([]);
    const cancel = holdDecision(ids, 6000, () => bulk('shortlist', ids));

    toast(
      t('review:queue.bulkUndoShortlist', { count, n: formatNumber(count) }),
      'good',
      {
        duration: 6000,
        action: {
          label: t('review:decide.undo.action'),
          onClick: () => { if (cancel()) setSelected(ids); },
        },
      },
    );
  };



  // ==========================================================================
  // EXPORT TO CSV
  // ==========================================================================
  const escapeCsvCell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };



  // CODE SEGMENT 289 - make a CSV in the browser, page by page, with progress.
  // LIVE-EDIT new CSV column: add the heading to the first array and the value at the same position in the row array.
  const exportShortlist = async () => {
    if (exportState === 'working') return;
    setExportState('working');
    setExportProgress(0);

    // Try it; if the server refuses, show the message.
    try {
      const all = [];
      let pNum = 1;
      let total = Infinity;
      let estPages = 1;

      while (all.length < total && pNum <= 50) {
        // eslint-disable-next-line no-await-in-loop
        const res = await api(`/programs/${programId}/applications`, {
          query: { status: 'shortlisted', page: pNum, limit: 100, sort: 'rank' },
        });

        // Load page after page until everything is here.
        const batch = res.applications || [];
        all.push(...batch);
        total = Number(res.total ?? all.length);
        estPages = Math.max(1, Math.ceil(total / 100));
        setExportProgress(Math.min(1, pNum / estPages));
        if (batch.length < 100) break;
        pNum += 1;
      }

      // Build the CSV file: the titles first, then one line for every student.
      const lines = [['rank', 'name', 'email', 'score', 'merit', 'need', 'attendance'].join(',')].concat(
        all.map((a) => {
          const [m, n, at] = scoreParts(a.breakdown);
          return [a.rank, displayName(a.student.name), a.student.email, Number(a.score).toFixed(1), m.points, n.points, at.points]
            .map(escapeCsvCell)
            .join(',');
        }),
      );

      // Let the browser download the text as a file.
      const url = URL.createObjectURL(new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `shortlist-programme-${programId}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      setExportState('done');
      setTimeout(() => { setExportState('idle'); setExportProgress(null); }, 1500);
    } catch (err) {
      setExportState('error');
      setExportProgress(null);
      toast(errorText(err, t), 'bad');
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Review queue", with the button "Ranking weights", "Waitlist" beside it. */}
      <PageHeader
        title={t('nav.reviewQueue')}
        subtitle={data && p ? t('review:queue.subtitle', { total: formatNumber(data.total), seats: formatNumber(p.seats_available ?? p.seats) }) : ' '}
        actions={(
          <>
            <ProgrammeSelect value={programId} onChange={(id) => id && navigate(`${base}/review/${id}`)} />
            <Button variant="outline" size="sm" to={`${base}/review/${programId}/weights`}><Icon name="sliders" /> {t('review:queue.weights')}</Button>
            <Button variant="outline" size="sm" to={`${base}/review/${programId}/waitlist`}>{t('review:queue.waitlist')}</Button>

            <ProgressButton
              size="sm"
              icon="download"
              state={exportState}
              progress={exportProgress}
              label={t('review:queue.export')}
              onClick={exportShortlist}
            />
          </>
        )}
      />

      {/* Tabs: the chosen one is kept in `tab`. */}
      <Tabs className="mb-4" value={tab} onChange={setTab}
        tabs={TABS.map(([k]) => ({ value: k, label: k === 'conflicts' ? `⚠ ${t('review:queue.conflicts')}` : k === 'all' ? t('review:common.all') : t(`status.${k}`), count: k === tab && data ? formatNumber(data.total) : undefined }))} />

      {/* Buttons: "Bulk shortlist", "Bulk reject". */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form onSubmit={(e) => { e.preventDefault(); setQuery(search.trim()); }} className="w-full max-w-xs">
          <SearchInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('review:queue.search')} aria-label={t('review:queue.search')} />
        </form>
        {query && <Chip active onClick={() => { setSearch(''); setQuery(''); }}>{query} <Icon name="x" className="h-3 w-3" /></Chip>}

        {/* Buttons: "Bulk shortlist", "Bulk reject". Only if `selected.length > 0`. */}
        {selected.length > 0 && (
        <div className="ml-auto flex animate-[pop-in_140ms_ease-out] items-center gap-2 rounded-full bg-sage-soft py-1 pl-4 pr-1">
          <span className="text-sm font-medium">{t('review:queue.selected', { n: formatNumber(selected.length) })}</span>
          <Button size="sm" variant="outline" disabled={!selected.length} loading={busy && !rejectOpen} onClick={() => setShortlistOpen(true)}>{t('review:queue.bulkShortlist')}</Button>
          <Button size="sm" variant="danger-outline" disabled={!selected.length} onClick={() => setRejectOpen(true)}>{t('review:queue.bulkReject')}</Button>
        </div>
        )}
      </div>

      {/* Message box: "… applicants were skipped". Only if `result.skipped.length > 0`. */}
      {result?.skipped?.length > 0 && (
        <Banner tone="warn" className="mb-4" title={t('review:queue.skippedTitle', { n: formatNumber(result.skipped.length) })}
          actionInline action={<button type="button" onClick={() => setResult(null)} aria-label={t('actions.close')}><Icon name="x" /></button>}>
          {result.skipped.map((s) => `#${s.id}: ${s.message || s.reason}`).join(' · ')}
        </Banner>
      )}

      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && !loading && data && rows.length === 0 && <EmptyState icon="user" title={t('review:queue.empty')} body={t('review:queue.emptyBody')} action={<Button variant="outline" to={`${base}/programmes`}>{t('nav.programmes')}</Button>} />}



      {/* CODE SEGMENT 290 - (table) Still loading: show grey placeholders. */}
      {/* Also copy from this page: error, rows, loading, data, selected, toggleAll, toggle, base, page, setPage,
          pages. */}
      {!error && (rows.length > 0 || (loading && !data)) && (
        <SkeletonHandoff loading={loading && !data} skeleton={<SkeletonRows rows={6} />}>

          {/* Desktop table */}
          <Card className="relative hidden overflow-x-auto lg:block">
            {/* Table with the columns "Rank", "Applicant", "CGPA / GPA", "Attendance", "Need", "Score breakdown",
                "Total", "Status", "Actions". */}
            <table className="w-full min-w-[900px] text-sm">
              <caption className="sr-only">{t('nav.reviewQueue')}</caption>

              <thead className="bg-sage-soft/70">
                <tr className="label-caps text-left">
                  <th scope="col" className="w-10 py-3 pl-4"><input type="checkbox" aria-label={t('review:queue.selectAll')} checked={rows.length > 0 && selected.length === rows.length} onChange={toggleAll} className="h-4 w-4 accent-leaf" /></th>
                  <th scope="col">{t('review:queue.col.rank')}</th><th scope="col">{t('review:queue.col.applicant')}</th><th scope="col">{t('review:queue.col.cgpa')}</th>
                  <th scope="col">{t('review:queue.col.attendance')}</th><th scope="col">{t('review:queue.col.need')}</th><th scope="col">{t('review:queue.col.breakdown')}</th>
                  <th scope="col">{t('review:queue.col.total')}</th><th scope="col">{t('review:queue.col.status')}</th><th scope="col"><span className="sr-only">{t('review:queue.actionsCol')}</span></th>
                </tr>
              </thead>

              {/* One table row for every item in `rows`. */}
              <tbody className="divide-y divide-line">
                {rows.map((a) => {
                  const [merit, need, att] = scoreParts(a.breakdown);
                  const rawAtt = a.breakdown?.attendance;
                  const hasAtt = rawAtt?.attendance_pct != null || (rawAtt?.attendance_pct === undefined && rawAtt?.normalized != null);
                  const id = Number(a.id);


                  // What is shown on the screen.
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
          <div className="space-y-3 lg:hidden">
            {/* One card for every item in `rows`. */}
            {rows.map((a) => {
              const id = Number(a.id);


              // What is shown on the screen: card that shows "Open".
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

          {/* The part that shows "Showing … of …". */}
          <div className="mt-4 flex items-center justify-between text-sm text-muted">
            <span>{t('review:queue.showing', { n: formatNumber(rows.length), total: formatNumber(data?.total ?? 0) })}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" aria-label={t('review:queue.prevPage')} disabled={page <= 1} onClick={() => setPage(page - 1)}><Icon name="chevronLeft" className="h-3.5 w-3.5" /></Button>
              <span className="self-center tabular-nums">{formatNumber(page)} / {formatNumber(pages)}</span>
              <Button size="sm" variant="outline" aria-label={t('review:queue.nextPage')} disabled={page >= pages} onClick={() => setPage(page + 1)}><Icon name="chevronRight" className="h-3.5 w-3.5" /></Button>
            </div>
          </div>
        </SkeletonHandoff>
      )}
      {/* END OF COPY (table) */}



      {/* CODE SEGMENT 291 - (pop-up) Pop-up window. Open when `shortlistOpen` is true. Buttons: "Cancel", "Bulk shortlist". */}
      {/* Also copy from this page: shortlistOpen, setShortlistOpen, selected, queueBulkShortlist, selectedNames. */}
      <Dialog open={shortlistOpen} onClose={() => setShortlistOpen(false)} icon="check" tone="good"
        title={t('review:queue.bulkShortlistTitle', { count: selected.length, n: formatNumber(selected.length) })}
        footer={(
          <>
            <Button variant="outline" onClick={() => setShortlistOpen(false)}>{t('actions.cancel')}</Button>
            <Button onClick={queueBulkShortlist}>{t('review:queue.bulkShortlist')}</Button>
          </>
        )}>
        <p className="text-sm text-muted">{t('review:queue.bulkShortlistBody')}</p>

        {/* One list item for every item in `selectedNames.slice(0, 4`. Only if `selectedNames.length > 0`. */}
        {selectedNames.length > 0 && (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-forest">
            {selectedNames.slice(0, 4).map((nm) => <li key={nm}>{nm}</li>)}
            {selectedNames.length > 4 && (
              <li className="text-muted">{t('review:queue.bulkShortlistMore', { n: formatNumber(selectedNames.length - 4) })}</li>
            )}
          </ul>
        )}
      </Dialog>
      {/* END OF COPY (pop-up) */}



      {/* CODE SEGMENT 292 - (pop-up) Pop-up window: "Reject … applicants?". Open when `rejectOpen` is true. Buttons:
          "Cancel", "Bulk reject". */}
      {/* Also copy from this page: rejectOpen, setRejectOpen, remarks, selected, busy, bulk, setRemarks. */}
      <Dialog open={rejectOpen} onClose={() => setRejectOpen(false)} dirty={remarks.trim().length > 0} dismissible={remarks.trim().length === 0} icon="alert" tone="bad"
        title={t('review:queue.bulkRejectTitle', { count: selected.length, n: formatNumber(selected.length) })}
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

        {/* One button for every item in `REJECT_CHIPS`. */}
        <div className="mt-3 flex flex-wrap gap-2">
          {REJECT_CHIPS.map((c) => <Chip key={c} onClick={() => setRemarks(t(`review:decide.chip.${c}`))}>{t(`review:decide.chipLabel.${c}`)}</Chip>)}
        </div>
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </>
  );
}
