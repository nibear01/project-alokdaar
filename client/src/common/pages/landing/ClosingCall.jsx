/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Last section of the landing page: one clear invitation to give or apply.
 */
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui.jsx';
import KanthaLotus from './KanthaLotus.jsx';
import { HERO_PHOTOS } from './photos.js';






// ============================================================================
// LAST BLOCK OF THE LANDING PAGE: GIVE OR APPLY
// CODE SEGMENT 214 - a wide coloured block with a title and buttons.
// ============================================================================
export default function ClosingCall() {
  const { t } = useTranslation();
  const photo = HERO_PHOTOS.find((p) => p.id === 'boysClass');


  // What is shown on the screen.
  return (
    <section className="relative overflow-hidden bg-leaf text-white">
      <KanthaLotus className="-right-32 bottom-[-9rem] h-[34rem] w-[34rem] text-white/20 lg:-top-32 lg:bottom-auto lg:left-[calc(50%-1rem)] lg:right-auto lg:h-[50rem] lg:w-[50rem]" />

      {/* Block "Help the next student stay in school.". */}
      <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 lg:py-20 md:px-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <div>
          <h2 className="text-3xl font-bold leading-tight text-white sm:text-[2.75rem]">{t('landing.closingTitle')}</h2>
          <p className="mt-4 max-w-md text-base leading-relaxed text-white/90">{t('landing.closingBody')}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button size="lg" variant="amber" to="/donate">{t('landing.donateNow')}</Button>
            <Button size="lg" variant="outline" to="/student/scholarships">{t('landing.findScholarship')}</Button>
          </div>
        </div>
        <figure className="photo-print rotate-2">
          {/* Picture. */}
          <img src={photo.src} alt={t(`landing.photos.${photo.id}`)} width={photo.w} height={photo.h} loading="lazy" className="aspect-[3/2] w-full object-cover" />
          <figcaption className="px-1 pb-1 pt-2 text-xs text-muted">{t(`landing.photos.${photo.id}`)}</figcaption>
        </figure>
      </div>
    </section>
  );
}
