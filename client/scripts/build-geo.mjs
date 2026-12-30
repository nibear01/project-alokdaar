/**
 * OWNER: Naved Abrar Nibir (22201025) — Regional Impact Map (FR-IM-08)
 * PURPOSE: Build the small GeoJSON files the Leaflet map loads on demand:
 *   client/public/geo/bd-districts.json  (64 districts, ADM2)
 *   client/public/geo/bd-upazila-centers.json (upazila centre points, for the heatmap)
 *   client/public/geo/upazilas/<district>.json (upazila outlines, ADM3, one file per district)
 *
 * SOURCE (attribution required): geoBoundaries gbOpen, Bangladesh ADM2 + ADM3,
 *   simplified geometry — https://www.geoboundaries.org/ (Runfola et al. 2020),
 *   original data BBS / OCHA ROAP, licence CC BY 3.0 IGO.
 *   Download the "_simplified.geojson" files from
 *   https://www.geoboundaries.org/api/current/gbOpen/BGD/ADM2/ and …/ADM3/
 *
 *   client/public/geo/bd-country.json  (national outline, ADM0, drawn as the country border)
 * RUN: node client/scripts/build-geo.mjs <ADM2.geojson> <ADM3.geojson> <ADM0.geojson>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';






// ============================================================================
// READ THE FILE NAMES FROM THE COMMAND LINE
// ============================================================================
const [adm2Path, adm3Path, adm0Path] = process.argv.slice(2);
if (!adm2Path || !adm3Path || !adm0Path) {
  console.error('usage: node build-geo.mjs <ADM2.geojson> <ADM3.geojson> <ADM0.geojson>');
  process.exit(1);
}
const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/geo');






// ============================================================================
// FIX DISTRICT NAMES
// ============================================================================
// geoBoundaries spelling → the app's spelling (common/lib/districts.js)
const RENAME = {
  Barisal: 'Barishal', Bogra: 'Bogura', Brahamanbaria: 'Brahmanbaria', Chittagong: 'Chattogram',
  Comilla: 'Cumilla', Jessore: 'Jashore', Jhalokati: 'Jhalokathi', Maulvibazar: 'Moulvibazar',
  Nawabganj: 'Chapainawabganj', Netrakona: 'Netrokona',
};

/* ── geometry helpers ─────────────────────────────────────────────── */






// ============================================================================
// MAKE THE SHAPES SIMPLER (SMALLER FILES)
// ============================================================================
function sqSegDist(p, a, b) {
  let [x, y] = a;
  let dx = b[0] - x;
  let dy = b[1] - y;

  if (dx || dy) {
    const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) [x, y] = b;
    else if (t > 0) { x += dx * t; y += dy * t; }
  }

  dx = p[0] - x;
  dy = p[1] - y;
  return dx * dx + dy * dy;
}




/** Douglas–Peucker on one ring (keeps first/last). */
function simplify(ring, tol) {
  const sq = tol * tol;
  const keep = new Uint8Array(ring.length);
  keep[0] = 1;
  keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];

  while (stack.length) {
    const [s, e] = stack.pop();
    let max = 0;
    let idx = 0;

    for (let i = s + 1; i < e; i += 1) {
      const d = sqSegDist(ring[i], ring[s], ring[e]);
      if (d > max) { max = d; idx = i; }
    }

    if (max > sq) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }

  return ring.filter((_, i) => keep[i]);
}




const round = (v) => Math.round(v * 1e4) / 1e4; // ~11 m




function ringArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  }
  return Math.abs(a / 2);
}




/** Simplify a Polygon/MultiPolygon; drop slivers and tiny islands. */
function simplifyGeometry(geom, tol, minArea) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  const out = [];

  for (const poly of polys) {
    const rings = [];

    poly.forEach((ring, i) => {
      const s = simplify(ring, tol).map(([x, y]) => [round(x), round(y)]);
      if (s.length >= 4 && ringArea(s) >= (i === 0 ? minArea : minArea * 4)) rings.push(s);
    });

    if (rings.length) out.push(rings);
  }

  if (!out.length) return null;
  return out.length === 1 ? { type: 'Polygon', coordinates: out[0] } : { type: 'MultiPolygon', coordinates: out };
}






// ============================================================================
// IS A POINT INSIDE A SHAPE?
// ============================================================================
function pointInRing([x, y], ring) {
  let inside = false;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }

  return inside;
}




function pointInGeometry(pt, geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  return polys.some((poly) => pointInRing(pt, poly[0]) && !poly.slice(1).some((h) => pointInRing(pt, h)));
}






// ============================================================================
// MIDDLE POINT FOR THE LABELS
// ============================================================================
/** Area-weighted centroid of the largest polygon (good enough for labels and heat points). */
function centroid(geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  const outer = polys.map((p) => p[0]).sort((a, b) => ringArea(b) - ringArea(a))[0];
  let x = 0;
  let y = 0;
  let a = 0;

  for (let i = 0, j = outer.length - 1; i < outer.length; j = i, i += 1) {
    const f = outer[j][0] * outer[i][1] - outer[i][0] * outer[j][1];
    x += (outer[j][0] + outer[i][0]) * f;
    y += (outer[j][1] + outer[i][1]) * f;
    a += f * 3;
  }

  return [round(x / a), round(y / a)];
}

/* ── build ─────────────────────────────────────────────────────────── */






// ============================================================================
// READ, CHANGE AND WRITE THE MAP FILES
// ============================================================================
const adm2 = JSON.parse(fs.readFileSync(adm2Path, 'utf8'));
const adm3 = JSON.parse(fs.readFileSync(adm3Path, 'utf8'));

const districts = adm2.features.map((f) => {
  const name = RENAME[f.properties.shapeName] || f.properties.shapeName;
  const geometry = simplifyGeometry(f.geometry, 0.004, 0.00002);
  return { type: 'Feature', properties: { name, center: centroid(geometry) }, geometry, raw: f.geometry };
});

const upazilas = [];




for (const f of adm3.features) {
  const geometry = simplifyGeometry(f.geometry, 0.0025, 0.00001);
  if (!geometry) continue;
  const center = centroid(geometry);
  const parent = districts.find((d) => pointInGeometry(center, d.raw))
    || districts.find((d) => pointInGeometry(centroid(f.geometry), d.raw));
  if (!parent) { console.warn('no district for upazila', f.properties.shapeName); continue; }

  upazilas.push({
    type: 'Feature',
    properties: { name: f.properties.shapeName, district: parent.properties.name, center },
    geometry,
  });
}




const attribution = 'geoBoundaries (Runfola et al. 2020) · BBS / OCHA ROAP · CC BY 3.0 IGO';
fs.mkdirSync(outDir, { recursive: true });




const write = (file, features) => {
  const json = JSON.stringify({ type: 'FeatureCollection', attribution, features: features.map(({ raw, ...f }) => f) });
  fs.writeFileSync(path.join(outDir, file), json);
  console.log(`${file}: ${features.length} features, ${(json.length / 1024).toFixed(0)} KB`);
};




write('bd-districts.json', districts);

const adm0 = JSON.parse(fs.readFileSync(adm0Path, 'utf8'));
write('bd-country.json', adm0.features.map((c) => ({ type: 'Feature', properties: {}, geometry: simplifyGeometry(c.geometry, 0.003, 0.00002) })));

// Heatmap points: every upazila's centre (small, loaded with the map).
const centers = upazilas.map((u) => [u.properties.district, u.properties.name, ...u.properties.center]);
fs.writeFileSync(path.join(outDir, 'bd-upazila-centers.json'), JSON.stringify({ attribution, centers }));
console.log(`bd-upazila-centers.json: ${centers.length} points`);




// Upazila outlines: one file per district, loaded when the user drills into it.
const slug = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-');




fs.rmSync(path.join(outDir, 'upazilas'), { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'upazilas'), { recursive: true });
let biggest = 0;
for (const d of districts) {
  const json = JSON.stringify({ type: 'FeatureCollection', attribution, features: upazilas.filter((u) => u.properties.district === d.properties.name) });
  biggest = Math.max(biggest, json.length);
  fs.writeFileSync(path.join(outDir, 'upazilas', `${slug(d.properties.name)}.json`), json);
}
console.log(`upazilas/<district>.json: ${districts.length} files, largest ${(biggest / 1024).toFixed(0)} KB`);
const perDistrict = new Map();
upazilas.forEach((u) => perDistrict.set(u.properties.district, (perDistrict.get(u.properties.district) || 0) + 1));
console.log('districts with no upazila:', districts.filter((d) => !perDistrict.has(d.properties.name)).map((d) => d.properties.name).join(', ') || 'none');
