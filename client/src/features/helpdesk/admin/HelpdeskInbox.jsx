/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑥ AI Assistant & Help Desk
 * FR: FR-AI-03 (admin help desk queue)
 * FIGMA: H2-5 Admin help desk inbox
 * API: GET /api/tickets
 * PURPOSE: All tickets ordered open → in progress → resolved, high priority
 *          first; stat cards (open, in progress, overdue > 48 h, average
 *          rating); filters by status, category, priority and assignee.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../../common/api/useApi.js';
import { EmptyState, ErrorState, SkeletonRows } from '../../../common/components/Feedback.jsx';
import { Button, Card, Chip, PageHeader, Pill, StatCard } from '../../../common/components/ui.jsx';
import { formatDateTime, formatNumber } from '../../../common/lib/format.js';
import { CATEGORIES, PriorityPill, STATUSES, TicketStatusPill, ticketCode } from '../helpdeskUi.jsx';






// ============================================================================
// ADMIN INBOX
// CODE SEGMENT 252 - an admin list with count cards, several filters and links to a detail page.
// ============================================================================
export default function HelpdeskInbox() {
  const { t } = useTranslation();
  // Remembered while the page is open (changing one redraws it): status, category, priority, assignee.
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState('');
  const [assignee, setAssignee] = useState('');

  // Load the data from the server: GET /api/tickets
  const { data, error, loading, reload } = useApi('/tickets', { status, category, priority, assignee, limit: 50 });
  const c = data?.counts || {};
  const items = data?.items || [];



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Help desk", with the button "Everyone's tickets" / "Assigned to me" beside it. */}
      <PageHeader title={t('helpdesk:inbox.title')} subtitle={t('helpdesk:inbox.subtitle')}
        actions={<Button variant="outline" onClick={() => setAssignee(assignee === 'me' ? '' : 'me')}>{assignee === 'me' ? t('helpdesk:inbox.everyone') : t('helpdesk:inbox.mine')}</Button>} />



      {/* CODE SEGMENT 253 - (number cards) Number cards: "Open", "In progress", "Overdue", "Average rating". */}
      {/* Also copy from this page: data, c. */}
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label={t('helpdesk:status.open')} value={data ? formatNumber(c.open) : '—'} />
        <StatCard label={t('helpdesk:status.in_progress')} value={data ? formatNumber(c.in_progress) : '—'} />
        <StatCard label={t('helpdesk:inbox.overdue')} value={data ? formatNumber(c.overdue) : '—'} hint={t('helpdesk:inbox.overdueHint')} hintTone="bad" />
        <StatCard label={t('helpdesk:inbox.rating')} value={data && c.avg_rating ? `${formatNumber(c.avg_rating, 1)} ★` : '—'} />
      </div>
      {/* END OF COPY (number cards) */}



      {/* CODE SEGMENT 254 - (filters) Filter buttons: "All", "Unassigned", "High priority", and a dropdown. */}
      {/* Also copy from this page: status, setStatus, assignee, setAssignee, priority, setPriority, category,
          setCategory. */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
          <Chip active={!status} onClick={() => setStatus('')}>{t('helpdesk:tickets.all')}</Chip>
          {STATUSES.map((s) => <Chip key={s} active={status === s} onClick={() => setStatus(s)}>{t(`helpdesk:status.${s}`)}</Chip>)}
          <Chip active={assignee === 'unassigned'} onClick={() => setAssignee(assignee === 'unassigned' ? '' : 'unassigned')}>{t('helpdesk:inbox.unassigned')}</Chip>
          <span className="mx-1 h-5 w-px bg-line" aria-hidden />
          <Chip active={priority === 'high'} onClick={() => setPriority(priority === 'high' ? '' : 'high')}>{t('helpdesk:inbox.highOnly')}</Chip>

          {/* Dropdown "Category": its value is kept in `category`. */}
          <select className="input min-h-[36px] py-1.5 text-xs sm:ml-auto sm:w-auto sm:min-w-[11rem]" value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t('helpdesk:inbox.col.category')}>
            <option value="">{t('helpdesk:inbox.allCategories')}</option>
            {CATEGORIES.map((x) => <option key={x} value={x}>{t(`helpdesk:category.${x}`)}</option>)}
          </select>
      </div>
      {/* END OF COPY (filters) */}

      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={6} />}
      {!error && !loading && items.length === 0 && <EmptyState icon="check" title={t('helpdesk:inbox.emptyTitle')} body={t('helpdesk:inbox.emptyBody')} />}

      {/* The main content (shown when the data is here). Only if `!error && !loading && items.length > 0`. */}
      {!error && !loading && items.length > 0 && (
        <>
          {/* CODE SEGMENT 255 - (table) Table with the columns "Ticket", "Requester", "Category", "Priority", "Created",
              "Assignee", "Status". Only on bigger screens. */}
          {/* Also copy from this page: items. */}
          <Card className="hidden overflow-x-auto lg:block">
            <table className="w-full text-sm">
              <thead className="bg-sage-soft/60 text-left text-xs uppercase tracking-wide text-forest/70">
                <tr>
                  <th className="px-4 py-3">{t('helpdesk:inbox.col.ticket')}</th>
                  <th className="px-4 py-3">{t('helpdesk:inbox.col.requester')}</th>
                  <th className="px-4 py-3">{t('helpdesk:inbox.col.category')}</th>
                  <th className="px-4 py-3">{t('helpdesk:inbox.col.priority')}</th>
                  <th className="px-4 py-3">{t('helpdesk:inbox.col.created')}</th>
                  <th className="px-4 py-3">{t('helpdesk:inbox.col.assignee')}</th>
                  <th className="px-4 py-3">{t('helpdesk:inbox.col.status')}</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>

              {/* One table row for every item in `items`. */}
              <tbody>
                {items.map((tk) => (
                  <tr key={tk.id} className="border-t border-line">
                    <td className="px-4 py-3"><p className="font-semibold">{tk.subject}</p><p className="font-mono text-[11px] text-muted">{ticketCode(tk.id, tk.created_at)}</p></td>
                    <td className="px-4 py-3">{tk.user_name}</td>
                    <td className="px-4 py-3">{t(`helpdesk:category.${tk.category}`)}</td>
                    <td className="px-4 py-3"><PriorityPill priority={tk.priority} /></td>
                    <td className={tk.overdue ? 'px-4 py-3 font-semibold text-danger' : 'px-4 py-3 text-muted'}>
                      {formatDateTime(tk.created_at)}{tk.overdue && <span className="block text-[11px]">{t('helpdesk:inbox.overdueTag')}</span>}
                    </td>
                    <td className="px-4 py-3">{tk.assignee_name || <Pill>{t('helpdesk:inbox.unassigned')}</Pill>}</td>
                    <td className="px-4 py-3"><TicketStatusPill status={tk.status} /></td>
                    <td className="px-4 py-3 text-right"><Button size="sm" variant={tk.status === 'open' ? 'primary' : 'outline'} to={`/admin/helpdesk/${tk.id}`}>{t('actions.open')}</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {/* END OF COPY (table) */}



          {/* CODE SEGMENT 256 - (list) One card for every item in `items`. Only on small screens (phones). */}
          {/* Also copy from this page: items. */}
          <div className="space-y-3 lg:hidden">
            {items.map((tk) => (
              <Card key={tk.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="font-semibold">{tk.subject}</p><p className="text-xs text-muted">{tk.user_name} · {formatDateTime(tk.created_at)}</p></div>
                  <TicketStatusPill status={tk.status} />
                </div>

                {/* The part that shows "Open". */}
                <div className="mt-3 flex items-center justify-between">
                  <PriorityPill priority={tk.priority} />
                  <Button size="sm" to={`/admin/helpdesk/${tk.id}`}>{t('actions.open')}</Button>
                </div>
              </Card>
            ))}
          </div>
          {/* END OF COPY (list) */}
        </>
      )}
    </>
  );
}
