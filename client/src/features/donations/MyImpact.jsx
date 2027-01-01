/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs
 * FR: FR-DN-07 (my impact: anonymised academic progress of funded students)
 * FIGMA: R2-8 My impact (CGPA 3.1 → 3.4)
 * API: GET /api/donations/impact
 * PURPOSE: Shows what the donor's money achieved without exposing any student:
 *          totals, districts reached and the cohort's average CGPA first → latest term.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * i       the impact numbers from the server
 * first   average CGPA in the first term
 * latest  average CGPA in the latest term
 * delta   latest - first, so how much it went up or down
 */

import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, PageHeader, StatCard } from '../../common/components/ui.jsx';
import { ErrorState, SkeletonRows } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { formatNumber, formatTaka, localDigits } from '../../common/lib/format.js';
import { useGivingPaths } from './donationUi.jsx';










// ============================================================================
// ONE BAR
// ============================================================================
function CgpaBar({ label, value }) {
  const v = Number(value || 0);



  // What is shown on the screen.
  return (
    <div>
      <div className="flex justify-between text-sm"><span>{label}</span><strong className="font-display">{localDigits(v.toFixed(2))}</strong></div>
      <div className="mt-2 h-3 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-leaf" style={{ width: `${(v / 4) * 100}%` }} /></div>
    </div>
  );
}










// ============================================================================
// WHAT MY DONATIONS DID
// ============================================================================
export default function MyImpact() {
  const paths = useGivingPaths();
  const { t } = useTranslation();



  // Load the data from the server: GET /api/donations/impact
  const { data, error, loading, reload } = useApi('/donations/impact');
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const i = data?.impact;
  const first = Number(i?.avg_cgpa_first_term || 0);
  const latest = Number(i?.avg_cgpa_latest_term || 0);
  const delta = latest - first;



  // What is shown on the screen.
  return (
    <>
      {/* Page title "My impact", with the button "My donations" beside it. */}
      <PageHeader title={t('nav.myImpact')} subtitle={t('donations:impact.subtitle')} actions={<Button variant="outline" to={paths.donations}>{t('nav.myDonations')}</Button>} />



      {loading || !i ? <SkeletonRows rows={4} /> : (
        <>
          {/* CODE SEGMENT 126 - (number cards) Number cards: "Total given", "Students supported", "Districts reached". */}
          {/* Also copy from this page: i. */}
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label={t('donations:impact.given')} value={formatTaka(i.total_given)} />
            <StatCard label={t('donations:impact.students')} value={formatNumber(i.students_supported)} />
            <StatCard label={t('donations:impact.districts')} value={formatNumber(i.districts_reached)} />
          </div>
          {/* END OF COPY (number cards) */}



          {/* Card that shows "Average CGPA of students you funded". */}
          <Card className="mt-6 grid gap-8 p-6 md:grid-cols-[1fr_1.2fr] md:p-8">
            <div>
              <p className="eyebrow">{t('donations:impact.cohort')}</p>
              <p className="mt-3 font-display text-5xl font-bold">
                {localDigits(first.toFixed(1))} <Icon name="chevronRight" className="inline h-8 w-8 text-amber" /> {localDigits(latest.toFixed(1))}
              </p>
              <p className="mt-2 text-sm text-muted">
                {/* Two versions: the first if `first && latest`, otherwise the second. */}
                {first && latest ? t(delta >= 0 ? 'donations:impact.up' : 'donations:impact.down', { delta: localDigits(Math.abs(delta).toFixed(2)) }) : t('donations:impact.noData')}
              </p>
            </div>
            <div className="space-y-5 self-center">
              <CgpaBar label={t('donations:impact.firstTerm')} value={first} />
              <CgpaBar label={t('donations:impact.latestTerm')} value={latest} />
            </div>
          </Card>
          <p className="mt-4 flex items-center gap-2 text-xs text-muted"><Icon name="shield" className="h-3.5 w-3.5" /> {t('donations:impact.privacy')}</p>
        </>
      )}
    </>
  );
}
