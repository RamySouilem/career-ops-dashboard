// Tests for the map filter: which countries a job's location line names, and when it is
// remote across a wider area. Run: npm run jobs:test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jobPlace, locationLine } from '../lib/places.mjs';

const at = (countries, remote = false) => ({ countries, remote });

test('finds the countries behind cities, short names and lists', () => {
  assert.deepEqual(jobPlace('Berlin, London or Iasi, hybrid (3 office days)'), at(['DE', 'GB', 'RO']));
  assert.deepEqual(jobPlace('Hybrid, Zürich office'), at(['CH']));
  assert.deepEqual(jobPlace('Remote-friendly within the U.S., but hybrid'), at(['US']));
  assert.deepEqual(jobPlace('Anywhere in France, Belgium or Spain (remote or office)'), at(['BE', 'ES', 'FR']));
  assert.deepEqual(jobPlace('based within commuting distance of our hubs'), at([]));
  assert.deepEqual(jobPlace(''), at([]));
});

test('tells remote across an area from remote in one country', () => {
  assert.deepEqual(jobPlace('Remote'), at([], true));
  assert.deepEqual(jobPlace('Remote (Europe or a European time zone); office in Hamburg'), at(['DE'], true));
  assert.deepEqual(jobPlace('Fully remote, global; optional offices in London, New York, Warsaw'), at([], true));
  assert.deepEqual(jobPlace('Remote in Germany, or Bremen office'), at(['DE']));
  assert.deepEqual(jobPlace('Remote, USA-only, not worldwide-remote'), at(['US']));
  assert.deepEqual(jobPlace('Hybrid in Berlin; 30 days/year work-from-anywhere, partly remote'), at(['DE']));
});

test('ignores places a job is said not to be in', () => {
  assert.deepEqual(jobPlace('Remote, primary Berlin office (Norway is not among them)'), at(['DE']));
  assert.deepEqual(jobPlace('Remote, pinned to Toronto. No target country (Germany, Spain) listed'), at(['CA']));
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
