/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * DRILL 16
 *   "A student whose attendance is below 60% must not be eligible for a scholarship.
 *   Show the reason. If the student has not given their attendance, do not block
 *   them."
 *   line    94
 *   before  discovery/shared.jsx
 *   after   discovery/locales: en.json + bn.json
 *
 * If I add lines, these numbers move. Then search for the name, like:  DRILL 16 (1
 */

/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ① Scholarship Discovery & Application
 * FR: FR-DA-02 (eligibility checklist), FR-DA-05 (programme detail)
 * FIGMA: R1-3 Programme detail
 * API: GET /api/discovery/programs/:id
 * PURPOSE: Amount / seats / deadline cards, about, selection timeline, the
 *          student's eligibility checklist (✓/✗ with exact values), required
 *          documents vs vault, and the "Ready to apply?" call to action.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * id                the scholarship's id, from the page address
 * p                 the scholarship: p.title, p.status, p.deadline ...
 * elig              the eligibility result for this student
 * elig.checks       every rule, each one with pass = true or false
 * passed            how many rules the student passes
 * missing           how many documents are missing
 * seatsLeft         how many places are left
 * isClosed          true = closed, or the deadline is over
 * p.application_id  filled = the student already has an application here
 * cta               the main button (apply, continue ...)
 */

import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, cx, Pill, ProgressBar } from '../../common/components/ui.jsx';
import { ErrorState, Skeleton, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { displayName, formatDate, formatNumber, formatTaka, pct } from '../../common/lib/format.js';
import { districtLabel } from '../../common/lib/districts.js';
import { BookmarkButton, failReason } from './shared.jsx';










// ============================================================================
// TEXTS OF THE ELIGIBILITY RULES
// ============================================================================
function checkValue(check, t, lang) {
  const a = check.actual;
  if (a == null) return null;
  if (check.criterion === 'max_household_income') return formatTaka(a);
  if (check.criterion === 'districts') return districtLabel(a, lang);
  if (check.criterion === 'education_levels') return t(`discovery:level.${a}`, { defaultValue: a });
  if (check.criterion === 'min_gpa') return `${a}/5`;
  if (check.criterion === 'grade_scale') return `${a.name} ${a.value}/${a.scale}`;
  return String(a);
}










// CODE SEGMENT 31 - a new eligibility rule: add one case here and its text in the discovery locale files.
function ruleLabel(check, t, lang) {
  const r = check.required;



  switch (check.criterion) {
    case 'min_cgpa': return t('discovery:detail.rule.min_cgpa', { v: r });
    case 'min_gpa': return t('discovery:detail.rule.min_gpa', { v: r });
    case 'grade_scale': return t('discovery:detail.rule.grade_scale', { name: r.name, v: r.min, scale: r.scale });
    case 'max_household_income': return t('discovery:detail.rule.max_household_income', { v: formatTaka(r) });
    // DRILL 16 (3 of 3): the text of the rule. The words are min_attendance in en.json and bn.json (detail, rule).
    // case 'min_attendance': return t('discovery:detail.rule.min_attendance', { v: r });
    case 'districts': return t('discovery:detail.rule.districts', { v: r.slice(0, 3).map((d) => districtLabel(d, lang)).join(', ') + (r.length > 3 ? ` +${r.length - 3}` : '') });
    case 'education_levels': return t('discovery:detail.rule.education_levels', { v: r.map((l) => t(`discovery:level.${l}`, { defaultValue: l })).join(' / ') });
    default: return check.criterion;
  }
}










// ============================================================================
// THE PAGE
// ============================================================================
export default function ProgrammeDetail() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const toast = useToast();



  // Load the data from the server: GET /api/discovery/programs/{id}
  const { data, error, loading, reload } = useApi(`/discovery/programs/${id}`);



  // Loading failed: show the error and a "try again" button.
  if (error) return <ErrorState error={error} onRetry={reload} />;



  if (loading || !data) {



    // What is shown on the screen.
    return (
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5"><Skeleton className="h-28" /><Skeleton className="h-60" /></div>



        {/* Still loading: show grey placeholders. */}
        <Skeleton className="h-96" />
      </div>
    );
  }



  const p = data.program;
  const elig = p.eligibility;
  const passed = elig.checks.filter((c) => c.pass).length;
  const missing = elig.missing_docs.length;
  const seatsLeft = p.seats_available ?? p.seats;



  const share = async () => {
    try { await navigator.clipboard.writeText(window.location.href); toast(t('actions.copied')); } catch { toast(window.location.href); }
  };



  // Primary action, repeated in the top bar so it is never below the fold.
  const cta = p.application_id
    ? {
        label: p.application_status === 'draft' ? t('discovery:detail.continueDraft') : t('discovery:detail.viewApplication'),
        to: p.application_status === 'draft' ? `/student/apply/${p.id}` : `/student/applications/${p.application_id}`,
      }
    : { label: t('discovery:detail.start'), to: data.can_apply ? `/student/apply/${p.id}` : undefined, disabled: !data.can_apply };



  const isClosed = p.status !== 'open' || Boolean(p.expired) || (p.deadline != null && new Date(p.deadline).getTime() <= Date.now());
  const phase = isClosed ? 1 : 0; // open (including no deadline) → applications; closed/past-deadline → shortlisting



  const timeline = [
    [t('discovery:detail.tl.close'), formatDate(p.deadline)],
    [t('discovery:detail.tl.shortlist'), t('discovery:detail.tl.shortlistWhen')],
    [t('discovery:detail.tl.interviews'), t('discovery:detail.tl.interviewsWhen')],
    [t('discovery:detail.tl.disbursement'), t('discovery:detail.tl.disbursementWhen')],
  ];



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Breadcrumb bar */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" to="/student/scholarships"><Icon name="chevronLeft" className="h-3.5 w-3.5" /> {t('actions.back')}</Button>
        <p className="min-w-0 flex-1 truncate text-sm text-muted">
          <Link to="/student/scholarships" className="hover:underline">{t('nav.findScholarships')}</Link> / <span className="text-forest">{p.title}</span>
        </p>
        <BookmarkButton program={p} withLabel className="border border-line shadow-none" />
        <Button variant="outline" size="sm" onClick={share}>{t('discovery:detail.share')}</Button>
        <Button variant="amber" size="sm" disabled={cta.disabled} to={cta.to}>{cta.label}</Button>
      </div>



      <p className="eyebrow">{displayName(p.provider_name)}{p.location_district ? ` · ${districtLabel(p.location_district, i18n.language)}` : ''}</p>
      <h1 className="mb-6 mt-1 text-3xl font-semibold md:text-4xl">{p.title}</h1>



      {/* The part that shows "Amount". */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-[1.3fr_1fr_1fr]">
            <Card className="p-5">
              <p className="label-caps">{t('discovery:detail.amount')}</p>
              <p className="mt-2 font-display text-xl font-semibold sm:text-2xl lg:text-xl xl:text-3xl">{formatTaka(p.amount_per_student)}</p>
              <p className="mt-1 text-xs text-muted">{t('discovery:card.perStudent')}</p>
            </Card>



            {/* Card that shows "Seats". */}
            <Card className="p-5">
              <p className="label-caps">{t('discovery:detail.seats')}</p>
              <p className="mt-2 font-display text-xl font-semibold sm:text-2xl lg:text-xl xl:text-3xl">{formatNumber(seatsLeft)} <span className="text-sm font-normal text-muted">{t('discovery:detail.ofLeft', { n: formatNumber(p.seats) })}</span></p>
              <ProgressBar value={pct(p.seats - seatsLeft, p.seats)} className="mt-3" />
            </Card>



            {/* Card that shows "Deadline". */}
            <Card className="p-5">
              <p className="label-caps">{t('discovery:detail.deadline')}</p>
              <p className="mt-2 font-display text-xl font-semibold sm:text-2xl lg:text-xl xl:text-3xl">{formatDate(p.deadline, { day: 'numeric', month: 'short' })}</p>
              {isClosed ? (
                <Pill tone="neutral" className="mt-2">{t('discovery:card.closed')}</Pill>
              ) : p.days_left != null && (
                <Pill tone="warn" className="mt-2">{t('discovery:card.daysLeft', { count: p.days_left, n: formatNumber(p.days_left) })}</Pill>
              )}
            </Card>
          </div>



          {/* Card "About this programme". */}
          <Card className="p-6">
            <h2 className="text-2xl font-semibold">{t('discovery:detail.about')}</h2>
            <p className="mt-3 whitespace-pre-line leading-relaxed text-forest/80">{p.description || t('discovery:detail.noDescription')}</p>



            <div className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <p className="font-semibold">{t('discovery:detail.whoFor')}</p>
                <p className="mt-1 text-muted">{elig.checks.map((c) => ruleLabel(c, t, i18n.language)).join(' · ') || t('discovery:detail.openToAll')}</p>
              </div>



              {/* The part that shows "How it is paid". */}
              <div>
                <p className="font-semibold">{t('discovery:detail.howPaid')}</p>
                <p className="mt-1 text-muted">{t('discovery:detail.howPaidBody', { amount: formatTaka(p.amount_per_student) })}</p>
              </div>
            </div>
          </Card>



          {/* Card "Selection & timeline". */}
          <Card className="p-6">
            <h2 className="text-2xl font-semibold">{t('discovery:detail.timeline')}</h2>



            {/* CODE SEGMENT 32 - (list) One list item for every item in `timeline`. */}
            {/* Also copy from this page: timeline, phase. */}
            <ol className="mt-4 grid gap-4 sm:grid-cols-4">
              {timeline.map(([label, when], i) => (
                <li key={label} aria-current={i === phase ? 'step' : undefined}>
                  <span className={cx('block rounded-full px-3 py-0.5 text-xs', i === phase ? 'bar-flow bg-amber font-semibold text-forest' : i < phase ? 'bg-sage-soft text-leaf' : 'bg-cream text-muted')}>{formatNumber(i + 1)}</span>
                  <p className={cx('mt-2 text-sm font-medium', i === phase && 'font-semibold')}>{label}</p>
                  <p className="text-xs text-muted">{when}</p>
                </li>
              ))}
            </ol>
            {/* END OF COPY (list) */}
          </Card>
        </div>



        {/* Right rail */}
        <div className="space-y-5">
          {/* Card "Your eligibility". */}
          <Card className="p-5">
            <h2 className="text-lg font-semibold">{t('discovery:detail.yourEligibility')}</h2>



            {/* CODE SEGMENT 33 - (list) One list item for every item in `elig.checks`. */}
            {/* Also copy from this page: elig. */}
            <ul className="mt-3 divide-y divide-line">
              {elig.checks.map((c) => (
                <li key={c.criterion} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span>{ruleLabel(c, t, i18n.language)}</span>
                  {c.pass ? (
                    <Pill tone="good" icon="check">{checkValue(c, t, i18n.language)}</Pill>
                  ) : (
                    <Pill tone="bad" icon="x" className="whitespace-normal text-right">{failReason(c, t, i18n.language)}</Pill>
                  )}
                </li>
              ))}
              {elig.checks.length === 0 && <li className="py-2.5 text-sm text-muted">{t('discovery:detail.openToAll')}</li>}
            </ul>
            {/* END OF COPY (list) */}



            {/* The part that shows "You meet … of … criteria.". */}
            <div className={`mt-3 rounded-xl px-4 py-3 text-sm ${elig.eligible ? 'bg-sage-soft' : 'bg-danger-soft text-danger'}`}>
              {elig.eligible
                ? <><strong className="mr-2 text-leaf">{t('discovery:elig.eligible')}</strong>{t('discovery:detail.meetAll', { count: elig.checks.length, n: formatNumber(elig.checks.length) })}</>
                : t('discovery:detail.meetSome', { passed: formatNumber(passed), total: formatNumber(elig.checks.length) })}
            </div>
            {!elig.eligible && (
              <Button variant="outline" size="sm" className="mt-3 w-full" to="/student/records">{t('discovery:detail.updateRecords')}</Button>
            )}
          </Card>



          {/* Card "Required documents". Only if `elig.required_docs.length > 0`. */}
          {elig.required_docs.length > 0 && (
            <Card className="p-5">
              <h2 className="text-lg font-semibold">{t('discovery:detail.requiredDocs')}</h2>



              {/* CODE SEGMENT 34 - (list) One list item for every item in `elig.required_docs`. */}
              {/* Also copy from this page: elig. */}
              <ul className="mt-3 space-y-2">
                {elig.required_docs.map((d) => (
                  <li key={d.kind} className="flex items-center justify-between text-sm">
                    <span>{t(`discovery:doc.${d.kind}`, { defaultValue: d.kind })}</span>
                    {d.in_vault ? <Pill tone="good" icon="check">{t('discovery:detail.inVault')}</Pill> : <Pill tone="warn" icon="x">{t('discovery:detail.missing')}</Pill>}
                  </li>
                ))}
              </ul>
              {/* END OF COPY (list) */}



              <Button variant="outline" size="sm" className="mt-4 w-full" to="/student/vault">{t('discovery:detail.openVault')}</Button>
            </Card>
          )}



          <Card className="border-forest bg-forest p-5 text-white">
            {/* Two versions: the first if `p.application_id`, otherwise the second. */}
            {p.application_id ? (
              <>
                <h2 className="text-lg font-semibold">{t('discovery:detail.alreadyApplied')}</h2>
                <p className="mt-1 text-sm text-white/70">{t(`status.${p.application_status}`)}</p>
                <Button variant="amber" className="mt-4 w-full" to={cta.to}>{cta.label}</Button>
              </>
            ) : (
              <>
                <h2 className="text-lg font-semibold">{t('discovery:detail.ready')}</h2>



                {/* The part that shows "You don't meet every criterion yet — update your…" / "Everything is in
                    place. It takes about 10…". */}
                <p className="mt-1 text-sm text-white/70">
                  {!elig.eligible ? t('discovery:detail.readyNotEligible')
                    : missing ? t('discovery:detail.readyMissing', { count: missing, n: formatNumber(missing) })
                      : t('discovery:detail.readyAll')}
                </p>
                <Button variant="amber" className="mt-4 w-full" disabled={cta.disabled} to={cta.to}>{cta.label}</Button>
              </>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
