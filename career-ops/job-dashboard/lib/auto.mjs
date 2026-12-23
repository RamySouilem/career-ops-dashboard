// "Find, rate and apply": one run over the countries picked on the map. It checks the job boards,
// drops what is clearly no match, rates the rest, and applies to what is rated above 3, one job
// at a time. Each job's progress is saved after every step, so a run that stops (you stop it,
// Claude's limit, a restart) can go on where it was and never sends an application twice.
import { execFile } from 'node:child_process';
import { renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { guardPosting } from '../../posting-guard.mjs';
import { postingKey } from '../../url-key.mjs';
import { CODE, DEMO, ROOT, read, slug } from './context.mjs';
import { ask, UsageLimit } from './ai.mjs';
import { begin, fail, finish, pickCli, placeNames, publicJob, rateJob, restoreJob, scanBoards, startEngine, step } from './engine.mjs';
import { pipeline } from './search.mjs';
import { setStatus, state } from './tracker.mjs';
import { DATA_NOTE, missingForApplying, sendApplication, writeDocs, writeOutcome } from './apply.mjs';

// ── The rules: which jobs to rate, and which to apply to ──
const APPLY_ABOVE = 3; // rated higher than this
const SENT = new Set(['Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Hired', 'Rejected']);
export const companyKey = (name) => slug(String(name || '').replace(/\([^)]*\)/g, ' ')).split('-').filter((w) => !/^(gmbh|ag|se|ltd|limited|inc|llc|ab|as|asa|oy|bv|sa|sas|plc|co|corp|group)$/.test(w)).join('') || slug(String(name || ''));

/** Companies you already applied to, whatever became of it. */
export function appliedTo({ rows, log }) {
  const sent = new Set(log.filter((e) => SENT.has(e.to)).map((e) => e.num));
  return new Set(rows.filter((r) => SENT.has(r.status) || sent.has(r.num)).map((r) => companyKey(r.company)));
}
export function blacklist(md) {
  const rows = String(md || '').split(/\r?\n/).filter((l) => /^\|/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim())).filter((c) => c[0] && !/^(company|:?-+:?)$/i.test(c[0]));
  return ({ company, url }) => rows.some(([name, , scope]) => {
    if (!/^domain$/i.test(scope || '')) return companyKey(name) === companyKey(company);
    try { const h = new URL(url).hostname; return h === name.toLowerCase() || h.endsWith(`.${name.toLowerCase()}`); } catch { return false; }
  });
}
/** Why a rated job isn't applied to, or null when it should be. */
export function whyNot(row, applied, blocked) {
  if (!row) return 'its rating is not in your job list';
  if (!(parseFloat(row.score) > APPLY_ABOVE)) return `rated ${row.score || 'without a score'}`;
  if (row.status !== 'Evaluated') return `rated ${row.score}, but the evaluation says ${row.status === 'SKIP' ? 'to skip it' : row.status}`;
  if (blocked(row)) return 'on your do-not-apply list';
  if (applied.has(companyKey(row.company))) return 'you already applied to this company, or its form waits on you';
  return null;
}

// ── The run's memory: data/dashboard-run.json ──
const FILE = join(ROOT, 'data', 'dashboard-run.json');
const DAYS_30 = 30 * 86400e3;
const saved = () => { try { return JSON.parse(read(FILE)) || {}; } catch { return {}; } };
function save(j, passed) {
  const { id, kind, title, meta, state: s, steps, startedAt, endedAt, error, result, run } = j;
  writeFileSync(`${FILE}.tmp`, JSON.stringify({ last: { id, kind, title, meta, state: s, steps: steps.slice(-6), startedAt, endedAt, error, result, run }, passed }, null, 1));
  renameSync(`${FILE}.tmp`, FILE);
}
/** Jobs a stopped run left unfinished. One it was in the middle of sending is never sent again. */
export function unfinished(items) {
  return items.map((i) => {
    if (i.state === 'applying') return { ...i, state: 'unsure', why: 'The run stopped while this form was being filled in.' };
    if (i.state === 'rating') return { ...i, state: 'to-rate' };
    if (i.state === 'writing') return { ...i, state: 'to-apply' };
    return i;
  });
}
const OPEN = new Set(['to-rate', 'to-apply']);
const WAITING = new Set(['needs-you', 'unsure']); // on you

// A run the last start of the dashboard didn't see to its end
if (!DEMO) {
  const { last } = saved();
  if (last) {
    const cut = last.state === 'running';
    restoreJob({ ...last, ...(cut && { state: 'stopped', endedAt: Date.now(), error: 'The dashboard was closed. Press the button again to go on.' }), run: { ...last.run, items: unfinished(last.run?.items || []) } });
  }
}

// ── The quick look: which of the found jobs are worth a full rating ──
const jd = (url) => new Promise((done) => execFile(process.execPath, [join(CODE, 'fetch-jd.mjs'), url, '--visible'],
  { cwd: CODE, env: { ...process.env, CAREER_OPS_ROOT: ROOT }, timeout: 45000, maxBuffer: 4e6, windowsHide: true },
  (err, out, e2) => {
    if (/^CLOSED_POSTING/m.test(`${out}\n${e2}`)) return done({ closed: true });
    try { done({ text: err ? '' : guardPosting(out).clean.replace(/<\/?posting[^>]*>/gi, '').slice(0, 3500) }); } catch { done({ text: '' }); }
  }));
const LOOK = { type: 'object', additionalProperties: false, required: ['jobs'], properties: { jobs: { type: 'array', items: {
  type: 'object', additionalProperties: false, required: ['n', 'rate', 'why'], properties: { n: { type: 'integer' }, rate: { type: 'boolean' }, why: { type: 'string', description: 'At most 12 plain words about the job, no pronouns' } } } } } };
/** Resolves to one { closed } or { rate, why } for each item. */
export async function quickLook(items, signal) {
  const posts = await Promise.all(items.map((i) => jd(i.url)));
  const open = items.map((item, n) => ({ item, n, ...posts[n] })).filter((x) => !x.closed);
  const said = !open.length ? { jobs: [] } : await ask({ signal, schema: LOOK, prompt: `Sort job postings for one person. For each, say whether it deserves a full rating (which takes about ten minutes). Say no only when the posting clearly rules it out: the main language or stack is one the person doesn't use, it needs a spoken language they don't have, it is only open to people who already live or may work in a place they can't, the title is above their level, or it isn't software work. When it is unclear, or the posting text is missing, say yes. Follow the person's own rules below.

${DATA_NOTE}

<rules>\n${read(join(ROOT, 'modes', '_custom.md')) || ''}\n${read(join(ROOT, 'modes', '_profile.md')) || ''}\n</rules>
<profile>\n${read(join(ROOT, 'config', 'profile.yml')) || ''}\n</profile>
<cv>\n${read(join(ROOT, 'cv.md')) || ''}\n</cv>

${open.map(({ item, n, text }) => `<posting n="${n}">\n${item.company} | ${item.title} | ${item.location}\n${text || '(the text could not be read)'}\n</posting>`).join('\n')}` });
  return items.map((_, n) => {
    if (posts[n].closed) return { closed: true };
    // One it left out gets its full rating: a missed job would never show
    return said.jobs.find((x) => x.n === n) || { rate: true, why: '' };
  });
}

// ── The run ──
export const real = { scan: scanBoards, look: quickLook, rate: async (j, url) => { await startEngine(); return rateJob(j, url, await pickCli()); }, docs: writeDocs, send: sendApplication, outcome: writeOutcome, status: setStatus, state };
// The demo keeps the rules and swaps every step that reaches outside for a pretend one
const steps = DEMO ? (await import('./demo-run.mjs')).demo : real;
const BATCH = 12;

/** The whole run. `do_` holds the steps that reach the outside, so the rules can be tested without them. */
export async function run(j, codes, passed, do_ = real, keep = () => save(j, passed)) {
  const r = j.run, { signal } = j.abort;
  const stopped = () => { if (signal.aborted) throw new Error('Stopped.'); };
  const set = (i, s, why = '') => { i.state = s; i.why = why; i.at = Date.now(); keep(); };
  const later = (i, why) => { passed[i.url] = { why, at: Date.now() }; };
  const blocked = blacklist(read(join(ROOT, 'data', 'blacklist.md')));
  // Companies already dealt with: applied to, or with an application that waits on you or may have been sent
  const taken = (st = do_.state()) => new Set([...appliedTo(st), ...r.items.filter((i) => WAITING.has(i.state)).map((i) => companyKey(i.company))]);
  const rowOf = (i) => do_.state().rows.find((x) => (i.num ? x.num === i.num : i.report && x.report === i.report));

  // 1. Find. The jobs already waiting for these countries count too, so a board that is down doesn't end the run.
  r.stage = 'find'; keep();
  try { const s = await do_.scan(j, codes); r.added = s.added; r.failed = s.failed; } catch (e) { stopped(); r.scanError = e.message; }
  stopped();
  const known = new Set([...r.items.map((i) => postingKey(i.url)), ...do_.state().rows.filter((x) => x.url).map((x) => postingKey(x.url))]);
  for (const i of pipeline({ places: codes, limit: Infinity }).items) {
    if (known.has(postingKey(i.url)) || passed[i.url]) continue;
    known.add(postingKey(i.url));
    r.items.push({ url: i.url, company: i.company, title: i.title, location: i.location, state: 'found', why: '' });
  }

  // 2. The quick look
  r.stage = 'look'; step(j, 'Reading the postings'); keep();
  const applied = taken();
  const found = r.items.filter((i) => i.state === 'found');
  for (const i of found) {
    if (blocked(i)) set(i, 'passed', 'on your do-not-apply list');
    else if (applied.has(companyKey(i.company))) set(i, 'passed', 'you already applied to this company, or its form waits on you');
  }
  const look = found.filter((i) => i.state === 'found');
  for (let n = 0; n < look.length; n += BATCH) {
    stopped();
    const part = look.slice(n, n + BATCH);
    step(j, `Reading the postings (${Math.min(n + BATCH, look.length)} of ${look.length})`);
    const said = await do_.look(part, signal);
    part.forEach((i, k) => {
      const why = said[k].closed ? 'no longer open' : said[k].why;
      if (said[k].closed || !said[k].rate) { set(i, 'passed', why); later(i, why); } else set(i, 'to-rate', why);
    });
  }

  // 3. Rate, then apply, a company at a time: it gets one application, for its best-rated job
  r.stage = 'rate'; keep();
  const companies = new Map();
  for (const i of r.items) if (OPEN.has(i.state)) companies.set(companyKey(i.company) || i.url, [...(companies.get(companyKey(i.company) || i.url) || []), i]);
  for (const group of companies.values()) {
    for (const i of group.filter((x) => x.state === 'to-rate')) {
      stopped();
      set(i, 'rating'); step(j, `Rating ${i.company}`);
      try {
        i.report = await do_.rate(j, i.url);
        const row = rowOf(i);
        if (!row) { set(i, 'failed', 'The posting could not be read, so it has no rating.'); continue; }
        Object.assign(i, { num: row.num, score: parseFloat(row.score) || null, company: row.company || i.company, title: row.role || i.title });
        const no = whyNot(row, taken(), blocked);
        set(i, no ? 'rated' : 'to-apply', no || '');
      } catch (e) {
        if (signal.aborted || e instanceof UsageLimit || /usage limit/i.test(e.message)) { set(i, 'to-rate'); throw e; }
        set(i, 'failed', e.message);
      }
    }
    for (const i of group.filter((x) => x.state === 'to-apply').sort((a, b) => b.score - a.score)) {
      stopped();
      // Look again right before sending: you may have applied yourself meanwhile
      const no = whyNot(rowOf(i), taken(), blocked);
      if (no) { set(i, 'rated', no); continue; }
      let sending = false;
      try {
        if (!i.folder) {
          set(i, 'writing'); step(j, `Writing your CV and letter for ${i.company}`);
          const docs = await do_.docs(i, signal);
          if (docs.problem) { set(i, 'failed', `Not applied: ${docs.problem}.`); continue; }
          i.folder = docs.folder;
        }
        stopped();
        set(i, 'applying'); sending = true; step(j, `Applying to ${i.company}`);
        const sent = await do_.send(i, signal, (t) => t && step(j, `${t}: ${i.company}`));
        i.formUrl = sent.formUrl; i.questions = sent.questions;
        i.confirmation = sent.confirmation;
        set(i, sent.state, sent.state === 'applied' ? '' : sent.reason);
        if (sent.state === 'applied') {
          const ok = await do_.status({ num: i.num, status: 'Applied', note: 'applied by the dashboard run', expect: 'Evaluated' });
          if (!ok.ok) set(i, 'applied', 'Sent, but your job list still says Evaluated. Change its status to Applied yourself.');
        } else if (sent.state === 'closed') await do_.status({ num: i.num, status: 'Discarded', note: 'posting closed', expect: 'Evaluated' });
        if (sent.state !== 'closed') do_.outcome(i, sent);
      } catch (e) {
        if (i.state === 'applied') throw e; // it was sent: whatever failed after that doesn't change it
        const limit = e instanceof UsageLimit;
        if (sending && e.mayBeSent) {
          set(i, 'unsure', signal.aborted ? 'You stopped the run while this form was being filled in.' : e.message);
          do_.outcome(i, { state: 'unsure', reason: i.why });
        }
        else if (signal.aborted || limit) set(i, 'to-apply');
        else set(i, 'failed', e.message);
        if (signal.aborted || limit) throw e;
      }
      // 'unsure' may have been sent too, so it uses up the company's one application
      if (['applied', 'unsure', 'needs-you'].includes(i.state)) {
        for (const x of group) if (x.state === 'to-apply') set(x, 'rated', `rated ${x.score}/5; ${i.title} at this company came first`);
        break;
      }
    }
  }
  r.stage = 'done';
}

export function runCountries(codes) {
  if (!codes.length) throw Object.assign(new Error('Pick a country on the map first.'), { code: 409 });
  const missing = !DEMO && missingForApplying();
  if (missing) throw Object.assign(new Error(missing), { code: 409 });
  const { last, passed = {} } = saved();
  for (const [url, p] of Object.entries(passed)) if (Date.now() - p.at > DAYS_30) delete passed[url];
  const j = begin('auto', `Find, rate and apply: ${placeNames(codes)}`, { places: codes });
  // What a stopped run for these countries left open goes first. What waits on you stays listed,
  // whichever countries it came from, until your job list says it's settled.
  const { rows } = state();
  const waits = (i) => WAITING.has(i.state) && rows.some((x) => x.num === i.num && x.status === 'Evaluated');
  const same = last && String(last.meta?.places) === String(codes);
  j.run = { stage: 'find', items: unfinished(last?.run?.items || []).filter((i) => waits(i) || (same && (OPEN.has(i.state) || i.state === 'found'))) };
  run(j, codes, passed, steps).then(() => finish(j, {}), (e) => {
    fail(j, e instanceof UsageLimit || /usage limit/i.test(e.message) ? new Error('Your Claude plan has reached its limit for now. Press the button again later to go on from here.') : e);
  }).finally(() => save(j, passed));
  return publicJob();
}
