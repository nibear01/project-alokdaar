/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ③ Application Review & Smart Selection
 * FR: FR-RS-06 (new interview → calendar event + Meet link + student SMS), FR-RS-07 (reschedule)
 * FIGMA: N1-6 Interview scheduling (slot picker + new interview form + toast)
 * API: GET /api/programs/:id/slots/available · POST /api/applications/:id/interview ·
 *      POST /api/interviews/:id/reschedule
 * PURPOSE: Pick one of the programme's free weekly slots (grouped by day) and
 *          create — or move — an interview. SLOT_CONFLICT details are shown.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { Button, Field, Select, Textarea, cx } from '../../common/components/ui.jsx';
import { Banner, Skeleton, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import { APP_TIME_ZONE, displayName, formatDate, formatTime } from '../../common/lib/format.js';

function groupByDay(slots) {
  const days = new Map();
  slots.forEach((s) => {
    // Group by the Bangladesh calendar day, not the browser's.
    const key = new Date(s.slot_start).toLocaleDateString('en-CA', { timeZone: APP_TIME_ZONE });
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(s);
  });
  return [...days.entries()];
}

/** application = { id, name, student_id? } for a new interview; interview = existing row for reschedule. */
export default function ScheduleInterviewDialog({ open, onClose, programId, application, interview, onDone }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [slots, setSlots] = useState(null);
  const [picked, setPicked] = useState(null); // the chosen slot { slot_start, duration_minutes }
  const [mode, setMode] = useState('online');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPicked(null); setFailure(null); setNotes(interview?.notes || ''); setMode(interview?.mode || 'online'); setSlots(null);
    // LIVE-EDIT how far ahead slots are offered: change 21 below (server maximum: MAX_SLOT_RANGE_DAYS = 31).
    const from = new Date().toISOString();
    const to = new Date(Date.now() + 21 * 86400000).toISOString();
    const query = {
      from,
      to,
      ...(interview?.id ? { exclude_id: interview.id } : {}),
      ...(interview?.student_id || application?.student_id ? { student_id: interview?.student_id || application?.student_id } : {}),
      ...(!(interview?.student_id || application?.student_id) && (interview?.application_id || application?.id)
        ? { application_id: interview?.application_id || application?.id }
        : {}),
    };
    api(`/programs/${programId}/slots/available`, { query })
      .then((r) => { if (!cancelled) setSlots(r.slots || []); })
      .catch((err) => { if (!cancelled) { setFailure(err); setSlots([]); } });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on ids: callers may pass fresh objects each render
  }, [open, programId, interview?.id, application?.id]);

  const submit = async () => {
    setBusy(true);
    setFailure(null);
    try {
      // Send the slot's own length so a 45-minute slot books a 45-minute meeting.
      // Always include `notes` on reschedule (empty string clears existing notes).
      const trimmedNotes = notes.trim();
      const body = {
        slot_start: picked.slot_start,
        duration_minutes: picked.duration_minutes,
        mode,
        ...(interview ? { notes: trimmedNotes } : trimmedNotes ? { notes: trimmedNotes } : {}),
      };
      const res = interview
        ? await api(`/interviews/${interview.id}/reschedule`, { method: 'POST', body })
        : await api(`/applications/${application.id}/interview`, { method: 'POST', body });
      // The API says whether a real Google Calendar invite + Meet link was made, or the
      // placeholder used while Calendar isn't connected (server .env).
      const viaGoogle = res?.calendar ? res.calendar === 'google' : Boolean(res?.interview?.calendar_event_id);
      if (interview) toast(viaGoogle ? t('review:interviews.rescheduled') : t('review:interviews.rescheduledLocal'));
      else toast(viaGoogle ? t('review:interviews.created') : t('review:interviews.createdLocal'));
      onClose();
      onDone?.();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };

  const name = displayName(interview?.student_name || application?.name);
  return (
    <Dialog open={open} onClose={onClose} size="lg" icon="calendar"
      title={interview ? t('review:interviews.rescheduleTitle', { name }) : t('review:interviews.newTitle', { name })}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>
          <Button disabled={!picked} loading={busy} onClick={submit}>{interview ? t('review:interviews.reschedule') : t('review:interviews.create')}</Button>
        </>
      )}>
      {failure && (
        <Banner className="mb-3" title={failure.message}>
          {(failure.details?.conflicts || []).map((c) => formatTime(c.slot_start)).join(', ') || failure.code}
        </Banner>
      )}
      <p className="text-muted">{t('review:interviews.pickSlot')} <span className="text-xs">({t('review:interviews.timesLocal')})</span></p>
      {slots === null ? <Skeleton className="mt-3 h-40" /> : slots.length === 0 ? (
        <Banner tone="warn" className="mt-3">{t('review:interviews.noSlots')}</Banner>
      ) : (
        <div className="mt-3 grid max-h-72 grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3">
          {groupByDay(slots).map(([day, list]) => (
            <div key={day}>
              <div className="rounded-xl bg-sage-soft px-3 py-2 text-center">
                <p className="text-[11px] uppercase text-muted">{formatDate(list[0].slot_start, { weekday: 'short', timeZone: APP_TIME_ZONE })}</p>
                <p className="font-display font-semibold">{formatDate(list[0].slot_start, { day: 'numeric', month: 'short', timeZone: APP_TIME_ZONE })}</p>
              </div>
              <div className="mt-2 space-y-1.5">
                {list.map((s) => (
                  <button key={s.slot_start} type="button" onClick={() => setPicked(s)} aria-pressed={picked?.slot_start === s.slot_start}
                    className={cx('w-full rounded-full border py-1.5 text-xs', picked?.slot_start === s.slot_start ? 'border-info bg-info-soft font-semibold text-info' : 'border-line hover:border-forest/30')}>
                    {formatTime(s.slot_start)}–{formatTime(Date.parse(s.slot_start) + s.duration_minutes * 60000)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-[160px_1fr]">
        <Field label={t('review:interviews.mode')} htmlFor="iv-mode">
          <Select id="iv-mode" value={mode} onChange={(e) => setMode(e.target.value)}>
            {['online', 'in_person', 'phone'].map((m) => <option key={m} value={m}>{t(`review:interviews.modes.${m}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('review:interviews.notes')} htmlFor="iv-notes">
          <Textarea id="iv-notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-[42px]" />
        </Field>
      </div>
      <p className="mt-3 text-xs text-muted">{t('review:interviews.meetNote')}</p>
    </Dialog>
  );
}
