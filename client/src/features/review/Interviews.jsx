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
import ScheduleInterviewDialog from './ScheduleInterviewDialog.jsx';
import { ProgrammeSelect, useAreaBase, useProgrammes } from './shared.jsx';

// The tabs. LIVE-EDIT new tab: add it here, to bucketQuerySchema and listByProgram on the server, and to
// review:interviews.bucket.* in the locales.
const BUCKETS = ['upcoming', 'reschedule_requested', 'past', 'no_show'];
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

/** 'HH:MM' + minutes → 'HH:MM', or null when it runs past midnight. */
function endTime(start, minutes) {
  const [h, m] = String(start).split(':').map(Number);
  const total = h * 60 + m + Number(minutes);
  if (!Number.isFinite(total) || total >= 24 * 60) return null;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Start time as Hour / Minute / AM-PM dropdowns. The browser's own time box shows 24-hour
 * or AM/PM depending on the computer's settings, which made 4:30 PM easy to enter as AM.
 * value/onChange use 'HH:MM' (24-hour), which is what the API stores.
 */
function TimePicker({ id, value, onChange, labels }) {
  const [h24, m] = String(value || '10:00').split(':').map(Number);
  const hour12 = h24 % 12 || 12;
  const pm = h24 >= 12;
  const emit = (h, min, isPm) => onChange(`${String((h % 12) + (isPm ? 12 : 0)).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
  return (
    <div className="flex gap-1.5" role="group" aria-labelledby={`${id}-label`}>
      <Select id={id} aria-label={labels.hour} value={hour12} onChange={(e) => emit(Number(e.target.value), m, pm)} className="min-w-0 flex-1 !pl-3 !pr-7 !bg-[position:right_0.5rem_center]">
        {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => <option key={h} value={h}>{localDigits(String(h))}</option>)}
      </Select>
      <Select aria-label={labels.minute} value={m - (m % 5)} onChange={(e) => emit(hour12, Number(e.target.value), pm)} className="min-w-0 flex-1 !pl-3 !pr-7 !bg-[position:right_0.5rem_center]">
        {Array.from({ length: 12 }, (_, i) => i * 5).map((x) => <option key={x} value={x}>{localDigits(String(x).padStart(2, '0'))}</option>)}
      </Select>
      <Select aria-label={labels.ampm} value={pm ? 'PM' : 'AM'} onChange={(e) => emit(hour12, m, e.target.value === 'PM')} className="min-w-0 flex-1 !pl-3 !pr-7 !bg-[position:right_0.5rem_center]">
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </Select>
    </div>
  );
}

/** Interview lengths on offer — same list the server accepts (interviews/schemas.js). */
const SLOT_LENGTHS = [15, 20, 30, 45, 60];

// Weekly slot form. Only day, start and length are sent; the server works out the end time (interviews/service.js addSlot).
// LIVE-EDIT default start or length: change the useState values below.
function SlotTemplates({ programId }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { data, reload } = useApi(`/programs/${programId}/slots`);
  const [form, setForm] = useState({ weekday: 0, start_time: '10:00', duration_minutes: 30 });
  const [failure, setFailure] = useState(null);
  // All slots in a programme share one length; once there are slots, new ones use it.
  const fixedLength = data?.slots?.length ? Number(data.slots[0].duration_minutes) : null;
  useEffect(() => {
    if (fixedLength) setForm((f) => (Number(f.duration_minutes) === fixedLength ? f : { ...f, duration_minutes: fixedLength }));
  }, [fixedLength]);
  const dayName = (d) => new Date(2024, 0, 7 + d).toLocaleDateString(i18n.language === 'bn' ? 'bn-BD' : 'en-GB', { weekday: 'long' });
  // One slot = one interview; the end time follows from start + minutes.
  const endPreview = form.start_time && Number(form.duration_minutes) >= 5 ? endTime(form.start_time, form.duration_minutes) : null;

  const add = async (e) => {
    e.preventDefault();
    setFailure(null);
    try {
      await api(`/programs/${programId}/slots`, { method: 'POST', body: { weekday: Number(form.weekday), start_time: form.start_time, duration_minutes: Number(form.duration_minutes) } });
      toast(t('review:interviews.slotAdded'));
      reload();
    } catch (err) { setFailure(err); }
  };
  const remove = async (id) => {
    try { await api(`/slots/${id}`, { method: 'DELETE' }); reload(); } catch (err) { toast(err.message, 'bad'); }
  };

  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">{t('review:interviews.weekly')}</h2>
      <p className="text-xs text-muted">{t('review:interviews.weeklySub')}</p>
      <ul className="mt-3 divide-y divide-line text-sm">
        {(data?.slots || []).map((s) => (
          <li key={s.id} className="flex items-center justify-between py-2">
            <span><strong>{dayName(s.weekday)}</strong> · {formatClock(s.start_time)} – {formatClock(endTime(s.start_time, s.duration_minutes) || s.end_time)} · {t('review:interviews.minutes', { n: formatNumber(s.duration_minutes) })}</span>
            <button type="button" onClick={() => remove(s.id)} className="rounded-full p-1 text-muted hover:text-danger" aria-label={t('review:interviews.removeSlot')}><Icon name="x" /></button>
          </li>
        ))}
        {data && !data.slots?.length && <li className="py-2 text-muted">{t('review:interviews.noTemplates')}</li>}
      </ul>
      <form onSubmit={add} className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3">
        {failure && <Banner className="col-span-2" title={failure.message} />}
        <Field label={t('review:interviews.day')} htmlFor="s-day" className="col-span-2">
          <Select id="s-day" value={form.weekday} onChange={(e) => setForm((f) => ({ ...f, weekday: e.target.value }))}>
            {WEEKDAYS.map((d) => <option key={d} value={d}>{dayName(d)}</option>)}
          </Select>
        </Field>
        <Field label={<span id="s-from-label">{t('review:interviews.from')}</span>} htmlFor="s-from" className="col-span-2">
          <TimePicker id="s-from" value={form.start_time} onChange={(v) => setForm((f) => ({ ...f, start_time: v }))}
            labels={{ hour: t('review:interviews.hour'), minute: t('review:interviews.minute'), ampm: 'AM / PM' }} />
        </Field>
        <Field label={t('review:interviews.length')} htmlFor="s-len" className="col-span-2"
          hint={fixedLength ? t('review:interviews.lengthFixed', { n: formatNumber(fixedLength) }) : undefined}>
          <Select id="s-len" value={form.duration_minutes} disabled={Boolean(fixedLength)}
            onChange={(e) => setForm((f) => ({ ...f, duration_minutes: Number(e.target.value) }))}>
            {SLOT_LENGTHS.map((n) => <option key={n} value={n}>{t('review:interviews.minutes', { n: formatNumber(n) })}</option>)}
          </Select>
        </Field>
        <p className={cx('col-span-2 text-xs', endPreview === null && form.start_time && Number(form.duration_minutes) >= 5 ? 'text-danger' : 'text-muted')} aria-live="polite">
          {endPreview
            ? t('review:interviews.endsAt', { time: formatClock(endPreview) })
            : form.start_time && Number(form.duration_minutes) >= 5 ? t('review:interviews.tooLate') : ''}
        </p>
        <Button type="submit" variant="outline" className="col-span-2" disabled={!endPreview}>{t('review:interviews.addSlot')}</Button>
      </form>
    </Card>
  );
}

export function InterviewsIndex() {
  const { t } = useTranslation();
  const base = useAreaBase();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useProgrammes();
  const list = data?.programs || [];
  const first = list.find((p) => p.status === 'open') || list[0];
  useEffect(() => { if (first) navigate(`${base}/interviews/${first.id}`, { replace: true }); }, [first?.id, base, navigate]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || first) return <SkeletonRows rows={5} />;
  return <EmptyState icon="calendar" title={t('review:queue.noProgrammes')} action={<Button to={`${base}/programmes`}>{t('nav.programmes')}</Button>} />;
}

export default function Interviews() {
  const { programId } = useParams();
  const { t } = useTranslation();
  const toast = useToast();
  const base = useAreaBase();
  const navigate = useNavigate();
  const [bucket, setBucket] = useState('upcoming');
  const [scheduleFor, setScheduleFor] = useState(null); // { application } | { interview }
  const { data, error, loading, reload } = useApi(`/programs/${programId}/interviews`, { bucket });
  const shortlisted = useApi(`/programs/${programId}/applications`, { status: 'shortlisted', limit: 100 });
  const upcoming = useApi(`/programs/${programId}/interviews`, { bucket: 'upcoming' });
  const rescheduleRequests = useApi(`/programs/${programId}/interviews`, { bucket: 'reschedule_requested' });
  const pastInterviews = useApi(`/programs/${programId}/interviews`, { bucket: 'past' });
  const liveInterviews = [
    ...(upcoming.data?.interviews || []),
    ...(rescheduleRequests.data?.interviews || []),
    ...(pastInterviews.data?.interviews || []).filter((i) => ['scheduled', 'reschedule_requested'].includes(i.status)),
  ];
  const scheduledIds = new Set(liveInterviews.map((i) => String(i.application_id)));
  const waiting = (shortlisted.data?.applications || []).filter((a) => !scheduledIds.has(String(a.id)));
  const [pick, setPick] = useState('');

  const outcome = async (iv, status) => {
    try {
      await api(`/interviews/${iv.id}/status`, { method: 'POST', body: { status } });
      toast(t('review:interviews.marked', { status: t(`status.${status}`) }));
      reload(); upcoming.reload(); rescheduleRequests.reload(); pastInterviews.reload();
    } catch (err) { toast(err.message, 'bad'); }
  };
  const reloadAll = () => { reload(); upcoming.reload(); rescheduleRequests.reload(); pastInterviews.reload(); shortlisted.reload(); };
  const list = data?.interviews || [];

  return (
    <>
      <PageHeader title={t('nav.interviews')} subtitle={t('review:interviews.subtitle')}
        actions={<ProgrammeSelect value={programId} onChange={(id) => id && navigate(`${base}/interviews/${id}`)} />} />
      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div>
          <Card className="mb-5 flex flex-wrap items-end gap-3 p-5">
            <Field label={t('review:interviews.newFor')} htmlFor="iv-app" className="min-w-[240px] flex-1">
              <Select id="iv-app" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">{waiting.length ? t('review:interviews.pickApplicant') : t('review:interviews.noneWaiting')}</option>
                {waiting.map((a) => <option key={a.id} value={a.id}>#{a.rank} · {displayName(a.student.name)}</option>)}
              </Select>
            </Field>
            <Button disabled={!pick} onClick={() => {
              const chosen = waiting.find((a) => String(a.id) === pick);
              setScheduleFor({ application: { id: pick, name: chosen?.student.name, student_id: chosen?.student.id } });
            }}>
              <Icon name="calendar" /> {t('review:interviews.newInterview')}
            </Button>
          </Card>

          <Tabs className="mb-4" value={bucket} onChange={setBucket} tabs={BUCKETS.map((b) => ({ value: b, label: t(`review:interviews.bucket.${b}`) }))} />
          {error && <ErrorState error={error} onRetry={reload} />}
          {!error && loading && <SkeletonRows rows={4} />}
          {!error && !loading && list.length === 0 && <EmptyState icon="calendar" title={t('review:interviews.empty')} body={t('review:interviews.emptyBody')} action={<Button variant="outline" to={programId ? `${base}/review/${programId}` : `${base}/review`}>{t('nav.reviewQueue')}</Button>} />}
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
                <div className="flex flex-wrap items-center gap-2">
                  {iv.meet_link && iv.status === 'scheduled' && <Button size="sm" href={iv.meet_link} target="_blank" rel="noreferrer"><Icon name="video" /> {t('review:interviews.join')}</Button>}
                  {iv.status === 'scheduled' && bucket !== 'upcoming' && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => outcome(iv, 'completed')}>{t('review:interviews.markDone')}</Button>
                      <Button size="sm" variant="danger-outline" onClick={() => outcome(iv, 'no_show')}>{t('review:interviews.markNoShow')}</Button>
                    </>
                  )}
                  <MoreMenu items={[
                    ['scheduled', 'reschedule_requested'].includes(iv.status) && { label: t('review:interviews.reschedule'), icon: 'calendar', onClick: () => setScheduleFor({ interview: iv }) },
                    { label: t('review:interviews.openApplicant'), icon: 'user', to: `${base}/applicants/${iv.application_id}` },
                  ]} />
                </div>
              </Card>
            ))}
          </div>
        </div>
        <SlotTemplates programId={programId} />
      </div>

      <ScheduleInterviewDialog open={Boolean(scheduleFor)} onClose={() => { setScheduleFor(null); setPick(''); }} programId={programId}
        application={scheduleFor?.application} interview={scheduleFor?.interview} onDone={reloadAll} />
    </>
  );
}
