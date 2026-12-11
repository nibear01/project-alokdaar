/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ④ Regional Impact Map
 * FR: FR-IM-06 (public landing impact section + Donate / Open full map CTAs)
 * FIGMA: 4.6 Public landing impact section
 * API: GET /api/impact/public (no auth)
 * PURPOSE: Injected into the shared landing page via the route module's
 *          `landingSections`. Per-district data is provider-only, so the public
 *          map is a neutral silhouette — the numbers come from the public headline.
 */
import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { Button, Card } from '../../common/components/ui.jsx';
import { Skeleton } from '../../common/components/Feedback.jsx';
import { formatNumber, formatTakaShort, localDigits } from '../../common/lib/format.js';
import DistrictMap, { MapAttribution } from './DistrictMap.jsx';

export default function LandingImpact() {
  const { t } = useTranslation();
  const { data, loading } = useApi('/impact/public', undefined, { cache: true });
  const s = data?.summary;
  const stats = s ? [
    [formatTakaShort(s.funds_committed), t('impact:landing.committed')],
    [formatNumber(s.students_supported), t('impact:landing.students')],
    [t('impact:cards.ofDistricts', { n: localDigits(s.districts_reached) }), t('impact:landing.districts')],
    [formatNumber(s.unfunded_eligible), t('impact:landing.unfunded')],
  ] : [];

  return (
    <section id="impact" className="mx-auto max-w-6xl scroll-mt-20 px-4 pb-16 md:px-8">
      <Card className="grid gap-8 p-6 md:grid-cols-[1fr_1.1fr] md:p-10">
        <div>
          <p className="eyebrow">{t('impact:landing.eyebrow')}</p>
          <h2 className="mt-2 text-3xl font-semibold">{t('impact:landing.title')}</h2>
          <p className="mt-3 text-sm text-muted">{t('impact:landing.body')}</p>
          <dl className="mt-6 grid grid-cols-2 gap-4">
            {loading ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />) : stats.map(([v, l]) => (
              <div key={l}><dd className="font-display text-2xl font-semibold">{v}</dd><dt className="text-xs text-muted">{l}</dt></div>
            ))}
          </dl>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button variant="amber" to="/donate">{t('landing.donateNow')}</Button>
            <Button variant="outline" to="/provider/impact">{t('impact:landing.openMap')}</Button>
          </div>
        </div>
        <div className="self-center">
          <DistrictMap decorative showLabels={false} className="max-w-[360px]" />
          <p className="mt-3 text-center text-[11px] text-muted">{t('impact:landing.mapNote')}</p>
          <MapAttribution className="mt-1 text-center" />
        </div>
      </Card>
    </section>
  );
}
