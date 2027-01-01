/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: FR-M3-01 Disbursement & Installment Tracking — provider/admin overview
 * API: GET /api/disbursements/scholars · GET /api/ledger · GET /api/ledger/verify
 * PURPOSE: Tab 1 "Scholars": programme fund cards (budget, paid out, left, still scheduled)
 *          and every approved scholar with schedule progress → opens the scholar page.
 *          Tab 2 "Ledger": the hash-chained ledger + "Verify ledger integrity", which walks
 *          the chain AND compares every payment record with the ledger, so a record changed
 *          directly in the database is named. Providers see their own programmes; admins all.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * tab        scholars or ledger
 * programId  the programme filter
 * q          what is typed in the search box
 * rows       the scholars shown, after the filters
 * funds      each programme's money: fund.total_fund, fund.remaining
 * totals     the numbers on the cards at the top
 * items      the ledger entries
 * page       which page of the ledger
 * result     the answer of the ledger check
 * checking   true = the ledger check is running
 * verify()   runs when "verify ledger" is pressed
 */

import { useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { Button, Card, PageHeader, Pill, ProgressBar, SearchInput, Select, StatCard, Tabs, cx } from '../../common/components/ui.jsx';
import { formatDate, formatDateTime, formatNumber, formatTaka, pct } from '../../common/lib/format.js';
import { MethodLabel } from './shared.jsx';










// ============================================================================
// SMALL PIECES
// ============================================================================
// Admin and provider use the same pages. This gives the right start of the link for each.
export function useBase() {
  const { pathname } = useLocation();
  return pathname.startsWith('/admin') ? '/admin' : '/provider';
}










// CODE SEGMENT 77 - a money card with used / left and a progress bar.
function FundCard({ fund }) {
  const { t } = useTranslation();
  const hasBudget = fund.total_fund > 0;
  const over = hasBudget && fund.still_scheduled > fund.remaining;



  // What is shown on the screen.
  return (
    <Card className="p-4">
      <p className="truncate text-sm font-semibold" title={fund.title}>{fund.title}</p>
      <p className="mt-1 text-2xl font-semibold">{hasBudget ? t('disbursements:funds.remaining', { amount: formatTaka(fund.remaining) }) : t('disbursements:funds.noBudget')}</p>
      {hasBudget && <ProgressBar className="mt-2" value={pct(fund.disbursed, fund.total_fund)} tone={over ? 'amber' : 'leaf'} />}
      <p className="mt-2 text-xs text-muted">
        {/* Two versions: the first if `hasBudget`, otherwise the second. */}
        {hasBudget ? t('disbursements:funds.of', { paid: formatTaka(fund.disbursed), total: formatTaka(fund.total_fund) }) : formatTaka(fund.disbursed)}
        {fund.still_scheduled > 0 && <> · {t('disbursements:funds.scheduled', { amount: formatTaka(fund.still_scheduled) })}</>}
      </p>
      {over && <p className="mt-1 flex items-center gap-1 text-xs text-amber-ink"><Icon name="alert" className="h-3.5 w-3.5" />{t('disbursements:funds.overcommitted')}</p>}
    </Card>
  );
}










function ScholarBadges({ s }) {
  const { t } = useTranslation();
  if (s.terminated) return <Pill tone="bad">{t('disbursements:student.status.ended')}</Pill>;
  if (s.installments === 0) return <Pill tone="warn" dot>{t('disbursements:badge.noSchedule')}</Pill>;



  // What is shown on the screen.
  return (
    <div className="flex flex-wrap gap-1">
      {s.overdue > 0 && <Pill tone="bad" dot>{t('disbursements:badge.overdue', { count: s.overdue })}</Pill>}
      {s.on_hold > 0 && <Pill tone="bad">{t('disbursements:badge.onHold')}</Pill>}
      {s.unconfirmed > 0 && <Pill tone="info">{t('disbursements:badge.unconfirmed', { count: s.unconfirmed })}</Pill>}



      {/* Two versions: the first if `s.paid === s.installments`, otherwise the second. Only if `s.overdue === 0
          && s.on_hold === 0`. */}
      {s.overdue === 0 && s.on_hold === 0 && (s.paid === s.installments
        ? <Pill tone="good" dot>{t('disbursements:badge.complete')}</Pill>
        : <Pill tone="good">{t('disbursements:badge.onTrack')}</Pill>)}
    </div>
  );
}










// ============================================================================
// TAB 1: SCHOLARS
// CODE SEGMENT 78 - a list page with a search box and a drop-down filter.
// ============================================================================
function ScholarsTab() {
  const { t } = useTranslation();
  const base = useBase();



  // Remembered while the page is open (changing one redraws it): programId, q.
  const [programId, setProgramId] = useState('');
  const [q, setQ] = useState('');



  // Load the data from the server: GET /api/disbursements/scholars
  const { data, error, loading, reload } = useApi('/disbursements/scholars', { program_id: programId || undefined });
  const funds = data?.funds || [];
  const totals = data?.totals || {};



  // Calculated again only when data, q changes.
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const all = data?.scholars || [];
    return needle ? all.filter((s) => `${s.student_name} ${s.program_title}`.toLowerCase().includes(needle)) : all;
  }, [data, q]);



  // Loading failed: show the error and a "try again" button.
  if (error) return <ErrorState error={error} onRetry={reload} />;



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* CODE SEGMENT 79 - (number cards) Number cards: "Approved scholars", "Without a schedule", "Overdue installments",
          "Disbursed so far". */}
      {/* Also copy from this page: totals. */}
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t('disbursements:stat.scholars')} value={formatNumber(totals.scholars || 0)} icon="graduation" />
        <StatCard label={t('disbursements:stat.noSchedule')} value={formatNumber(totals.without_schedule || 0)} icon="calendar" iconTone="warn" hint={t('disbursements:stat.noScheduleHint')} />
        <StatCard label={t('disbursements:stat.overdue')} value={formatNumber(totals.overdue || 0)} icon="clock" iconTone="bad" hint={t('disbursements:stat.overdueHint')} />
        <StatCard label={t('disbursements:stat.disbursed')} value={formatTaka(totals.disbursed || 0)} icon="wallet" iconTone="info"
          hint={totals.unconfirmed ? `${formatNumber(totals.unconfirmed)} · ${t('disbursements:stat.unconfirmed')}` : undefined} />
      </div>
      {/* END OF COPY (number cards) */}



      {/* Block "Programme funds". Only if `funds.length > 0`. */}
      {funds.length > 0 && (
        <section className="mb-6">
          <h2 className="label-caps mb-2">{t('disbursements:funds.title')}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {funds.map((f) => <FundCard key={f.id} fund={f} />)}
          </div>
        </section>
      )}



      {/* The part that shows "All programmes". */}
      <div className="mb-3 flex flex-wrap gap-2">
        <Select aria-label={t('disbursements:filters.allProgrammes')} className="w-full sm:w-auto sm:min-w-[220px]" value={programId} onChange={(e) => setProgramId(e.target.value)}>
          <option value="">{t('disbursements:filters.allProgrammes')}</option>
          {funds.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}
        </Select>



        {/* Search box. */}
        <SearchInput className="min-w-[220px] flex-1" placeholder={t('disbursements:filters.search')} aria-label={t('disbursements:filters.search')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>



      {/* Still loading: show grey placeholders. */}
      {loading && !data && <SkeletonRows rows={5} />}
      {data && (data.scholars || []).length === 0 && <EmptyState icon="graduation" title={t('disbursements:emptyTitle')} body={t('disbursements:emptyBody')} />}
      {data && (data.scholars || []).length > 0 && rows.length === 0 && <EmptyState icon="search" title={t('disbursements:noMatch')} />}



      {/* CODE SEGMENT 80 - (table) Table with the columns "Scholar", "Paid", "Next due", "Status", "Manage". Only if
          `rows.length > 0`. */}
      {/* Also copy from this page: rows, base. */}
      {rows.length > 0 && (
        <Card className="relative overflow-x-auto">
          {/* Table with the columns "Scholar", "Paid", "Next due", "Status", "Manage". */}
          <table className="stack-table w-full min-w-[820px] text-sm">
            <thead><tr className="label-caps border-b border-line text-left">
              <th className="px-4 py-3">{t('disbursements:col.scholar')}</th>
              <th className="px-4 py-3">{t('disbursements:col.progress')}</th>
              <th className="px-4 py-3">{t('disbursements:col.nextDue')}</th>
              <th className="px-4 py-3">{t('disbursements:col.status')}</th>
              <th className="px-4 py-3"><span className="sr-only">{t('disbursements:open')}</span></th>
            </tr></thead>



            {/* One table row for every item in `rows`. */}
            <tbody>
              {rows.map((s) => {
                const late = s.overdue > 0;



                // What is shown on the screen.
                return (
                  <tr key={s.application_id} className="border-b border-line last:border-0 hover:bg-cream/60">
                    <td className="px-4 py-3">
                      <Link to={`${base}/disbursements/${s.application_id}`} className="font-semibold hover:underline">{s.student_name}</Link>
                      <p className="text-xs text-muted">{s.program_title}</p>
                    </td>



                    <td className="px-4 py-3" data-label={t('disbursements:col.progress')}>
                      {/* Two versions: the first if `s.installments`, otherwise the second. */}
                      {s.installments ? (
                        <div className="ml-auto w-40 md:ml-0">
                          <div className="flex justify-between text-xs"><span className="font-semibold">{formatTaka(s.amount_paid)}</span><span className="text-muted">{t('disbursements:paidOf', { paid: s.paid, total: s.installments })}</span></div>
                          <ProgressBar className="mt-1" value={pct(s.paid, s.installments)} />
                        </div>
                      ) : <span className="text-xs text-muted">—</span>}
                    </td>
                    <td className={cx('px-4 py-3', late && 'font-semibold text-danger')} data-label={t('disbursements:col.nextDue')}>{s.next_due ? formatDate(s.next_due) : '—'}</td>
                    <td className="px-4 py-3" data-label={t('disbursements:col.status')}><ScholarBadges s={s} /></td>



                    {/* Button "Manage" / "Create schedule". */}
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant={s.installments ? 'outline' : 'primary'} to={`${base}/disbursements/${s.application_id}`}>
                        {s.installments ? t('disbursements:open') : t('disbursements:detail.createSchedule')}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      {/* END OF COPY (table) */}
    </>
  );
}










// ============================================================================
// RESULT OF THE LEDGER CHECK
// ============================================================================
export function VerifyResult({ result }) {
  const { t } = useTranslation();
  if (!result) return null;
  const fieldList = (fields) => fields.map((f) => t(`disbursements:ledger.field.${f}`, { defaultValue: f })).join(', ');



  if (result.ok) {



    // What is shown on the screen.
    return (
      <div role="status" className="mt-4 flex items-start gap-3 rounded-2xl border border-leaf/30 bg-sage-soft p-4">
        <Icon name="shield" className="mt-0.5 h-5 w-5 shrink-0 text-leaf" />
        <div>
          <p className="font-semibold text-forest">{t('disbursements:ledger.okTitle')}</p>
          <p className="text-sm text-forest/80">{t('disbursements:ledger.okBody', { entries: formatNumber(result.chain.entries), records: formatNumber(result.records_checked), when: formatDateTime(result.checked_at) })}</p>
        </div>
      </div>
    );
  }



  // What is shown on the screen.
  return (
    <div role="alert" className="mt-4 rounded-2xl border border-danger/30 bg-danger-soft p-4">
      <p className="flex items-center gap-2 font-semibold text-danger"><Icon name="alert" className="h-5 w-5" />{t('disbursements:ledger.badTitle')}</p>
      {!result.chain.ok && <p className="mt-2 text-sm text-danger">{t('disbursements:ledger.chainBroken', { id: result.chain.broken_at, reason: result.chain.reason })}</p>}



      {/* One list item for every item in `result.mismatches`. Only if `result.mismatches.length > 0`. */}
      {result.mismatches.length > 0 && (
        <>
          <p className="mt-3 text-sm font-semibold text-forest">{t('disbursements:ledger.mismatchTitle')}</p>



          {/* CODE SEGMENT 81 - (list) One list item for every item in `result.mismatches`. */}
          {/* Also copy from this page: result, fieldList. */}
          <ul className="mt-1 space-y-1.5">
            {result.mismatches.map((m) => (
              <li key={m.disbursement_id} className="rounded-xl bg-surface px-3 py-2 text-sm">
                <p className="font-medium">{t('disbursements:ledger.mismatch', { id: m.disbursement_id, student: m.student_name, program: m.program_title })}</p>
                <p className="text-xs text-danger">{m.problem === 'missing_from_ledger' ? t('disbursements:ledger.missing') : t('disbursements:ledger.fields', { fields: fieldList(m.fields) })}</p>
              </li>
            ))}
          </ul>
          {/* END OF COPY (list) */}
        </>
      )}
      {result.other_mismatches > 0 && <p className="mt-2 text-xs text-muted">{t('disbursements:ledger.otherMismatches', { count: result.other_mismatches })}</p>}
    </div>
  );
}










// ============================================================================
// TAB 2: LEDGER
// ============================================================================
const ENTRY_TONE = { disbursement: 'good', edit: 'warn', void: 'bad' };










// CODE SEGMENT 82 - a table with next / previous page buttons.
function LedgerTab() {
  const { t } = useTranslation();
  const toast = useToast();



  // Remembered while the page is open (changing one redraws it): page, checking, result.
  const [page, setPage] = useState(1);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);



  // Load the data from the server: GET /api/ledger
  const { data, error, loading, reload } = useApi('/ledger', { page, limit: 20 });
  const items = data?.items || [];
  const pages = Math.max(1, Math.ceil((data?.total || 0) / 20));



  // Sends GET /api/ledger/verify to the server.
  const verify = async () => {
    setChecking(true);



    try {
      setResult(await api('/ledger/verify'));
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      setChecking(false);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Card "Disbursement ledger". */}
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="font-semibold">{t('disbursements:ledger.title')}</h2>
            <p className="mt-1 text-sm text-muted">{t('disbursements:ledger.body')}</p>
          </div>
          <Button onClick={verify} loading={checking}><Icon name="shield" className="h-4 w-4" />{checking ? t('disbursements:ledger.verifying') : t('disbursements:ledger.verify')}</Button>
        </div>
        <VerifyResult result={result} />
      </Card>



      {/* CODE SEGMENT 83 - (table) Table with the columns "Entry", "Scholar", "Amount", "Method", "When", "Fingerprint". */}
      {/* Also copy from this page: error, reload, loading, data, items, pages, page, setPage. */}
      <div className="mt-5">
        {error && <ErrorState error={error} onRetry={reload} />}



        {/* Still loading: show grey placeholders. */}
        {!error && loading && !data && <SkeletonRows rows={6} />}
        {!error && data && items.length === 0 && <EmptyState icon="link" title={t('disbursements:ledger.empty')} />}



        {/* Table with the columns "Entry", "Scholar", "Amount", "Method", "When", "Fingerprint". Only if
            `items.length > 0`. */}
        {items.length > 0 && (
          <Card className="relative overflow-x-auto">
            {/* Table with the columns "Entry", "Scholar", "Amount", "Method", "When", "Fingerprint". */}
            <table className="stack-table w-full min-w-[860px] text-sm">
              <thead><tr className="label-caps border-b border-line text-left">
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">{t('disbursements:col.entry')}</th>
                <th className="px-4 py-3">{t('disbursements:col.scholar')}</th>
                <th className="px-4 py-3">{t('disbursements:col.amount')}</th>
                <th className="px-4 py-3">{t('disbursements:col.method')}</th>
                <th className="px-4 py-3">{t('disbursements:col.when')}</th>
                <th className="px-4 py-3">{t('disbursements:col.fingerprint')}</th>
              </tr></thead>



              {/* One table row for every item in `items`. */}
              <tbody>
                {items.map((e) => (
                  <tr key={e.id} className="border-b border-line last:border-0 align-top">
                    <td className="px-4 py-3 font-mono text-xs text-muted" data-label="#">{e.id}</td>
                    <td className="px-4 py-3" data-label={t('disbursements:col.entry')}>
                      <Pill tone={ENTRY_TONE[e.entry_type] || 'neutral'}>{t(`disbursements:entryType.${e.entry_type}`, { defaultValue: e.entry_type })}</Pill>
                      {e.payload?.reason && <p title={e.payload.reason} className="mt-1 line-clamp-3 text-left text-xs text-muted [clear:both] [overflow-wrap:anywhere] md:max-w-[220px]">“{e.payload.reason}”</p>}
                    </td>
                    <td className="px-4 py-3" data-label={t('disbursements:col.scholar')}><p className="font-medium">{e.student_name}</p><p className="text-xs text-muted">{e.program_title}</p></td>
                    <td className="px-4 py-3 font-semibold" data-label={t('disbursements:col.amount')}>{formatTaka(e.payload?.amount)}</td>
                    <td className="px-4 py-3" data-label={t('disbursements:col.method')}><MethodLabel method={e.payload?.method} /><p className="font-mono text-[11px] text-muted">{e.payload?.ref}</p></td>
                    <td className="px-4 py-3 text-xs" data-label={t('disbursements:col.when')}>{formatDateTime(e.created_at)}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-muted" data-label={t('disbursements:col.fingerprint')} title={`${e.hash}\n← ${e.prev_hash}`}>{e.hash.slice(0, 10)}…<br />← {e.prev_hash === 'GENESIS' ? 'GENESIS' : `${e.prev_hash.slice(0, 10)}…`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}



        {/* Buttons: "Previous", "Next". Only if `pages > 1`. */}
        {pages > 1 && (
          <div className="mt-3 flex items-center justify-end gap-2 text-sm">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>{t('disbursements:ledger.prev')}</Button>
            <span className="text-muted">{t('disbursements:ledger.page', { page, pages })}</span>
            <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>{t('disbursements:ledger.next')}</Button>
          </div>
        )}
      </div>
      {/* END OF COPY (table) */}
    </>
  );
}










// ============================================================================
// THE PAGE WITH TWO TABS
// CODE SEGMENT 84 - a page with tabs that stay after a refresh: the tab is kept in the URL.
// ============================================================================
export default function Disbursements() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'ledger' ? 'ledger' : 'scholars';



  // What is shown on the screen.
  return (
    <>
      {/* Page title "Disbursements". */}
      <PageHeader title={t('disbursements:title')} subtitle={t('disbursements:subtitle')} />
      <Tabs className="mb-5" value={tab} onChange={(v) => setParams(v === 'ledger' ? { tab: 'ledger' } : {}, { replace: true })}
        tabs={[{ value: 'scholars', label: t('disbursements:tabs.scholars') }, { value: 'ledger', label: t('disbursements:tabs.ledger') }]} />
      {tab === 'scholars' ? <ScholarsTab /> : <LedgerTab />}
    </>
  );
}
