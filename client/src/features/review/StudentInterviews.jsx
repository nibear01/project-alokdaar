/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ③ Application Review & Smart Selection
 * FR: FR-RS-09 (student interview view: countdown, Join Meet, request another slot, tips)
 * FIGMA: N1-9 Student interview view
 * API: GET /api/interviews/mine · POST /api/interviews/:id/request-slot
 * PURPOSE: The student side of the interview flow (lives with the review
 *          feature that creates interviews; mounted in the student shell).
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, Field, Input, PageHeader, Pill, StatusPill } from '../../common/components/ui.jsx';
import { EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Dialog from '../../common/components/Dialog.jsx';
import Icon from '../../common/components/Icon.jsx';
import { formatDateTime, localDigits } from '../../common/lib/format.js';
import { TimePicker, dhakaDay, dhakaToIso } from './InterviewTime.jsx';






// ============================================================================
// COUNTDOWN
// CODE SEGMENT 294 - anything that must update by itself: a new time every 30 seconds.
// ============================================================================
function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now());


  // Runs when the page opens and when ms changes. The returned function cleans up.
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}




// CODE SEGMENT 295 - time left until a date: <Countdown at={date} />.
function Countdown({ at }) {
  const { t } = useTranslation();
  const now = useNow();
  const diff = Math.max(0, new Date(at).getTime() - now);
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);


  // What is shown on the screen.
  return (
    <div className="flex gap-3" aria-label={t('review:student.countdown')}>
      {/* The same block repeated for each item of this list. */}
      {[[d, t('review:student.days')], [h, t('review:student.hours')], [m, t('review:student.mins')]].map(([v, l]) => (
        <div key={l} className="min-w-[64px] rounded-xl bg-white/15 px-3 py-2 text-center">
          <p className="font-display text-2xl font-semibold">{localDigits(String(v).padStart(2, '0'))}</p>
          <p className="text-[11px] opacity-80">{l}</p>
        </div>
      ))}
    </div>
  );
}






// ============================================================================
// STUDENT: MY INTERVIEWS
// ============================================================================
export default function StudentInterviews() {
  const { t } = useTranslation();
  const toast = useToast();

  // Load the data from the server: GET /api/interviews/mine
  const { data, error, loading, reload } = useApi('/interviews/mine');
  // Remembered while the page is open (changing one redraws it): requesting, day, time, note, busy, failure.
  const [requesting, setRequesting] = useState(null);
  const [day, setDay] = useState('');
  const [time, setTime] = useState('10:00'); // Bangladesh time
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const now = useNow(); // re-checks every 30 s, so an interview moves to "past" by itself when it ends

  // The server sends one interview per application. Upcoming = live and still ahead
  // (soonest first); the soonest gets the big card, the rest their own rows with Join.
  const list = [...(data?.interviews || [])].sort((a, b) => new Date(a.slot_start) - new Date(b.slot_start));
  const isLive = (i) => ['scheduled', 'reschedule_requested'].includes(i.status);
  const ending = (i) => new Date(i.slot_start).getTime() + Number(i.duration_minutes || 30) * 60000;
  const upcoming = list.filter((i) => isLive(i) && ending(i) > now);
  const next = upcoming[0];
  const laterUpcoming = upcoming.slice(1);
  const past = list.filter((i) => !upcoming.includes(i)).reverse();



  // ==========================================================================
  // ASK FOR ANOTHER TIME
  // CODE SEGMENT 296 - a pop-up form with a date and time and a note.
  // ==========================================================================
  const openRequest = (iv) => {
    setDay('');
    setTime('10:00');
    setNote('');
    setFailure(null);
    setRequesting(iv);
  };


  const closeRequest = () => {
    setRequesting(null);
    setNote('');
    setFailure(null);
  };


  // Sends POST /api/interviews/{id}/request-slot to the server, then loads the list again.
  const request = async () => {
    setFailure(null);

    // Typed dates can bypass the picker's min — never send a time in the past.
    const proposed = dhakaToIso(day, time);
    if (!proposed || new Date(proposed) <= new Date()) { setFailure({ message: t('review:student.pastTime') }); return; }
    setBusy(true);

    try {
      await api(`/interviews/${requesting.id}/request-slot`, { method: 'POST', body: { proposed_slot_start: proposed, ...(note.trim() ? { note: note.trim() } : {}) } });
      toast(t('review:student.requested'));
      closeRequest();
      reload();
    } catch (err) { setFailure(err); } finally { setBusy(false); }
  };


  // Loading failed: show the error and a "try again" button.
  if (error) return <ErrorState error={error} onRetry={reload} />;



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Interviews". */}
      <PageHeader title={t('nav.interviews')} subtitle={t('review:student.subtitle')} />

      {loading ? <SkeletonRows rows={3} /> : list.length === 0 ? (
        <EmptyState icon="calendar" title={t('review:student.empty')} body={t('review:student.emptyBody')} action={<Button to="/student/applications">{t('nav.myApplications')}</Button>} />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-5">
            {/* Buttons: "Join Meet", "Request another slot". Only if `next`. */}
            {next && (
              <Card className="border-forest bg-forest p-6 text-white">
                <Pill tone="info" dot>{t('status.interview')}</Pill>
                <h2 className="mt-3 text-2xl font-semibold">{next.program_title}</h2>
                <p className="mt-1 text-white/75">{formatDateTime(next.slot_start)} · {t(`review:interviews.modes.${next.mode}`)}</p>
                <div className="mt-5">{new Date(next.slot_start) > now ? <Countdown at={next.slot_start} /> : <p className="text-lg font-semibold">{t('review:student.now')}</p>}</div>

                {/* Buttons: "Join Meet", "Request another slot". */}
                <div className="mt-6 flex flex-wrap gap-2">
                  {next.meet_link && <Button variant="amber" href={next.meet_link} target="_blank" rel="noreferrer"><Icon name="video" /> {t('review:interviews.join')}</Button>}
                  {next.status === 'scheduled' && (
                    <Button variant="ghost" className="bg-white/10 text-white hover:bg-white/20" onClick={() => openRequest(next)}>{t('review:student.request')}</Button>
                  )}
                </div>
                {next.notes && <p className="mt-4 rounded-xl bg-white/10 p-3 text-sm">{next.notes}</p>}
                {next.proposed_slot_start && <p className="mt-3 text-xs text-amber">{t('review:interviews.proposed', { when: formatDateTime(next.proposed_slot_start) })}</p>}
              </Card>
            )}

            {/* Card "Also coming up". Only if `laterUpcoming.length > 0`. */}
            {laterUpcoming.length > 0 && (
              <Card className="p-5">
                <h2 className="text-lg font-semibold">{t('review:student.alsoUpcoming')}</h2>



                {/* CODE SEGMENT 297 - (list) One list item for every item in `laterUpcoming`. */}
                {/* Also copy from this page: laterUpcoming, openRequest. */}
                <ul className="mt-3 divide-y divide-line">
                  {laterUpcoming.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{i.program_title}</p>
                        <p className="text-xs text-muted">{formatDateTime(i.slot_start)} · {t(`review:interviews.modes.${i.mode}`)}</p>
                        {i.proposed_slot_start && <p className="text-xs text-amber-ink">{t('review:interviews.proposed', { when: formatDateTime(i.proposed_slot_start) })}</p>}
                      </div>
                      <StatusPill status={i.status} />
                      {i.meet_link && <Button size="sm" variant="outline" href={i.meet_link} target="_blank" rel="noreferrer"><Icon name="video" /> {t('review:interviews.join')}</Button>}
                      {i.status === 'scheduled' && <Button size="sm" variant="ghost" onClick={() => openRequest(i)}>{t('review:student.request')}</Button>}
                    </li>
                  ))}
                </ul>
                {/* END OF COPY (list) */}
              </Card>
            )}

            {/* Card "Past interviews". Only if `past.length > 0`. */}
            {past.length > 0 && (
              <Card className="p-5">
                <h2 className="text-lg font-semibold">{t('review:student.past')}</h2>



                {/* CODE SEGMENT 298 - (list) One list item for every item in `past`. */}
                {/* Also copy from this page: past, isLive. */}
                <ul className="mt-3 divide-y divide-line">
                  {past.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                      <div className="min-w-0 flex-1"><p className="font-medium">{i.program_title}</p><p className="text-xs text-muted">{formatDateTime(i.slot_start)}</p></div>

                      {/* A past interview the provider hasn't marked yet is waiting on its result, not "Scheduled". */}
                      {isLive(i) ? <Pill tone="neutral" dot>{t('review:student.awaitingResult')}</Pill> : <StatusPill status={i.status} />}
                    </li>
                  ))}
                </ul>
                {/* END OF COPY (list) */}
              </Card>
            )}
          </div>

          {/* Card that shows "Interview tips". */}
          <Card className="h-fit bg-sage-soft/60 p-5">
            <p className="font-semibold">{t('review:student.tipsTitle')}</p>
            <ul className="mt-3 list-disc space-y-2 pl-4 text-sm text-forest/80">
              {[1, 2, 3, 4].map((n) => <li key={n}>{t(`review:student.tip${n}`)}</li>)}
            </ul>
          </Card>
        </div>
      )}



      {/* CODE SEGMENT 299 - (pop-up) Pop-up window: "Request another slot". Open when `Boolean(requesting` is true.
          Buttons: "Cancel", "Send request". */}
      {/* Also copy from this page: requesting, closeRequest, busy, day, request, failure, setDay, time, setTime,
          note, setNote. */}
      <Dialog open={Boolean(requesting)} onClose={closeRequest} title={t('review:student.requestTitle')} icon="calendar"
        footer={(
          <>
            <Button variant="outline" onClick={closeRequest}>{t('actions.cancel')}</Button>
            <Button loading={busy} disabled={!day} onClick={request}>{t('review:student.send')}</Button>
          </>
        )}>
        {failure && <p className="mb-3 text-sm text-danger">{failure.message}</p>}
        <p className="text-muted">{t('review:student.requestBody')}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {/* Field "Date". */}
          <Field label={t('review:interviews.date')} htmlFor="req-day"><Input id="req-day" type="date" min={dhakaDay(Date.now())} value={day} onChange={(e) => setDay(e.target.value)} /></Field>
          <Field label={<span id="req-time-label">{t('review:interviews.from')}</span>} htmlFor="req-time">
            <TimePicker id="req-time" value={time} onChange={setTime} labels={{ hour: t('review:interviews.hour'), minute: t('review:interviews.minute'), ampm: 'AM / PM' }} />
          </Field>
        </div>
        <p className="mt-1 text-xs text-muted">{t('review:interviews.timesLocal')}</p>

        {/* Field "Note (optional)". */}
        <Field label={t('review:student.note')} htmlFor="req-note" className="mt-3"><Input id="req-note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </>
  );
}
