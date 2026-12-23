import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

process.argv.push('--demo');
process.env.DEMO_SPEED = '500';
const { DASH, ROOT } = await import('../lib/context.mjs');
const { runCountries } = await import('../lib/auto.mjs');
const { publicJob } = await import('../lib/engine.mjs');
const { ask } = await import('../lib/ai.mjs');
const { state } = await import('../lib/tracker.mjs');

test('the demo run follows the rules, reaches nothing outside and leaves the samples alone', async () => {
  const sample = join(DASH, 'demo', 'data', 'applications.md'), before = readFileSync(sample, 'utf8');
  globalThis.fetch = () => { throw new Error('the demo went online'); };
  assert.ok(!ROOT.startsWith(DASH));
  runCountries(['DE']);
  while (publicJob().state === 'running') await new Promise((r) => setTimeout(r, 50));
  const job = publicJob();
  assert.equal(job.error, undefined);
  const is = Object.fromEntries(job.run.items.map((i) => [i.company, i.state]));
  assert.deepEqual([is['Tidewater Maps'], is['Lindenhof Software'], is.Copperline, is['Pollux Media']], ['applied', 'needs-you', 'rated', 'passed']);
  assert.equal(state().rows.find((r) => r.company === 'Tidewater Maps').status, 'Applied');
  assert.equal(readFileSync(sample, 'utf8'), before);
  assert.throws(() => ask({ prompt: '', schema: {}, signal: new AbortController().signal }), /demo never/);
});
