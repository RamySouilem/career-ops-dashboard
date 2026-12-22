// Tests for the note that steers a CV run, and the fact check's corrections.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const dir = mkdtempSync(join(tmpdir(), 'job-dashboard-cvfix-'));
process.env.CAREER_OPS_ROOT = dir;
mkdirSync(join(dir, 'modes'));
const { withRunNote, clearRunNote, findings, correctionNote } = await import('../lib/cv-fix.mjs');
test.after(() => rmSync(dir, { recursive: true, force: true }));
const profile = join(dir, 'modes', '_profile.md');

test('the note is in the web app notes block during the run, and the file is unchanged after', async () => {
  const before = '# My profile\n\n## Your Target Roles\nFrontend\n';
  writeFileSync(profile, before);
  const during = await withRunNote('Fix "X": leave it out', () => readFileSync(profile, 'utf8'));
  const start = during.indexOf('<!-- co-web-notes:start -->'), end = during.indexOf('<!-- co-web-notes:end -->');
  assert.ok(start > 0 && end > start, 'notes block added');
  assert.match(during.slice(start, end), /exactly as cv\.md writes it[\s\S]*Fix "X": leave it out/);
  assert.equal(readFileSync(profile, 'utf8'), before);
});

test('an existing notes block keeps its own notes', async () => {
  const before = '# P\n<!-- co-web-notes:start -->\n- prefers remote\n<!-- co-web-notes:end -->\nmore\n';
  writeFileSync(profile, before);
  const during = await withRunNote('', () => readFileSync(profile, 'utf8'));
  assert.match(during, /- prefers remote\n<!-- job-dashboard:cv-run:start -->/);
  assert.equal(readFileSync(profile, 'utf8'), before);
});

test('the note goes even when the run throws, and a leftover is cleared', async () => {
  const before = 'no newline at the end';
  writeFileSync(profile, before);
  await assert.rejects(withRunNote('', () => { throw new Error('boom'); }));
  assert.equal(readFileSync(profile, 'utf8'), `${before}\n`);
  clearRunNote(); // nothing to clear: no change
  assert.equal(readFileSync(profile, 'utf8'), `${before}\n`);
});

test('fact check findings become corrections', () => {
  const list = findings({
    verdict: 'block', invented: ['40% faster builds'], forbidden: ['world-class'],
    unsupportedFacts: [
      { kind: 'tool', value: 'laravel/php)' },
      { kind: 'drift', value: 'designed and built the planner', line: 'Designed and built the planner', sourceLine: 'Built the planner' },
    ],
  });
  assert.equal(list.length, 4);
  const note = correctionNote(list);
  assert.match(note, /"40% faster builds": cv\.md has no such figure/);
  assert.match(note, /"laravel\/php\)": write it exactly as cv\.md does/);
  assert.match(note, /"Designed and built the planner": start it with cv\.md's own verb, as in: "Built the planner"/);
  assert.match(note, /"world-class": remove this phrase/);
  assert.deepEqual(findings({ verdict: 'warn', invented: ['x'] }), []);
});

test('the repair only moves the CV toward cv.md', async () => {
  const { repairHtml } = await import('../lib/cv-fix.mjs');
  const html = '<ul><li>Designed and built the order tracker for warehouse staff</li><li>Shipped the Vite migration</li><li>Designed and consumed APIs across the Laravel/PHP stack</li></ul>'
    + '<div class="grid"><span class="tag">React</span><span class="tag">Laravel/PHP</span></div><p>Skills: React, Laravel/PHP, Vitest</p>';
  const { html: out, changed } = repairHtml(html, {
    verdict: 'block', invented: [], forbidden: [],
    unsupportedFacts: [
      { kind: 'drift', value: 'designed and built the order tracker', line: 'Designed and built the order tracker for warehouse staff', sourceLine: '- **Built** the order tracker for warehouse staff' },
      { kind: 'other', value: 'designed and consumed apis', line: 'Designed and consumed APIs across the Laravel/PHP stack' },
      { kind: 'tool', value: 'laravel/php)' },
    ],
  });
  assert.equal(changed, 3);
  assert.match(out, /<li>Built the order tracker for warehouse staff<\/li>/);
  assert.doesNotMatch(out, /consumed APIs/);
  assert.match(out, /<li>Shipped the Vite migration<\/li>/);
  assert.match(out, /<span class="tag">React<\/span>/);
  assert.equal((out.match(/Laravel\/PHP/g) || []).length, 1, 'one of the two other Laravel/PHP mentions goes per finding');
});

test('a CV over the page limit loses the fewest bullets, longest lists first', async () => {
  const { dropBullets, fitToPages } = await import('../lib/cv-fix.mjs');
  const li = (s) => `<li>${s}</li>`;
  const html = `<ul>${['a1', 'a2', 'a3', 'a4', 'a5'].map(li).join('')}</ul><ul>${['b1', 'b2', 'b3'].map(li).join('')}</ul><ul>${['c1', 'c2'].map(li).join('')}</ul>`;
  assert.equal(dropBullets(html, 2), `<ul>${['a1', 'a2', 'a3'].map(li).join('')}</ul><ul>${['b1', 'b2', 'b3'].map(li).join('')}</ul><ul>${['c1', 'c2'].map(li).join('')}</ul>`);
  assert.match(dropBullets(html, 3), /<ul><li>a1<\/li><li>a2<\/li><li>a3<\/li><\/ul><ul><li>b1<\/li><li>b2<\/li><\/ul>/);
  assert.equal(dropBullets(html, 5), null, 'never below two bullets in a list');
  // A fake renderer: one page per four bullets
  const pages = async (h) => Math.ceil((h.match(/<li>/g) || []).length / 4);
  assert.deepEqual(await fitToPages(html, 3, 'a4', pages), { html, dropped: 0 });
  const two = await fitToPages(html, 2, 'a4', pages);
  assert.equal(two.dropped, 2);
  assert.equal((two.html.match(/<li>/g) || []).length, 8);
  const one = await fitToPages(html, 1, 'a4', pages);
  assert.equal(one.dropped, 6, 'down to one bullet a list when two a list is still too long');
  assert.deepEqual(await fitToPages(html, 0, 'a4', pages), { html, dropped: 0 }, 'gives up, unchanged, when even that does not fit');
  assert.equal(dropBullets(html, 8, 1), null, 'never an empty list');
  // Two pages allowed, one preferred: a light trim when it gets to one page, else two pages as written
  assert.equal((await fitToPages(html, 2, 'a4', async (h) => Math.ceil((h.match(/<li>/g) || []).length / 6), { prefer: 1 })).dropped, 4);
  assert.deepEqual(await fitToPages(html, 3, 'a4', pages, { prefer: 1 }), { html, dropped: 0 }, 'no heavy trim just to reach the preferred length');
});

test('a degree, school or employer cv.md words differently gets cv.md\'s words back', async () => {
  const { repairHtml, sourceSpan } = await import('../lib/cv-fix.mjs');
  const cv = '## Education\nBachelor of Science, Computer Science; First Class Honours — 2015 – 2018\n';
  assert.equal(sourceSpan('bachelor of science computer science — first class honours', cv),
    'Bachelor of Science, Computer Science; First Class Honours');
  const html = '<div class="edu-title">Bachelor of Science <span>Computer Science</span> — <span>First Class Honours</span></div><div class="edu-org">Made Up School</div>';
  const { html: out, changed } = repairHtml(html, { verdict: 'block', unsupportedFacts: [
    { kind: 'education', value: 'bachelor of science computer science — first class honours' },
    { kind: 'education', value: 'made up school' },
  ] }, cv);
  assert.equal(changed, 2);
  assert.equal(out, '<div class="edu-title">Bachelor of Science, Computer Science; First Class Honours</div><div class="edu-org"></div>');
});
