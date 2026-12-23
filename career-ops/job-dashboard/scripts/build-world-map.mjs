// Makes public/world-map.json from world-atlas' countries-50m.json (Natural Earth shapes, public
// domain; https://github.com/topojson/world-atlas). Only needed to redraw the map:
//   node job-dashboard/scripts/build-world-map.mjs path/to/countries-50m.json
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const topo = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const { scale, translate } = topo.transform;
const arcs = topo.arcs.map((arc) => { let x = 0, y = 0; return arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]); });

// Equal Earth (Šavrič, Patterson, Jenny 2018), fitted to a 1000-wide drawing
const equalEarth = ([lon, lat]) => {
  const t = Math.asin(Math.sqrt(3) / 2 * Math.sin(lat * Math.PI / 180)), t2 = t * t, t6 = t2 ** 3;
  return [2 * Math.sqrt(3) * lon * Math.PI / 180 * Math.cos(t) / (3 * (9 * 0.003796 * t6 * t2 + 7 * 0.000893 * t6 + 3 * -0.081106 * t2 + 1.340264)),
    -t * (0.003796 * t6 * t2 + 0.000893 * t6 - 0.081106 * t2 + 1.340264)];
};
const K = 500 / equalEarth([180, 0])[0], TOP = equalEarth([0, 84])[1] * K;
const round = (n) => Math.round(n * 10) / 10;
const xy = (p) => { const [x, y] = equalEarth(p); return [round(x * K + 500), round(y * K - TOP)]; };

// Country code from the English name; Natural Earth shortens some names
const names = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
const AZ = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/&/g, 'and').replace(/\bSt\.? /g, 'Saint ').toLowerCase();
const codes = new Map(AZ.flatMap((a) => AZ.map((b) => a + b)).filter((c) => names.of(c) && Intl.getCanonicalLocales(`und-${c}`)[0] === `und-${c}`).map((c) => [plain(names.of(c)), c]));
const SHORT = { 'United States of America': 'US', 'Dem. Rep. Congo': 'CD', Congo: 'CG', 'Central African Rep.': 'CF', 'Dominican Rep.': 'DO', 'Eq. Guinea': 'GQ', 'S. Sudan': 'SS', "Côte d'Ivoire": 'CI',
  'Bosnia and Herz.': 'BA', Macedonia: 'MK', 'North Macedonia': 'MK', Turkey: 'TR', Myanmar: 'MM', 'Hong Kong': 'HK', Macao: 'MO', Palestine: 'PS', 'W. Sahara': 'EH', eSwatini: 'SZ', 'Solomon Is.': 'SB', 'Falkland Is.': 'FK',
  'Faeroe Is.': 'FO', 'Cabo Verde': 'CV', 'Antigua and Barb.': 'AG', 'St. Vin. and Gren.': 'VC', 'St. Kitts and Nevis': 'KN', 'Marshall Is.': 'MH', 'São Tomé and Principe': 'ST', Vatican: 'VA' };

// The shapes run on across the 180° line (Russia, Fiji): cut there, so no edge crosses the whole map
const clip = (pts, inside, lon) => pts.flatMap((p, i) => {
  const q = pts[(i + 1) % pts.length], cut = inside(p) === inside(q) ? [] : [[lon, p[1] + (q[1] - p[1]) * (lon - p[0]) / (q[0] - p[0])]];
  return inside(p) ? [p, ...cut] : cut;
});
function cutAt180(ring) {
  let turn = 0;
  const pts = ring.map((p, i) => { if (i) { const step = p[0] - ring[i - 1][0]; if (step > 180) turn -= 360; else if (step < -180) turn += 360; } return [p[0] + turn, p[1]]; });
  if (pts.every(([x]) => Math.abs(x) <= 180)) return [ring];
  return [-360, 0, 360].map((by) => clip(clip(pts.map(([x, y]) => [x + by, y]), ([x]) => x <= 180, 180), ([x]) => x >= -180, -180)).filter((r) => r.length > 2);
}

const unmatched = [];
const countries = topo.objects.countries.geometries.filter((g) => g.properties.name !== 'Antarctica').map((g) => {
  const name = g.properties.name, code = SHORT[name] || codes.get(plain(name)) || null;
  if (!code) unmatched.push(name);
  const polys = g.type === 'Polygon' ? [g.arcs] : g.arcs || [];
  let d = '', big = null;
  for (const poly of polys) poly.forEach((ring, i) => cutAt180(ring.flatMap((a, j) => { const pts = a < 0 ? [...arcs[~a]].reverse() : arcs[a]; return j ? pts.slice(1) : pts; }).slice(0, -1)).forEach((part) => {
    const pts = part.map(xy).filter((p, j, all) => !j || p[0] !== all[j - 1][0] || p[1] !== all[j - 1][1]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const size = Math.max(box[2] - box[0], box[3] - box[1]);
    if (!i && (!big || size > big.size)) big = { size, x: round((box[0] + box[2]) / 2), y: round((box[1] + box[3]) / 2) };
    if (pts.length < 3) return;
    let [px, py] = pts[0];
    d += `M${px} ${py}l` + pts.slice(1).map(([x, y]) => { const s = `${round(x - px)} ${round(y - py)}`; px = x; py = y; return s; }).join(' ') + 'z';
  }));
  const tiny = big && big.size < 6;
  return tiny ? [code, d, 1, big.x, big.y] : [code, d];
});

const bottom = xy([0, -56])[1], [left] = xy([-25, 65]), [right] = xy([45, 40]), [, north] = xy([0, 71.5]), [, south] = xy([0, 34]);
const out = { world: `0 0 1000 ${bottom}`, europe: [left, north, round(right - left), round(south - north)].join(' '), countries };
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'world-map.json'), JSON.stringify(out));
console.log(`${countries.length} shapes; drawn but not clickable: ${unmatched.join(', ') || 'none'}`);
console.log(out.world, '|', out.europe, '| dots:', countries.filter((c) => c[2]).map((c) => c[0]).join(' '));
