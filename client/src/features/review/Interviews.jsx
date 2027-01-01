/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ③ Application Review & Smart Selection
 * FR: FR-RS-06 (weekly slot templates + new interview), FR-RS-07 (interviews
 *     list: upcoming / past / no-show / reschedule requests; Join Meet, Reschedule, outcome)
 * FIGMA: N1-6 Interview scheduling · N1-7 Interviews list
 * API: GET/POST /api/programs/:id/slots · DELETE /api/slots/:id ·
 *      GET /api/programs/:id/interviews?bucket= · POST /api/interviews/:id/status ·
 *      GET /api/programs/:id/applications?status=shortlisted
 */
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, Field, PageHeader, Pill, Select, StatusPill, Tabs, cx } from '../../common/components/ui.jsx';
import { Banner, EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import MoreMenu from '../../common/components/MoreMenu.jsx';
import { APP_TIME_ZONE, displayName, formatClock, formatDate, formatDateTime, formatNumber, formatTime, localDigits } from '../../common/lib/format.js';
import Dialog from '../../common/components/Dialog.jsx';
import { LengthField, TimePicker, endTime, validLength } from './InterviewTime.jsx';
import ScheduleInterviewDialog from './ScheduleInterviewDialog.jsx';
import { ProgrammeSelect, useAreaBase, useProgrammes } from './shared.jsx';






// ============================================================================
// TABS AND SMALL CHECKS
// ============================================================================
// The tabs. LIVE-EDIT new tab: add it here, to bucketQuerySchema and listByProgram on the server, and to
// review:interviews.bucket.* in the locales.
const BUCKETS = ['upcoming', 'reschedule_requested', 'past', 'no_show'];
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];




const isLive = (iv) => ['scheduled', 'reschedule_requested'].includes(iv.status);




const hasStarted = (iv) => new Date(iv.slot_start) <= new Date();






// ============================================================================
// WEEKLY FREE TIMES
// CODE SEGMENT 276 - a card with a list, a delete button on each row and a small "add" form.
// ============================================================================
// Optional: without weekly times the booking dialog offers office hours by itself (server availableSlots).
// Weekly slot form. Only day, start and length are sent; the server works out the end time (interviews/service.js addSlot).
// LIVE-EDIT default start or length: change the useState values below.
function SlotTemplates({ programId }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();

  // Load the data from the server: GET /api/programs/{programId}/slots
  const { data, reload } = useApi(`/programs/${programId}/slots`);
  // Remembered while the page is open (changing one redraws it): form, failure, adding.
  const [form, setForm] = useState({ weekday: 0, start_time: '10:00', duration_minutes: 30 });
  const [failure, setFailure] = useState(null);
  const [adding, setAdding] = useState(false);
  const dayName = (d) => new Date(2024, 0, 7 + d).toLocaleDateString(i18n.language === 'bn' ? 'bn-BD' : 'en-GB', { weekday: 'long' });

  // One slot = one interview; the end time follows from start + minutes.
  const endPreview = form.start_time && validLength(form.duration_minutes) ? endTime(form.start_time, form.duration_minutes) : null;


  // Sends POST /api/programs/{programId}/slots to the server, then loads the list again.
  const add = async (e) => {
    e.preventDefault();
    setFailure(null);

    try {
      await api(`/programs/${programId}/slots`, { method: 'POST', body: { weekday: Number(form.weekday), start_time: form.start_time, duration_minutes: Number(form.duration_minutes) } });
      toast(t('review:interviews.slotAdded'));
      reload();
    } catch (err) { setFailure(err); }
  };


  // Sends DELETE /api/slots/{id} to the server, then loads the list again.
  const remove = async (id) => {
    try { await api(`/slots/${id}`, { method: 'DELETE' }); reload(); } catch (err) { toast(err.message, 'bad'); }
  };


  // What is shown on the screen: card "Weekly times (optional)".
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">{t('review:interviews.weekly')}</h2>
      <p className="text-xs text-muted">{t('review:interviews.weeklySub')}</p>



      {/* CODE SEGMENT 277 - (list) One list item for every item in `data.slots || []`. */}
      {/* Also copy from this page: data, dayName, remove. */}
      <ul className="mt-3 divide-y divide-line text-sm">
        {(data?.slots || []).map((s) => (
          <li key={s.id} className="flex items-center justify-between py-2">
            <span><strong>{dayName(s.weekday)}</strong> · {formatClock(s.start_time)} – {formatClock(endTime(s.start_time, s.duration_minutes) || s.end_time)} · {t('review:interviews.minutes', { n: formatNumber(s.duration_minutes) })}</span>
            <button type="button" onClick={() => remove(s.id)} className="rounded-full p-1 text-muted hover:text-danger" aria-label={t('review:interviews.removeSlot')}><Icon name="x" /></button>
          </li>
        ))}
        {data && !data.slots?.length && <li className="py-2 text-muted">{t('review:interviews.noTemplates')}</li>}
      </ul>
      {/* END OF COPY (list) */}



      {!adding && <Button variant="outline" className="mt-3 w-full" onClick={() => setAdding(true)}>{t('review:interviews.addWeekly')}</Button>}



      {/* CODE SEGMENT 278 - (form) Form. Fields: "Day". Sending it runs add(). Only if `adding`. */}
      {/* Also copy from this page: adding, add, failure, form, setForm, dayName, endPreview. */}
      {adding && <form onSubmit={add} className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3">
        {failure && <Banner className="col-span-2" title={failure.message} />}
        <Field label={t('review:interviews.day')} htmlFor="s-day" className="col-span-2">
          <Select id="s-day" value={form.weekday} onChange={(e) => setForm((f) => ({ ...f, weekday: e.target.value }))}>
            {WEEKDAYS.map((d) => <option key={d} value={d}>{dayName(d)}</option>)}
          </Select>
        </Field>
        <Field label={<span id="s-from-label">{t('review:interviews.from')}</span>} htmlFor="s-from" className="col-span-2">
          {/* Time Picker (its own component). */}
          <TimePicker id="s-from" value={form.start_time} onChange={(v) => setForm((f) => ({ ...f, start_time: v }))}
            labels={{ hour: t('review:interviews.hour'), minute: t('review:interviews.minute'), ampm: 'AM / PM' }} />
        </Field>
        <LengthField id="s-len" className="col-span-2" value={form.duration_minutes} onChange={(v) => setForm((x) => ({ ...x, duration_minutes: v }))} />
        <p className={cx('col-span-2 text-xs', endPreview === null && form.start_time && validLength(form.duration_minutes) ? 'text-danger' : 'text-muted')} aria-live="polite">
          {endPreview
            ? t('review:interviews.endsAt', { time: formatClock(endPreview) })
            : form.start_time && validLength(form.duration_minutes) ? t('review:interviews.tooLate') : ''}
        </p>
        <Button type="submit" variant="outline" className="col-span-2" disabled={!endPreview}>{t('review:interviews.addSlot')}</Button>
      </form>}
      {/* END OF COPY (form) */}
    </Card>
  );
}






// ============================================================================
// OPEN THE FIRST PROGRAMME
// ============================================================================
export function InterviewsIndex() {
  const { t } = useTranslation();
  const base = useAreaBase();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useProgrammes();
  const list = data?.programs || [];
  const first = list.find((p) => p.status === 'open') || list[0];


  // Runs when the page opens and when first.id, base, navigate changes.
  useEffect(() => { if (first) navigate(`${base}/interviews/${first.id}`, { replace: true }); }, [first?.id, base, navigate]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <ErrorState error={error} onRetry={reload} />;

  // Still loading: show grey placeholders.
  if (loading || first) return <SkeletonRows rows={5} />;
  return <EmptyState icon="calendar" title={t('review:queue.noProgrammes')} action={<Button to={`${base}/programmes`}>{t('nav.programmes')}</Button>} />;
}






// ============================================================================
// THE PAGE
// ============================================================================
export default function Interviews() {
  const { programId } = useParams();
  const { t } = useTranslation();
  const toast = useToast();
  const base = useAreaBase();
  const navigate = useNavigate();
  // Remembered while the page is open (changing one redraws it): bucket, scheduleFor.
  const [bucket, setBucket] = useState('upcoming');
  const [scheduleFor, setScheduleFor] = useState(null); // { application } | { interview }

  // Load the data from the server: GET /api/programs/{programId}/interviews
  const { data, error, loading, reload } = useApi(`/programs/${programId}/interviews`, { bucket });

  // Load the data from the server: GET /api/programs/{programId}/applications
  const shortlisted = useApi(`/programs/${programId}/applications`, { status: 'shortlisted', limit: 100 });

  // Load the data from the server: GET /api/programs/{programId}/interviews
  const upcoming = useApi(`/programs/${programId}/interviews`, { bucket: 'upcoming' });

  // Load the data from the server: GET /api/programs/{programId}/interviews
  const rescheduleRequests = useApi(`/programs/${programId}/interviews`, { bucket: 'reschedule_requested' });

  // Load the data from the server: GET /api/programs/{programId}/interviews
  const pastInterviews = useApi(`/programs/${programId}/interviews`, { bucket: 'past' });

  const liveInterviews = [
    ...(upcoming.data?.interviews || []),
    ...(rescheduleRequests.data?.interviews || []),
    ...(pastInterviews.data?.interviews || []).filter((i) => ['scheduled', 'reschedule_requested'].includes(i.status)),
  ];

  const scheduledIds = new Set(liveInterviews.map((i) => String(i.application_id)));
  const waiting = (shortlisted.data?.applications || []).filter((a) => !scheduledIds.has(String(a.id)));
  // Remembered while the page is open (changing one redraws it): pick, cancelling, saving.
  const [pick, setPick] = useState('');
  const [cancelling, setCancelling] = useState(null); // the interview being cancelled
  const [saving, setSaving] = useState(false);


  // Marks the interview as completed, no-show or cancelled.
  const outcome = async (iv, status) => {
    setSaving(true);

    try {
      await api(`/interviews/${iv.id}/status`, { method: 'POST', body: { status } });
      toast(t('review:interviews.marked', { status: t(`status.${status}`) }));
      setCancelling(null);
      reloadAll();
    } catch (err) { toast(err.message, 'bad'); } finally { setSaving(false); }
  };


  const reloadAll = () => { reload(); upcoming.reload(); rescheduleRequests.reload(); pastInterviews.reload(); shortlisted.reload(); };
  const list = data?.interviews || [];



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Interviews". */}
      <PageHeader title={t('nav.interviews')} subtitle={t('review:interviews.subtitle')}
        actions={<ProgrammeSelect value={programId} onChange={(id) => id && navigate(`${base}/interviews/${id}`)} />} />

      {/* The part that shows "Choose an applicant…" / "Everyone shortlisted already has an interview". */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          {/* Card that shows "Choose an applicant…" / "Everyone shortlisted already has an interview". */}
          <Card className="mb-5 flex flex-wrap items-end gap-3 p-5">
            <Field label={t('review:interviews.newFor')} htmlFor="iv-app" className="min-w-0 basis-60 flex-1">
              <Select id="iv-app" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">{waiting.length ? t('review:interviews.pickApplicant') : t('review:interviews.noneWaiting')}</option>
                {waiting.map((a) => <option key={a.id} value={a.id}>#{a.rank} · {displayName(a.student.name)}</option>)}
              </Select>
            </Field>

            {/* Button "New interview": runs String(). */}
            <Button disabled={!pick} onClick={() => {
              const chosen = waiting.find((a) => String(a.id) === pick);
              setScheduleFor({ application: { id: pick, name: chosen?.student.name, student_id: chosen?.student.id } });
            }}>
              <Icon name="calendar" /> {t('review:interviews.newInterview')}
            </Button>
          </Card>

          {/* Tabs: the chosen one is kept in `bucket`. */}
          <Tabs className="mb-4" value={bucket} onChange={setBucket} tabs={BUCKETS.map((b) => ({ value: b, label: t(`review:interviews.bucket.${b}`) }))} />
          {error && <ErrorState error={error} onRetry={reload} />}

          {/* Still loading: show grey placeholders. */}
          {!error && loading && <SkeletonRows rows={4} />}
          {!error && !loading && list.length === 0 && <EmptyState icon="calendar" title={t('review:interviews.empty')} body={t('review:interviews.emptyBody')} action={<Button variant="outline" to={programId ? `${base}/review/${programId}` : `${base}/review`}>{t('nav.reviewQueue')}</Button>} />}



          {/* CODE SEGMENT 279 - (list) One card for every item in `list`. */}
          {/* Also copy from this page: list, setScheduleFor, saving, outcome, base, setCancelling. */}
          <div className="space-y-3">
            {list.map((iv) => (
              <Card key={iv.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="w-28 shrink-0 rounded-xl bg-info-soft px-3 py-2 text-center text-info">
                  <p className="text-[11px] uppercase">{formatDate(iv.slot_start, { weekday: 'short', day: 'numeric', month: 'short', timeZone: APP_TIME_ZONE })}</p>
                  <p className="font-display text-lg font-semibold">{formatTime(iv.slot_start)}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{displayName(iv.student_name)}</p>
                  <p className="text-xs text-muted">{t(`review:interviews.modes.${iv.mode}`)} · {t('review:interviews.minutes', { n: formatNumber(iv.duration_minutes) })}{iv.notes ? ` · ${iv.notes}` : ''}</p>
                  {iv.proposed_slot_start && <Pill tone="warn" className="mt-1">{t('review:interviews.proposed', { when: formatDateTime(iv.proposed_slot_start) })}</Pill>}
                </div>
                <StatusPill status={iv.status} />

                {/* Buttons: "Join Meet", "Answer request", "Completed", "No-show". */}
                <div className="flex flex-wrap items-center gap-2">
                  {iv.meet_link && isLive(iv) && <Button size="sm" href={iv.meet_link} target="_blank" rel="noreferrer"><Icon name="video" /> {t('review:interviews.join')}</Button>}
                  {iv.status === 'reschedule_requested' && <Button size="sm" variant="outline" onClick={() => setScheduleFor({ interview: iv })}>{t('review:interviews.answerRequest')}</Button>}
                  {isLive(iv) && hasStarted(iv) && (
                    <>
                      <Button size="sm" variant="outline" disabled={saving} onClick={() => outcome(iv, 'completed')}>{t('review:interviews.markDone')}</Button>
                      <Button size="sm" variant="danger-outline" disabled={saving} onClick={() => outcome(iv, 'no_show')}>{t('review:interviews.markNoShow')}</Button>
                    </>
                  )}

                  {/* More Menu (its own component). */}
                  <MoreMenu items={[
                    isLive(iv) && { label: t('review:interviews.reschedule'), icon: 'calendar', onClick: () => setScheduleFor({ interview: iv }) },
                    { label: t('review:interviews.openApplicant'), icon: 'user', to: `${base}/applicants/${iv.application_id}` },
                    isLive(iv) && !hasStarted(iv) && { label: t('review:interviews.cancel'), icon: 'x', onClick: () => setCancelling(iv) },
                  ]} />
                </div>
              </Card>
            ))}
          </div>
          {/* END OF COPY (list) */}
        </div>
        <SlotTemplates programId={programId} />
      </div>

      {/* Pop-up window. Open when `Boolean(scheduleFor` is true. */}
      <ScheduleInterviewDialog open={Boolean(scheduleFor)} onClose={() => { setScheduleFor(null); setPick(''); }} programId={programId}
        application={scheduleFor?.application} interview={scheduleFor?.interview} onDone={reloadAll} />



      {/* CODE SEGMENT 280 - (pop-up) Pop-up window: "Cancel this interview?". Open when `Boolean(cancelling` is true.
          Buttons: "Keep interview", "Cancel interview". */}
      {/* Also copy from this page: cancelling, setCancelling, saving, outcome. */}
      <Dialog open={Boolean(cancelling)} onClose={() => setCancelling(null)} title={t('review:interviews.cancelTitle')} icon="calendar" tone="bad"
        footer={(
          <>
            <Button variant="outline" onClick={() => setCancelling(null)}>{t('review:interviews.keep')}</Button>
            <Button variant="danger" loading={saving} onClick={() => outcome(cancelling, 'cancelled')}>{t('review:interviews.cancel')}</Button>
          </>
        )}>
        {cancelling && t('review:interviews.cancelBody', { name: displayName(cancelling.student_name), when: formatDateTime(cancelling.slot_start) })}
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </>
  );
}
