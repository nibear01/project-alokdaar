/**
 * OWNER: Common (My profile / student dashboard)
 * PURPOSE: "Your profile is 70% complete" — the 11 things a student needs on file
 *          before applying goes smoothly, or a provider needs before students and
 *          donors can trust them (organisation details + first programme + interview slots). Each missing item links to where it is
 *          fixed. Inputs come from GET /me/profile, GET /documents and the auth user.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import { Card, cx } from './ui.jsx';
import { formatNumber } from '../lib/format.js';






// ============================================================================
// WHAT MUST BE FILLED IN
// ============================================================================
const DOC_KINDS = ['birth_certificate', 'transcript', 'income_certificate', 'institution_id'];




// CODE SEGMENT 154 - a new item in the checklist: add one object { key, done, to } and its text in the locale files.
/** [{ key, done, to, label params }] in the order a student should fix them. */
export function completionItems({ role = 'student', user, profile, docs }) {
  // Provider: what still has to be filled in, and the page where that is done.
  if (role === 'provider') {
    const edit = '/provider/profile?edit=1';

    return [
      { key: 'email', done: Boolean(user?.email_verified), to: '/provider/profile' },
      { key: 'phone', done: Boolean(profile?.phone || user?.phone), to: edit },
      { key: 'orgType', done: Boolean(profile?.org_type), to: edit },
      { key: 'registration', done: Boolean(profile?.registration_no), to: edit },
      { key: 'orgAddress', done: Boolean(profile?.district && profile?.address), to: edit },
      { key: 'about', done: (profile?.about || '').trim().length >= 40, to: edit },
      { key: 'website', done: Boolean(profile?.website), to: edit },
      { key: 'contact', done: Boolean(profile?.contact_name), to: edit },
      { key: 'published', done: Boolean(profile?.has_published), to: '/provider/programmes' },
    ];
  }

  // Student: the same list, plus one item for every document.
  const byKind = Object.fromEntries((docs?.documents || []).map((d) => [d.kind, d]));
  const docOk = (k) => byKind[k] && !['rejected', 'action_required'].includes(byKind[k].status);

  return [
    { key: 'email', done: Boolean(user?.email_verified), to: '/student/profile' },
    { key: 'phone', done: Boolean(profile?.phone || user?.phone), to: '/student/profile?edit=1' },
    { key: 'identity', done: Boolean(profile?.date_of_birth && profile?.id_number), to: profile?.onboarded_at ? '/student/profile?edit=1' : '/student/welcome' },
    { key: 'location', done: Boolean(profile?.district && profile?.upazila), to: '/student/profile?edit=1' },
    { key: 'education', done: Boolean(profile?.education_level && profile?.institution), to: '/student/profile?edit=1' },
    { key: 'academic', done: Boolean(profile?.academic), to: '/student/records' },
    { key: 'household', done: Boolean(profile?.household), to: '/student/records' },
    ...DOC_KINDS.map((k) => ({
      key: 'doc', kind: k, done: Boolean(docOk(k)), fix: Boolean(byKind[k]) && !docOk(k),
      to: byKind[k] ? `/student/vault/${byKind[k].id}` : '/student/vault',
    })),
  ];
}




// Finished items divided by all items, as a percentage.
export function completionPercent(items) {
  return items.length ? Math.round((items.filter((i) => i.done).length / items.length) * 100) : 0;
}




function itemLabel(t, it) {
  if (it.key !== 'doc') return t(`profile.done.item.${it.key}`);
  const raw = t(`vault:kind.${it.kind}`, { defaultValue: it.kind });

  // "Upload your transcript", not "Upload your Transcript" (Bangla has no case).
  const kind = raw.charAt(0).toLowerCase() + raw.slice(1);
  return it.fix ? t('profile.done.item.docFix', { kind }) : t('profile.done.item.doc', { kind });
}






// ============================================================================
// ROUND PERCENTAGE METER
// CODE SEGMENT 155 - a circular percentage: <CompletionRing percent={70} />.
// ============================================================================
/** Circular meter; colour moves amber → green as it fills. */
export function CompletionRing({ percent, size = 56 }) {
  const r = 22;
  const c = 2 * Math.PI * r;


  // What is shown on the screen.
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      {/* Drawing (SVG). */}
      <svg viewBox="0 0 52 52" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="26" cy="26" r={r} fill="none" strokeWidth="5" className="stroke-cream" />
        <circle cx="26" cy="26" r={r} fill="none" strokeWidth="5" strokeLinecap="round"
          className={cx('transition-[stroke-dashoffset] duration-700', percent >= 100 ? 'stroke-leaf' : percent >= 60 ? 'stroke-sage-deep' : 'stroke-amber')}
          strokeDasharray={c} strokeDashoffset={c * (1 - percent / 100)} />
      </svg>
      <span className="absolute text-xs font-semibold">{formatNumber(percent)}%</span>
    </span>
  );
}






// ============================================================================
// THE CARD
// ============================================================================
/**
 * variant "full": checklist of what's missing (My profile).
 * variant "compact": one line + the next thing to do (dashboard); hidden at 100%.
 */
export default function ProfileCompletion({ role = 'student', user, profile, docs, variant = 'full', className }) {
  const { t } = useTranslation();
  const items = completionItems({ role, user, profile, docs });
  const percent = completionPercent(items);
  const missing = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done);
  if (percent >= 100) return null;

  if (variant === 'compact') {
    const next = missing[0];


    // What is shown on the screen: card that shows "Profile …% complete".
    return (
      <Card className={cx('flex items-center gap-4 p-5', className)}>
        <CompletionRing percent={percent} />

        {/* The part that shows "Profile …% complete". */}
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t('profile.done.title', { n: formatNumber(percent) })}</p>
          <Link to={next.to} className="mt-0.5 inline-flex items-center gap-1 text-sm text-leaf hover:underline">
            {t('profile.done.next')} {itemLabel(t, next)} <Icon name="chevronRight" className="h-3.5 w-3.5" />
          </Link>
        </div>
      </Card>
    );
  }


  // What is shown on the screen: card "Profile …% complete".
  return (
    <Card className={cx('p-6', className)}>
      {/* Block "Profile …% complete". */}
      <div className="flex items-center gap-4">
        <CompletionRing percent={percent} size={64} />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{t('profile.done.title', { n: formatNumber(percent) })}</h2>
          <p className="text-sm text-muted">{t(role === 'provider' ? 'profile.done.bodyProvider' : 'profile.done.body', { count: missing.length, n: formatNumber(missing.length) })}</p>
        </div>
      </div>

      {/* Only what's left is shown; finished items fold away so the card stays short. */}
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {/* One list item for every item in `missing`. */}
        {missing.map((it, i) => (
          <li key={`${it.key}-${it.kind || i}`}>
              <Link to={it.to} className={cx('flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-cream',
                it.fix ? 'border-danger/30 text-danger' : 'border-line')}>
                <span className={cx('h-4 w-4 shrink-0 rounded-full border-2', it.fix ? 'border-danger' : 'border-amber')} />
                <span className="min-w-0 flex-1 truncate">{itemLabel(t, it)}</span>
                <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-muted" />
              </Link>
          </li>
        ))}
      </ul>

      {/* The part that shows "Show what’s done (…)". Only if `done.length > 0`. */}
      {done.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs text-muted">{t('profile.done.showDone', { n: formatNumber(done.length) })}</summary>



          {/* CODE SEGMENT 156 - (list) One list item for every item in `done`. */}
          {/* Also copy from this page: done. */}
          <ul className="mt-2 grid gap-1 sm:grid-cols-2">
            {done.map((it, i) => (
              <li key={`${it.key}-${it.kind || i}`} className="flex items-center gap-2 px-3 py-1 text-muted">
                <Icon name="check" className="h-4 w-4 text-leaf" /> {itemLabel(t, it)}
              </li>
            ))}
          </ul>
          {/* END OF COPY (list) */}
        </details>
      )}
    </Card>
  );
}
