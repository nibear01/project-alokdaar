/**
 * OWNER: Common (shared by all members)
 * PURPOSE: "School days" strip on the landing page: drag, swipe or use the
 *          arrows to move through real photos, click one for the full-size
 *          viewer (arrow keys work there), plus credits for every landing photo.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Dialog from '../../components/Dialog.jsx';
import Icon from '../../components/Icon.jsx';
import { localDigits } from '../../lib/format.js';
import { ALL_PHOTOS, WALL_PHOTOS } from './photos.js';






// ============================================================================
// SMALL PARTS: ARROW BUTTON STYLE AND PHOTO CREDIT
// ============================================================================
const ROUND = 'inline-flex h-10 w-10 items-center justify-center rounded-full border border-forest/20 bg-surface text-forest transition-colors hover:border-forest hover:bg-forest hover:text-white disabled:pointer-events-none disabled:opacity-40';




function Credit({ photo }) {
  const { t } = useTranslation();


  // What is shown on the screen.
  return (
    <>
      {t('landing.photoBy', { author: photo.author })}
      {' · '}
      <a className="underline hover:text-forest" href={photo.licenceUrl} target="_blank" rel="noreferrer">{photo.licence}</a>
      {' · '}
      <a className="underline hover:text-forest" href={photo.source} target="_blank" rel="noreferrer">{t('landing.photoSource')}</a>
    </>
  );
}






// ============================================================================
// FULL-SIZE PHOTO POP-UP
// CODE SEGMENT 216 - a pop-up with next / previous that also works with the arrow keys.
// ============================================================================
function Viewer({ index, setIndex }) {
  const { t } = useTranslation();
  const open = index !== null;
  const total = WALL_PHOTOS.length;
  const step = (d) => setIndex((i) => (i === null ? i : (i + d + total) % total));


  // Runs when the page opens and when open changes. The returned function cleans up.
  useEffect(() => {
    if (!open) return undefined;


    const onKey = (e) => {
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    };


    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;
  const p = WALL_PHOTOS[index];


  // What is shown on the screen: pop-up window.
  return (
    <Dialog open onClose={() => setIndex(null)} title={t(`landing.photos.${p.id}`)} size="xl">
      <img key={p.id} src={p.src} alt="" width={p.w} height={p.h} className="handoff-in max-h-[62vh] w-full rounded-lg bg-forest object-contain" />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted"><Credit photo={p} /></p>
        <div className="flex items-center gap-2">
          <button type="button" className={ROUND} onClick={() => step(-1)} aria-label={t('landing.photoPrev')}><Icon name="chevronLeft" className="h-4 w-4" /></button>
          <span className="min-w-[3rem] text-center text-xs tabular-nums text-muted">{localDigits(`${index + 1} / ${total}`)}</span>
          <button type="button" className={ROUND} onClick={() => step(1)} aria-label={t('landing.photoNext')}><Icon name="chevronRight" className="h-4 w-4" /></button>
        </div>
      </div>
    </Dialog>
  );
}






// ============================================================================
// ROW OF PHOTOS THAT YOU CAN DRAG
// CODE SEGMENT 217 - a row that scrolls sideways with arrows and mouse drag.
// ============================================================================
export default function PhotoWall() {
  const { t } = useTranslation();
  // Remembered while the page is open (changing one redraws it): index, ends.
  const [index, setIndex] = useState(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  const track = useRef(null);
  const drag = useRef(null);
  const moved = useRef(false);


  // Checks if the row is at the start or the end, so the right arrow button can be switched off.
  const measure = () => {
    const el = track.current;
    if (el) setEnds({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  };


  // Runs once, when this appears on the screen. The returned function cleans up.
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const scrollBy = (dir) => track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.7, behavior: 'smooth' });


  // Mouse drag; touch and trackpads already scroll natively.
  const onPointerDown = (e) => {
    moved.current = false;
    if (e.pointerType === 'mouse' && e.button === 0) drag.current = { x: e.clientX, left: track.current.scrollLeft };
  };


  // Runs once, when this appears on the screen. The returned function cleans up.
  useEffect(() => {
    const onMove = (e) => {
      if (!drag.current || !track.current) return;
      const dx = e.clientX - drag.current.x;
      if (Math.abs(dx) > 5) moved.current = true;
      if (moved.current) track.current.scrollLeft = drag.current.left - dx;
    };


    const onUp = () => { drag.current = null; };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <section className="bg-amber py-14" aria-labelledby="photo-wall-title">
      {/* Block "School days in Bangladesh". */}
      <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-4 px-4 md:px-8">
        <div>
          <h2 id="photo-wall-title" className="text-3xl font-bold text-forest sm:text-[2.75rem]">{t('landing.photoTitle')}</h2>
          <p className="mt-1.5 max-w-xl text-sm text-forest/90">{t('landing.photoSub')}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={ROUND} onClick={() => scrollBy(-1)} disabled={ends.start} aria-label={t('landing.photoPrev')}><Icon name="chevronLeft" className="h-4 w-4" /></button>
          <button type="button" className={ROUND} onClick={() => scrollBy(1)} disabled={ends.end} aria-label={t('landing.photoNext')}><Icon name="chevronRight" className="h-4 w-4" /></button>
        </div>
      </div>



      {/* CODE SEGMENT 218 - (list) One list item for every item in `WALL_PHOTOS`. */}
      {/* Also copy from this page: track, measure, onPointerDown, moved, setIndex. */}
      <ul ref={track} onScroll={measure} onPointerDown={onPointerDown} className="photo-track mt-4 flex gap-6 overflow-x-auto py-6">
        {WALL_PHOTOS.map((p, i) => (
          <li key={p.id} className="photo-print tilt-print h-64 shrink-0 sm:h-80" style={{ aspectRatio: `${p.w} / ${p.h}` }}>
            <button
              type="button"
              onClick={() => { if (!moved.current) setIndex(i); }}
              className="group relative block h-full w-full overflow-hidden bg-forest text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-amber"
            >
              {/* Picture. */}
              <img src={p.src} alt="" width={p.w} height={p.h} loading="lazy" draggable={false} className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]" />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#111913]/90 via-[#111913]/55 to-transparent px-4 pb-3 pt-12 text-sm font-medium leading-snug text-white">
                {t(`landing.photos.${p.id}`)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {/* END OF COPY (list) */}

      {/* The part that shows "Photo credits". */}
      <details className="mx-auto mt-1 max-w-6xl px-4 text-xs text-forest/90 md:px-8">
        <summary className="inline-block cursor-pointer py-1 underline-offset-2 hover:text-forest hover:underline">{t('landing.photoCredits')}</summary>
        <p className="mt-1">{t('landing.photoCreditsNote')}</p>
        <ul className="mt-2 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
          {ALL_PHOTOS.map((p) => <li key={p.id}>{t(`landing.photos.${p.id}`)} — <Credit photo={p} /></li>)}
        </ul>
      </details>

      <Viewer index={index} setIndex={setIndex} />
    </section>
  );
}
