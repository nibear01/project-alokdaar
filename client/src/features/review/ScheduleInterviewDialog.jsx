/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ③ Application Review & Smart Selection
 * FR: FR-RS-06 (new interview → calendar event + Meet link + student SMS), FR-RS-07 (reschedule)
 * FIGMA: N1-6 Interview scheduling (slot picker + new interview form + toast)
 * API: GET /api/programs/:id/slots/available · POST /api/applications/:id/interview ·
 *      POST /api/interviews/:id/reschedule
 * PURPOSE: Create — or move — an interview. Free times come from the server without any
 *          setup and the first one is already picked, so booking is one click. The provider
 *          can also pick another length, another free time, or type any date and time.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { Button, Field, Input, Select, Textarea, cx } from '../../common/components/ui.jsx';
import { Banner, Skeleton, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import { APP_TIME_ZONE, displayName, formatDate, formatDateTime, formatTime } from '../../common/lib/format.js';
import { LengthField, TimePicker, dhakaDay, dhakaToIso, validLength } from './InterviewTime.jsx';

// LIVE-EDIT how far ahead times are offered (server maximum: MAX_SLOT_RANGE_DAYS = 31).
const DAYS_AHEAD = 21;






// ============================================================================
// POP-UP: CHOOSE AN INTERVIEW TIME
// CODE SEGMENT 293 - a booking form: load the free times, choose one, save.
// ============================================================================
/** application = { id, name, student_id? } for a new interview; interview = existing row for reschedule. */
export default function ScheduleInterviewDialog({ open, onClose, programId, application, interview, onDone }) {
  const { t } = useTranslation();
  const toast = useToast();
  // Remembered while the page is open (changing one redraws it): slots, source, picked, day, length, wanted,
  // custom, mode, ….
  const [slots, setSlots] = useState(null); // null = loading
  const [source, setSource] = useState('auto'); // 'weekly' = the provider's own times, 'auto' = office hours
  const [picked, setPicked] = useState(null); // ISO start time
  const [day, setDay] = useState(null); // the day whose times are shown
  const [length, setLength] = useState(null); // typed minutes; null = the slot's own length
  const [wanted, setWanted] = useState(null); // the length the free times are loaded for
  const [custom, setCustom] = useState(null); // { day, time } while typing another time
  const [mode, setMode] = useState('online');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [refresh, setRefresh] = useState(0);

  // The time the student asked for, if it is still ahead.
  const proposed = interview?.proposed_slot_start && new Date(interview.proposed_slot_start) > new Date()
    ? new Date(interview.proposed_slot_start).toISOString() : null;


  // Fresh form each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setPicked(proposed); setDay(null); setCustom(null); setSlots(null); setFailure(null);
    setLength(interview?.duration_minutes ?? null); setWanted(interview?.duration_minutes ?? null);
    setMode(interview?.mode || 'online'); setNotes(interview?.notes || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on ids: callers may pass fresh objects each render
  }, [open, programId, interview?.id, application?.id]);


  // Wait until typing stops before reloading the free times for the new length.
  useEffect(() => {
    if (length === null || !validLength(length)) return undefined;
    const timer = setTimeout(() => setWanted(Number(length)), 400);
    return () => clearTimeout(timer);
  }, [length]);


  // Load the free times; again when the length changes or a time was just taken.
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const studentId = interview?.student_id || application?.student_id;
    setSlots(null);

    api(`/programs/${programId}/slots/available`, {
      query: {
        from: new Date().toISOString(),
        to: new Date(Date.now() + DAYS_AHEAD * 86400000).toISOString(),
        ...(wanted ? { duration_minutes: wanted } : {}),
        ...(interview ? { exclude_id: interview.id } : {}),
        ...(studentId ? { student_id: studentId } : { application_id: interview?.application_id || application?.id }),
      },
    })
      .then((r) => {
        if (cancelled) return;
        const list = r.slots || [];
        setSlots(list);
        setSource(r.source || 'auto');

        // Keep the current choice if it is still free, else take the first one that gives a day's notice.
        const next = list.find((s) => new Date(s.slot_start) > Date.now() + 86400000) || list[0];
        setPicked((p) => (p && (p === proposed || list.some((s) => s.slot_start === p)) ? p : next?.slot_start ?? null));
      })
      .catch((err) => { if (!cancelled) { setFailure(err); setSlots([]); } });

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on ids: callers may pass fresh objects each render
  }, [open, programId, interview?.id, application?.id, wanted, refresh]);

  const days = new Map(); // 'YYYY-MM-DD' (Bangladesh) → its free times

  (slots || []).forEach((s) => {
    const key = dhakaDay(s.slot_start);
    days.set(key, [...(days.get(key) || []), s]);
  });

  const pickedDay = picked ? dhakaDay(picked) : null;
  const shownDay = [day, pickedDay].find((d) => d && days.has(d)) || [...days.keys()][0];

  const start = custom ? dhakaToIso(custom.day, custom.time) : picked;
  const typed = length ?? slots?.find((s) => s.slot_start === start)?.duration_minutes ?? 30;
  const lengthOk = validLength(typed);
  const minutes = Number(typed);
  const isPast = Boolean(start) && new Date(start) <= new Date();


  // Sends POST /api/interviews/{id}/reschedule, POST /api/applications/{id}/interview to the server.
  const submit = async () => {
    setBusy(true);
    setFailure(null);

    try {
      // Always include `notes` on reschedule (empty string clears existing notes).
      const trimmedNotes = notes.trim();

      const body = {
        slot_start: start,
        duration_minutes: minutes,
        mode,
        ...(interview || trimmedNotes ? { notes: trimmedNotes } : {}),
      };

      const res = interview
        ? await api(`/interviews/${interview.id}/reschedule`, { method: 'POST', body })
        : await api(`/applications/${application.id}/interview`, { method: 'POST', body });

      // The API says whether a real Google Calendar invite + Meet link was made, or the
      // placeholder used while Calendar isn't connected (server .env).
      const viaGoogle = res?.calendar === 'google';
      if (interview) toast(viaGoogle ? t('review:interviews.rescheduled') : t('review:interviews.rescheduledLocal'));
      else toast(viaGoogle ? t('review:interviews.created') : t('review:interviews.createdLocal'));
      onClose();
      onDone?.();
    } catch (err) {
      setFailure(err);
      if (err.code === 'SLOT_CONFLICT') setRefresh((n) => n + 1); // someone took it: show what is free now
      if (err.code === 'INTERVIEW_EXISTS') onDone?.();
    } finally {
      setBusy(false);
    }
  };


  const chip = (on) => (on ? 'border-info bg-info-soft font-semibold text-info' : 'border-line hover:border-forest/30');
  const name = displayName(interview?.student_name || application?.name);



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Dialog open={open} onClose={onClose} size="lg" icon="calendar"
      title={interview ? t('review:interviews.rescheduleTitle', { name }) : t('review:interviews.newTitle', { name })}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>
          <Button disabled={!start || isPast || !lengthOk || (slots === null && !custom)} loading={busy} onClick={submit}>{interview ? t('review:interviews.reschedule') : t('review:interviews.create')}</Button>
        </>
      )}>
      {/* Message box: "That time clashes with another interview. The…". */}
      {failure && (
        <Banner className="mb-3" title={failure.code === 'SLOT_CONFLICT' ? t('review:interviews.conflict') : failure.message}>
          {(failure.details?.conflicts || []).map((c) => formatDateTime(c.slot_start)).join(', ')}
        </Banner>
      )}

      {/* Button "Student proposed …". Only if `proposed`. */}
      {proposed && (
        <button type="button" onClick={() => { setPicked(proposed); setCustom(null); }} aria-pressed={!custom && picked === proposed}
          className={cx('mb-4 w-full rounded-xl border p-3 text-left', chip(!custom && picked === proposed))}>
          <span className="block">{t('review:interviews.proposed', { when: formatDateTime(proposed) })}</span>
          {interview.reschedule_note && <span className="mt-0.5 block text-xs font-normal text-muted">{interview.reschedule_note}</span>}
        </button>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <LengthField id="iv-len" value={typed} onChange={setLength} />

        {/* Field "Mode". */}
        <Field label={t('review:interviews.mode')} htmlFor="iv-mode">
          <Select id="iv-mode" value={mode} onChange={(e) => setMode(e.target.value)}>
            {['online', 'in_person', 'phone'].map((m) => <option key={m} value={m}>{t(`review:interviews.modes.${m}`)}</option>)}
          </Select>
        </Field>
      </div>

      {/* Checked from top to bottom: `custom` → still loading → `slots.length === 0` → otherwise the last one. */}
      {custom ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label={t('review:interviews.date')} htmlFor="iv-date">
            <Input id="iv-date" type="date" min={dhakaDay(Date.now())} value={custom.day} onChange={(e) => setCustom((c) => ({ ...c, day: e.target.value }))} />
          </Field>
          <Field label={<span id="iv-time-label">{t('review:interviews.from')}</span>} htmlFor="iv-time">
            {/* Time Picker (its own component). */}
            <TimePicker id="iv-time" value={custom.time} onChange={(time) => setCustom((c) => ({ ...c, time }))}
              labels={{ hour: t('review:interviews.hour'), minute: t('review:interviews.minute'), ampm: 'AM / PM' }} />
          </Field>
        </div>
      ) : slots === null ? <Skeleton className="mt-4 h-40" /> : slots.length === 0 ? (
        <Banner tone="warn" className="mt-4">{t('review:interviews.noSlots')}</Banner>
      ) : (
        <div className="mt-4">
          <p className="text-xs text-muted">{t(`review:interviews.source.${source}`)}</p>

          {/* The same button repeated for each item of the list below. */}
          <div className="mt-2 flex gap-2 overflow-x-auto pb-2">
            {[...days].map(([key, list]) => (
              <button key={key} type="button" aria-pressed={key === shownDay} onClick={() => setDay(key)}
                className={cx('w-[4.5rem] shrink-0 rounded-xl border px-2 py-1.5 text-center', chip(key === shownDay))}>
                <span className="block text-[11px]">{formatDate(list[0].slot_start, { weekday: 'short', timeZone: APP_TIME_ZONE })}</span>
                <span className="block text-sm font-semibold">{formatDate(list[0].slot_start, { day: 'numeric', month: 'short', timeZone: APP_TIME_ZONE })}</span>
              </button>
            ))}
          </div>

          {/* One button for every item in `days.get(shownDay) || []`. */}
          <div className="mt-1 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {(days.get(shownDay) || []).map((s) => (
              <button key={s.slot_start} type="button" onClick={() => setPicked(s.slot_start)} aria-pressed={picked === s.slot_start}
                className={cx('rounded-full border py-2 text-xs', chip(picked === s.slot_start))}>
                {formatTime(s.slot_start)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Button "Back to the free times" / "Choose another date or time". */}
      <button type="button" className="mt-3 text-sm font-semibold text-leaf underline underline-offset-2"
        onClick={() => setCustom(custom ? null : { day: pickedDay || dhakaDay(Date.now() + 86400000), time: '10:00' })}>
        {custom ? t('review:interviews.backToFree') : t('review:interviews.otherTime')}
      </button>

      {/* The part that shows "Pick a time in the future." / "Pick a time to continue.". */}
      <p className={cx('mt-3 rounded-xl p-3', isPast ? 'bg-danger-soft text-danger' : 'bg-cream')} aria-live="polite">
        {isPast ? t('review:student.pastTime') : start
          ? <><strong>{formatDate(start, { weekday: 'long', day: 'numeric', month: 'long', timeZone: APP_TIME_ZONE })}</strong>, {formatTime(start)}{lengthOk && ` – ${formatTime(Date.parse(start) + minutes * 60000)}`} <span className="text-xs text-muted">({t('review:interviews.timesLocal')})</span></>
          : t('review:interviews.pickTime')}
      </p>

      {/* Field "Notes for the student". */}
      <Field label={t('review:interviews.notes')} htmlFor="iv-notes" className="mt-3">
        <Textarea id="iv-notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-[42px]" />
      </Field>
      {mode === 'online' && <p className="mt-3 text-xs text-muted">{t('review:interviews.meetNote')}</p>}
    </Dialog>
  );
}
