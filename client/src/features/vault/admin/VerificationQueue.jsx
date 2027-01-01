/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑤ Document Vault with OCR Verification
 * FR: FR-DV-05 (admin verification queue)
 * FIGMA: H1-8 Admin verification queue
 * API: GET /api/documents/queue
 * PURPOSE: Pending documents oldest-first with stat cards (pending, OCR
 *          mismatch, overdue > 48 h, verified today), kind / status /
 *          mismatch filters, student search, and a Review action per row.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../../common/api/useApi.js';
import { EmptyState, ErrorState, SkeletonRows } from '../../../common/components/Feedback.jsx';
import { Button, Card, Chip, PageHeader, Pill, SearchInput, StatCard } from '../../../common/components/ui.jsx';
import { formatDateTime, formatNumber } from '../../../common/lib/format.js';
import { DocStatusPill, KINDS } from '../vaultUi.jsx';






// ============================================================================
// ADMIN: LIST OF DOCUMENTS TO CHECK
// ============================================================================
const hoursSince = (d) => Math.floor((Date.now() - new Date(d).getTime()) / 36e5);




// CODE SEGMENT 317 - an admin table with filters, sorting, search and pages.
export default function VerificationQueue() {
  const { t } = useTranslation();
  // Remembered while the page is open (changing one redraws it): kind, status, mismatchOnly, sort, search, page.
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [mismatchOnly, setMismatchOnly] = useState(false);
  const [sort, setSort] = useState('oldest');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const query = { kind, status, mismatch: mismatchOnly ? 'true' : '', sort, search, page, limit: 20 };

  // Load the data from the server: GET /api/documents/queue
  const { data, error, loading, reload } = useApi('/documents/queue', query);
  const c = data?.counts || {};
  const items = data?.items || [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  // Every filter change also goes back to page 1, because page 5 may not exist any more.
  const set = (fn) => (v) => { fn(v); setPage(1); };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Verification queue", with the button "Review next" beside it. */}
      <PageHeader
        title={t('vault:queue.title')}
        subtitle={t('vault:queue.subtitle')}
        actions={items[0] && <Button to={`/admin/documents/${items[0].id}`}>{t('vault:queue.reviewNext')}</Button>}
      />



      {/* CODE SEGMENT 318 - (number cards) Number cards: "Pending", "OCR mismatch", "Overdue > 48 h", "Verified today". */}
      {/* Also copy from this page: data, c. */}
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label={t('vault:queue.pending')} value={data ? formatNumber(c.pending) : '—'} />
        <StatCard label={t('vault:queue.mismatched')} value={data ? formatNumber(c.mismatched) : '—'} hintTone="warn" hint={t('vault:queue.mismatchedHint')} />
        <StatCard label={t('vault:queue.overdue')} value={data ? formatNumber(c.overdue_48h) : '—'} hintTone="bad" hint={t('vault:queue.overdueHint')} />
        <StatCard label={t('vault:queue.verifiedToday')} value={data ? formatNumber(c.verified_today) : '—'} hintTone="good" />
      </div>
      {/* END OF COPY (number cards) */}

      {/* The part that shows "Mismatch only". */}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <SearchInput className="lg:w-80 lg:shrink-0" placeholder={t('vault:queue.search')} aria-label={t('vault:queue.search')} value={search}
          onChange={(e) => set(setSearch)(e.target.value)} />
        <Chip className="self-start lg:self-auto" active={mismatchOnly} onClick={() => set(setMismatchOnly)(!mismatchOnly)}>{t('vault:queue.mismatchOnly')}</Chip>

        {/* The part that shows "All types". */}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:ml-auto">
          <select className="input min-h-[36px] py-1.5 text-xs sm:w-auto sm:min-w-[9rem]" value={kind} onChange={(e) => set(setKind)(e.target.value)} aria-label={t('vault:queue.allKinds')}>
            <option value="">{t('vault:queue.allKinds')}</option>
            {KINDS.map((k) => <option key={k} value={k}>{t(`vault:kind.${k}`)}</option>)}
          </select>

          {/* Dropdown "Status": its value is kept in `status`. */}
          <select className="input min-h-[36px] py-1.5 text-xs sm:w-auto sm:min-w-[9rem]" value={status} onChange={(e) => set(setStatus)(e.target.value)} aria-label={t('vault:queue.status')}>
            <option value="">{t('vault:queue.openItems')}</option>
            {['pending', 'action_required', 'verified', 'rejected'].map((s) => <option key={s} value={s}>{t(`vault:status.${s}`)}</option>)}
          </select>
          <select className="input min-h-[36px] py-1.5 text-xs sm:w-auto sm:min-w-[8rem]" value={sort} onChange={(e) => set(setSort)(e.target.value)} aria-label={t('vault:queue.sort')}>
            <option value="oldest">{t('vault:queue.oldest')}</option>
            <option value="newest">{t('vault:queue.newest')}</option>
          </select>
        </div>
      </div>

      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={6} />}
      {!error && !loading && items.length === 0 && (
        <EmptyState icon="check" title={t('vault:queue.emptyTitle')} body={t('vault:queue.emptyBody')} />
      )}

      {/* The main content (shown when the data is here). Only if `!error && !loading && items.length > 0`. */}
      {!error && !loading && items.length > 0 && (
        <>
          {/* table on desktop, stacked cards on mobile (DESIGN §6) */}
          <Card className="hidden overflow-x-auto md:block">



            {/* CODE SEGMENT 319 - (table) Table with the columns "Student", "Document", "Uploaded", "OCR check", "Waiting",
                "Status". */}
            {/* Also copy from this page: items. */}
            <table className="w-full text-sm">
              <thead className="bg-sage-soft/60 text-left text-xs uppercase tracking-wide text-forest/70">
                <tr>
                  <th className="px-4 py-3">{t('vault:queue.col.student')}</th>
                  <th className="px-4 py-3">{t('vault:queue.col.document')}</th>
                  <th className="px-4 py-3">{t('vault:queue.col.uploaded')}</th>
                  <th className="px-4 py-3">{t('vault:queue.col.ocr')}</th>
                  <th className="px-4 py-3">{t('vault:queue.col.waiting')}</th>
                  <th className="px-4 py-3">{t('vault:queue.col.status')}</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>

              {/* One table row for every item in `items`. */}
              <tbody>
                {items.map((d) => {
                  const h = hoursSince(d.created_at);
                  const overdue = h > 48 && ['pending', 'action_required'].includes(d.status);


                  // What is shown on the screen.
                  return (
                    <tr key={d.id} className="border-t border-line">
                      <td className="px-4 py-3"><p className="font-semibold">{d.student.name}</p><p className="text-xs text-muted">{d.student.email}</p></td>
                      <td className="px-4 py-3">{t(`vault:kind.${d.kind}`)}</td>
                      <td className="px-4 py-3 text-muted">{formatDateTime(d.created_at)}</td>
                      <td className="px-4 py-3">
                        {/* Two versions: the first if `d.mismatch_count > 0`, otherwise the second. */}
                        {d.mismatch_count > 0
                          ? <Pill tone="warn" icon="alert">{t('vault:queue.mismatchCount', { count: d.mismatch_count })}</Pill>
                          : <Pill tone="good" icon="check">{t('vault:queue.allMatch')}</Pill>}
                      </td>
                      <td className={overdue ? 'px-4 py-3 font-semibold text-danger' : 'px-4 py-3 text-muted'}>
                        {/* Two versions: the first if `h >= 24`, otherwise the second. */}
                        {h >= 24 ? t('vault:queue.days', { n: formatNumber(Math.floor(h / 24)) }) : t('vault:queue.hours', { n: formatNumber(h) })}
                      </td>
                      <td className="px-4 py-3">{overdue ? <Pill tone="bad" dot>{t('vault:queue.overdueTag')}</Pill> : <DocStatusPill status={d.status} />}</td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant={d.mismatch_count || overdue ? 'primary' : 'outline'} to={`/admin/documents/${d.id}`}>{t('vault:queue.review')}</Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {/* END OF COPY (table) */}
          </Card>



          {/* CODE SEGMENT 320 - (list) One card for every item in `items`. Only on small screens (phones). */}
          {/* Also copy from this page: items. */}
          <div className="space-y-3 md:hidden">
            {items.map((d) => (
              <Card key={d.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="font-semibold">{d.student.name}</p><p className="text-xs text-muted">{t(`vault:kind.${d.kind}`)} · {formatDateTime(d.created_at)}</p></div>
                  <DocStatusPill status={d.status} />
                </div>

                {/* The part that shows "Review". */}
                <div className="mt-3 flex items-center justify-between">
                  {d.mismatch_count > 0 ? <Pill tone="warn" icon="alert">{t('vault:queue.mismatchCount', { count: d.mismatch_count })}</Pill> : <Pill tone="good" icon="check">{t('vault:queue.allMatch')}</Pill>}
                  <Button size="sm" to={`/admin/documents/${d.id}`}>{t('vault:queue.review')}</Button>
                </div>
              </Card>
            ))}
          </div>
          {/* END OF COPY (list) */}

          {/* Buttons: "Previous", "Next". Only if `pages > 1`. */}
          {pages > 1 && (
            <div className="mt-4 flex items-center justify-between text-sm text-muted">
              <span>{t('vault:queue.showing', { n: formatNumber(items.length), total: formatNumber(data.total) })}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('vault:queue.prev')}</Button>
                <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('actions.next')}</Button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
