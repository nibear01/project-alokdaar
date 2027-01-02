/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * TASK 1
 *   "Add a button that removes all my saved scholarships."
 *   lines   218, 269
 *   before  discovery/routes.js
 *   after   discovery/locales: en.json + bn.json
 *
 * TASK 2
 *   "Let the student write a private note on each saved scholarship."
 *   lines   79, 106, 330
 *   before  discovery/routes.js
 *   after   discovery/locales: en.json + bn.json
 *
 * TASK 3
 *   "Put the eligibility label and the days-left label together in one component."
 *   lines   77, 318
 *   before  discovery/shared.jsx
 *   after   nothing, this is the last file
 *
 * TASK 4 (the final task in my notes)
 *   "Let a student pin a saved scholarship. Pinned scholarships must show a 'Pinned'
 *   label and come first in the list. Clicking the button again removes the pin. It
 *   must still be pinned after a refresh."
 *   lines   203, 323, 354
 *   before  discovery/routes.js
 *   after   discovery/locales: en.json + bn.json
 *
 * DRILL 7
 *   "On the Bookmarked page, add a button that shows only the scholarships that are
 *   still open. Clicking it again should show all of them."
 *   lines   87, 148, 176, 257, 296
 *   before  nothing, start here
 *   after   nothing, this is the last file
 *
 * DRILL 14
 *   "On the Bookmarked page, add a dropdown with All, Open and Closed. The list must
 *   show only the chosen ones."
 *   lines   82, 142, 165, 282, 297
 *   before  nothing, start here
 *   after   discovery/locales: en.json + bn.json
 *
 * If I add lines, these numbers move. Then search for the name, like:  TASK 1 (1
 */

/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ① Scholarship Discovery & Application
 * FR: FR-DA-03 (bookmarks, quick Apply / Remove)
 * FIGMA: R1-2 Bookmarked programmes
 * API: GET /api/discovery/bookmarks · DELETE /api/discovery/bookmarks/:programId
 * PURPOSE: Saved programmes with live eligibility; Apply is disabled (greyed row)
 *          when the student is not eligible, Remove un-saves.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * data             the server's answer
 * items            ALL the bookmarked scholarships
 * p                one scholarship inside a loop: p.title, p.deadline, p.days_left
 * isOpen(p)        true = this scholarship is still open
 * closingThisWeek  how many close in the next 7 days
 * remove(id)       runs when the student removes a bookmark
 */

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card, PageHeader, Photo, Pill, cx } from '../../common/components/ui.jsx';
import { EmptyState, ErrorState, SkeletonRows, useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { displayName, formatNumber } from '../../common/lib/format.js';
import { DaysLeftPill, EligibilityBadge } from './shared.jsx';
// TASK 3 (2 of 3): import the new component. Without this line the page crashes: ProgrammeLabels is not defined.
// import { ProgrammeLabels } from './shared.jsx';
// TASK 2 (6 of 7): uncomment the import, and add Textarea to the line that ends with ui.jsx
// import { useState } from 'react';

// DRILL 14 (1 of 5): a dropdown with All, Open, Closed. Uncomment the import, and add Select to the line that ends with ui.jsx
// Use DRILL 7 or DRILL 14, not both: both make a list called shown.
// import { useState } from 'react';


// DRILL 7 (1 of 5): a button that shows only open scholarships. Uncomment the import.
// import { useState } from 'react';










// ============================================================================
// SAVED PROGRAMMES
// CODE SEGMENT 23 - a small "my saved items" page with a remove button.
// ============================================================================



// TASK 2 (6 of 7): the note box. Uncomment the lines below.
// function NoteBox({ program }) {
//   const { t } = useTranslation()
//   const toast = useToast();
//   const [note,setNote] = useState(program.note || '');
//   const [busy,setBusy] = useState(false);
//   const save = async () => {
//     setBusy(true);
//     try {
//       await api(`/discovery/bookmarks/${program.id}/note`, { method: 'PATCH', body: { note } });
//       toast(t('discovery:bookmarks.noteSaved'));
//     } catch (err) {
//       toast(err.message, 'bad');
//     } finally {
//       setBusy(false);
//     }
//   };
//
//   return (
//     <div className="mt-3">
//       <Textarea rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)}
//         aria-label={t('discovery:bookmarks.note')} placeholder={t('discovery:bookmarks.note')} />
//       <Button size="sm" variant="outline" className="mt-2" loading={busy} onClick={save}>
//         {t('discovery:bookmarks.noteSave')}
//       </Button>
//     </div>
//   );
// }





export default function Bookmarks() {
  const { t } = useTranslation();
  const toast = useToast();
  // DRILL 14 (2 of 5): remembers what is chosen in the dropdown.
  // const [show, setShow] = useState('all');




  // DRILL 7 (2 of 5): remembers if the button is on or off.
  // const [openOnly, setOpenOnly] = useState(false);



  // Load the data from the server: GET /api/discovery/bookmarks
  const { data, error, loading, reload, setData } = useApi('/discovery/bookmarks');
  const items = data?.items || [];



  const isOpen = (p) =>
    (p.status == null || p.status === 'open') &&
    !p.expired &&
    (!p.deadline || new Date(p.deadline).getTime() > Date.now());


  // DRILL 14 (3 of 5): the shorter list. Uncomment the lines below.
  // const shown = items.filter((p) => {
  //   if (show === 'open') return isOpen(p);
  //   if (show === 'closed') return !isOpen(p);
  //   return true;
  // });





  // DRILL 7 (3 of 5): the shorter list when the button is on.
  // const shown = openOnly ? items.filter((item) => isOpen(item)) : items;



  const closingThisWeek = items.filter((p) => isOpen(p) && p.days_left != null && p.days_left >= 0 && p.days_left <= 7).length;



  // Sends DELETE /api/discovery/bookmarks/{id} to the server.
  const remove = async (id) => {
    const before = data;
    setData({ items: items.filter((p) => p.id !== id) });



    try {
      await api(`/discovery/bookmarks/${id}`, { method: 'DELETE' });
      toast(t('discovery:bookmark.removed'));
    } catch (err) {
      setData(before);
      toast(err.message, 'bad');
    }
  };



  // TASK 4 (6 of 8): runs when the student clicks Pin or Unpin. Uncomment the lines below.
  // const togglePin = async (p) => {
  //   try {
  //     await api(`/discovery/bookmarks/${p.id}/pin`, { method: 'PATCH', body: { pinned: !p.pinned } });
  //     toast(p.pinned ? t('discovery:bookmarks.unpinned') : t('discovery:bookmarks.pinned'));
  //     reload();
  //   } catch (err) {
  //     toast(err.message, 'bad');
  //   }
  // };





  // TASK 1 (4 of 5): runs when the student clicks "Remove all". Uncomment the lines below.
  // const clearAll = async () =>{
  //   if (!window.confirm(t('discovery:bookmarks.clearAsk'))) return;
  //   try{
  //     await api('/discovery/bookmarks', {method: 'DELETE'});
  //     toast(t('discovery:bookmarks.cleared'));
  //     reload();
  //   }catch (err) {
  //     toast(err.message, 'bad')
  //   }
  // }





  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Bookmarked". */}
      <PageHeader
        title={t('discovery:bookmarks.title')}
        subtitle={data ? t('discovery:bookmarks.subtitle', { saved: formatNumber(items.length), closing: formatNumber(closingThisWeek) }) : ' '}
      />



      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={3} />}
      {!error && !loading && items.length === 0 && (
        <EmptyState icon="bookmark" title={t('discovery:bookmarks.emptyTitle')} body={t('discovery:bookmarks.emptyBody')}
          action={<Button to="/student/scholarships">{t('nav.findScholarships')}</Button>} />
      )}



      {/* DRILL 7 (4 of 5): the button. It is above the list, so it appears once. */}
      {/* <Button size="sm" onClick={() => setOpenOnly(!openOnly)}>
        {openOnly ? 'Show All' : 'Show Open Only'}
      </Button> */}



      {/* CODE SEGMENT 24 - (list) One card for every item in `items`. */}
      {/* Also copy from this page: items, isOpen, remove. */}



      {/* TASK 1 (5 of 5): the button. The words are clear, clearAsk, cleared in en.json and bn.json.
          To switch it on: delete these two lines and the last line of this comment.
      {items.length > 0 && (
        <Button size="sm" variant="outline" className="mb-4" onClick={clearAll}>
          {t('discovery:bookmarks.clear')}
        </Button>
      )}
      */}



      
      
      {/* DRILL 14 (4 of 5): the dropdown. The words are show, showAll, showOpen, showClosed in en.json and bn.json.
          To switch it on: delete these two lines and the last line of this comment.
      <Select value={show} onChange={(e) => setShow(e.target.value)} className="mb-4 w-auto" aria-label={t('discovery:bookmarks.show')}>
        <option value="all">{t('discovery:bookmarks.showAll')}</option>
        <option value="open">{t('discovery:bookmarks.showOpen')}</option>
        <option value="closed">{t('discovery:bookmarks.showClosed')}</option>
      </Select>
      */}


      <div className="space-y-3">



        {/* DRILL 7 (5 of 5): in the line below, change items.map to shown.map. */}
        {/* DRILL 14 (5 of 5): in the line below, change items.map to shown.map. */}
        {items.map((p) => {
          const eligible = Boolean(p.eligibility?.eligible);
          const open = isOpen(p);
          const canApply = eligible && open;
          const applied = Boolean(p.application_id);
          const isDraft = p.application_status === 'draft';
          const appHref = isDraft ? `/student/apply/${p.id}` : `/student/applications/${p.application_id}`;



          // What is shown on the screen: buttons: "Continue draft" / "View application", "Apply", "Remove".
          return (
            <Card key={p.id} className={cx('flex flex-col gap-4 p-4 sm:flex-row sm:items-center', !canApply && !applied && 'bg-surface/60')}>
              <Photo className="h-20 w-full shrink-0 rounded-xl sm:w-24" />



              <div className="min-w-0 flex-1">
                <p className="eyebrow">{displayName(p.provider_name)}{p.location_district ? ` · ${p.location_district}` : ''}</p>
                <Link to={`/student/scholarships/${p.id}`} className={cx('mt-0.5 block text-lg font-semibold hover:underline', !canApply && !applied && 'text-forest/60')}>{p.title}</Link>
                {/* TASK 3 (3 of 3): uncomment the line below, and delete the <div> ... </div> under it. */}
                {/* <ProgrammeLabels program={p} open={open} /> */}
                <div className="mt-2 flex flex-wrap gap-2">
                  <EligibilityBadge eligibility={p.eligibility} />

                  {/* TASK 4 (7 of 8): the label. Uncomment the line below. */}
                  {/* {p.pinned && <Pill tone="dark">{t('discovery:bookmarks.pinned')}</Pill>} */}


                  {/* Two versions: the first if `!open`, otherwise the second. */}
                  {!open ? <Pill tone="neutral">{t('discovery:card.closed')}</Pill> : <DaysLeftPill days={p.days_left} />}
                </div>
                {/* TASK 2 (7 of 7): show the box. The words are note, noteSave, noteSaved in en.json and bn.json. */}
                {/* <NoteBox program={p} /> */}
              </div>
              




              {/* Buttons: "Continue draft" / "View application", "Apply", "Remove". */}
              <div className="flex gap-2">
                {applied ? (
                  <Button size="sm" variant="outline" to={appHref}>
                    {isDraft ? t('discovery:detail.continueDraft') : t('discovery:bookmarks.viewApplication')}
                  </Button>
                ) : (
                  <Button size="sm" disabled={!canApply} to={canApply ? `/student/apply/${p.id}` : undefined}
                    className={!canApply ? 'pointer-events-none opacity-40' : ''} aria-disabled={!canApply}>
                    {t('discovery:bookmarks.apply')}
                  </Button>
                )}



                {/* Button "Remove": runs remove(). */}
                {/* TASK 4 (8 of 8): the button. The words are pin, unpin, pinned, unpinned in en.json and bn.json.
                    To switch it on: delete these two lines and the last line of this comment.
                <Button size="sm" variant="outline" onClick={() => togglePin(p)}>
                  {p.pinned ? t('discovery:bookmarks.unpin') : t('discovery:bookmarks.pin')}
                </Button>
                */}
                <Button size="sm" variant="outline" onClick={() => remove(p.id)}>
                  <Icon name="bookmark" className="h-3.5 w-3.5 fill-amber text-amber-dark" /> {t('discovery:bookmarks.remove')}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
      {/* END OF COPY (list) */}
    </>
  );
}
