/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Role home pages inside the app shell (Figma C2 "Welcome back" /
 *          "Admin workspace"). Stat cards only — each links into the member
 *          feature that owns the details. Uses Promise.allSettled so one failing
 *          endpoint never blanks the whole dashboard.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, IconBadge, PageHeader, StatCard, cx } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import ProfileCompletion from '../components/ProfileCompletion.jsx';
import { Banner, Skeleton } from '../components/Feedback.jsx';
import SkeletonHandoff from '../components/SkeletonHandoff.jsx';
import { skipKey } from './Onboarding.jsx';
import { APP_TIME_ZONE, daysUntil, displayName, formatDate, formatNumber, formatTaka, formatTakaShort, formatTime } from '../lib/format.js';






// ============================================================================
// LOAD SEVERAL THINGS TOGETHER
// CODE SEGMENT 183 - a page that needs many requests: one that fails does not break the others.
// ============================================================================
function useAll(paths) {
  // Remembered while the page is open (changing one redraws it): tick, state.
  const [tick, setTick] = useState(0);
  const [state, setState] = useState({ loading: true, results: [], errors: [] });
  const key = paths.join('|');


  // Runs when the page opens and when key, tick changes. The returned function cleans up.
  useEffect(() => {
    let alive = true;

    Promise.allSettled(paths.map((p) => api(p))).then((settled) => {
      if (!alive) return;

      setState({
        loading: false,
        results: settled.map((r) => (r.status === 'fulfilled' ? r.value : null)),
        errors: settled.map((r) => (r.status === 'rejected' ? r.reason : null)),
      });
    });

    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick]);

  return { ...state, reload: () => setTick((n) => n + 1) };
}






// ============================================================================
// NUMBER CARDS
// ============================================================================
/** StatCard that never disguises a failed request as zero (UX-06). */
function SafeStatCard({ failed, onRetry, label, icon, iconTone, to, ...rest }) {
  const { t } = useTranslation();

  if (failed) {


    // What is shown on the screen: card that shows "Couldn't load".
    return (
      <Card className="flex flex-col justify-between p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-medium text-muted">{label}</p>
          <IconBadge name={icon} tone={iconTone} size="sm" />
        </div>
        <p className="mt-2 font-display text-lg font-semibold text-danger">{t('dashboard.loadFailed')}</p>

        {/* Button "Try again": runs onRetry(). */}
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 self-start text-xs font-semibold text-leaf hover:underline"
        >
          {t('actions.retry')}
        </button>
      </Card>
    );
  }

  return <StatCard to={to} label={label} icon={icon} iconTone={iconTone} {...rest} />;
}




function StatGrid({ loading, children }) {
  const grid = 'grid gap-4 sm:grid-cols-2 xl:grid-cols-4';

  return (
    <SkeletonHandoff loading={loading} skeleton={<div className={grid}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div>}>
      <div className={grid}>{children}</div>
    </SkeletonHandoff>
  );
}






// ============================================================================
// STUDENT: WHAT TO DO NEXT
// ============================================================================
/**
 * The single most useful next step for the student, in priority order:
 * interview soon → document to re-upload → draft to finish → bookmarked
 * programme to apply to → browse. Returns null while nothing applies.
 */
// Checks the most urgent thing first and returns at the first match.
function nextStep(t, apps, bookmarks, docs) {
  const now = Date.now();
  const interview = apps
    .filter((a) => a.interview_at && new Date(a.interview_at).getTime() > now && a.status === 'shortlisted')
    .sort((a, b) => new Date(a.interview_at) - new Date(b.interview_at))[0];

  if (interview) {
    const days = calendarDays(interview.interview_at);

    // What the other files can use.
    return {
      icon: 'video', tone: 'info',
      title: days <= 0 ? t('dashboard.next.interviewToday') : t('dashboard.next.interview', { count: days, n: formatNumber(days) }),
      body: interview.program_title,
      cta: interview.meet_link ? t('dashboard.next.join') : t('dashboard.next.seeInterview'),
      href: interview.meet_link || undefined,
      to: interview.meet_link ? undefined : '/student/interviews',
    };
  }

  // 2nd: a document was refused, so it must be uploaded again.
  const redo = (docs?.documents || []).find((d) => d.status === 'action_required' || d.status === 'rejected');

  if (redo) {
    const kind = t(`vault:kind.${redo.kind}`, { defaultValue: redo.kind });
    return { icon: 'alert', tone: 'bad', title: t('dashboard.next.reupload', { kind }), body: t('dashboard.next.reuploadBody'), cta: t('dashboard.next.openVault'), to: `/student/vault/${redo.id}` };
  }

  // 3rd: an application that was started but not sent, soonest deadline first.
  const draft = apps
    .filter((a) => a.status === 'draft' && (!a.deadline || daysUntil(a.deadline) >= 0))
    .sort((a, b) => new Date(a.deadline || 8.64e15) - new Date(b.deadline || 8.64e15))[0];

  if (draft) {
    return {
      icon: 'clipboard', tone: 'warn', title: t('dashboard.next.finishDraft', { title: draft.program_title }),
      body: draft.deadline ? t('dashboard.next.closesIn', { count: daysUntil(draft.deadline), n: formatNumber(daysUntil(draft.deadline)) }) : '',
      cta: t('dashboard.next.continue'), to: `/student/apply/${draft.program_id}`,
    };
  }

  const missing = docs?.missing_kinds?.[0];
  const bookmark = (bookmarks || [])
    .filter((p) => !p.application_id && p.status === 'open' && p.deadline && daysUntil(p.deadline) >= 0)
    .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))[0];

  // 4th: a saved scholarship that closes soon.
  if (bookmark) {
    return {
      icon: 'bookmark', tone: 'good', title: t('dashboard.next.applyTo', { title: bookmark.title }),
      body: t('dashboard.next.closesIn', { count: daysUntil(bookmark.deadline), n: formatNumber(daysUntil(bookmark.deadline)) }),
      cta: t('dashboard.next.viewProgramme'), to: `/student/scholarships/${bookmark.id}`,
    };
  }

  // 5th: a document that has not been uploaded yet.
  if (missing) {
    const kind = t(`vault:kind.${missing}`, { defaultValue: missing });
    return { icon: 'folder', tone: 'warn', title: t('dashboard.next.upload', { kind }), body: t('dashboard.next.uploadBody'), cta: t('dashboard.next.openVault'), to: '/student/vault' };
  }

  return { icon: 'search', tone: 'good', title: t('dashboard.next.browse'), body: t('dashboard.next.browseBody'), cta: t('dashboard.next.findScholarships'), to: '/student/scholarships' };
}




function NextStepCard({ step }) {
  const { t } = useTranslation();
  if (!step) return null;


  // What is shown on the screen: card that shows "Your next step".
  return (
    <Card className="mb-6 flex flex-col gap-4 border-forest bg-forest p-5 text-white sm:flex-row sm:items-center">
      <IconBadge name={step.icon} tone="dark" className="shrink-0 bg-white/10 text-amber" />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-amber">{t('dashboard.next.eyebrow')}</p>
        <p className="mt-0.5 text-lg font-semibold leading-snug">{step.title}</p>
        {step.body && <p className="mt-0.5 text-sm text-white/70">{step.body}</p>}
      </div>
      <Button variant="amber" className="shrink-0" to={step.to} href={step.href} target={step.href ? '_blank' : undefined} rel={step.href ? 'noreferrer' : undefined}>
        {step.cta} <Icon name="chevronRight" className="h-4 w-4" />
      </Button>
    </Card>
  );
}

/* ── Student dashboard sections ─────────────────────────────────────────── */




const WINDOW_DAYS = 14;






// ============================================================================
// STUDENT: NEXT TWO WEEKS
// ============================================================================
/** Dated things in the next two weeks (interviews, deadlines) plus undated
 *  document problems, which always come first because they block everything. */
function comingUp(t, apps, bookmarks, docs) {
  const now = Date.now();

  // Is this date within the next days that we show?
  const soon = (d) => d && new Date(d).getTime() >= now - 36e5 && daysUntil(d) <= WINDOW_DAYS;
  const rows = [];

  // Each block below adds its own rows: refused documents, interviews, drafts and saved scholarships.
  (docs?.documents || []).filter((d) => d.status === 'action_required' || d.status === 'rejected').forEach((d) => rows.push({
    key: `doc-${d.id}`, icon: 'alert', tone: 'bad', when: null,
    title: t('dashboard.up.reupload', { kind: t(`vault:kind.${d.kind}`, { defaultValue: d.kind }) }),
    sub: t('dashboard.up.reuploadSub'), to: `/student/vault/${d.id}`,
  }));

  apps.filter((a) => a.status === 'shortlisted' && soon(a.interview_at)).forEach((a) => rows.push({
    key: `iv-${a.id}`, icon: 'video', tone: 'info', when: a.interview_at, time: true,
    title: t('dashboard.up.interview'), sub: a.program_title,
    to: '/student/interviews', href: a.meet_link || undefined,
  }));

  apps.filter((a) => a.status === 'draft' && soon(a.deadline)).forEach((a) => rows.push({
    key: `dr-${a.id}`, icon: 'clipboard', tone: 'warn', when: a.deadline,
    title: t('dashboard.up.finishDraft'), sub: a.program_title, to: `/student/apply/${a.program_id}`,
  }));

  (bookmarks || []).filter((p) => !p.application_id && p.status === 'open' && soon(p.deadline)).forEach((p) => rows.push({
    key: `bm-${p.id}`, icon: 'bookmark', tone: 'good', when: p.deadline,
    title: t('dashboard.up.bookmarkCloses'), sub: p.title, to: `/student/scholarships/${p.id}`,
  }));

  // Earliest date first.
  return rows.sort((a, b) => (a.when ? new Date(a.when).getTime() : 0) - (b.when ? new Date(b.when).getTime() : 0)).slice(0, 5);
}




function WhenBadge({ when, time }) {
  const { t } = useTranslation();
  if (!when) return <span className="w-14 shrink-0 text-center text-xs font-semibold uppercase text-danger">{t('dashboard.up.now')}</span>;
  const d = new Date(when);
  const days = calendarDays(when);


  // What is shown on the screen.
  return (
    <span className={cx('flex w-14 shrink-0 flex-col items-center rounded-lg py-1 leading-tight', days <= 2 ? 'bg-amber-soft text-amber-ink' : 'bg-cream text-forest')}>
      <span className="text-xs font-semibold uppercase">{formatDate(d, { month: 'short', timeZone: APP_TIME_ZONE })}</span>
      <span className="font-display text-lg font-semibold">{formatDate(d, { day: 'numeric', timeZone: APP_TIME_ZONE })}</span>
      {time && <span className="text-xs">{formatTime(d)}</span>}
    </span>
  );
}




function ComingUp({ rows }) {
  const { t } = useTranslation();


  // What is shown on the screen: card "Coming up".
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold"><Icon name="calendar" className="h-4 w-4 text-leaf" />{t('dashboard.up.title')}</h2>
        <span className="text-xs text-muted">{t('dashboard.up.window', { n: formatNumber(WINDOW_DAYS) })}</span>
      </div>

      {/* Two versions: the first if `rows.length === 0`, otherwise the second. */}
      {rows.length === 0 ? (
        <p className="rounded-xl bg-cream px-4 py-5 text-center text-sm text-muted">{t('dashboard.up.empty')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {/* One list item for every item in `rows`. */}
          {rows.map((r) => (
            <li key={r.key}>
              <Link to={r.to} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-cream">
                <WhenBadge when={r.when} time={r.time} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm font-medium"><Icon name={r.icon} className={cx('h-3.5 w-3.5', TONE_TEXT[r.tone])} />{r.title}</span>
                  <span className="block truncate text-xs text-muted">{r.sub}</span>
                </span>
                {r.when && <span className="shrink-0 text-xs text-muted">{relDays(t, r.when)}</span>}
                <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}




const TONE_TEXT = { bad: 'text-danger', warn: 'text-amber-ink', good: 'text-leaf', info: 'text-info' };




/** Calendar days from today (local time): something at 06:55 today is "Today", not "in 1 day". */
function calendarDays(when) {
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((day(new Date(when)) - day(new Date())) / 86400000);
}




function relDays(t, when) {
  const n = calendarDays(when);
  return n <= 0 ? t('dashboard.up.today') : n === 1 ? t('dashboard.up.tomorrow') : t('dashboard.up.inDays', { n: formatNumber(n) });
}




/** Where every submitted application currently sits, left to right. */
const STAGES = [
  { key: 'submitted', statuses: ['submitted'], tab: 'active', color: 'bg-line' },
  { key: 'under_review', statuses: ['under_review', 'waitlisted'], tab: 'active', color: 'bg-sage' },
  { key: 'shortlisted', statuses: ['shortlisted'], tab: 'interviews', color: 'bg-amber' },
  { key: 'decided', statuses: ['approved', 'rejected'], tab: 'decided', color: 'bg-leaf' },
];






// ============================================================================
// STUDENT: WHERE MY APPLICATIONS ARE
// ============================================================================
function Pipeline({ apps }) {
  const { t } = useTranslation();
  const counts = STAGES.map((s) => apps.filter((a) => s.statuses.includes(a.status)).length);
  const total = counts.reduce((a, b) => a + b, 0);
  const approved = apps.filter((a) => a.status === 'approved').length;
  if (!total) return null;


  // What is shown on the screen: card "Your applications".
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold"><Icon name="trendingUp" className="h-4 w-4 text-leaf" />{t('dashboard.pipe.title')}</h2>
        <Link to="/student/applications" className="-my-1 inline-flex min-h-[32px] items-center text-xs font-medium text-leaf hover:underline">{t('dashboard.pipe.all')}</Link>
      </div>

      {/* One block for every item in `STAGES`. */}
      <div className="flex h-2.5 overflow-hidden rounded-full bg-cream" role="img" aria-label={t('dashboard.pipe.title')}>
        {STAGES.map((s, i) => counts[i] > 0 && <span key={s.key} className={cx(s.color, 'border-r-2 border-white last:border-0')} style={{ width: `${(counts[i] / total) * 100}%` }} />)}
      </div>

      {/* One link for every item in `STAGES`. */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STAGES.map((s, i) => (
          <Link key={s.key} to={`/student/applications?tab=${s.tab}`} className="rounded-lg px-2 py-1.5 hover:bg-cream">
            <span className="flex items-center gap-1.5 text-[11px] text-muted"><span className={cx('h-2 w-2 shrink-0 rounded-full', s.color)} />{t(`dashboard.pipe.${s.key}`)}</span>
            <span className="font-display text-xl font-semibold">{formatNumber(counts[i])}</span>
          </Link>
        ))}
      </div>
      {approved > 0 && <p className="mt-2 text-xs text-leaf">{t('dashboard.pipe.approved', { count: approved, n: formatNumber(approved) })}</p>}
    </Card>
  );
}






// ============================================================================
// STUDENT: PROGRAMMES THAT FIT ME
// ============================================================================
/** A few open programmes the student qualifies for but hasn't applied to. */
function Recommended({ programs, total }) {
  const { t } = useTranslation();
  const picks = (programs || []).filter((p) => !p.application_id).slice(0, 3);


  // What is shown on the screen: card "Recommended for you".
  return (
    <Card className="flex flex-col p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold"><Icon name="star" className="h-4 w-4 text-amber-ink" />{t('dashboard.rec.title')}</h2>
      </div>

      {/* Two versions: the first if `picks.length === 0`, otherwise the second. */}
      {picks.length === 0 ? (
        <p className="rounded-xl bg-cream px-4 py-5 text-center text-sm text-muted">{t('dashboard.rec.empty')}</p>
      ) : (
        <ul className="space-y-2">
          {/* One list item for every item in `picks`. */}
          {picks.map((p) => (
            <li key={p.id}>
              <Link to={`/student/scholarships/${p.id}`} className="block rounded-xl border border-line p-3 transition-colors hover:border-sage hover:bg-cream/60">
                <p className="eyebrow truncate">{displayName(p.provider_name)}</p>
                <p className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug">{p.title}</p>

                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="font-semibold">{formatTaka(p.amount_per_student)}</span>
                  {p.days_left != null && (
                    <span className={cx('rounded-full px-2 py-0.5', p.days_left <= 7 ? 'bg-amber-soft text-amber-ink' : 'bg-cream text-muted')}>
                      {t('dashboard.days', { count: p.days_left, n: formatNumber(p.days_left) })}
                    </span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link to="/student/scholarships?eligible=true" className="mt-3 inline-flex items-center gap-1 self-start text-xs font-medium text-leaf hover:underline">
        {t('dashboard.rec.seeAll', { n: formatNumber(total || 0) })} <Icon name="chevronRight" className="h-3.5 w-3.5" />
      </Link>
    </Card>
  );
}






// ============================================================================
// STUDENT HOME PAGE
// ============================================================================
function StudentDashboard({ name }) {
  const { t } = useTranslation();
  const { loading, results, errors, reload } = useAll(['/discovery/applications?limit=100', '/discovery/bookmarks', '/documents', '/discovery/programs?eligible=true&limit=6', '/me/profile', '/me/payments']);
  const [apps, bookmarks, docs, recs, me, payments] = results;
  const [appsErr, bookmarksErr, , , , paymentsErr] = errors;
  const { user } = useAuth();
  const navigate = useNavigate();
  const setupPending = Boolean(me?.profile) && !me.profile.onboarded_at;


  // First visit after sign-up: go through setup once; "Do this later" leaves a banner.
  useEffect(() => {
    if (setupPending && !localStorage.getItem(skipKey(user.id))) navigate('/student/welcome', { replace: true });
  }, [setupPending, user.id, navigate]);
  const all = apps?.items || [];
  const items = all.filter((a) => a.status !== 'draft');
  const shortlisted = items.filter((a) => a.status === 'shortlisted').length;

  // Actual disbursed aid received from /me/payments (not committed amount_per_student, #75).
  const aid = Number(payments?.totals?.received || 0);

  // Deadlines that still matter: bookmarked programmes not applied to yet, and drafts.
  const upcoming = [
    ...(bookmarks?.items || []).filter((p) => !p.application_id).map((p) => ({ title: p.title, deadline: p.deadline, to: `/student/scholarships/${p.id}` })),
    ...all.filter((a) => a.status === 'draft').map((a) => ({ title: a.program_title, deadline: a.deadline, to: `/student/apply/${a.program_id}` })),
  ]
    .filter((p) => p.deadline && daysUntil(p.deadline) >= 0)
    .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))[0];


  // What is shown on the screen.
  return (
    <>
      {/* Page title "Welcome back, …". */}
      <PageHeader title={t('dashboard.welcome', { name: displayName(name).split(' ')[0] })} subtitle={t('dashboard.studentSub')} />
      {setupPending && (
        <Banner tone="warn" icon="user" className="mb-6" title={t('onboarding.banner.title')}>
          <p>{t('onboarding.banner.body')}</p>
          <Button size="sm" className="mt-3" to="/student/welcome">{t('onboarding.banner.action')}</Button>
        </Banner>
      )}

      {/* One of these is shown: still loading → the real content. */}
      {loading ? <Skeleton className="mb-6 h-24" /> : <NextStepCard step={nextStep(t, all, bookmarks?.items, docs)} />}



      {/* CODE SEGMENT 184 - (number cards) Number cards: "Applications", "Bookmarked", "Aid received", "Next deadline". */}
      {/* Also copy from this page: loading, appsErr, reload, items, shortlisted, bookmarksErr, bookmarks,
          paymentsErr, aid, upcoming. */}
      <StatGrid loading={loading}>
        <SafeStatCard failed={Boolean(appsErr)} onRetry={reload} to="/student/applications" label={t('dashboard.applications')} value={formatNumber(items.length)} hint={t('dashboard.shortlisted', { count: shortlisted, n: formatNumber(shortlisted) })} hintTone="good" icon="clipboard" />
        <SafeStatCard failed={Boolean(bookmarksErr)} onRetry={reload} to="/student/bookmarks" label={t('dashboard.bookmarks')} value={formatNumber(bookmarks?.items?.length || 0)} icon="bookmark" iconTone="warn" />
        <SafeStatCard failed={Boolean(paymentsErr)} onRetry={reload} to="/student/payments" label={t('dashboard.aidReceived')} value={formatTaka(aid)} hint={t('dashboard.allTime')} icon="wallet" iconTone="dark" />

        {/* Number card "Next deadline". */}
        <SafeStatCard
          failed={Boolean(appsErr && bookmarksErr)}
          onRetry={reload}
          to={upcoming?.to || '/student/scholarships'}
          label={t('dashboard.nextDeadline')}
          value={upcoming ? t('dashboard.days', { count: daysUntil(upcoming.deadline), n: formatNumber(daysUntil(upcoming.deadline)) }) : '—'}
          hint={upcoming?.title || t('dashboard.noDeadline')}
          hintTone="warn"
          icon="clock"
          iconTone="warn"
        />
      </StatGrid>
      {/* END OF COPY (number cards) */}



      {/* Still loading: show grey placeholders. */}
      <SkeletonHandoff className="mt-6" loading={loading} skeleton={<div className="grid gap-6 lg:grid-cols-3"><Skeleton className="h-64 lg:col-span-2" /><Skeleton className="h-64" /></div>}>
        {() => <div className="grid items-start gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <ComingUp rows={comingUp(t, all, bookmarks?.items, docs)} />
            <Pipeline apps={items} />
          </div>
          <div className="space-y-6">
            {me?.profile && <ProfileCompletion variant="compact" user={user} profile={me.profile} docs={docs} />}
            <Recommended programs={recs?.items} total={recs?.total} />
          </div>
        </div>}
      </SkeletonHandoff>
    </>
  );
}






// ============================================================================
// PROVIDER AND ADMIN HOME PAGE
// ============================================================================
function ProviderDashboard({ name, admin }) {
  const { t } = useTranslation();

  const basePaths = [
    admin ? '/programs?limit=100' : '/programs?mine=true&limit=100',
    '/providers/donations?limit=1',
    '/impact/public',
    ...(admin
      ? ['/documents/queue?limit=1', '/tickets?limit=1', '/admin/profile-requests?status=pending&limit=1']
      : ['/me/provider-profile', '/renewals?status=pending&limit=1']),
  ];

  const { loading, results, errors, reload } = useAll(basePaths);
  const [programs, donations, impact, r4, r5, r6] = results;
  const [programsErr, donationsErr, impactErr, err4, err5, err6] = errors;
  const { user } = useAuth();
  const list = programs?.programs || programs?.items || [];
  const open = list.filter((p) => p.status === 'open');
  const closingSoon = open.filter((p) => p.deadline && daysUntil(p.deadline) >= 0 && daysUntil(p.deadline) <= 14).length;
  const seatsLeft = open.reduce((s, p) => s + Number(p.seats_available ?? p.seats ?? 0), 0);
  const base = admin ? '/admin' : '/provider';
  const org = admin ? null : r4;

  // UX-21: actionable "Needs your attention" rows instead of duplicating the sidebar.
  const attentionRows = admin
    ? [
      { key: 'docs', failed: err4, to: '/admin/documents', icon: 'fileCheck', tone: 'warn', label: t('dashboard.attn.docsToCheck'), count: Number(r4?.counts?.pending ?? 0), sub: r4?.counts?.overdue_48h > 0 ? t('dashboard.attn.overdueCount', { count: Number(r4.counts.overdue_48h), n: formatNumber(r4.counts.overdue_48h) }) : null },
      { key: 'tickets', failed: err5, to: '/admin/helpdesk', icon: 'lifebuoy', tone: 'bad', label: t('dashboard.attn.openTickets'), count: Number(r5?.counts?.open || 0) + Number(r5?.counts?.in_progress || 0), sub: r5?.counts?.overdue > 0 ? t('dashboard.attn.overdueCount', { count: Number(r5.counts.overdue), n: formatNumber(r5.counts.overdue) }) : null },
      { key: 'profiles', failed: err6, to: '/admin/profile-requests', icon: 'user', tone: 'info', label: t('dashboard.attn.profileRequests'), count: r6?.total ?? r6?.requests?.length ?? 0 },
    ]
    : [
      { key: 'closing', failed: programsErr, to: `${base}/programmes`, icon: 'clock', tone: 'warn', label: t('dashboard.attn.closingSoon'), count: closingSoon },
      { key: 'renewals', failed: err5, to: `${base}/renewals`, icon: 'refresh', tone: 'info', label: t('dashboard.attn.pendingRenewals'), count: r5?.counts?.pending ?? 0 },
      { key: 'review', failed: programsErr, to: `${base}/review`, icon: 'list', tone: 'good', label: t('dashboard.attn.reviewQueue'), count: open.length, sub: t('dashboard.openProgrammes', { count: open.length, n: formatNumber(open.length) }) },
    ];


  // What is shown on the screen.
  return (
    <>
      {/* Page title "Overview" / "Welcome back, …". */}
      <PageHeader
        title={admin ? t('nav.overview') : t('dashboard.welcome', { name: displayName(name) })}
        subtitle={admin ? t('dashboard.adminSub') : t('dashboard.providerSub')}
      />



      {/* CODE SEGMENT 185 - (number cards) Number cards: "Programmes", "Seats left", "Funds raised", "students supported". */}
      {/* Also copy from this page: loading, programsErr, reload, base, list, open, seatsLeft, donationsErr,
          donations, impactErr, impact. */}
      <StatGrid loading={loading}>
        <SafeStatCard failed={Boolean(programsErr)} onRetry={reload} to={`${base}/programmes`} label={t('dashboard.programmes')} value={formatNumber(list.length)} hint={t('dashboard.openProgrammes', { count: open.length, n: formatNumber(open.length) })} hintTone="good" icon="layers" />
        <SafeStatCard failed={Boolean(programsErr)} onRetry={reload} to={`${base}/review`} label={t('dashboard.seatsLeft')} value={formatNumber(seatsLeft)} icon="users" iconTone="info" />
        <SafeStatCard failed={Boolean(donationsErr)} onRetry={reload} to={`${base}/donations`} label={t('dashboard.fundRaised')} value={formatTakaShort(donations?.summary?.total_raised || 0)} icon="handHeart" iconTone="dark" />
        <SafeStatCard failed={Boolean(impactErr)} onRetry={reload} to={`${base}/impact`} label={t('landing.studentsSupported')} value={formatNumber(impact?.summary?.students_supported || 0)} hint={t('dashboard.unfundedEligible', { n: formatNumber(impact?.summary?.unfunded_eligible || 0) })} hintTone="warn" icon="graduation" iconTone="warn" />
      </StatGrid>
      {/* END OF COPY (number cards) */}



      {!admin && org?.profile && <ProfileCompletion variant="compact" role="provider" className="mt-6" user={user} profile={org.profile} />}
      <AttentionCard rows={attentionRows} loading={loading} onRetry={reload} />
    </>
  );
}






// ============================================================================
// LIST OF THINGS THAT NEED ATTENTION
// ============================================================================
function AttentionCard({ rows, loading, onRetry }) {
  const { t } = useTranslation();


  // What is shown on the screen: card "Needs your attention".
  return (
    <Card className="mt-6 p-6">
      <h2 className="text-lg font-semibold text-forest">{t('dashboard.attn.title')}</h2>

      {/* Still loading: show grey placeholders. */}
      <SkeletonHandoff className="mt-4" loading={loading} skeleton={<div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>}>



        {/* CODE SEGMENT 186 - (list) One list item for every item in `rows`. */}
        {/* Also copy from this page: rows. */}
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.key}>
              <Link to={r.to} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 transition hover:bg-cream">
                <IconBadge name={r.icon} size="sm" tone={!r.failed && r.count > 0 ? r.tone : 'neutral'} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-forest">{r.label}</p>

                  {/* Two versions: the first if `r.failed`, otherwise the second. */}
                  {r.failed ? <p className="text-xs text-danger">{t('dashboard.loadFailed')}</p> : r.sub && <p className="text-xs text-muted">{r.sub}</p>}
                </div>
                <span className={cx('rounded-full px-2.5 py-0.5 font-display text-sm font-semibold tabular-nums', !r.failed && r.count > 0 ? 'bg-amber-soft text-amber-ink' : 'bg-cream text-muted')}>
                  {r.failed ? '—' : formatNumber(r.count)}
                </span>
                <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
        {/* END OF COPY (list) */}
      </SkeletonHandoff>
      {!loading && rows.some((r) => r.failed) && (
        <button type="button" onClick={onRetry} className="mt-2 text-xs font-semibold text-leaf hover:underline">{t('actions.retry')}</button>
      )}
    </Card>
  );
}






// ============================================================================
// CHOOSE THE HOME PAGE BY ROLE
// CODE SEGMENT 187 - a home page for a new role: add one if-line here.
// ============================================================================
export default function Dashboard() {
  const { user } = useAuth();
  if (user.role === 'student') return <StudentDashboard name={user.name} />;
  return <ProviderDashboard name={user.name} admin={user.role === 'admin'} />;
}
