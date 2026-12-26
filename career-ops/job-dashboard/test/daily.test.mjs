import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// An empty data folder: no scan, AI or form is reached
const root = mkdtempSync(join(tmpdir(), 'job-dashboard-daily-'));
process.env.CAREER_OPS_ROOT = root;
delete process.env.CAREER_OPS_DATA_DIR; delete process.env.CAREER_OPS_TRACKER;
const { dailyState, isDue, saveDaily, tick } = await import('../lib/daily.mjs');
const { begin, finish } = await import('../lib/engine.mjs');
const at = (day, h, m = 0) => new Date(2026, 11, day, h, m);
const runs = [], start = (d) => { runs.push(d); };

test('off until you turn it on, and sending is a choice of its own', () => {
  assert.equal(dailyState().on, false);
  assert.equal(tick(at(1, 12), start), false);
  assert.throws(() => saveDaily({ on: true, time: '25:00', goal: 5 }), /time/);
  assert.throws(() => saveDaily({ on: true, time: '10:00', goal: 0 }), /goal/);
  assert.throws(() => saveDaily({ on: true, time: '10:00', goal: 5, send: true }), /can't send applications yet: resume\.tex/);
  assert.equal(dailyState().on, false); // a refused save changes nothing
  assert.equal(saveDaily({ on: true, time: '10:00', goal: 5 }, at(1, 9)).send, false);
});

test('starts once a day at its time, and catches up later the same day', () => {
  assert.equal(tick(at(1, 9, 59), start), false);
  assert.equal(tick(at(1, 10), start), true);
  assert.equal(tick(at(1, 10, 1), start), false);
  assert.equal(tick(at(2, 9), start), false);
  assert.equal(tick(at(2, 17), start), true); // the computer was off at ten
  assert.equal(runs.length, 2);
  assert.equal(runs[0].goal, 5);
});

test('turning it on after its time, or moving it, starts tomorrow', () => {
  saveDaily({ on: false }, at(3, 8));
  assert.equal(new Date(saveDaily({ on: true, time: '10:00', goal: 3 }, at(3, 12)).next).getDate(), 4);
  assert.equal(tick(at(3, 12, 1), start), false);
  assert.equal(tick(at(4, 10), start), true);
});

test('waits for a running task, and shows why a start failed', () => {
  const j = begin('scan', 'Find new jobs');
  assert.equal(tick(at(5, 10), start), false);
  finish(j, {});
  assert.equal(tick(at(5, 10, 5), () => { throw new Error('cv.md is missing'); }), false);
  assert.equal(dailyState(at(5, 11)).problem, 'cv.md is missing');
  assert.equal(JSON.parse(readFileSync(join(root, 'data', 'dashboard-daily.json'), 'utf8')).ran, '2026-12-05');
  assert.equal(isDue({ on: false, time: '10:00' }, at(6, 11)), false);
});
