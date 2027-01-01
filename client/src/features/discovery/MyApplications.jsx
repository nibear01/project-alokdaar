/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ① Scholarship Discovery & Application
 * FR: FR-DA-06 (My applications with status tabs)
 * FIGMA: R1-9 My applications
 * API: GET /api/discovery/applications
 * PURPOSE: Every application (incl. drafts) with status tabs + counts, the
 *          interview time or rank under the status pill, and a View action.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * items       ALL my applications
 * tab         the chosen tab
 * visible     only the applications of that tab
 * TABS        each tab's name and its rule
 * count(key)  how many applications are in a tab
 * a.status    submitted, under_review, shortlisted, approved, waitlisted, rejected ...
 * STEP_OF     which step of the progress line belongs to each status
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, cx, PageHeader, Pill, StatusPill, Tabs } from '../../common/components/ui.jsx';
import { EmptyState, ErrorState, SkeletonRows } from '../../common/components/Feedback.jsx';
import { appCode, displayName, formatDate, formatDateTime, formatNumber } from '../../common/lib/format.js';










// ============================================================================
// GROUPS AND STEPS
// ============================================================================
const hasInterview = (a) => Boolean(a.interview_at) && a.status === 'shortlisted';










// CODE SEGMENT 28 - a new tab: add one line with a key and a function that says which rows belong to it.
/** Four groups instead of one tab per status: easier to scan. */
const TABS = [
  ['all', () => true],
  ['active', (a) => ['submitted', 'under_review', 'shortlisted', 'waitlisted'].includes(a.status) && !hasInterview(a)],
  ['interviews', hasInterview],
  ['decided', (a) => ['approved', 'rejected', 'withdrawn'].includes(a.status)],
  ['drafts', (a) => a.status === 'draft'],
];










// Used for the header counts only.
const COUNTS = {
  shortlisted: (a) => a.status === 'shortlisted',
  interview: hasInterview,
};



/** Submitted → Review → Shortlist → Decision; index of the step reached. */
const STEP_OF = { submitted: 0, under_review: 1, shortlisted: 2, waitlisted: 3, approved: 3, rejected: 3 };
const DECISION_TONE = { approved: 'bg-leaf', rejected: 'bg-danger', waitlisted: 'bg-amber' };










// ============================================================================
// SMALL PIECES
// CODE SEGMENT 29 - a row of steps that shows how far something is.
// ============================================================================
function ProgressTrack({ status }) {
  const { t } = useTranslation();
  const reached = STEP_OF[status];
  if (reached == null) return null;
  const labels = [t('discovery:myapps.track.submitted'), t('discovery:myapps.track.review'), t('discovery:myapps.track.shortlist'), t('discovery:myapps.track.decision')];



  // What is shown on the screen: one list item for every item in `labels`.
  return (
    <ol className="mt-3 flex items-center gap-1.5" aria-label={t('discovery:myapps.track.label')}>
      {/* One list item for every item in `labels`. */}
      {labels.map((label, i) => {
        const done = i <= reached;
        const now = i === reached + 1; // the step the application is waiting on
        const color = now ? 'bg-amber bar-flow' : !done ? 'bg-line' : i === 3 ? DECISION_TONE[status] || 'bg-leaf' : 'bg-leaf';
        const here = now || (reached === 3 && i === 3);



        // What is shown on the screen.
        return (
          <li key={label} className="flex min-w-0 flex-1 flex-col gap-1" aria-current={here ? 'step' : undefined}>
            <span className={cx('h-1.5 rounded-full', color)} />
            <span className={cx('truncate text-[11px]', now ? 'font-semibold text-amber-ink' : here ? 'font-semibold text-forest' : done ? 'text-muted' : 'text-muted/60')}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}










const AVATAR_TONES = ['bg-sage-soft text-forest', 'bg-amber/20 text-amber-ink', 'bg-info-soft text-info', 'bg-forest text-amber'];










function ProviderAvatar({ name }) {
  const clean = displayName(name || '?');
  const initials = clean.split(/\s+/).filter((w) => /^[A-Za-zঀ-৿]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  const tone = AVATAR_TONES[[...clean].reduce((h, c) => h + c.charCodeAt(0), 0) % AVATAR_TONES.length];



  return (
    <span className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-xl font-display text-base font-semibold', tone)} aria-hidden>
      {initials}
    </span>
  );
}










// ============================================================================
// THE PAGE
// ============================================================================
export default function MyApplications() {
  const { t } = useTranslation();
  const [tab, setTab] = useState(() => {
    const want = new URLSearchParams(window.location.search).get('tab');
    return TABS.some(([k]) => k === want) ? want : 'all';
  });



  // Load the data from the server: GET /api/discovery/applications
  const { data, error, loading, reload } = useApi('/discovery/applications', { limit: 100 });
  const items = data?.items || [];
  const count = (key) => items.filter(TABS.find(([k]) => k === key)[1]).length;
  const countBy = (key) => items.filter(COUNTS[key]).length;
  const visible = items.filter(TABS.find(([k]) => k === tab)[1]);



  const subtitle = data ? t('discovery:myapps.subtitle', {
    total: formatNumber(items.length),
    shortlisted: formatNumber(countBy('shortlisted')),
    interviews: formatNumber(countBy('interview')),
  }) : ' ';



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "My applications". */}
      <PageHeader title={t('nav.myApplications')} subtitle={subtitle} />
      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        tabs={TABS.map(([key]) => ({ value: key, label: t(`discovery:myapps.tabs.${key}`), count: data ? formatNumber(count(key)) : undefined }))}
      />



      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={4} />}
      {!error && !loading && visible.length === 0 && (
        <EmptyState icon="file" title={t('discovery:myapps.emptyTitle')} body={t('discovery:myapps.emptyBody')}
          action={<Button to="/student/scholarships">{t('nav.findScholarships')}</Button>} />
      )}



      {/* CODE SEGMENT 30 - (list) One card for every item in `visible`. */}
      {/* Also copy from this page: visible. */}
      <div className="space-y-3">
        {visible.map((a) => {
          const pillStatus = a.interview_at && a.status === 'shortlisted' ? 'interview' : a.status;
          const sub = a.interview_at && a.status === 'shortlisted' ? formatDateTime(a.interview_at)
            : a.rank ? t('discovery:myapps.rank', { rank: formatNumber(a.rank) })
              : a.status === 'draft' ? t('discovery:myapps.notSubmitted') : null;
          const href = a.status === 'draft' ? `/student/apply/${a.program_id}` : `/student/applications/${a.id}`;



          // What is shown on the screen: card that shows "Continue" / "View".
          return (
            <Card key={a.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
              <ProviderAvatar name={a.provider_name} />



              <div className="min-w-0 flex-1">
                <p className="eyebrow">{displayName(a.provider_name)}</p>
                <p className="mt-0.5 text-lg font-semibold">{a.program_title}</p>
                <p className="mt-0.5 text-xs text-muted">
                  <span className="font-mono">{appCode(a.id, a.submitted_at || a.created_at)}</span>
                  {a.submitted_at && <> · {t('discovery:myapps.submitted', { date: formatDate(a.submitted_at) })}</>}
                </p>
                <ProgressTrack status={a.status} />
              </div>



              {/* Button "Continue" / "View" and the text around it. */}
              <div className="flex items-center justify-between gap-4">
                <div className="sm:text-center">
                  <StatusPill status={pillStatus} />
                  {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
                </div>
                <Button size="sm" variant={pillStatus === 'interview' || a.status === 'draft' ? 'primary' : 'outline'} to={href}>
                  {/* Two versions: the first if `a.status === 'draft'`, otherwise the second. */}
                  {a.status === 'draft' ? t('discovery:myapps.continue') : t('actions.view')}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
      {/* END OF COPY (list) */}



      {items.some((a) => a.status === 'draft') && tab === 'all' && (
        <p className="mt-4 text-xs text-muted"><Pill tone="neutral">{t('status.draft')}</Pill> {t('discovery:myapps.draftNote')}</p>
      )}
    </>
  );
}
