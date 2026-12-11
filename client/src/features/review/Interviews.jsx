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
import { Button, Card, Field, Input, PageHeader, Pill, Select, StatusPill, Tabs } from '../../common/components/ui.jsx';
import { Banner, EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import MoreMenu from '../../common/components/MoreMenu.jsx';
import { displayName, formatDateTime, formatNumber, localDigits } from '../../common/lib/format.js';
import ScheduleInterviewDialog from './ScheduleInterviewDialog.jsx';
import { ProgrammeSelect, useAreaBase, useProgrammes } from './shared.jsx';

const BUCKETS = ['upcoming', 'reschedule_requested', 'past', 'no_show'];
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

function SlotTemplates({ programId }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { data, reload } = useApi(`/programs/${programId}/slots`);
  const [form, setForm] = useState({ weekday: 0, start_time: '10:00', end_time: '13:00', duration_minutes: 30 });
  const [failure, setFailure] = useState(null);
  const dayName = (d) => new Date(2024, 0, 7 + d).toLocaleDateString(i18n.language === 'bn' ? 'bn-BD' : 'en-GB', { weekday: 'long' });

  const add = async (e) => {
    e.preventDefault();
    setFailure(null);
    try {
      await api(`/programs/${programId}/slots`, { method: 'POST', body: { ...form, weekday: Number(form.weekday), duration_minutes: Number(form.duration_minutes) } });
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
            <span><strong>{dayName(s.weekday)}</strong> · {localDigits(s.start_time.slice(0, 5))}–{localDigits(s.end_time.slice(0, 5))} · {t('review:interviews.minutes', { n: formatNumber(s.duration_minutes) })}</span>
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
        <Field label={t('review:interviews.from')} htmlFor="s-from"><Input id="s-from" type="time" value={form.start_time} onChange={(e) => setForm((f) => ({ ...f, start_time: e.target.value }))} /></Field>
        <Field label={t('review:interviews.to')} htmlFor="s-to"><Input id="s-to" type="time" value={form.end_time} onChange={(e) => setForm((f) => ({ ...f, end_time: e.target.value }))} /></Field>
        <Field label={t('review:interviews.length')} htmlFor="s-len"><Input id="s-len" type="number" min="5" max="480" value={form.duration_minutes} onChange={(e) => setForm((f) => ({ ...f, duration_minutes: e.target.value }))} /></Field>
        <Button type="submit" variant="outline" className="self-end">{t('review:interviews.addSlot')}</Button>
      </form>
    </Card>
  );
}

export function InterviewsIndex() {
  const base = useAreaBase();
  const navigate = useNavigate();
  const { data } = useProgrammes();
  const first = (data?.programs || []).find((p) => p.status === 'open') || data?.programs?.[0];
  useEffect(() => { if (first) navigate(`${base}/interviews/${first.id}`, { replace: true }); }, [first?.id, base, navigate]); // eslint-disable-line react-hooks/exhaustive-deps
  return <SkeletonRows rows={5} />;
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
  const scheduledIds = new Set((upcoming.data?.interviews || []).map((i) => String(i.application_id)));
  const waiting = (shortlisted.data?.applications || []).filter((a) => !scheduledIds.has(String(a.id)));
  const [pick, setPick] = useState('');

  const outcome = async (iv, status) => {
    try {
      await api(`/interviews/${iv.id}/status`, { method: 'POST', body: { status } });
      toast(t('review:interviews.marked', { status: t(`status.${status}`) }));
      reload(); upcoming.reload();
    } catch (err) { toast(err.message, 'bad'); }
  };
  const reloadAll = () => { reload(); upcoming.reload(); shortlisted.reload(); };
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
            <Button disabled={!pick} onClick={() => setScheduleFor({ application: { id: pick, name: waiting.find((a) => String(a.id) === pick)?.student.name } })}>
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
                  <p className="text-[11px] uppercase">{new Date(iv.slot_start).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</p>
                  <p className="font-display text-lg font-semibold">{localDigits(new Date(iv.slot_start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</p>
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
                    iv.status === 'scheduled' && { label: t('review:interviews.reschedule'), icon: 'calendar', onClick: () => setScheduleFor({ interview: iv }) },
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
