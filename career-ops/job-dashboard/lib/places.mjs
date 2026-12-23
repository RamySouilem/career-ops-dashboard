// Where each job is, for the world map filter: the countries its evaluation's location line
// names, the regions inside them when it says (regions.mjs), and whether it is remote across a wider area (Europe, EMEA, anywhere).
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, read } from './context.mjs';
import { REGIONS } from './regions.mjs';

// Every country's English name, from the runtime's own list. Codes that were retired or are not a
// country (DD, UK, EU, UN) are left out; the names people write differently are in ALSO.
const NAMES = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const COUNTRIES = LETTERS.flatMap((a) => LETTERS.map((b) => a + b))
  .filter((c) => !['EU', 'EZ', 'UN', 'QO', 'XA', 'XB', 'ZZ'].includes(c) && Intl.getCanonicalLocales(`und-${c}`)[0] === `und-${c}` && NAMES.of(c));
// Other names, and the cities job ads give without a country. Cities of countries with regions are in regions.mjs.
const ALSO = {
  AE: ['UAE', 'Dubai', 'Abu Dhabi'], AM: ['Yerevan'], AT: ['Österreich'], AU: ['Sydney', 'Melbourne'], BA: ['Bosnia', 'Sarajevo'], BE: ['Belgique', 'België'],
  BG: ['Sofia'], BR: ['São Paulo', 'Sao Paulo'], CH: ['Schweiz', 'Suisse'], CY: ['Limassol', 'Nicosia'], CZ: ['Czech Republic', 'Prague', 'Praha', 'Brno'],
  DE: ['Deutschland'], DK: ['Danmark'], EE: ['Tallinn'], EG: ['Cairo'], ES: ['España'], FI: ['Helsinki'], GB: ['UK', 'U.K.', 'England'], GE: ['Tbilisi'], GR: ['Athens'],
  HR: ['Zagreb'], HU: ['Budapest'], IL: ['Tel Aviv'], IN: ['Bangalore', 'Bengaluru', 'Mumbai'], IT: ['Italia'], JP: ['Tokyo'], LT: ['Vilnius'], LU: ['Luxemburg'],
  LV: ['Riga'], ME: ['Podgorica'], NL: ['Nederland', 'Holland'], NO: ['Norge', 'Oslo'], PL: ['Polska'], RO: ['Bucharest', 'Bucarest', 'Iasi', 'Iași', 'Cluj'],
  RS: ['Belgrade'], SE: ['Sverige'], SK: ['Bratislava'], SI: ['Ljubljana'], TN: ['Tunis'], TR: ['Turkey', 'Istanbul'], UA: ['Kyiv', 'Kiev', 'Lviv'],
  US: ['USA', 'US', 'U.S.', 'U.S.A.'],
};
const IN = (country) => [...REGIONS].filter(([code]) => code.startsWith(`${country}-`)).flatMap(([, r]) => r.words);
/** The ways a job ad names a country or region: its name, other names and cities. Null for anything but a code from the map. */
export function placeWords(code) {
  if (REGIONS.has(code)) return [...REGIONS.get(code).words, ...REGIONS.get(code).soft];
  return COUNTRIES.includes(code) ? [NAMES.of(code), ...(ALSO[code] || []), ...IN(code)] : null;
}
export const placeName = (code) => REGIONS.get(code)?.name || NAMES.of(code);
// "New Jersey" is not Jersey, nor "New Mexico" Mexico
const word = (names, flags = 'u') => new RegExp(`(?<!\\p{L}|New )(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?!\\p{L})`, flags);
const FIND = COUNTRIES.map((c) => [c, word([NAMES.of(c), ...(ALSO[c] || [])])]);
// Every region word at once, longest first, so "West Virginia" is not also Virginia. Some ads write in capitals.
const SPOTS = new Map([['Porto Alegre', []]]); // word → [{ region, sure }]
for (const [region, { words, soft }] of REGIONS) {
  for (const w of [...words, ...soft]) for (const said of new Set([w, w.length > 3 ? w.toUpperCase() : w])) SPOTS.set(said, [...(SPOTS.get(said) || []), { region, sure: words.includes(w) }]);
}
const SPOT = word([...SPOTS.keys()].sort((a, b) => b.length - a.length), 'gu');

const REMOTE = /remote|anywhere|distributed|TELECOMMUTE/i;
const ANYWHERE = /\bglobal(?:ly)?\b|\bworldwide\b|\banywhere\b(?! in\b)|no matter the location/i;
const REGION = /\b(?:Europe(?:an)?|EU|EMEA|LATAM|APAC|(?:North |South |Latin )?Americas?)\b/;

/** A location text → { countries: ['DE', …], regions: ['DE-BE', …], remote: true when it is open across a wider area }. */
export function jobPlace(text) {
  // Only the first sentence: later ones say what is missing, or compare with other places
  const said = String(text || '').split(/\.\s+(?=[A-Z])/)[0]
    // "not worldwide-remote", "Norway is not among them", "30 days a year work-from-anywhere"
    .replace(/\bnot\b[^.,;()]*\b(?:worldwide|global(?:ly)?)\b[\w-]*/gi, '')
    .replace(/\p{Lu}\p{L}+ is not among them/gu, '')
    .replace(/\d+ days[^,;()]*(?:anywhere|abroad)/gi, '');
  const anywhere = REMOTE.test(said) && ANYWHERE.test(said);
  // A job open to the whole world lists its offices as an extra, not as where the job is
  const where = anywhere ? said.replace(/\boptional\b.*$/i, '') : said;
  const spots = (where.match(SPOT) || []).flatMap((w) => SPOTS.get(w));
  const found = new Set([...FIND.filter(([, re]) => re.test(where)).map(([c]) => c), ...spots.filter((s) => s.sure).map((s) => s.region.slice(0, 2))]);
  if (found.has('US') && !/Tbilisi/.test(where)) found.delete('GE'); // the state of Georgia
  const countries = [...found].sort();
  const regions = [...new Set(spots.map((s) => s.region))].filter((r) => found.has(r.slice(0, 2))).sort();
  return { countries, regions, remote: anywhere || (REMOTE.test(said) && (REGION.test(said) || !countries.length)) };
}

export const locationLine = (text) =>
  text.match(/^\| *\**(?:Location|Remote ?\/ ?work mode|Remote)\** *\| *(.+?) *\|\s*$/mi)?.[1] || text.match(/^\**Location:\** *(.+)$/m)?.[1] || '';

const seen = new Map(); // report path → { at, place }: the page asks every 5 seconds
export function reportCountries(report) {
  if (!report) return { countries: [], regions: [], remote: false };
  const at = statSync(join(ROOT, report)).mtimeMs;
  if (seen.get(report)?.at !== at) seen.set(report, { at, place: jobPlace(locationLine(read(join(ROOT, report)) || '')) });
  return seen.get(report).place;
}
