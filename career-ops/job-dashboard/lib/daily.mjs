// The daily search: "Find, rate and apply" (auto.mjs) over your whole search, started by the
// dashboard itself at the time you chose, up to a goal. Off until you turn it on. Your choice and
// the last day it ran are in data/dashboard-daily.json.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { localToday } from '../../lib/local-today.mjs';
import { DEMO, ROOT, read } from './context.mjs';
import { missingForApplying } from './apply.mjs';
import { runDaily, sendsAlone } from './auto.mjs';
import { publicJob } from './engine.mjs';

const FILE = join(ROOT, 'data', 'dashboard-daily.json');
const OFF = { on: false, time: '10:00', goal: 5, send: false, ran: null, problem: null };
const MAX_GOAL = 50;
const saved = () => { try { return { ...OFF, ...JSON.parse(read(FILE)) }; } catch { return { ...OFF }; } };
function save(d) {
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(`${FILE}.tmp`, JSON.stringify(d, null, 1));
  renameSync(`${FILE}.tmp`, FILE);
}
const clock = (now) => `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`; // compares as text

/** Is it time? From the chosen minute until midnight, once a day, so a computer that was off catches up. */
export const isDue = (d, now) => d.on && d.ran !== localToday(now) && clock(now) >= d.time;
/** When the next search starts, or null when it is off. */
export function nextRun(d, now) {
  if (!d.on) return null;
  const [h, m] = d.time.split(':').map(Number), at = new Date(now);
  at.setHours(h, m, 0, 0);
  if (d.ran === localToday(now)) at.setDate(at.getDate() + 1);
  return Math.max(at.getTime(), now.getTime());
}

/** For the page: your choice, the next start, and what is missing before it can send applications. */
export function dailyState(now = new Date()) {
  const { on, time, goal, send, problem } = saved();
  return { on, time, goal, send, problem, next: nextRun(saved(), now), missing: DEMO ? null : missingForApplying(), maxGoal: MAX_GOAL, alone: sendsAlone() };
}

const bad = (message) => Object.assign(new Error(message), { code: 409 });
export function saveDaily(b, now = new Date()) {
  const was = saved(), d = { ...was, on: b?.on === true, problem: null };
  if (d.on) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time)) throw bad('Choose a time for the search.');
    if (!Number.isInteger(b.goal) || b.goal < 1 || b.goal > MAX_GOAL) throw bad(`Choose a goal from 1 to ${MAX_GOAL}.`);
    Object.assign(d, { time: b.time, goal: b.goal, send: b.send === true });
    const missing = d.send && missingForApplying();
    if (missing) throw bad(`It can't send applications yet: ${missing}`);
    // Saving a time that has passed today means from tomorrow on, not right now
    if ((!was.on || was.time !== d.time) && clock(now) >= d.time) d.ran = localToday(now);
  }
  save(d);
  return dailyState(now);
}

/** Starts today's search when it is due. Another task that is running goes first. */
export function tick(now = new Date(), start = runDaily) {
  const d = saved();
  if (!isDue(d, now) || publicJob()?.state === 'running') return false;
  save({ ...d, ran: localToday(now), problem: null }); // first, so a crash can't start it twice a day
  try { start(d); return true; } catch (e) { save({ ...d, ran: localToday(now), problem: e.message }); return false; }
}
/** Go on with a daily search that stopped. */
export const resumeDaily = () => runDaily(saved());

export function startDaily() {
  if (DEMO) return;
  tick();
  setInterval(tick, 30e3).unref(); // tick's own defaults: setInterval passes nothing
}
