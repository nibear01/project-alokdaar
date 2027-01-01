/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Landing hero photo viewer. Thumbnails swap the large photo on hover,
 *          focus or tap; it never changes by itself.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../../components/ui.jsx';
import { HERO_PHOTOS } from './photos.js';






// ============================================================================
// BIG PHOTO WITH SMALL PHOTOS TO CHOOSE FROM
// CODE SEGMENT 215 - a photo gallery where a small picture changes the big one.
// ============================================================================
export default function HeroPhotos() {
  const { t } = useTranslation();
  // Remembered while the page is open (changing one redraws it): active, seen.
  const [active, setActive] = useState(0);
  // Only the first photo loads up front; the others load once they are asked for.
  const [seen, setSeen] = useState(() => new Set([0]));


  // Makes photo number i the big one and remembers that it has been loaded.
  const show = (i) => {
    setActive(i);
    setSeen((prev) => (prev.has(i) ? prev : new Set(prev).add(i)));
  };


  const current = HERO_PHOTOS[active];


  // What is shown on the screen.
  return (
    <figure>
      <div className="relative">
      <div aria-hidden className="absolute inset-0 -rotate-3 rounded-lg bg-amber" />

      <div className="photo-print relative rotate-1">
      {/* One block for every item in `HERO_PHOTOS`. */}
      <div className="relative aspect-[4/3] overflow-hidden bg-sage-soft">
      {HERO_PHOTOS.map((p, i) => seen.has(i) && (
        <img
          key={p.id}
          src={p.src}
          alt={i === active ? t(`landing.photos.${p.id}`) : ''}
          aria-hidden={i !== active || undefined}
          width={p.w}
          height={p.h}
          loading="eager"
          style={{ objectPosition: p.focus }}
          className={cx('hero-frame absolute inset-0 h-full w-full object-cover', i === active && 'is-active')}
        />
      ))}
      </div>
      </div>
      </div>

      {/* The part that shows "Photo: …". */}
      <figcaption className="mt-6 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-h-[3.75rem] min-w-[12rem] flex-1">
          <p className="text-sm font-medium leading-snug text-forest" aria-live="polite">{t(`landing.photos.${current.id}`)}</p>
          <p className="mt-0.5 text-xs text-muted">{t('landing.photoBy', { author: current.author })}</p>
        </div>

        {/* One button for every item in `HERO_PHOTOS`. */}
        <div className="flex gap-2" role="group" aria-label={t('landing.photoPick')}>
          {HERO_PHOTOS.map((p, i) => (
            <button
              key={p.id}
              type="button"
              onClick={() => show(i)}
              onPointerEnter={(e) => e.pointerType === 'mouse' && show(i)}
              onFocus={() => show(i)}
              aria-pressed={i === active}
              aria-label={t(`landing.photos.${p.id}`)}
              className={cx(
                'h-12 w-14 border-[3px] border-white bg-white shadow-md transition duration-200 hover:-translate-y-1 hover:rotate-0', i % 2 ? 'rotate-3' : '-rotate-3',
                i === active ? 'ring-2 ring-leaf' : '',
              )}
            >
              {/* Picture. */}
              <img src={p.src} alt="" loading="lazy" className="h-full w-full object-cover" style={{ objectPosition: p.focus }} />
            </button>
          ))}
        </div>
      </figcaption>
    </figure>
  );
}
