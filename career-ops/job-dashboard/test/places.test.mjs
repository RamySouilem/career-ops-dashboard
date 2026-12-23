// Tests for the map filter: which countries a job's location line names, and when it is
// remote across a wider area. Run: npm run jobs:test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jobPlace, locationLine, placeWords } from '../lib/places.mjs';

const at = (countries, remote = false) => ({ countries, remote });
const place = (text) => { const { countries, remote } = jobPlace(text); return { countries, remote }; };

test('finds the countries behind cities, short names and lists', () => {
  assert.deepEqual(place('Berlin, London or Iasi, hybrid (3 office days)'), at(['DE', 'GB', 'RO']));
  assert.deepEqual(place('Hybrid, Zürich office'), at(['CH']));
  assert.deepEqual(place('Remote-friendly within the U.S., but hybrid'), at(['US']));
  assert.deepEqual(place('Anywhere in France, Belgium or Spain (remote or office)'), at(['BE', 'ES', 'FR']));
  assert.deepEqual(place('based within commuting distance of our hubs'), at([]));
  assert.deepEqual(place(''), at([]));
});

test('tells remote across an area from remote in one country', () => {
  assert.deepEqual(place('Remote'), at([], true));
  assert.deepEqual(place('Remote (Europe or a European time zone); office in Hamburg'), at(['DE'], true));
  assert.deepEqual(place('Fully remote, global; optional offices in London, New York, Warsaw'), at([], true));
  assert.deepEqual(place('Remote in Germany, or Bremen office'), at(['DE']));
  assert.deepEqual(place('Remote, USA-only, not worldwide-remote'), at(['US']));
  assert.deepEqual(place('Hybrid in Berlin; 30 days/year work-from-anywhere, partly remote'), at(['DE']));
});

test('ignores places a job is said not to be in', () => {
  assert.deepEqual(place('Remote, primary Berlin office (Norway is not among them)'), at(['DE']));
  assert.deepEqual(place('Remote, pinned to Toronto. No target country (Germany, Spain) listed'), at(['CA']));
});

test('reads the location line of an evaluation', () => {
  assert.equal(locationLine('# X\n\n| Remote / work mode | Hybrid, Paris |\n'), 'Hybrid, Paris');
  assert.equal(locationLine('**Location:** Oslo\n'), 'Oslo');
  assert.equal(locationLine('nothing'), '');
});

test('narrows a search to the picked countries and leaves the settings alone', async () => {
  const { portalsFor } = await import('../lib/engine.mjs');
  const { buildLocationFilter } = await import('../../scan.mjs');
  const mine = { location_filter: { always_allow: ['Remote', 'Berlin'], block: ['India'] }, title_filter: { positive: ['React'] },
    job_boards: [{ name: 'W', wttj: { filters: 'offices.country_code:DE OR offices.country_code:NL' } }, { name: 'X' }] };
  const before = structuredClone(mine), out = portalsFor(mine, ['NO', 'GB']);
  assert.deepEqual(mine, before);
  assert.deepEqual(out.title_filter, mine.title_filter);
  assert.equal(out.job_boards[0].wttj.filters, 'offices.country_code:NO OR offices.country_code:GB');
  assert.equal(out.index, 'off');
  const passes = buildLocationFilter(out.location_filter);
  for (const place of ['Oslo', 'Remote, Norway', 'London, UK', 'Berlin / Oslo']) assert.equal(passes(place, '', 'React Developer'), true, place);
  for (const place of ['Berlin', 'Remote', 'Remote - US', '']) assert.equal(passes(place, '', 'React Developer - Remote'), false, place);
});

test('finds the regions a job names, and never guesses one', () => {
  const regions = (text) => jobPlace(text).regions;
  assert.deepEqual(regions('Hybrid, Munich or Berlin'), ['DE-BE', 'DE-BY']);
  assert.deepEqual(regions('Germany'), []);
  assert.deepEqual(regions('Eindhoven, Netherlands; remote in Poland'), ['NL-NB']);
  assert.deepEqual(regions('BARCELONA'), ['ES-CT']);
  assert.deepEqual(regions('Remote (West Virginia)'), ['US-WV']);
  assert.deepEqual(regions('New Orleans; France'), ['US-LA']);
  assert.deepEqual(regions('Porto Alegre, Brazil'), []);
  assert.deepEqual(regions('Fully remote, global; optional offices in London'), []);
});

test('names with two meanings need their country', () => {
  assert.deepEqual(jobPlace('Cambridge'), { countries: [], regions: [], remote: false });
  assert.deepEqual(jobPlace('Cambridge, UK').regions, ['GB-EE']);
  assert.deepEqual(jobPlace('Remote (Atlanta, Georgia)'), { countries: ['US'], regions: ['US-GA'], remote: false });
  assert.deepEqual(jobPlace('Georgia').countries, ['GE']);
  assert.deepEqual(jobPlace('New Jersey').countries, ['US']);
});

test('narrows a search to a region', async () => {
  const { portalsFor } = await import('../lib/engine.mjs');
  const { buildLocationFilter } = await import('../../scan.mjs');
  const out = portalsFor({ job_boards: [{ name: 'W', wttj: { filters: 'offices.country_code:FR' } }] }, ['DE-BY', 'DE-BE']);
  assert.equal(out.job_boards[0].wttj.filters, 'offices.country_code:DE');
  const passes = buildLocationFilter(out.location_filter);
  for (const at of ['Munich', 'Nürnberg, Bayern', 'Berlin, Germany']) assert.equal(passes(at, '', 'Developer'), true, at);
  for (const at of ['Hamburg', 'Germany', 'Remote']) assert.equal(passes(at, '', 'Developer'), false, at);
  assert.equal(placeWords('DE-XX'), null);
});
