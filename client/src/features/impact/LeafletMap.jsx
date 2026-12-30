/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ④ Regional Impact Map — FR-IM-01, FR-IM-04, FR-IM-08 (Leaflet + heatmap layer)
 * PURPOSE: Interactive map of Bangladesh built with Leaflet (free, open source, no API key).
 *   • Basemap: OpenStreetMap standard tiles (free, attribution shown), softened with a CSS filter.
 *   • District areas shaded by the chosen measure; hover tooltip; click to fly in.
 *   • Heatmap layer (leaflet.heat) spread over upazila centres, so heat follows where people live.
 *   • Drill-down: the selected district's upazilas load on demand and are shaded too.
 *   • Pulsing rings mark the districts with the most applicants still waiting for funding.
 * DATA: /geo/*.json built by client/scripts/build-geo.mjs from geoBoundaries (CC BY 3.0 IGO).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as L from 'leaflet';
import { HeatLayer } from 'leaflet.heat';
import 'leaflet/dist/leaflet.css';
import './leafletMap.css';
import Icon from '../../common/components/Icon.jsx';
import SegmentedControl from '../../common/components/SegmentedControl.jsx';
import { cx } from '../../common/components/ui.jsx';
import { districtLabel } from '../../common/lib/districts.js';
import { localDigits } from '../../common/lib/format.js';






// ============================================================================
// SETTINGS AND COLOURS
// ============================================================================
const BD_BOUNDS = L.latLngBounds([20.4, 87.9], [26.75, 92.8]);
const SCALE = ['#E3EDD9', '#C7DDB8', '#A9C89A', '#7FA86A', '#4A7A35', '#1F2A22']; // tailwind map-0…5
const NEED_SCALE = ['#FCEFD0', '#F7DC9A', '#F0B429', '#D69E1E', '#B4682A', '#8A3B22'];
const HEAT = {
  good: { 0.2: '#C7DDB8', 0.45: '#7FA86A', 0.7: '#4A7A35', 1: '#1F2A22' },
  need: { 0.2: '#F7DC9A', 0.45: '#F0B429', 0.7: '#D2691E', 1: '#8A3B22' },
};






// ============================================================================
// NAMES AND COLOUR STEPS
// ============================================================================
export const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');




/** Student-entered upazila → key that matches the boundary data ("Sadar" → "<district>sadar"). */
export function upazilaKey(name, district) {
  const n = normName(name).replace(/(upazila|upazilla|thana)$/, '');
  return n === 'sadar' ? `${normName(district)}sadar` : n;
}




const slug = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-');




function bucket(v, max) {
  if (!v || !max) return 0;
  return Math.min(5, Math.max(1, Math.ceil((v / max) * 5)));
}




const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;






// ============================================================================
// LOAD THE MAP SHAPES ONCE
// ============================================================================
/** Fetch a static geo file once per session. */
const geoCache = new Map();




function loadGeo(url) {
  if (!geoCache.has(url)) {
    geoCache.set(url, fetch(url).then((r) => {
      // Check first: stop with an error if this is wrong.
      if (!r.ok) throw new Error(`Map data failed to load (${r.status})`);
      return r.json();
    }).catch((e) => { geoCache.delete(url); throw e; }));
  }

  return geoCache.get(url);
}






// ============================================================================
// THE MAP
// ============================================================================
/**
 * @param values          Map<normName(district), number>
 * @param upazilaValues   Map<upazilaKey, number> for the selected district
 * @param mode            'areas' | 'heat' | 'both'
 * @param need            true when the measure is "unfunded" (warm colours)
 * @param hotspots        district names to mark with a pulsing ring
 */
export default function LeafletMap({
  values, upazilaValues, mode, need, selected, onSelect, formatValue, hotspots = [], onModeChange,
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const box = useRef(null);
  const shell = useRef(null);
  const mapRef = useRef(null);
  const layers = useRef({});
  // Remembered while the page is open (changing one redraws it): geo, upazilaGeo, loadError, full.
  const [geo, setGeo] = useState(null); // { districts, centers, country }
  const [upazilaGeo, setUpazilaGeo] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [full, setFull] = useState(false);

  // Latest props for Leaflet event handlers (they are bound once).
  // Map events are connected only once. They read the newest values from this ref.
  const live = useRef({});
  live.current = { values, formatValue, onSelect, lang, selected, upazilaValues };

  // Calculated again only when values changes.
  const max = useMemo(() => Math.max(0, ...values.values()), [values]);
  const scale = need ? NEED_SCALE : SCALE;


  /* ── load boundaries ───────────────────────────────────────────── */
  useEffect(() => {
    let alive = true;
    Promise.all([loadGeo('/geo/bd-districts.json'), loadGeo('/geo/bd-upazila-centers.json'), loadGeo('/geo/bd-country.json')])
      .then(([districts, centers, country]) => alive && setGeo({ districts, centers: centers.centers, country }))
      .catch((e) => alive && setLoadError(e));
    return () => { alive = false; };
  }, []);


  // Runs when the page opens and when selected changes. The returned function cleans up.
  useEffect(() => {
    setUpazilaGeo(null);
    if (!selected || normName(selected) === 'unknown') return undefined;
    let alive = true;
    loadGeo(`/geo/upazilas/${slug(selected)}.json`).then((g) => alive && setUpazilaGeo(g)).catch(() => {});
    return () => { alive = false; };
  }, [selected]);


  /* ── create the map once ───────────────────────────────────────── */
  useEffect(() => {
    if (!geo || mapRef.current) return undefined;

    // LIVE-EDIT zoom limits: minZoom / maxZoom below. Plain wheel scrolls the page; ctrl + wheel zooms (onWheel below).
    const map = L.map(box.current, {
      zoomSnap: 0.25,
      minZoom: 6,
      maxZoom: 12,
      maxBounds: BD_BOUNDS.pad(0.15),
      maxBoundsViscosity: 0.8,
      attributionControl: true,
      zoomControl: false,
      scrollWheelZoom: false, // page scroll stays page scroll; ctrl/⌘ + wheel or the buttons zoom
    });

    L.control.zoom({ position: 'topright' }).addTo(map);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors · Boundaries <a href="https://www.geoboundaries.org/" target="_blank" rel="noreferrer">geoBoundaries</a> (CC BY 3.0 IGO)',
    }).addTo(map);

    map.fitBounds(BD_BOUNDS, { animate: false });


    // ctrl/⌘ + wheel zooms (plain wheel scrolls the page)
    const onWheel = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      map.setZoom(map.getZoom() + (e.deltaY < 0 ? 0.5 : -0.5));
    };


    box.current.addEventListener('wheel', onWheel, { passive: false });

    const pane = (name, z) => { const p = map.createPane(name); p.style.zIndex = z; p.style.pointerEvents = 'none'; return p; };

    // Fade (not hide) everything outside Bangladesh so the country stands out.
    pane('mask', 390);
    const outline = geo.country.features.flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates));
    const holes = outline.map((poly) => poly[0].map(([lng, lat]) => [lat, lng]));
    L.polygon([[[-85, -180], [-85, 180], [85, 180], [85, -180]], ...holes], {
      pane: 'mask', stroke: false, fillColor: '#F6F3EA', fillOpacity: 0.55, interactive: false,
    }).addTo(map);

    // Country border: a white halo under a dark line, so it reads on any colour.
    pane('border', 450);
    L.geoJSON(geo.country, { pane: 'border', interactive: false, style: { color: '#ffffff', weight: 6, opacity: 0.9, fill: false } }).addTo(map);
    L.geoJSON(geo.country, { pane: 'border', interactive: false, style: { color: '#1F2A22', weight: 1.8, opacity: 0.9, fill: false } }).addTo(map);

    // Our own place labels sit above everything (the basemap's are faded).
    pane('labels', 650);
    const tier = () => { box.current.dataset.zoom = map.getZoom() >= 7.5 ? 'near' : 'far'; };
    map.on('zoomend', tier);
    tier();

    map.createPane('upazilas').style.zIndex = 420;
    pane('heat', 430); // the heat glow must not swallow hover/click on districts
    map.createPane('hotspots').style.zIndex = 620; // below Leaflet tooltipPane (650)

    layers.current.districts = L.geoJSON(geo.districts, {
      onEachFeature: (feature, layer) => {
        const name = feature.properties.name;

        layer.bindTooltip(() => {
          const v = live.current.values.get(normName(name)) || 0;
          return `<strong>${districtLabel(name, live.current.lang)}</strong><br>${live.current.formatValue(v)}`;
        }, { sticky: true, direction: 'top', className: 'impact-tip', offset: [0, -8] });

        layer.on({
          mouseover: () => { layer.setStyle({ weight: 2.5, color: '#1F2A22', opacity: 1 }); layer.bringToFront(); },
          mouseout: () => layers.current.districts.resetStyle(layer),
          click: () => live.current.onSelect(normName(live.current.selected) === normName(name) ? null : name),
        });
      },
    }).addTo(map);

    mapRef.current = map;
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(box.current);
    const el = box.current;
    return () => { ro.disconnect(); el?.removeEventListener('wheel', onWheel); map.remove(); mapRef.current = null; layers.current = {}; };
  }, [geo]);


  /* ── district styling (measure, mode, selection) ───────────────── */
  useEffect(() => {
    const d = layers.current.districts;
    if (!d) return;

    // LIVE-EDIT look of the districts: border colour / weight and fill opacity here; the colour steps are SCALE and NEED_SCALE at the top.
    const fillOpacity = mode === 'heat' ? 0.1 : mode === 'both' ? 0.72 : 0.88;

    d.options.style = (feature) => {
      const name = feature.properties.name;
      const v = values.get(normName(name)) || 0;
      const isSel = normName(selected) === normName(name);
      const dim = selected && !isSel;

      // What the other files can use.
      return {
        color: isSel ? '#D69E1E' : '#1F2A22',
        weight: isSel ? 3.5 : 0.9,
        opacity: isSel ? 1 : dim ? 0.3 : 0.55,
        fillColor: scale[bucket(v, max)],
        fillOpacity: dim ? fillOpacity * 0.45 : isSel && upazilaGeo ? 0.06 : fillOpacity,
      };
    };

    d.setStyle(d.options.style);
  }, [geo, values, max, mode, selected, scale, upazilaGeo]);


  /* ── district name labels ─────────────────────────────────────── */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !geo) return undefined;

    // Far out only the busiest districts are named; zoomed in, all of them.
    const pinned = new Set(hotspots.map(normName));
    const key = new Set([...values.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => k));
    const group = L.layerGroup().addTo(map);

    geo.districts.features.forEach((f) => {
      const name = f.properties.name;
      const [lng, lat] = f.properties.center;
      const hidden = selected && upazilaGeo && normName(selected) === normName(name);
      if (hidden) return;

      L.marker([lat, lng], {
        pane: 'labels',
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: cx('impact-label', key.has(normName(name)) && 'is-key', pinned.has(normName(name)) && 'has-pin', selected && normName(selected) !== normName(name) && 'is-dim'),
          html: `<span>${districtLabel(name, lang)}</span>`,
          iconSize: [0, 0],
        }),
      }).addTo(group);
    });

    return () => { group.remove(); };
  }, [geo, values, lang, selected, upazilaGeo, hotspots]);


  /* ── heat layer ────────────────────────────────────────────────── */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !geo) return undefined;
    if (mode === 'areas') return undefined;

    // Spread each district's value over its upazila centres; where upazila data exists, follow it.
    const perDistrict = new Map();

    geo.centers.forEach(([district, , lng, lat]) => {
      const k = normName(district);
      if (!perDistrict.has(k)) perDistrict.set(k, []);
      perDistrict.get(k).push([lat, lng]);
    });

    const points = [];

    for (const [k, pts] of perDistrict) {
      const v = values.get(k) || 0;
      if (!v || !max) continue;
      const each = v / max / Math.sqrt(pts.length);
      pts.forEach(([lat, lng]) => points.push([lat, lng, each]));
    }

    const heat = new HeatLayer(points, {
      pane: 'heat', radius: 28, blur: 22, minOpacity: 0.25, max: 0.6, maxZoom: 9,
      gradient: need ? HEAT.need : HEAT.good,
    }).addTo(map);

    return () => { heat.remove(); };
  }, [geo, values, max, mode, need]);


  /* ── upazila drill-down layer ──────────────────────────────────── */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !upazilaGeo || !selected) return undefined;

    // Draw the upazilas of the chosen district, coloured by their value.
    const vals = upazilaValues || new Map();
    const umax = Math.max(0, ...vals.values());

    const layer = L.geoJSON(upazilaGeo, {
      pane: 'upazilas',
      style: (f) => {
        const v = vals.get(upazilaKey(f.properties.name, selected)) || 0;
        return { color: '#1F2A22', weight: 1, opacity: 0.7, dashArray: '4 3', fillColor: scale[bucket(v, umax)], fillOpacity: v ? 0.8 : 0.22 };
      },
      onEachFeature: (f, l) => {
        l.bindTooltip(() => {
          const v = live.current.upazilaValues?.get(upazilaKey(f.properties.name, selected)) || 0;
          return `<strong>${f.properties.name}</strong><br>${live.current.formatValue(v)}`;
        }, { sticky: true, direction: 'top', className: 'impact-tip', offset: [0, -8] });

        l.on({ mouseover: () => l.setStyle({ weight: 2.2, dashArray: null, opacity: 1 }), mouseout: () => layer.resetStyle(l) });
      },
    }).addTo(map);

    const names = L.layerGroup(upazilaGeo.features.map((f) => L.marker([f.properties.center[1], f.properties.center[0]], {
      pane: 'labels', interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'impact-label is-key is-upazila', html: `<span>${f.properties.name}</span>`, iconSize: [0, 0] }),
    }))).addTo(map);

    return () => { layer.remove(); names.remove(); };
  }, [upazilaGeo, upazilaValues, selected, scale]);


  /* ── fly to the selection ──────────────────────────────────────── */
  useEffect(() => {
    const map = mapRef.current;
    const d = layers.current.districts;
    if (!map || !d) return;
    const animate = !prefersReducedMotion();
    if (!selected) { map.flyToBounds(BD_BOUNDS, { animate, duration: 0.8 }); return; }

    d.eachLayer((l) => {
      if (normName(l.feature.properties.name) === normName(selected)) {
        map.flyToBounds(l.getBounds(), { padding: [30, 30], maxZoom: 10, animate, duration: 0.9 });
      }
    });
  }, [selected, geo]);


  /* ── pulsing hotspots ──────────────────────────────────────────── */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !geo || !hotspots.length) return undefined;
    const group = L.layerGroup().addTo(map);

    hotspots.forEach((name, i) => {
      const f = geo.districts.features.find((x) => normName(x.properties.name) === normName(name));
      if (!f) return;
      const [lng, lat] = f.properties.center;

      L.marker([lat, lng], {
        pane: 'hotspots',
        keyboard: true,
        title: districtLabel(name, lang),
        icon: L.divIcon({ className: 'impact-hotspot', html: `<span class="ring"></span><span class="dot">${localDigits(i + 1)}</span>`, iconSize: [26, 26] }),
      })
        .bindTooltip(`<strong>${t('impact:map.hotspot')}</strong><br>${districtLabel(name, lang)}`, { direction: 'top', className: 'impact-tip', offset: [0, -12] })
        .on('click', () => onSelect(name))
        .addTo(group);
    });

    return () => { group.remove(); };
  }, [geo, hotspots, lang, onSelect, t]);


  // Browser full screen (Esc leaves it); Leaflet re-measures through the ResizeObserver.
  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === shell.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);


  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else shell.current?.requestFullscreen?.().catch(() => {});
  };


  const canFull = typeof document !== 'undefined' && document.fullscreenEnabled;

  if (loadError) {
    return <div className="flex h-[420px] items-center justify-center rounded-2xl bg-cream text-sm text-muted">{loadError.message}</div>;
  }



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div ref={shell} className={cx('relative', full ? 'bg-cream p-3' : 'isolate z-0')}>
      <div
        ref={box}
        className={cx('impact-leaflet w-full overflow-hidden rounded-2xl bg-[#eef0ea]', full ? 'h-full' : 'h-[460px] md:h-[560px]', !geo && 'animate-pulse')}
        aria-label={t('impact:map.aria')}
        role="region"
      />

      {/* Layer switch + controls */}
      <div className="pointer-events-none absolute left-3 top-3 z-[500] flex flex-col gap-2">
        {/* Tabs: the chosen one is kept in `mode`. */}
        <SegmentedControl
          className="pointer-events-auto w-fit shadow-md"
          value={mode}
          onChange={onModeChange}
          ariaLabel={t('impact:map.layers')}
          options={['areas', 'heat', 'both'].map((m) => ({ value: m, label: t(`impact:map.mode.${m}`) }))}
        />

        {/* Button "All of Bangladesh": runs onSelect(). Only if `selected`. */}
        {selected && (
          <button type="button" onClick={() => onSelect(null)}
            className="pointer-events-auto inline-flex w-fit items-center gap-1 rounded-full bg-white/95 px-3 py-1.5 text-xs font-medium text-forest shadow-md ring-1 ring-line hover:bg-cream">
            <Icon name="chevronLeft" className="h-3.5 w-3.5" /> {t('impact:map.backToBd')}
          </button>
        )}
      </div>

      {/* Button "Close" / "Full screen": runs toggleFull(). Only if `canFull`. */}
      {canFull && (
        <button type="button" onClick={toggleFull} title={full ? t('impact:map.exitFull') : t('impact:map.full')}
          className={cx('absolute right-3 z-[500] inline-flex h-[34px] w-[34px] items-center justify-center rounded-xl bg-white text-forest shadow-md ring-1 ring-line hover:bg-cream', full ? 'top-[100px]' : 'top-[88px]')}
          aria-pressed={full} aria-label={full ? t('impact:map.exitFull') : t('impact:map.full')}>
          <Icon name={full ? 'x' : 'grid'} className="h-4 w-4" />
        </button>
      )}

      {/* Legend */}
      <div className="pointer-events-none absolute bottom-8 left-3 z-[500] rounded-xl bg-white/95 px-3 py-2 text-[11px] text-muted shadow-md ring-1 ring-line">
        <div className="flex items-center gap-1.5">
          <span>{t('impact:legend.low')}</span>
          {scale.map((c) => <span key={c} className="h-2.5 w-5 rounded-sm" style={{ background: c }} />)}
          <span>{t('impact:legend.high')}</span>
        </div>
        {hotspots.length > 0 && (
          <p className="mt-1 flex items-center gap-1.5"><span className="impact-hotspot-key" aria-hidden /> {t('impact:map.hotspotKey')}</p>
        )}
      </div>
    </div>
  );
}
