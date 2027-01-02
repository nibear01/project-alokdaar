/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * TASK 3
 *   "Put the eligibility label and the days-left label together in one component."
 *   line    331
 *   before  nothing, start here
 *   after   discovery/Bookmarks.jsx
 *
 * DRILL 16
 *   "A student whose attendance is below 60% must not be eligible for a scholarship.
 *   Show the reason. If the student has not given their attendance, do not block
 *   them."
 *   line    82
 *   before  discovery/eligibility.js
 *   after   discovery/ProgrammeDetail.jsx
 *
 * If I add lines, these numbers move. Then search for the name, like:  TASK 3 (1
 */

/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ① Scholarship Discovery & Application
 * FR: FR-DA-01, FR-DA-02, FR-DA-03
 * PURPOSE: Building blocks reused across Rafi's discovery screens —
 *          eligibility badge (exact failed criterion), programme card (grid +
 *          list variants), bookmark toggle, document-kind labels.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * EligibilityBadge  the "eligible / not eligible" label. failed = the first rule not passed
 * DaysLeftPill      the "x days left" label. days = the number
 * BookmarkButton    the save button. saved = true if it is bookmarked
 * toggle()          runs when the student clicks the save button
 * ProgrammeCard     one scholarship card. p = the scholarship, eligible = true or false
 * failReason()      turns a failed rule into a sentence
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import Icon from '../../common/components/Icon.jsx';
import { Button, Card, Pill, cx } from '../../common/components/ui.jsx';
import { useToast } from '../../common/components/Feedback.jsx';
import { displayName, formatDate, formatNumber, formatTaka } from '../../common/lib/format.js';
import { districtLabel } from '../../common/lib/districts.js';










// ============================================================================
// ELIGIBILITY TEXTS AND BADGES
// CODE SEGMENT 36 - a new eligibility rule: add one case here for the text the student sees when it fails.
// ============================================================================
/** Translate the engine's fail reason into the UI language, keeping the exact rule. */
export function failReason(check, t, lang) {
  if (!check || check.pass) return null;
  if (check.actual == null) return t(`discovery:elig.missing.${check.criterion}`);



  switch (check.criterion) {
    case 'min_cgpa':
      return t('discovery:elig.fail.min_cgpa', { have: check.actual, need: check.required });
    case 'min_gpa':
      return t('discovery:elig.fail.min_gpa', { have: check.actual, need: check.required });
    case 'grade_scale': // result on the other scale — GPA/5 and CGPA/4 are never converted
      return t('discovery:elig.fail.grade_scale', {
        need: check.required.name, needScale: check.required.scale, have: check.actual.name, haveScale: check.actual.scale,
      });
    case 'max_household_income':
      return t('discovery:elig.fail.max_household_income', { have: formatTaka(check.actual), need: formatTaka(check.required) });
    // DRILL 16 (2 of 3): the text when the rule fails. The words are min_attendance in en.json and bn.json (elig, fail).
    // case 'min_attendance':
    //   return t('discovery:elig.fail.min_attendance', { have: check.actual, need: check.required });
    case 'districts':
      return t('discovery:elig.fail.districts', { have: districtLabel(check.actual, lang) });
    case 'education_levels':
      return t('discovery:elig.fail.education_levels', { have: t(`discovery:level.${check.actual}`, { defaultValue: check.actual }) });
    default:
      return check.reason;
  }
}










/** Green "Eligible" pill, or red pill naming the first failed rule (FR-DA-02). */
export function EligibilityBadge({ eligibility, className, block = false }) {
  const { t, i18n } = useTranslation();
  if (!eligibility) return null;
  if (eligibility.eligible) {
    return <Pill tone="good" icon="check" className={cx(block && 'w-full justify-start rounded-lg py-1', className)}>{t('discovery:elig.eligible')}</Pill>;
  }
  const failed = eligibility.checks.find((c) => !c.pass);



  return (
    <Pill tone="bad" icon="x" className={cx(block && 'w-full justify-start whitespace-normal rounded-lg py-1', className)}>
      {t('discovery:elig.notEligible')}: {failReason(failed, t, i18n.language)}
    </Pill>
  );
}










export function DaysLeftPill({ days }) {
  const { t } = useTranslation();
  if (days == null) return null;
  if (days < 0) return <Pill tone="neutral">{t('discovery:card.closed')}</Pill>;
  return <Pill tone={days <= 7 ? 'warn' : 'neutral'}>{t('discovery:card.daysLeft', { count: days, n: formatNumber(days) })}</Pill>;
}










// ============================================================================
// BOOKMARK BUTTON
// CODE SEGMENT 37 - a like / save button: change it on screen at once, and change it back if the request fails.
// ============================================================================
/** Bookmark toggle that updates optimistically and reports via toast. */
export function BookmarkButton({ program, onChange, className, withLabel = false }) {
  const { t } = useTranslation();
  const toast = useToast();



  // Remembered while the page is open (changing one redraws it): saved, busy.
  const [saved, setSaved] = useState(Boolean(program.bookmarked));
  const [busy, setBusy] = useState(false);



  // Runs when the page opens and when program.id, program.bookmarked changes.
  useEffect(() => {
    setSaved(Boolean(program.bookmarked));
  }, [program.id, program.bookmarked]);



  // Sends POST/PATCH /api/discovery/bookmarks/{id} to the server.
  const toggle = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    const next = !saved;
    setSaved(next);



    // Try it; if the server refuses, show the message.
    try {
      await api(`/discovery/bookmarks/${program.id}`, { method: next ? 'PUT' : 'DELETE' });
      onChange?.(next);
      toast(next ? t('discovery:bookmark.added') : t('discovery:bookmark.removed'));
    } catch (err) {
      setSaved(!next);
      toast(err.message, 'bad');
    } finally {
      setBusy(false);
    }
  };



  // What is shown on the screen: button "Remove bookmark" / "Save": runs toggle().
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={saved}
      aria-label={saved ? t('discovery:bookmark.remove') : t('discovery:bookmark.save')}
      className={cx('inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-medium shadow-sm', className)}
    >
      <Icon name="bookmark" className={cx('h-3.5 w-3.5', saved ? 'fill-amber text-amber-dark' : 'text-muted')} />
      {(saved || withLabel) && <span>{saved ? t('discovery:bookmark.saved') : t('discovery:bookmark.save')}</span>}
    </button>
  );
}










// ============================================================================
// PROGRAMME CARD
// ============================================================================
function amountLine(p, t) {



  // What is shown on the screen.
  return (
    <div>
      <p className="font-display text-xl font-semibold">{formatTaka(p.amount_per_student)}</p>
      <p className="text-[11px] text-muted">{t('discovery:card.perStudent')}</p>
    </div>
  );
}










// CODE SEGMENT 38 - a card for any item in a grid or a list.
/** Grid card (Figma R1-1) or compact list row. */
export function ProgrammeCard({ program: p, view = 'grid' }) {
  const { t, i18n } = useTranslation();
  const eligible = p.eligibility?.eligible;
  const detail = `/student/scholarships/${p.id}`;
  const eyebrow = [displayName(p.provider_name), p.location_district && districtLabel(p.location_district, i18n.language)].filter(Boolean).join(' · ');



  if (view === 'list') {



    // What is shown on the screen: card that shows "View programme" / "See why".
    return (
      <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{eyebrow}</p>
          <Link to={detail} className="mt-0.5 block font-semibold hover:underline">{p.title}</Link>
          <div className="mt-2 flex flex-wrap gap-2">
            <EligibilityBadge eligibility={p.eligibility} />
            <DaysLeftPill days={p.days_left} />
          </div>
        </div>



        {/* Button "View programme" / "See why". */}
        <div className="flex items-center gap-4">
          {amountLine(p, t)}
          <BookmarkButton program={p} className="border border-line shadow-none" />
          <Button size="sm" variant={eligible ? 'primary' : 'outline'} to={detail}>{eligible ? t('discovery:card.view') : t('discovery:card.seeWhy')}</Button>
        </div>
      </Card>
    );
  }



  // What is shown on the screen: card that shows "seats · … left".
  return (
    <Card className="flex flex-col overflow-hidden transition-shadow hover:shadow-md">



      {/* Slim status strip instead of a placeholder photo: green = you qualify. */}
      <span className={cx('h-1.5', eligible ? 'bg-leaf' : 'bg-line')} aria-hidden />



      {/* The part that shows "seats · … left". */}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="eyebrow min-w-0 pt-1.5">{eyebrow}</p>
          <BookmarkButton program={p} className="-mr-1 -mt-1 shrink-0 border border-line shadow-none" />
        </div>
        <Link to={detail} className="mt-1 text-lg font-semibold leading-snug hover:underline">{p.title}</Link>
        <div className="mt-3 flex items-end justify-between">
          {amountLine(p, t)}
          <div className="text-right">
            <p className="font-display text-xl font-semibold">{formatNumber(p.seats)}</p>
            <p className="text-[11px] text-muted">{t('discovery:card.seatsLeft', { n: formatNumber(p.seats_available ?? p.seats) })}</p>
          </div>
        </div>
        <EligibilityBadge eligibility={p.eligibility} block className="mt-3" />



        {/* The part that shows "Closes …". */}
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="text-muted">{t('discovery:card.closes', { date: formatDate(p.deadline, { day: 'numeric', month: 'short' }) })}</span>
          <DaysLeftPill days={p.days_left} />
        </div>
        <Button className="mt-4 w-full" variant={eligible ? 'primary' : 'outline'} to={detail}>
          {/* Two versions: the first if `eligible`, otherwise the second. */}
          {eligible ? t('discovery:card.view') : t('discovery:card.seeWhy')}
        </Button>
      </div>
    </Card>
  );
}




// TASK 3 (1 of 3): two labels together in one component. Uncomment the lines below.
// export function ProgrammeLabels({ program, open }) {
//   const { t } = useTranslation();
//   return (
//     <div className="mt-2 flex flex-wrap gap-2">
//       <EligibilityBadge eligibility={program.eligibility} />
//       {open ? <DaysLeftPill days={program.days_left} /> : <Pill tone="neutral">{t('discovery:card.closed')}</Pill>}
//     </div>
//   );
// }
