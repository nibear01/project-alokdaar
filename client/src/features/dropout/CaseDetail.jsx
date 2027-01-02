/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: Dropout Risk Early Warning
 * FR: FR-M3-05 (factors, follow-up notes, status, programme recommendations)
 * FIGMA: — (no board; follows the applicant-detail layout, DESIGN §3)
 * API: GET /api/dropout/cases/:id · POST /api/dropout/cases/:id/notes
 *      POST /api/dropout/cases/:id/status · POST /api/dropout/cases/:id/recommend
 * PURPOSE: Why a student is at risk (scored factors, CGPA / attendance trend,
 *          household income per member), follow-up notes, case status, and
 *          sending the student the open programmes they can still apply to.
 */
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
// PRACTICE 2 (5 of 6): three places on this page. First the import:
// import { useAuth } from '../../common/auth/AuthContext.jsx';
import { Banner, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { Button, Card, Chip, Textarea, cx } from '../../common/components/ui.jsx';
import { formatDate, formatDateTime, formatNumber, formatTaka } from '../../common/lib/format.js';
import { formatTerm } from '../../common/lib/terms.js';
import { FactorChips, LevelPill, useAreaBase } from './dropoutUi.jsx';






// ============================================================================
// ONE RISK CASE
// COPY ME: a detail page with notes, a status and an action button.
// ============================================================================
export default function CaseDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  // PRACTICE 2 (5 of 6): who is signed in.
  // const { user } = useAuth();
  const base = useAreaBase();

  // Load the data from the server: GET /api/dropout/cases/{id}
  const { data, error, loading, reload } = useApi(`/dropout/cases/${id}`);
  // Remembered while the page is open (changing one redraws it): note, busy, sent.
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(null);
  const [sent, setSent] = useState(null);

  // Loading failed: show the error and a "try again" button.
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (loading || !data) return <SkeletonRows rows={6} />;

  const c = data.case;
  const trend = c.academic_trend || [];
  const hh = c.household;
  const perMember = hh ? Number(hh.monthly_income) / Math.max(1, Number(hh.family_size || 1)) : null;


  // Shared by all buttons: busy state, request, message, reload.
  const run = async (key, fn, ok) => {
    setBusy(key);

    try {
      const res = await fn();
      if (ok) toast(ok);
      reload();
      return res;
    } catch (err) {
      toast(err.message, 'bad');
      return null;
    } finally {
      setBusy(null);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      <button type="button" onClick={() => navigate(`${base}/dropout`)} className="mb-2 inline-flex min-h-[36px] items-center gap-1 text-sm text-muted hover:text-forest">
        <Icon name="chevronLeft" /> {t('dropout:list.title')}
      </button>

      <Card className="mb-5 flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
        <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-cream">
          <span className="font-display text-2xl font-bold leading-none">{formatNumber(c.score)}</span>
          <span className="text-[10px] text-muted">{t('dropout:detail.outOf')}</span>
        </div>

        {/* The part that shows "scored …". */}
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold">{c.student_name}</h1>
          <p className="text-xs text-muted">{[c.district, c.upazila, c.education_level].filter(Boolean).join(' · ') || c.student_email}</p>
          <p className="mt-0.5 text-xs text-muted">{t('dropout:list.scored', { date: formatDateTime(c.computed_at) })}</p>
        </div>
        <span><LevelPill level={c.level} /></span>
      </Card>

      {/* The part that shows "Why this score". */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="text-lg font-semibold">{t('dropout:detail.why')}</h2>
            <p className="mt-1 text-xs text-muted">{t('dropout:detail.whySub')}</p>
            <FactorChips factors={c.factors} className="mt-3" />
          </Card>

          {/* Card "CGPA & attendance by term". */}
          <Card className="p-5">
            <h2 className="text-lg font-semibold">{t('dropout:detail.trend')}</h2>

            {/* Two versions: the first if `trend.length === 0`, otherwise the second. */}
            {trend.length === 0 ? <p className="mt-2 text-sm text-muted">{t('dropout:detail.noTrend')}</p> : (
              <div className="mt-4 flex h-44 items-end gap-3">
                {/* One block for every item in `trend`. */}
                {trend.map((r, i) => {
                  const scale = Number(r.grade_scale || 4) === 5 ? 5 : 4;

                  // Compare with the term before. A clear drop makes the bar red.
                  const prev = trend.slice(0, i).reverse().find((x) => x.cgpa != null);
                  const prevScale = prev ? (Number(prev.grade_scale || 4) === 5 ? 5 : 4) : null;
                  const drop = r.cgpa != null && prev != null && prevScale === scale
                    && (Number(prev.cgpa) - Number(r.cgpa)) * (4 / scale) >= 0.15;

                  // Turn the result into the height of the bar.
                  const barHeight = r.cgpa != null
                    ? Math.max(6, Math.min(110, Math.round((Number(r.cgpa) / scale) * 110)))
                    : 6;
                  const label = r.cgpa != null
                    ? (scale === 5 ? `${formatNumber(r.cgpa, 2)}/5` : formatNumber(r.cgpa, 2))
                    : '—';


                  // What is shown on the screen.
                  return (
                    <div key={r.term} className="flex flex-1 flex-col items-center gap-1.5">
                      <span className={cx('text-xs font-semibold', drop && 'text-danger')}>{label}</span>
                      <div className={cx('w-full max-w-[4rem] rounded-t-lg', drop ? 'bg-danger/70' : 'bg-sage')} style={{ height: `${barHeight}px` }} />
                      <span className="text-[11px] text-muted">{formatTerm(r.term)}</span>
                      {r.attendance_pct != null && <span className={cx('text-[10px]', Number(r.attendance_pct) < 75 ? 'text-danger' : 'text-muted')}>{formatNumber(r.attendance_pct)}%</span>}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Card "Household". */}
          <Card className="p-5">
            <h2 className="text-lg font-semibold">{t('dropout:detail.household')}</h2>

            {hh ? (
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                <div><dt className="label-caps">{t('dropout:detail.income')}</dt><dd className="font-semibold">{formatTaka(hh.monthly_income)}</dd></div>
                <div><dt className="label-caps">{t('dropout:detail.family')}</dt><dd className="font-semibold">{formatNumber(hh.family_size)}</dd></div>
                <div><dt className="label-caps">{t('dropout:detail.earners')}</dt><dd className="font-semibold">{formatNumber(hh.earners)}</dd></div>
                <div><dt className="label-caps">{t('dropout:detail.perMember')}</dt><dd className={cx('font-semibold', perMember < 1500 && 'text-danger')}>{formatTaka(perMember)}</dd></div>
              </dl>
            ) : <p className="mt-2 text-sm text-muted">{t('dropout:detail.noHousehold')}</p>}
          </Card>
        </div>

        {/* The part that shows "Follow-up". */}
        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="text-lg font-semibold">{t('dropout:detail.followUp')}</h2>

            {/* The same button repeated for each item of the list below. */}
            <div className="mt-3 flex flex-wrap gap-2">
              {/* COPY ME dropout 5/5 (page): buttons that save one value. run() sends it, shows a message and reloads. */}
              {['open', 'monitoring', 'resolved'].map((s) => (
                <Chip key={s} active={c.status === s}
                  onClick={() => c.status !== s && run(`status-${s}`, () => api(`/dropout/cases/${id}/status`, { method: 'POST', body: { status: s } }), t('dropout:detail.statusSaved', { status: t(`dropout:status.${s}`) }))}>
                  {t(`dropout:status.${s}`)}
                </Chip>
              ))}
            </div>



            {/* COPY ME (list): One list item for every item in `data.notes`. */}
            {/* Also copy from this page: data. */}
            <ol className="mt-4 space-y-3">
              {data.notes.length === 0 && <li className="text-sm text-muted">{t('dropout:detail.noNotes')}</li>}
              {data.notes.map((n) => (
                <li key={n.id} className="rounded-xl bg-cream/70 px-3 py-2.5 text-sm">
                  <p className="whitespace-pre-line">{n.body}</p>
                  <p className="mt-1 text-[11px] text-muted">{n.author_name} · {formatDateTime(n.created_at)}</p>
                  {/* PRACTICE 2 (5 of 6): the button, only under my own notes. The words (6 of 6) are deleteNote and noteDeleted in en.json and bn.json. */}
                  {/* {String(n.author_id) === String(user?.id) && (
                    <Button className="mt-2" size="sm" variant="danger-outline" loading={busy === `delete-${n.id}`}
                      onClick={() => run(`delete-${n.id}`, () => api(`/dropout/cases/${id}/notes/${n.id}`, { method: 'DELETE' }), t('dropout:detail.noteDeleted'))}>
                      {t('dropout:detail.deleteNote')}
                    </Button>
                  )} */}
                </li>
              ))}
            </ol>
            {/* END OF COPY (list) */}



            <Textarea className="mt-3 min-h-[80px]" value={note} maxLength={2000} placeholder={t('dropout:detail.notePlaceholder')} onChange={(e) => setNote(e.target.value)} />

            {/* Button "Add note": runs run(). */}
            <Button className="mt-2" size="sm" disabled={note.trim().length < 2} loading={busy === 'note'}
              onClick={async () => { const r = await run('note', () => api(`/dropout/cases/${id}/notes`, { method: 'POST', body: { body: note.trim() } }), t('dropout:detail.noteSaved')); if (r) setNote(''); }}>
              {t('dropout:detail.addNote')}
            </Button>
          </Card>

          {/* Card "Programmes they can still apply to". */}
          <Card className="p-5">
            <h2 className="text-lg font-semibold">{t('dropout:detail.recommend')}</h2>
            <p className="mt-1 text-xs text-muted">{t('dropout:detail.recommendSub')}</p>

            {/* One block for every item in `data.recommended_programs`. */}
            <div className="mt-3 space-y-2">
              {data.recommended_programs.length === 0 && <p className="text-sm text-muted">{t('dropout:detail.noPrograms')}</p>}
              {data.recommended_programs.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-sm">
                  <span className="min-w-0"><span className="block truncate font-medium">{p.title}</span>
                    <span className="text-xs text-muted">{formatTaka(p.amount_per_student)}{p.deadline ? ` · ${formatDate(p.deadline)}` : ''}</span></span>
                </div>
              ))}
            </div>

            {/* Two versions: the first if `sent.notified`, otherwise the second. Only if `sent`. */}
            {sent && (sent.notified
              ? <Banner tone="good" icon="check" className="mt-3">{t('dropout:detail.sent')}</Banner>
              : <Banner tone="info" className="mt-3">{t('dropout:detail.alreadySent')}</Banner>)}
            <Button className="mt-3 w-full" variant="amber" disabled={!data.recommended_programs.length} loading={busy === 'rec'}
              onClick={async () => { const r = await run('rec', () => api(`/dropout/cases/${id}/recommend`, { method: 'POST' })); if (r) setSent(r); }}>
              {t('dropout:detail.send')}
            </Button>
          </Card>
        </div>
      </div>
    </>
  );
}
