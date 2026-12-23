// Makes public/regions/<country>.json, the shapes of the regions in lib/regions.mjs, from Natural
// Earth's provinces (public domain; https://github.com/nvkelso/natural-earth-vector, in geojson/).
// Only needed to redraw the regions:
//   node job-dashboard/scripts/build-region-map.mjs path/to/ne_10m_admin_1_states_provinces.geojson
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REGIONS } from '../lib/regions.mjs';
import { project } from './equal-earth.mjs';

// Map units: the detail kept, and the size of island left out. The two big countries need less.
const detail = (country) => (['US', 'CA'].includes(country) ? { fine: 0.06, speck: 0.6 } : { fine: 0.02, speck: 0.12 });

// Natural Earth has provinces and counties; these say which of our regions one is part of
const GB = { 'North East': 'NE', 'North West': 'NW', 'Yorkshire and the Humber': 'YH', 'East Midlands': 'EM', 'West Midlands': 'WM', East: 'EE', 'Greater London': 'LN', 'South East': 'SE', 'South West': 'SW' };
const ES = { 'ES.MU': 'MC', 'ES.NA': 'NC', 'ES.PM': 'IB', 'ES.LO': 'RI', 'ES.CE': null };
const IE = { C: ['Galway', 'Leitrim', 'Mayo', 'Roscommon', 'Sligo'], M: ['Clare', 'Cork', 'Kerry', 'Limerick', 'Tipperary', 'Waterford'], U: ['Cavan', 'Donegal', 'Monaghan'] };
function regionOf({ iso_a2: country, iso_3166_2: iso, region, region_cod: code, geonunit, name }) {
  const at = {
    FR: () => code?.trim().slice(3),
    IT: () => code?.slice(3),
    ES: () => (code in ES ? ES[code] : code?.slice(3)),
    GB: () => ({ Scotland: 'SCT', Wales: 'WLS', 'Northern Ireland': 'NIR' })[geonunit] || GB[region],
    BE: () => ({ Flemish: 'VLG', Walloon: 'WAL', 'Capital Region': 'BRU' })[region],
    IE: () => Object.keys(IE).find((p) => IE[p].some((c) => name?.includes(c))) || 'L',
  }[country];
  const id = at ? `${country}-${at()}` : iso;
  return REGIONS.has(id) ? id : null;
}

const key = (p) => p.join(' '), point = (k) => k.split(' ').map(Number);
/** Joins provinces: an edge two of them share runs both ways, so both go and the outline is left. */
function outline(rings) {
  const edges = new Map(); // from → [to, …]
  for (const ring of rings) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], back = edges.get(b), at = back ? back.indexOf(a) : -1;
    if (a === b) continue;
    if (at >= 0) back.splice(at, 1); else edges.set(a, [...(edges.get(a) || []), b]);
  }
  const out = [];
  for (const [start] of edges) while (edges.get(start).length) {
    const ring = [];
    for (let k = start; edges.get(k)?.length; k = edges.get(k).pop()) ring.push(k);
    if (ring.length > 2) out.push(ring);
  }
  return out;
}
/** Douglas-Peucker: drops the points that move a line by less than `fine`. */
function simplify(line, fine) {
  const [ax, ay] = line[0], [bx, by] = line.at(-1), len = Math.hypot(bx - ax, by - ay);
  let far = 0, at = 0;
  line.forEach(([x, y], i) => { const d = len ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len : Math.hypot(x - ax, y - ay); if (d > far) { far = d; at = i; } });
  return far < fine ? [line[0], line.at(-1)] : [...simplify(line.slice(0, at + 1), fine).slice(0, -1), ...simplify(line.slice(at), fine)];
}
const round = (n) => Math.round(n * 100) / 100;

const parts = new Map(); // region → its provinces' rings
for (const { properties, geometry } of JSON.parse(readFileSync(process.argv[2], 'utf8')).features) {
  const id = geometry && regionOf(properties);
  if (!id) continue;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  // Alaska's islands past the 180° line would cross the whole map
  parts.set(id, [...(parts.get(id) || []), ...polygons.filter(([ring]) => id !== 'US-AK' || ring[0][0] < 0).flat().map((ring) => ring.slice(0, -1).map(key))]);
}
const missing = [...REGIONS.keys()].filter((id) => !parts.has(id));
if (missing.length) throw new Error(`No shape for ${missing.join(', ')}`);

const folder = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'regions');
mkdirSync(folder, { recursive: true });
for (const country of new Set([...REGIONS.keys()].map((id) => id.slice(0, 2)))) {
  const shapes = [...REGIONS].filter(([id]) => id.startsWith(`${country}-`)).map(([id, { name }]) => [id, name, outline(parts.get(id))]);
  const { fine, speck } = detail(country);
  // Where three lines meet stays put, and a line two regions share is simplified the same way for both
  const near = new Map();
  for (const [, , rings] of shapes) for (const ring of rings) ring.forEach((k, i) => { const n = near.get(k) || new Set(); n.add(ring[(i + 1) % ring.length]).add(ring.at(i - 1)); near.set(k, n); });
  const out = {};
  for (const [id, name, rings] of shapes) {
    const drawn = rings.map((ring) => {
      let ends = ring.flatMap((k, i) => (near.get(k).size > 2 ? [i] : []));
      if (ends.length < 2) { const first = ring.indexOf([...ring].sort()[0]); ends = [first, (first + (ring.length >> 1)) % ring.length].sort((a, b) => a - b); }
      const points = ends.flatMap((from, n) => {
        const to = ends[(n + 1) % ends.length], line = to > from ? ring.slice(from, to + 1) : [...ring.slice(from), ...ring.slice(0, to + 1)];
        const flip = line[0] > line.at(-1);
        const thin = simplify((flip ? line.reverse() : line).map(point).map(project), fine);
        return (flip ? thin.reverse() : thin).slice(0, -1);
      }).map((p) => p.map(round)).filter((p, i, all) => !i || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]);
      const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
      return { points, size: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) };
    }).filter(({ points }) => points.length > 2).sort((a, b) => b.size - a.size).filter(({ size }, i) => !i || size > speck);
    out[id] = [name, drawn.map(({ points: [first, ...rest] }) => {
      let [x, y] = first;
      return `M${x} ${y}l${rest.map((p) => { const by = `${round(p[0] - x)} ${round(p[1] - y)}`; [x, y] = p; return by; }).join(' ')}z`;
    }).join('')];
  }
  const json = JSON.stringify(out);
  writeFileSync(join(folder, `${country}.json`), json);
  console.log(country, shapes.length, 'regions', Math.round(json.length / 1024), 'KB');
}
