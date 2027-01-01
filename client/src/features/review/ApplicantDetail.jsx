/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ③ Application Review & Smart Selection
 * FR: FR-RS-03 (applicant detail: "Why this rank?", academic trend, household,
 *     AI statement summary slot, Approve / Reject / Waitlist), FR-RS-06 entry
 *     (schedule interview for shortlisted)
 * FIGMA: N1-3 Applicant detail
 * API: GET /api/applications/:id · GET /api/programs/:id/applications (prev/next) ·
 *      POST /api/applications/:id/decide (shortlist) · GET /api/programs/:id/waitlist
 * PURPOSE: Everything a provider needs to decide on one applicant, with an
 *          explainable score. The AI summary/originality panel belongs to the
 *          AI feature (FR-AI-04) and renders here when `ai_summary` exists.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, Pill, StatusPill, cx } from '../../common/components/ui.jsx';
import { ErrorState, Skeleton, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { displayName, formatDate, formatDateTime, formatNumber, formatTaka, initials, localDigits } from '../../common/lib/format.js';
import { formatGrade } from '../../common/lib/grades.js';
import { formatTerm } from '../../common/lib/terms.js';
import DecisionDialogs, { UNDO_MS } from './DecisionDialogs.jsx';
import { holdDecision, isDecisionPending } from './pendingDecisions.js';
import ScheduleInterviewDialog from './ScheduleInterviewDialog.jsx';
import { PART_COLORS, scoreParts, useAreaBase } from './shared.jsx';






// ============================================================================
// ONE APPLICANT
// ============================================================================
// Statuses that show Approve / Reject. Keep in step with DECISION_FROM in server applications/service.js.
const DECIDABLE = ['submitted', 'under_review', 'shortlisted', 'waitlisted'];




// Loads the applicant, the queue (for next / previous), the waitlist and the interview.
export default function ApplicantDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const toast = useToast();
  const base = useAreaBase();
  const navigate = useNavigate();

  // Load the data from the server: GET /api/applications/{id}
  const { data, error, loading, reload } = useApi(`/applications/${id}`);
  const programId = data?.program?.id;

  // Load the data from the server: GET /api/programs/{programId}/applications
  const queue = useApi(programId ? `/programs/${programId}/applications` : null, { limit: 100, sort: 'rank' });

  // Load the data from the server: GET /api/programs/{programId}/waitlist
  const waitlist = useApi(programId ? `/programs/${programId}/waitlist` : null);

  // The applicant's live interview, if any: then the action is Reschedule, not a second booking.
  const interviews = useApi(data?.application?.status === 'shortlisted' ? `/applications/${id}/interview` : null);
  // Remembered while the page is open (changing one redraws it): mode, scheduling, decisionPending.
  const [mode, setMode] = useState(null);
  const [scheduling, setScheduling] = useState(false);
  const [decisionPending, setDecisionPending] = useState(() => isDecisionPending(id));
  const idRef = useRef(id);
  idRef.current = id;


  // Runs when the page opens and when id changes.
  useEffect(() => {
    setMode(null);
    setDecisionPending(isDecisionPending(id));
  }, [id]);

  // Loading failed: show the error and a "try again" button.
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data) return <div className="space-y-4"><Skeleton className="h-36" /><Skeleton className="h-72" /></div>;

  const { application: a, student, program, academic_trend: trend, household, timeline } = data;



  // ==========================================================================
  // VALUES WORKED OUT FROM THE DATA
  // ==========================================================================
  const parts = scoreParts(a.score_breakdown);
  const total = Number(a.score || 0);
  const ids = (queue.data?.applications || []).map((r) => String(r.id));
  const idx = ids.indexOf(String(a.id));



  // CODE SEGMENT 270 - next / previous buttons on a detail page: find the position of this id in the list.
  const prev = idx > 0 ? ids[idx - 1] : null;
  const next = idx >= 0 && idx < ids.length - 1 ? ids[idx + 1] : null;
  const decidable = DECIDABLE.includes(a.status);
  const actionsDisabled = decisionPending;
  const strongest = [...parts].sort((x, y) => y.points - x.points)[0];
  const perHead = household ? Number(household.monthly_income) / Math.max(1, Number(household.family_size)) : null;
  const needInfo = a.score_breakdown?.need; // stored need sub-parts (income / dependency)
  const rawAtt = a.score_breakdown?.attendance;
  const hasAtt = rawAtt?.attendance_pct != null || (rawAtt?.attendance_pct === undefined && rawAtt?.normalized != null);
  const reloadAll = () => { reload(); queue.reload(); waitlist.reload(); interviews.reload(); };
  const activeInterview = (interviews.data?.interviews || []).find((iv) => ['scheduled', 'reschedule_requested'].includes(iv.status));



  // ==========================================================================
  // SHORTLIST WITH UNDO
  // ==========================================================================
  // UX-20: Same 6s Undo window as approve/reject/waitlist.
  const shortlist = () => {
    const appId = a.id;
    if (isDecisionPending(appId)) return;
    const nm = displayName(student.name);

    // The provider may have moved on to another applicant by the time this settles.
    const isCurrent = () => String(idRef.current) === String(appId);
    setDecisionPending(true);

    const cancel = holdDecision(appId, UNDO_MS, async () => {
      try {
        await api(`/applications/${appId}/decide`, { method: 'POST', body: { decision: 'shortlist' } });
        toast(t('review:decide.done.shortlist', { name: nm }));
        if (isCurrent()) reloadAll();
      } catch (err) {
        toast(err.message, 'bad', { title: t('review:decide.undo.failed', { name: nm }) });
      }
    }, () => { if (isCurrent()) setDecisionPending(false); });

    toast(t('review:decide.undo.body'), 'good', {
      title: t('review:decide.undo.shortlist', { name: nm }),
      duration: UNDO_MS,
      action: {
        label: t('review:decide.undo.action'),
        onClick: () => { if (cancel()) toast(t('review:decide.undo.cancelled', { name: nm })); },
      },
    });
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Action bar */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" to={`${base}/review/${program.id}`}><Icon name="chevronLeft" className="h-3.5 w-3.5" /> {t('nav.reviewQueue')}</Button>
        {idx >= 0 && <span className="text-sm text-muted">{t('review:detail.position', { n: formatNumber(idx + 1), total: formatNumber(ids.length) })}</span>}

        {/* Buttons: "Prev", "Next", "Reject", "Waitlist", "Approve". */}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={!prev} onClick={() => navigate(`${base}/applicants/${prev}`)}><Icon name="chevronLeft" className="h-3.5 w-3.5" /> {t('review:detail.prev')}</Button>
          <Button variant="outline" size="sm" disabled={!next} onClick={() => navigate(`${base}/applicants/${next}`)}>{t('review:detail.next')} <Icon name="chevronRight" className="h-3.5 w-3.5" /></Button>
          {decidable && <Button variant="danger-outline" size="sm" disabled={actionsDisabled} onClick={() => setMode('reject')}>{t('review:decide.reject')}</Button>}
          {['submitted', 'under_review', 'shortlisted'].includes(a.status) && <Button variant="outline" size="sm" disabled={actionsDisabled} onClick={() => setMode('waitlist')}>{t('review:decide.waitlist')}</Button>}
          {decidable && <Button size="sm" disabled={actionsDisabled} onClick={() => setMode('approve')}>{t('review:decide.approve')}</Button>}
        </div>
      </div>

      {/* The part that shows "Applied …". */}
      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          {/* Card that shows "Applied …". */}
          <Card className="flex flex-wrap items-center gap-4 p-5 sm:gap-5 sm:p-6">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-sage font-display text-xl font-semibold sm:h-16 sm:w-16">{initials(student.name)}</span>

            {/* The part that shows "Applied …". */}
            <div className="min-w-0 flex-1 basis-56">
              <h1 className="text-2xl font-semibold sm:text-3xl">{displayName(student.name)}</h1>
              <p className="mt-1 break-words text-sm text-muted">{student.email}{student.phone ? ` · ${student.phone}` : ''} · {program.title}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <StatusPill status={a.status} />
                {a.duplicate_aid && <Pill tone="warn" icon="alert">{t('review:queue.duplicate')}</Pill>}
                <Pill>{t('review:detail.applied', { date: formatDate(a.submitted_at) })}</Pill>
              </div>
            </div>

            {/* The part that shows "Rank". */}
            <div className="flex w-full items-baseline justify-between gap-3 border-t border-line pt-3 sm:block sm:w-auto sm:border-0 sm:pt-0 sm:text-right">
              <p className="label-caps">{t('review:queue.col.rank')}</p>
              <p className="font-display text-5xl font-bold">{a.rank != null ? `#${formatNumber(a.rank)}` : '—'}</p>
              <p className="text-sm text-muted">{t('review:detail.score', { n: formatNumber(total, 1) })}</p>
            </div>
          </Card>



          {/* CODE SEGMENT 271 - (list) The same card repeated for each item of the list below. */}
          {/* Also copy from this page: a, trend, hasAtt, parts, household. */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [t('review:queue.col.cgpa'), formatGrade(a.score_breakdown?.merit?.cgpa, a.score_breakdown?.merit?.grade_scale), formatTerm(trend.at(-1)?.term)],
              [t('review:queue.col.attendance'), hasAtt && parts[2].normalized != null ? `${formatNumber(parts[2].normalized)}%` : '—', t('review:detail.latestTerm')],
              [t('review:detail.needScore'), formatNumber(Math.round(parts[1].normalized)), t('review:detail.of100')],
              [t('review:detail.income'), household ? formatTaka(household.monthly_income) : '—', household ? t('review:detail.members', { n: formatNumber(household.family_size) }) : ''],
            ].map(([label, value, hint]) => (
              <Card key={label} className="p-5"><p className="label-caps">{label}</p><p className="mt-2 font-display text-3xl font-semibold">{value}</p><p className="mt-1 text-xs text-muted">{hint}</p></Card>
            ))}
          </div>
          {/* END OF COPY (list) */}

          {/* Card "Academic trend". */}
          <Card className="p-6">
            <h2 className="text-xl font-semibold">{t('review:detail.trend')}</h2>

            {/* Two versions: the first if `trend.length === 0`, otherwise the second. */}
            {trend.length === 0 ? <p className="mt-3 text-sm text-muted">{t('review:detail.noTrend')}</p> : (
              <div className="mt-5 flex h-48 items-end gap-3" role="img" aria-label={trend.map((x) => `${formatTerm(x.term)} ${formatGrade(x.cgpa, x.grade_scale)}`).join(', ')}>
                {/* One block for every item in `trend`. */}
                {trend.map((x, i) => {
                  const scale = Number(x.grade_scale) === 5 ? 5 : 4;
                  const ratio = x.cgpa != null ? Math.max(0, Math.min(1, Number(x.cgpa) / scale)) : 0;
                  const toneIdx = Math.max(0, Math.min(3, i + (4 - trend.length)));


                  // What is shown on the screen.
                  return (
                    <div key={x.term} className="flex flex-1 flex-col items-center gap-2">
                      <span className="text-xs font-semibold">{x.cgpa != null ? `${localDigits(Number(x.cgpa).toFixed(2))}${scale === 5 ? '/5' : ''}` : '—'}</span>
                      <div className={cx('w-full rounded-t-lg', ['bg-map-1', 'bg-map-2', 'bg-map-3', 'bg-map-4'][toneIdx])}
                        style={{ height: `${ratio * 140}px` }} />
                      <span className="text-[11px] text-muted">{formatTerm(x.term)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* The part that shows "Household". */}
          <div className="grid gap-5 md:grid-cols-2">
            <Card className="p-6">
              <h2 className="text-lg font-semibold">{t('review:detail.household')}</h2>

              {/* Two versions: the first if `household`, otherwise the second. */}
              {household ? (
                <dl className="mt-3 divide-y divide-line text-sm">
                  {/* The same block repeated for each item of this list. */}
                  {[
                    [t('review:detail.income'), formatTaka(household.monthly_income)],
                    [t('review:detail.familySize'), formatNumber(household.family_size)],
                    [t('review:detail.earners'), formatNumber(household.earners ?? household.earning_members ?? 0)],
                    [t('review:detail.perHead'), formatTaka(perHead)],
                    [t('review:detail.source'), household.source || '—'],
                  ].map(([k, v]) => <div key={k} className="flex justify-between py-2"><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}
                </dl>
              ) : <p className="mt-3 text-sm text-muted">{t('review:detail.noHousehold')}</p>}
            </Card>

            {/* Card "Decision history". */}
            <Card className="p-6">
              <h2 className="text-lg font-semibold">{t('review:detail.history')}</h2>

              <ol className="mt-3 space-y-3 text-sm">
                {timeline.filter((e) => e.to_status !== 'draft').map((e, i, list) => (
                  <li key={i} className="flex gap-3" aria-current={i === list.length - 1 ? 'step' : undefined}>
                    <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', i === list.length - 1 ? 'step-current bg-amber' : 'bg-leaf')} />
                    <div>
                      <p className="font-medium">{t(`status.${e.to_status}`)} <span className="font-normal text-muted">· {displayName(e.actor_name)}</span></p>
                      <p className="text-xs text-muted">{formatDateTime(e.created_at)}{e.note && !e.note.startsWith('submitted') ? ` · ${e.note}` : ''}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          </div>

          {/* Card "Personal statement". */}
          <Card className="p-6">
            <h2 className="text-lg font-semibold">{t('review:detail.statement')}</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-forest/80">{a.statement || '—'}</p>
          </Card>
        </div>

        {/* The part that shows "AI summary". */}
        <div className="space-y-5">
          <Card className="border-leaf/20 bg-sage-soft/40 p-5">
            <div className="flex items-center gap-2"><Pill tone="good">{t('review:detail.aiSummary')}</Pill><span className="text-[11px] text-muted">{t('review:detail.aiOwner')}</span></div>
            {a.ai_summary ? (
              <ul className="mt-3 list-disc space-y-1.5 pl-4 text-sm">{String(a.ai_summary).split('\n').filter(Boolean).map((l, i) => <li key={i}>{l.replace(/^[•-]\s*/, '')}</li>)}</ul>
            ) : <p className="mt-3 text-sm text-muted">{t('review:detail.aiPending')}</p>}

            {/* The part that shows "Possible template match (…%)" / "No template match flagged (…%)". Only if
                `a.ai_originality`. */}
            {a.ai_originality && (
              <div className={cx(
                'mt-3 rounded-xl border p-3 text-xs',
                a.ai_originality.flagged
                  ? 'border-amber/50 bg-amber-soft/50 text-amber-ink'
                  : 'border-line bg-surface text-muted',
              )}>
                {/* The part that shows "Possible template match (…%)" / "No template match flagged (…%)". */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    {a.ai_originality.flagged
                      ? t('review:detail.aiOriginalityFlagged', { n: localDigits(a.ai_originality.confidence ?? 0) })
                      : t('review:detail.aiOriginalityClear', { n: localDigits(a.ai_originality.confidence ?? 0) })}
                  </span>
                  <Pill tone={a.ai_originality.flagged ? 'warn' : 'good'}>
                    {t('review:detail.aiAdvisory')}
                  </Pill>
                </div>
                {a.ai_originality.note && <p className="mt-1">{a.ai_originality.note}</p>}
                <p className="mt-1 text-[11px] opacity-80">{t('review:detail.aiAdvisoryNote')}</p>
              </div>
            )}
          </Card>

          {/* Card "Why this rank?". */}
          <Card className="p-5">
            <h2 className="text-lg font-semibold">{t('review:detail.whyRank')}</h2>
            <p className="mt-1 text-xs text-muted">{t('review:detail.whySub', { score: formatNumber(total, 1), rank: a.rank != null ? formatNumber(a.rank) : '—' })}</p>

            {/* One block for every item in `parts`. */}
            <div className="mt-4 space-y-4">
              {parts.map((p) => (
                <div key={p.key}>
                  <div className="flex justify-between text-sm"><span>{t(`review:part.long.${p.key}`)} ({localDigits(p.weight)}%)</span><span className="font-semibold">{formatNumber(p.points, 1)}</span></div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line"><div className={PART_COLORS[p.key]} style={{ width: `${p.normalized}%`, height: '100%' }} /></div>
                  <p className="mt-0.5 text-[11px] text-muted">{t('review:detail.normalised', { n: formatNumber(p.normalized, 1) })}</p>

                  {/* The part that shows "Income per member … → … / 100 (…% of need)". */}
                  {p.key === 'need' && needInfo?.income_component != null && (
                    // Need = income per member + people per earner (FR-RS-01: income, earning members, family size)
                    <ul className="mt-1.5 space-y-0.5 rounded-lg bg-cream px-2.5 py-1.5 text-[11px] text-muted">
                      <li>{t('review:detail.needIncome', { perHead: formatTaka(needInfo.income_per_member), n: formatNumber(needInfo.income_component, 0), share: localDigits(Math.round((needInfo.income_share ?? 0.7) * 100)) })}</li>
                      {needInfo.dependency_component != null && (
                        <li>{needInfo.earners > 0
                          ? t('review:detail.needDependency', { size: localDigits(needInfo.family_size), earners: localDigits(needInfo.earners), per: formatNumber(needInfo.members_per_earner, 1), n: formatNumber(needInfo.dependency_component, 0), share: localDigits(100 - Math.round((needInfo.income_share ?? 0.7) * 100)) })
                          : t('review:detail.needNoEarner', { size: localDigits(needInfo.family_size), share: localDigits(100 - Math.round((needInfo.income_share ?? 0.7) * 100)) })}
                        </li>
                      )}
                    </ul>
                  )}
                </div>
              ))}
            </div>
            {strongest && <p className="mt-4 rounded-xl bg-cream p-3 text-xs text-muted">{t(`review:detail.driver.${strongest.key}`, { perHead: formatTaka(perHead), per: needInfo?.members_per_earner != null ? formatNumber(needInfo.members_per_earner, 1) : '—' })}</p>}
          </Card>

          {/* Card "Actions". */}
          <Card className="p-5">
            <h2 className="text-lg font-semibold">{t('review:detail.actions')}</h2>

            {/* Buttons: "Approve (… of … seats left)" / "Approve", "Shortlist", "Reschedule interview" /
                "Schedule interview", "Payments & award letter". */}
            <div className="mt-3 space-y-2">
              {decidable && <Button className="w-full" disabled={actionsDisabled} onClick={() => setMode('approve')}>{program.seats_available != null ? t('review:detail.approveSeats', { left: formatNumber(program.seats_available), seats: formatNumber(program.seats) }) : t('review:decide.approve')}</Button>}
              {['submitted', 'under_review'].includes(a.status) && <Button variant="outline" className="w-full" disabled={actionsDisabled} onClick={shortlist}>{t('review:detail.shortlist')}</Button>}
              {a.status === 'shortlisted' && activeInterview && (
                <p className="rounded-xl bg-info-soft p-3 text-xs text-info">{t('review:detail.interviewOn', { when: formatDateTime(activeInterview.slot_start) })}</p>
              )}
              {a.status === 'shortlisted' && <Button variant="outline" className="w-full" disabled={interviews.loading} onClick={() => setScheduling(true)}><Icon name="calendar" /> {activeInterview ? t('review:detail.rescheduleInterview') : t('review:detail.schedule')}</Button>}
              {!decidable && <p className="text-sm text-muted">{t('review:detail.decided', { status: t(`status.${a.status}`) })}</p>}
              {a.status === 'approved' && <Button className="w-full" to={`${base}/disbursements/${a.id}`}><Icon name="wallet" /> {t('disbursements:manageLink')}</Button>}
              {a.decision_remarks && <p className="rounded-xl bg-cream p-3 text-xs">{a.decision_remarks}</p>}
            </div>
          </Card>
        </div>
      </div>

      {/* Decision Dialogs (its own component). */}
      <DecisionDialogs mode={mode} onClose={() => setMode(null)} onDone={reloadAll}
        onPendingChange={(p, changedId) => { if (String(changedId) === String(id)) setDecisionPending(p); }}
        waitlistSize={waitlist.data?.total ?? 0}
        app={{ id: a.id, name: student.name, program }} />

      {/* Pop-up window. Open when `scheduling` is true. */}
      <ScheduleInterviewDialog open={scheduling} onClose={() => setScheduling(false)} programId={program.id}
        application={{ id: a.id, name: student.name, student_id: student.id }}
        interview={activeInterview ? { ...activeInterview, student_name: student.name, student_id: student.id } : undefined}
        onDone={reloadAll} />
    </>
  );
}
