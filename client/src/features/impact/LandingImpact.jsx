/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ④ Regional Impact Map
 * FR: FR-IM-06 (public landing impact section + Donate / Open full map CTAs)
 * FIGMA: 4.6 Public landing impact section
 * API: GET /api/impact/public (no auth, server-cached for 5 min)
 * PURPOSE: Injected into the shared landing page via the route module's
 *          `landingSections`. Hovering/clicking any of the 64 districts filters
 *          open programmes 100% client-side from the single cached response
 *          (zero per-click DB calls), while keeping sensitive per-student
 *          analytics gated to verified providers.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApi } from '../../common/api/useApi.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { Button, Card, Chip, Pill } from '../../common/components/ui.jsx';
import Icon from '../../common/components/Icon.jsx';
import { Skeleton } from '../../common/components/Feedback.jsx';
import { districtLabel } from '../../common/lib/districts.js';
import {
  displayName, formatDate, formatNumber, formatTaka, formatTakaShort, localDigits,
} from '../../common/lib/format.js';
import DistrictMap, { DISTRICT_SHAPES, MapAttribution } from './DistrictMap.jsx';






// ============================================================================
// HELPERS
// ============================================================================
// "Cox's Bazar" and "coxs bazar" become the same key, so names still match.
const normKey = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');




function programDistrictKeys(p) {
  const keys = new Set();
  if (p.location_district) keys.add(normKey(p.location_district));

  if (Array.isArray(p.eligible_districts)) {
    for (const d of p.eligible_districts) {
      const k = normKey(d);
      if (k) keys.add(k);
    }
  }

  return keys;
}






// ============================================================================
// MAP BLOCK ON THE LANDING PAGE
// ============================================================================
export default function LandingImpact() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [selected, setSelected] = useState(null);
  const mapPath = user?.role === 'admin' ? '/admin/impact' : '/provider/impact';

  // Single cached fetch shared with Landing HeroStats — zero DB calls on hover/click.
  const { data, loading } = useApi('/impact/public', undefined, { cache: true });
  const s = data?.summary;
  const openPrograms = data?.open_programs || [];

  // Calculated again only when openPrograms changes.
  const { byDistrict, nationwide, counts, topDistricts } = useMemo(() => {
    const map = new Map();
    const nat = [];

    for (const p of openPrograms) {
      const keys = programDistrictKeys(p);

      if (keys.size === 0) {
        nat.push(p);
      } else {
        for (const k of keys) {
          if (!map.has(k)) map.set(k, []);
          map.get(k).push(p);
        }
      }
    }

    const cnt = new Map();
    for (const [k, list] of map.entries()) cnt.set(k, list.length);

    // Pick up to 5 canonical districts with active programmes for 1-tap chips.
    const top = DISTRICT_SHAPES
      .map(([name]) => ({ name, count: cnt.get(normKey(name)) || 0 }))
      .filter((d) => d.count > 0)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 5);

    return { byDistrict: map, nationwide: nat, counts: cnt, topDistricts: top };
  }, [openPrograms]);

  const stats = s ? [
    [formatTakaShort(s.funds_committed), t('impact:landing.committed')],
    [formatNumber(s.students_supported), t('impact:landing.students')],
    [t('impact:cards.ofDistricts', { n: localDigits(s.districts_reached) }), t('impact:landing.districts')],
    [formatNumber(s.unfunded_eligible), t('impact:landing.unfunded')],
  ] : [];

  const selectedKey = selected ? normKey(selected) : null;
  const localMatches = selectedKey ? (byDistrict.get(selectedKey) || []) : [];


  const toggleDistrict = (name) => {
    setSelected((cur) => (cur && normKey(cur) === normKey(name) ? null : name));
  };


  const formatTooltip = (count) => {
    if (count > 0) return t('impact:landing.openPrograms', { count, n: localDigits(count) });
    if (nationwide.length > 0) return t('impact:landing.nationwideAvailable');
    return t('impact:landing.noOpenInDistrict');
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <section id="impact" className="mx-auto max-w-6xl scroll-mt-20 px-4 pb-16 md:px-8">
      {/* Card that shows "Nationwide". */}
      <Card className="grid gap-8 p-6 md:grid-cols-[1.05fr_1fr] md:p-10">

        {/* Left pane: national summary OR selected district explorer */}
        <div className="flex flex-col justify-between">
          {/* Two versions: the first if `!selected`, otherwise the second. */}
          {!selected ? (
            <div key="overview" className="panel-in">
              <p className="eyebrow">{t('impact:landing.eyebrow')}</p>
              <h2 className="mt-2 text-3xl font-semibold">{t('impact:landing.title')}</h2>
              <p className="mt-3 text-sm text-muted">{t('impact:landing.body')}</p>

              <dl className="mt-6 grid grid-cols-2 gap-4">
                {/* Two versions: the first if `loading`, otherwise the second. */}
                {loading
                  ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)
                  : stats.map(([v, l]) => (
                    <div key={l}>
                      <dd className="font-display text-2xl font-semibold tabular-nums">{v}</dd>
                      <dt className="text-xs text-muted">{l}</dt>
                    </div>
                  ))}
              </dl>

              {/* The part that shows "Active districts:". Only if `topDistricts.length > 0`. */}
              {topDistricts.length > 0 && (
                <div className="mt-6 border-t border-line pt-4">
                  <p className="mb-2 text-xs font-medium text-muted">{t('impact:landing.exploreHint')}</p>

                  {/* One button for every item in `topDistricts`. */}
                  <div className="flex flex-wrap gap-1.5">
                    {topDistricts.map(({ name, count }) => (
                      <Chip key={name} onClick={() => setSelected(name)}>
                        <span>{districtLabel(name, i18n.language)}</span>
                        <span className="font-mono text-[11px] text-leaf">({localDigits(count)})</span>
                      </Chip>
                    ))}
                  </div>
                </div>
              )}

              {/* Buttons: "Donate now", "Open full map". */}
              <div className="mt-6 flex flex-wrap gap-2">
                <Button variant="amber" to="/donate">{t('landing.donateNow')}</Button>
                <Button variant="outline" to={mapPath}>{t('impact:landing.openMap')}</Button>
              </div>
            </div>
          ) : (
            <div key={selected} className="panel-in flex h-full flex-col">
              {/* The part that shows "All of Bangladesh". */}
              <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-leaf hover:underline"
                >
                  <Icon name="chevronLeft" className="h-3.5 w-3.5" />
                  {t('impact:landing.backToOverview')}
                </button>

                {/* The part that shows "No district-specific programmes right now". */}
                <Pill tone={localMatches.length > 0 ? 'good' : 'neutral'}>
                  {localMatches.length > 0
                    ? t('impact:landing.openPrograms', { count: localMatches.length, n: localDigits(localMatches.length) })
                    : t('impact:landing.noOpenInDistrict')}
                </Pill>
              </div>

              <h3 className="mt-4 text-2xl font-semibold text-forest">
                {districtLabel(selected, i18n.language)}
              </h3>

              <div className="mt-4 flex-1 space-y-3 overflow-y-auto pr-0.5 max-h-[340px]">
                {/* Two versions: the first if `localMatches.length === 0`, otherwise the second. */}
                {localMatches.length === 0 ? (
                  <p className="rounded-xl border border-line bg-cream/70 p-4 text-sm leading-relaxed text-muted">
                    {t('impact:landing.districtEmpty', { district: districtLabel(selected, i18n.language) })}
                  </p>
                ) : (
                  localMatches.map((p) => (
                    <ProgrammeMiniCard key={p.id} program={p} district={selected} />
                  ))
                )}

                {/* The part that shows "Also open nationwide". Only if `nationwide.length > 0`. */}
                {nationwide.length > 0 && (
                  <div className="pt-2">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                      {t('impact:landing.nationwideAlso')}
                    </p>

                    {/* One block for every item in `nationwide.slice(0, 3`. */}
                    <div className="space-y-2.5">
                      {nationwide.slice(0, 3).map((p) => (
                        <ProgrammeMiniCard key={p.id} program={p} district={selected} nationwide />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Buttons: "Give to general fund", "Browse all scholarships", "Open full map". */}
              <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
                {localMatches.length === 0 ? (
                  <Button variant="amber" size="sm" to="/donate/general/checkout">
                    {t('impact:landing.giveGeneral')}
                  </Button>
                ) : (
                  <Button size="sm" to={`/student/scholarships?district=${encodeURIComponent(selected)}`}>
                    {t('impact:landing.browseAll')}
                  </Button>
                )}
                <Button variant="outline" size="sm" to={mapPath}>
                  {t('impact:landing.openMap')}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Right pane: interactive 64-district SVG map */}
        <div className="flex flex-col items-center self-center">
          {/* District Map (its own component). */}
          <DistrictMap
            values={counts}
            baseFill="fill-[#D6DFC8]"
            scaleMax={Math.max(1.3, ...counts.values()) * 1.25}
            selected={selected}
            onSelect={toggleDistrict}
            formatValue={formatTooltip}
            loading={loading}
            showLabels={false}
            className="max-w-[360px]"
          />

          {/* The part that shows "Nationwide". */}
          <div className="mt-3 flex items-center gap-3 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#D6DFC8] border border-forest/15" aria-hidden />
              {t('impact:landing.legendNone')}
            </span>

            {/* The part that shows "Active programmes". */}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-map-4" aria-hidden />
              {t('impact:landing.legendActive')}
            </span>
          </div>
          <p className="mt-2 text-center text-[11px] text-muted">{t('impact:landing.mapNote')}</p>
          <MapAttribution className="mt-1 text-center" />
        </div>
      </Card>
    </section>
  );
}






// ============================================================================
// SMALL PROGRAMME CARD
// ============================================================================
function ProgrammeMiniCard({ program: p, district, nationwide = false }) {
  const { t } = useTranslation();
  const applyTo = `/student/scholarships?district=${encodeURIComponent(district)}`;


  // What is shown on the screen: buttons: "Donate", "Apply".
  return (
    <div className="rounded-xl border border-line bg-surface p-3.5 transition-colors hover:border-forest/30">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-forest">{p.title}</p>
          <p className="mt-0.5 text-xs text-muted">{displayName(p.provider_name)}</p>
        </div>
        {nationwide && <Pill tone="info" className="shrink-0">{t('impact:landing.nationwideBadge')}</Pill>}
      </div>

      {/* Buttons: "Donate", "Apply". */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span className="tabular-nums">
          {Number(p.amount_per_student) > 0 && (
            <strong className="font-semibold text-forest">{t('impact:landing.perStudent', { amount: formatTaka(p.amount_per_student) })}</strong>
          )}
          {Number(p.amount_per_student) > 0 && p.deadline && ' · '}
          {p.deadline && formatDate(p.deadline, { day: 'numeric', month: 'short' })}
        </span>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" to={`/donate/${p.id}`}>{t('impact:landing.donate')}</Button>
          <Button size="sm" to={applyTo}>{t('impact:landing.apply')}</Button>
        </div>
      </div>
    </div>
  );
}
