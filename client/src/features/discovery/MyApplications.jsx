/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ① Scholarship Discovery & Application
 * FR: FR-DA-06 (My applications with status tabs)
 * FIGMA: R1-9 My applications
 * API: GET /api/discovery/applications
 * PURPOSE: Every application (incl. drafts) with status tabs + counts, the
 *          interview time or rank under the status pill, and a View action.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, PageHeader, Photo, Pill, StatusPill, Tabs } from '../../common/components/ui.jsx';
import { EmptyState, ErrorState, SkeletonRows } from '../../common/components/Feedback.jsx';
import { appCode, displayName, formatDate, formatDateTime, formatNumber } from '../../common/lib/format.js';

const TABS = [
  ['all', () => true],
  ['draft', (a) => a.status === 'draft'],
  ['under_review', (a) => a.status === 'submitted' || a.status === 'under_review'],
  ['shortlisted', (a) => a.status === 'shortlisted' && !a.interview_at],
  ['interview', (a) => Boolean(a.interview_at) && a.status === 'shortlisted'],
  ['approved', (a) => a.status === 'approved'],
  ['waitlisted', (a) => a.status === 'waitlisted'],
  ['rejected', (a) => a.status === 'rejected'],
  ['withdrawn', (a) => a.status === 'withdrawn'],
];

export default function MyApplications() {
  const { t } = useTranslation();
  const [tab, setTab] = useState('all');
  const { data, error, loading, reload } = useApi('/discovery/applications', { limit: 100 });
  const items = data?.items || [];
  const count = (key) => items.filter(TABS.find(([k]) => k === key)[1]).length;
  const visible = items.filter(TABS.find(([k]) => k === tab)[1]);

  const subtitle = data ? t('discovery:myapps.subtitle', {
    total: formatNumber(items.length),
    shortlisted: formatNumber(count('shortlisted') + count('interview')),
    interviews: formatNumber(count('interview')),
  }) : ' ';

  return (
    <>
      <PageHeader title={t('nav.myApplications')} subtitle={subtitle} />
      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        tabs={TABS.map(([key]) => ({ value: key, label: key === 'all' ? t('discovery:myapps.all') : t(`status.${key}`), count: data ? formatNumber(count(key)) : undefined }))}
      />
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={4} />}
      {!error && !loading && visible.length === 0 && (
        <EmptyState icon="file" title={t('discovery:myapps.emptyTitle')} body={t('discovery:myapps.emptyBody')}
          action={<Button to="/student/scholarships">{t('nav.findScholarships')}</Button>} />
      )}
      <div className="space-y-3">
        {visible.map((a) => {
          const pillStatus = a.interview_at && a.status === 'shortlisted' ? 'interview' : a.status;
          const sub = a.interview_at && a.status === 'shortlisted' ? formatDateTime(a.interview_at)
            : a.rank ? t('discovery:myapps.rank', { rank: formatNumber(a.rank) })
              : a.status === 'draft' ? t('discovery:myapps.notSubmitted') : null;
          const href = a.status === 'draft' ? `/student/apply/${a.program_id}` : `/student/applications/${a.id}`;
          return (
            <Card key={a.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
              <Photo className="h-16 w-full shrink-0 rounded-xl sm:w-24" />
              <div className="min-w-0 flex-1">
                <p className="eyebrow">{displayName(a.provider_name)}</p>
                <p className="mt-0.5 text-lg font-semibold">{a.program_title}</p>
                <p className="mt-0.5 text-xs text-muted">
                  <span className="font-mono">{appCode(a.id, a.submitted_at || a.created_at)}</span>
                  {a.submitted_at && <> · {t('discovery:myapps.submitted', { date: formatDate(a.submitted_at) })}</>}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-center">
                  <StatusPill status={pillStatus} />
                  {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
                </div>
                <Button size="sm" variant={pillStatus === 'interview' || a.status === 'draft' ? 'primary' : 'outline'} to={href}>
                  {a.status === 'draft' ? t('discovery:myapps.continue') : t('actions.view')}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
      {items.some((a) => a.status === 'draft') && tab === 'all' && (
        <p className="mt-4 text-xs text-muted"><Pill tone="neutral">{t('status.draft')}</Pill> {t('discovery:myapps.draftNote')}</p>
      )}
    </>
  );
}
