// Where each job is, for the world map filter: the countries its evaluation's location line
// names, and whether it is remote across a wider area (Europe, EMEA, anywhere).
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, read } from './context.mjs';

// Every country's English name, from the runtime's own list. Codes that were retired or are not a
// country (DD, UK, EU, UN) are left out; the names people write differently are in ALSO.
const NAMES = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const COUNTRIES = LETTERS.flatMap((a) => LETTERS.map((b) => a + b))
  .filter((c) => !['EU', 'EZ', 'UN', 'QO', 'XA', 'XB', 'ZZ'].includes(c) && Intl.getCanonicalLocales(`und-${c}`)[0] === `und-${c}` && NAMES.of(c));
// Other names, and the cities job ads give without a country
const ALSO = {
  AE: ['UAE', 'Dubai', 'Abu Dhabi'], AM: ['Yerevan'], AT: ['Österreich', 'Vienna', 'Wien', 'Graz', 'Linz', 'Salzburg'], AU: ['Sydney', 'Melbourne'], BA: ['Bosnia', 'Sarajevo'],
  BE: ['Belgique', 'België', 'Brussels', 'Antwerp', 'Ghent'], BG: ['Sofia'], BR: ['São Paulo', 'Sao Paulo'], CA: ['Toronto', 'Montreal', 'Montréal', 'Vancouver', 'Ottawa'],
  CH: ['Schweiz', 'Suisse', 'Zurich', 'Zürich', 'Geneva', 'Basel', 'Lausanne'], CY: ['Limassol', 'Nicosia'], CZ: ['Czech Republic', 'Prague', 'Praha', 'Brno'],
  DE: ['Deutschland', 'Berlin', 'Munich', 'München', 'Hamburg', 'Frankfurt', 'Stuttgart', 'Cologne', 'Köln', 'Düsseldorf', 'Leipzig', 'Dresden'],
  DK: ['Danmark', 'Copenhagen', 'København', 'Aarhus'], EE: ['Tallinn'], EG: ['Cairo'], ES: ['España', 'Madrid', 'Barcelona', 'Valencia', 'Málaga', 'Malaga', 'Seville'], FI: ['Helsinki'],
  FR: ['Paris', 'Lyon', 'Bordeaux', 'Toulouse', 'Nantes', 'Lille'], GB: ['UK', 'U.K.', 'England', 'Scotland', 'Wales', 'London', 'Manchester', 'Edinburgh', 'Bristol', 'Nottingham'],
  GE: ['Tbilisi'], GR: ['Athens'], HR: ['Zagreb'], HU: ['Budapest'], IE: ['Dublin'], IL: ['Tel Aviv'], IN: ['Bangalore', 'Bengaluru', 'Mumbai'],
  IT: ['Italia', 'Milan', 'Milano', 'Rome', 'Roma', 'Turin'], JP: ['Tokyo'], LT: ['Vilnius'], LU: ['Luxemburg'], LV: ['Riga'], ME: ['Podgorica'],
  NL: ['Nederland', 'Holland', 'Amsterdam', 'Hoofddorp', 'Rotterdam', 'Utrecht', 'Eindhoven', 'The Hague'], NO: ['Norge', 'Oslo'], PL: ['Polska', 'Warsaw', 'Warszawa', 'Krakow', 'Kraków', 'Wrocław', 'Wroclaw', 'Gdansk'],
  PT: ['Lisbon', 'Lisboa', 'Porto'], RO: ['Bucharest', 'Bucarest', 'Iasi', 'Iași', 'Cluj'], RS: ['Belgrade'], SE: ['Sverige', 'Stockholm', 'Malmö', 'Malmo', 'Gothenburg', 'Göteborg', 'Södertälje'],
  SK: ['Bratislava'], SI: ['Ljubljana'], TN: ['Tunis'], TR: ['Turkey', 'Istanbul'], UA: ['Kyiv', 'Kiev', 'Lviv'],
  US: ['USA', 'US', 'U.S.', 'U.S.A.', 'New York', 'NYC', 'NY', 'San Francisco', 'SF', 'Seattle', 'California', 'Boston', 'Austin', 'Chicago', 'Los Angeles'],
};
/** The ways a job ad names a country: its name, short names and cities. Null for anything but a country code. */
export const countryWords = (code) => (COUNTRIES.includes(code) ? [NAMES.of(code), ...(ALSO[code] || [])] : null);
const word = (names) => new RegExp(`(?<![\\p{L}])(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}])`, 'u');
const FIND = COUNTRIES.map((c) => [c, word(countryWords(c))]);

const REMOTE = /remote|anywhere|distributed|TELECOMMUTE/i;
const ANYWHERE = /\bglobal(?:ly)?\b|\bworldwide\b|\banywhere\b(?! in\b)|no matter the location/i;
const REGION = /\b(?:Europe(?:an)?|EU|EMEA|LATAM|APAC|(?:North |South |Latin )?Americas?)\b/;

/** A location text → { countries: ['DE', …], remote: true when it is open across a wider area }. */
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
  const countries = FIND.filter(([, re]) => re.test(where)).map(([c]) => c);
  return { countries, remote: anywhere || (REMOTE.test(said) && (REGION.test(said) || !countries.length)) };
}

export const locationLine = (text) =>
  text.match(/^\| *\**(?:Location|Remote ?\/ ?work mode|Remote)\** *\| *(.+?) *\|\s*$/mi)?.[1] || text.match(/^\**Location:\** *(.+)$/m)?.[1] || '';

const seen = new Map(); // report path → { at, place }: the page asks every 5 seconds
export function reportCountries(report) {
  if (!report) return { countries: [], remote: false };
  const at = statSync(join(ROOT, report)).mtimeMs;
  if (seen.get(report)?.at !== at) seen.set(report, { at, place: jobPlace(locationLine(read(join(ROOT, report)) || '')) });
  return seen.get(report).place;
}
