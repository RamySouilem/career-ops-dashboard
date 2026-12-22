// Tests for the line-by-line YAML edits behind "What you're looking for", and the
// jobs-to-rate list. Run: npm run jobs:test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { load } from 'js-yaml';

const dir = mkdtempSync(join(tmpdir(), 'job-dashboard-test-'));
process.env.CAREER_OPS_ROOT = dir;
const { setYamlKeys, pipeline } = await import('../lib/search.mjs');
test.after(() => rmSync(dir, { recursive: true, force: true }));

const write = (name, text) => { const p = join(dir, name); writeFileSync(p, text); return p; };

test('adds and removes list items, keeping comments and other keys', () => {
  const p = write('portals.yml', `# my portals
title_filter:
  # what I want
  positive:
    - "React"   # main one
    - "Frontend"
    # - "Vue" someday
  negative: ["Intern"]
other: 1
`);
  setYamlKeys(p, [['title_filter', 'positive', ['React', 'TypeScript']]]);
  const text = readFileSync(p, 'utf8');
  assert.deepEqual(load(text).title_filter, { positive: ['React', 'TypeScript'], negative: ['Intern'] });
  assert.match(text, /# my portals/);
  assert.match(text, /"React" {3}# main one/);
  assert.match(text, /# - "Vue" someday/);
  assert.equal(load(text).other, 1);
});

test('replaces an inline list and sets plain values', () => {
  const p = write('profile.yml', `location:
  country: "Portugal"
  authorized_in: ["Portugal"]
  needs_sponsorship: true
`);
  setYamlKeys(p, [['location', 'authorized_in', ['Portugal', 'France']], ['location', 'needs_sponsorship', false], ['location', 'city', 'Lisbon']]);
  assert.deepEqual(load(readFileSync(p, 'utf8')).location, { country: 'Portugal', authorized_in: ['Portugal', 'France'], needs_sponsorship: false, city: 'Lisbon' });
});

test('adds a missing section at the end', () => {
  const p = write('new.yml', 'candidate:\n  full_name: "A"\n');
  setYamlKeys(p, [['compensation', 'currency', 'EUR']]);
  assert.deepEqual(load(readFileSync(p, 'utf8')), { candidate: { full_name: 'A' }, compensation: { currency: 'EUR' } });
});

test('refuses a layout it cannot edit safely, and leaves the file alone', () => {
  const before = 'location: { country: "Portugal" }\n';
  const p = write('flow.yml', before);
  assert.throws(() => setYamlKeys(p, [['location', 'city', 'Lisbon']]), /edit it by hand/);
  assert.equal(readFileSync(p, 'utf8'), before);
});

test('lists pending jobs newest first, with search', () => {
  mkdirSync(join(dir, 'data'), { recursive: true });
  writeFileSync(join(dir, 'data', 'pipeline.md'), `# Pipeline

## Pending
- [ ] https://a.example/1 | Acme | Data Analyst | Berlin | posted: 2026-12-01
- [ ] https://b.example/2 | Beta | Frontend Engineer | Remote | posted: 2026-12-03
- [x] https://c.example/3 | Done Co | Old | Paris

## Processed
- [ ] https://d.example/4 | Not pending | X | Y
`);
  const all = pipeline();
  assert.equal(all.total, 2);
  assert.deepEqual(all.items.map((i) => i.company), ['Beta', 'Acme']);
  assert.equal(pipeline({ q: 'berlin' }).items[0].title, 'Data Analyst');
  assert.equal(pipeline({ urls: ['https://a.example/1'] }).total, 1);
});
