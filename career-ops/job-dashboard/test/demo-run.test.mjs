import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

process.argv.push('--demo');
process.env.DEMO_SPEED = '500';
const { DASH, ROOT } = await import('../lib/context.mjs');
const { answer, runCountries } = await import('../lib/auto.mjs');
const { publicJob } = await import('../lib/engine.mjs');
const { ask } = await import('../lib/ai.mjs');
const { state } = await import('../lib/tracker.mjs');

test('the demo run follows the rules, reaches nothing outside and leaves the samples alone', async () => {
  const sample = join(DASH, 'demo', 'data', 'applications.md'), before = readFileSync(sample, 'utf8');
  globalThis.fetch = () => { throw new Error('the demo went online'); };
  assert.ok(!ROOT.startsWith(DASH));
  runCountries(['DE']);
  const ended = async () => { while (publicJob().state === 'running') await new Promise((r) => setTimeout(r, 50)); return publicJob(); };
  let job = await ended();
  assert.equal(job.error, undefined);
  const stands = () => Object.fromEntries(job.run.items.map((i) => [i.company, i.state]));
  const num = (company) => job.run.items.find((i) => i.company === company).num;
  assert.deepEqual([stands()['Tidewater Maps'], stands()['Lindenhof Software']], ['ask', 'ask']);
  assert.equal(state().rows.find((r) => r.company === 'Tidewater Maps').status, 'Evaluated'); // nothing goes out before a yes
  // One yes after the other: the second lands while the first is being sent
  answer(num('Tidewater Maps'), true); answer(num('Lindenhof Software'), true);
  assert.throws(() => answer(num('Tidewater Maps'), true), /no longer waiting/);
  job = await ended();
  const other = job.run.items.find((i) => i.state === 'ask');
  answer(other.num, false);
  assert.equal(other.state, 'rated');
  const is = stands();
  assert.deepEqual([is['Tidewater Maps'], is['Lindenhof Software'], is.Copperline, is['Pollux Media']], ['applied', 'needs-you', 'rated', 'passed']);
  assert.equal(state().rows.find((r) => r.company === 'Tidewater Maps').status, 'Applied');
  assert.equal(readFileSync(sample, 'utf8'), before);
  assert.throws(() => ask({ prompt: '', schema: {}, signal: new AbortController().signal }), /demo never/);
});
