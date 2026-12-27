// "Find, rate and apply": one run over the countries picked on the map. It checks the job boards,
// drops what is clearly no match, rates the rest, and writes a CV and letter for what is rated above
// 3. Each application waits for your yes before it is sent, unless you chose otherwise in Settings.
// Each job's progress is saved after every step, so a run that stops (you stop it,
// Claude's limit, a restart) can go on where it was and never sends an application twice.
import { execFile } from 'node:child_process';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { guardPosting } from '../../posting-guard.mjs';
import { postingKey } from '../../url-key.mjs';
import { CODE, DEMO, ROOT, read, slug } from './context.mjs';
import { checkLivenessViaApi, isAtsPosting } from '../../liveness-api.mjs';
import { VEJ_KEY_MONITOR } from '../../providers/vdab.mjs';
import { ask, UsageLimit } from './ai.mjs';
import { begin, fail, finish, pickCli, placeNames, publicJob, rateJob, restoreJob, scanBoards, shape, startEngine, step } from './engine.mjs';
import { pipeline } from './search.mjs';
import { setStatus, state } from './tracker.mjs';
import { localToday } from '../../lib/local-today.mjs';
import { DATA_NOTE, missingForApplying, sendApplication, writeDocs, writeOutcome } from './apply.mjs';

// ── The rules: the ones your daily search follows (modes/_custom.md) ──
const APPLY_ABOVE = 3; // rated higher than this
const GREAT = 4; // applied to without rating the company's other jobs first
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
/** How many jobs you applied to today, by hand or by a run. */
export const sentToday = ({ log }) => new Set(log.filter((e) => e.to === 'Applied' && e.date === localToday()).map((e) => e.num)).size;
/** Why a rated job isn't applied to, or null when it should be. */
export function whyNot(row, applied, blocked) {
  if (!row) return 'its rating is not in your job list';
  if (!(parseFloat(row.score) > APPLY_ABOVE)) return `rated ${row.score || 'without a score'}`;
  if (row.status !== 'Evaluated') return `rated ${row.score}, but the evaluation says ${row.status === 'SKIP' ? 'to skip it' : row.status}`;
  if (blocked(row)) return 'on your do-not-apply list';
  if (applied.has(companyKey(row.company))) return 'you already applied to this company, or its form waits on you';
  return null;
}

// ── Asking first: on unless data/dashboard-apply.json says otherwise ──
const CHOICE = join(ROOT, 'data', 'dashboard-apply.json');
/** Whether applications go out without a yes from you. Anything but a clear true means no. */
export const sendsAlone = () => { try { return JSON.parse(read(CHOICE)).auto === true; } catch { return false; } };
export function setSendsAlone(auto) {
  mkdirSync(join(ROOT, 'data'), { recursive: true });
  writeFileSync(`${CHOICE}.tmp`, JSON.stringify({ auto: auto === true }));
  renameSync(`${CHOICE}.tmp`, CHOICE);
  // Switching it off counts at once; switching it on, from the next run
  if (auto !== true && current?.j.run) current.j.run.auto = false;
  return { auto: sendsAlone() };
}

// ── The run's memory: data/dashboard-run.json ──
let current = null; // the last run and the jobs it passed over: { j, passed }
const FILE = join(ROOT, 'data', 'dashboard-run.json');
const DAY = 86400e3;
const saved = () => { try { return JSON.parse(read(FILE)) || {}; } catch { return {}; } };
function save(j, passed) {
  const { id, kind, title, meta, state: s, steps, startedAt, endedAt, error, result, run } = j;
  writeFileSync(`${FILE}.tmp`, JSON.stringify({ last: { id, kind, title, meta, state: s, steps: steps.slice(-6), startedAt, endedAt, error, result, run }, passed }, null, 1));
  renameSync(`${FILE}.tmp`, FILE);
}
/** Jobs a stopped run left unfinished. One it was in the middle of sending is never sent again, and a
 *  yes that wasn't acted on is asked for again. */
export function unfinished(items) {
  return items.map((i) => {
    if (i.state === 'applying') return { ...i, state: 'unsure', why: 'The run stopped while this form was being filled in.' };
    if (i.state === 'rating') return { ...i, state: 'to-rate' };
    if (i.state === 'to-apply' && i.ok) return { ...i, state: 'ask', ok: false };
    if (i.state === 'writing') return { ...i, state: 'to-apply' };
    return i;
  });
}
const OPEN = new Set(['to-rate', 'to-apply']);
const WAITING = new Set(['ask', 'needs-you', 'unsure']); // on you

// A run the last start of the dashboard didn't see to its end
if (!DEMO) {
  const { last, passed = {} } = saved();
  if (last) {
    const cut = last.state === 'running';
    const j = { ...last, ...(cut && { state: 'stopped', endedAt: Date.now(), error: 'The dashboard was closed. Press the button again to go on.' }), run: { ...last.run, items: unfinished(last.run?.items || []) } };
    restoreJob(j);
    current = { j, passed };
  }
}

// ── The quick look: which of the found jobs are worth a full rating ──
const fetchJd = (url) => new Promise((done) => execFile(process.execPath, [join(CODE, 'fetch-jd.mjs'), url, '--visible'],
  { cwd: CODE, env: { ...process.env, CAREER_OPS_ROOT: ROOT }, timeout: 45000, maxBuffer: 4e6, windowsHide: true },
  (err, out, e2) => {
    if (/^CLOSED_POSTING/m.test(`${out}\n${e2}`)) return done({ closed: true });
    try { done({ text: err ? '' : guardPosting(out).clean.replace(/<\/?posting[^>]*>/gi, '').slice(0, 10000) }); } catch { done({ text: '' }); }
  }));
// VDAB's pages are empty until a browser fills them, so read the data the page itself loads
const vdabId = (url) => url.match(/^https:\/\/(?:www\.)?vdab\.be\/vindeenjob\/vacatures\/(\d+)/)?.[1];
export function vdabText(d) {
  const p = d?.profiel || {}, langs = (p.talenKennis || []).map((t) => [t.taalCode?.label, t.scoreCode?.label].filter(Boolean).join(': '));
  return [d?.functie?.naam, langs.length && `Languages asked: ${langs.join('; ')}`, p.aanbod?.maximumBrutoloon && `Gross pay a month: €${p.aanbod.minimumBrutoloon || '?'} to €${p.aanbod.maximumBrutoloon}`,
    d?.functie?.omschrijving?.markdown, p.vereisteKwalificaties?.markdown, p.aanbod?.aanbodEnVoordelen?.markdown].filter(Boolean).join('\n\n');
}
async function fetchVdab(url) {
  try {
    const res = await fetch(`https://www.vdab.be/rest/vindeenjob/v4/vacatures/${vdabId(url)}?preview=false`, { headers: { accept: 'application/json', 'vej-key-monitor': VEJ_KEY_MONITOR }, signal: AbortSignal.timeout(15000) });
    const text = res.ok ? vdabText(await res.json()) : '';
    return text && guardPosting(text).clean.replace(/<\/?posting[^>]*>/gi, '').slice(0, 10000);
  } catch { return ''; }
}
// A site that refuses (403, 429) is left alone: nothing more is asked of it in this look, and each of
// its postings gets one more try just before its rating, minutes after the last request to the site.
const PAUSE = 5000, REST = 3 * 60e3;
const asked = new Map(), refused = new Set(); // by host
const texts = new Map(); // what each posting said, so its rating doesn't have to ask the site again
const nap = (ms, signal) => new Promise((done, stop) => {
  if (ms <= 0) return done();
  const end = () => { clearTimeout(t); stop(new Error('Stopped.')); }, t = setTimeout(() => { signal.removeEventListener('abort', end); done(); }, ms);
  signal.addEventListener('abort', end, { once: true });
});
/** Resolves to { text }, { closed } when its job board no longer lists it, or { refused }. */
async function readPosting(url, signal, again) {
  const { host } = new URL(url), page = !isAtsPosting(url); // job boards' own APIs are made for this
  if (page && refused.has(host) && !again) return { refused: true };
  if (page) await nap((asked.get(host) || 0) + (again ? REST : PAUSE) - Date.now(), signal);
  signal.throwIfAborted();
  const post = vdabId(url) ? { text: await fetchVdab(url) } : await fetchJd(url);
  asked.set(host, Date.now());
  if (post.text) texts.set(url, post.text);
  if (post.closed || post.text) { refused.delete(host); return post; }
  if (!page) return (await checkLivenessViaApi(url).catch(() => null))?.result === 'expired' ? { closed: true } : { text: '' };
  const status = await fetch(url, { signal: AbortSignal.timeout(15000) }).then((res) => { res.body?.cancel(); return res.status; }, () => 0);
  if (status !== 403 && status !== 429) return { text: '' };
  refused.add(host);
  return { refused: true };
}
/** One site's postings one after another, different sites side by side. */
async function readAll(items, signal, again) {
  const sites = new Map(), posts = [];
  items.forEach(({ url }, n) => { const { host } = new URL(url); sites.set(host, [...(sites.get(host) || []), n]); });
  await Promise.all([...sites.values()].map(async (list) => { for (const n of list) posts[n] = await readPosting(items[n].url, signal, again); }));
  return posts;
}
const LOOK = { type: 'object', additionalProperties: false, required: ['jobs'], properties: { jobs: { type: 'array', items: {
  type: 'object', additionalProperties: false, required: ['n', 'rate', 'why'], properties: { n: { type: 'integer' }, rate: { type: 'boolean' }, why: { type: 'string', description: 'At most 12 plain words about the job, no pronouns' } } } } } };
/** Resolves to one { closed }, { refused } or { rate, why } for each item. */
export async function quickLook(items, signal, again = false) {
  const posts = await readAll(items, signal, again);
  const open = items.map((item, n) => ({ item, n, ...posts[n] })).filter((x) => !x.closed && !x.refused);
  const said = !open.length ? { jobs: [] } : await ask({ signal, schema: LOOK, prompt: `Sort job postings for one person. For each, say whether it deserves a full rating (which takes about ten minutes). Say no only when the posting clearly rules it out: the main language or stack is one the person doesn't use, it needs a spoken language they don't have, it is only open to people who already live or may work in a place they can't, the title is above their level, or it isn't software work. When it is unclear, or the posting text is missing, say yes. Follow the person's own rules below.

${DATA_NOTE}

<rules>\n${read(join(ROOT, 'modes', '_custom.md')) || ''}\n${read(join(ROOT, 'modes', '_profile.md')) || ''}\n</rules>
<profile>\n${read(join(ROOT, 'config', 'profile.yml')) || ''}\n</profile>
<cv>\n${read(join(ROOT, 'cv.md')) || ''}\n</cv>

${open.map(({ item, n, text }) => `<posting n="${n}">\n${item.company} | ${item.title} | ${item.location}\n${text?.slice(0, 3500) || '(the text could not be read)'}\n</posting>`).join('\n')}` });
  return items.map((_, n) => {
    if (posts[n].closed || posts[n].refused) return posts[n];
    // One it left out gets its full rating: a missed job would never show
    return said.jobs.find((x) => x.n === n) || { rate: true, why: '' };
  });
}

// ── The run ──
export const real = { scan: scanBoards, look: quickLook, rate: async (j, { url, company }) => { await startEngine(); return rateJob(j, url, await pickCli(), { company, text: texts.get(url) || (await readPosting(url, j.abort.signal)).text || '' }); }, docs: writeDocs, send: sendApplication, outcome: writeOutcome, status: setStatus, state };
// The demo keeps the rules and swaps every step that reaches outside for a pretend one
const steps = DEMO ? (await import('./demo-run.mjs')).demo : real;
const BATCH = 12, SIDE = 2; // companies rated side by side
const A_DAY = 60; // new postings a daily search reads, so a first day doesn't use up your plan

const live = new WeakMap(); // the runs going on, each with how to send a job you said yes to
/** The whole run. `do_` holds the steps that reach the outside, so the rules can be tested without them.
 *  It asks before each application unless j.run.auto is true. With `only`, it just sends that job. */
export async function run(j, codes, passed, do_ = real, keep = () => save(j, passed), only = null) {
  const now = { sending: new Set(), send: null, stop: null };
  live.set(j.run, now);
  try { await work(j, codes, passed, do_, keep, only, now); } catch (e) { now.stop?.(e); throw e; } finally {
    // A form you said yes to is finished before the run ends
    while (now.sending.size) await Promise.all(now.sending);
    live.delete(j.run);
  }
  if (!only) j.run.stage = 'done';
}
async function work(j, codes, passed, do_, keep, only, now) {
  const r = j.run, { signal } = j.abort;
  let broken = null; // what ended the run in one of the companies side by side: the others stop too
  const stopped = () => { if (signal.aborted) throw new Error('Stopped.'); if (broken) throw broken; };
  const set = (i, s, why = '') => { i.state = s; i.why = why; i.at = Date.now(); keep(); };
  const later = (i, why, more) => { passed[i.url] = { why, at: Date.now(), ...more }; };
  const blocked = blacklist(read(join(ROOT, 'data', 'blacklist.md')));
  // Companies already dealt with: applied to, or with an application that waits on you or may have been sent
  const taken = (st = do_.state()) => new Set([...appliedTo(st), ...r.items.filter((i) => WAITING.has(i.state)).map((i) => companyKey(i.company))]);
  const rowOf = (i) => do_.state().rows.find((x) => (i.num ? x.num === i.num : i.report && x.report === i.report));

  // The daily search (daily.mjs) stops at its goal: applications sent today, yours included, any that
  // may have been sent and any waiting for your yes, or good matches when it leaves applying to you
  const met = () => Boolean(r.goal) && r.goal <= (r.send === false ? r.items.filter((i) => i.state === 'ready').length
    : sentToday(do_.state()) + r.items.filter((i) => ['unsure', 'ask'].includes(i.state) && i.at >= new Date().setHours(0, 0, 0, 0)).length);

  // Second tries at refused postings, and applications, go one at a time
  const queue = () => { let tail = Promise.resolve(); return (work) => { const mine = tail.then(work); tail = mine.catch(() => {}); return mine; }; };
  const reading = queue(), applying = queue();
  // A company gets one application: its other jobs give way to this one
  const first = (i, group) => {
    for (const x of group) {
      if (x.state === 'to-apply') set(x, 'rated', `rated ${x.score}/5; ${i.title} at this company came first`);
      if (x.state === 'to-rate') set(x, 'passed', `${i.title} at this company came first`);
    }
  };
  const applyTo = async (group) => {
    for (const i of group.filter((x) => x.state === 'to-apply' && (x.ok || r.send !== false)).sort((a, b) => b.score - a.score)) {
      stopped();
      if (!i.ok && met()) return; // a yes from you counts whatever the goal
      // Look again right before sending: your daily search or you may have applied meanwhile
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
        if (r.auto !== true && !i.ok) { set(i, 'ask'); first(i, group); break; }
        set(i, 'applying'); sending = true; step(j, `Applying to ${i.company}`);
        const sent = await do_.send(i, signal, (t) => t && step(j, `${t}: ${i.company}`));
        i.formUrl = sent.formUrl; i.questions = sent.questions;
        i.confirmation = sent.confirmation;
        if (sent.state === 'account') { // your rule: no job that takes a new account, and the company's other jobs take the same one
          for (const x of group.filter((y) => y === i || OPEN.has(y.state))) {
            set(x, x.num ? 'rated' : 'passed', 'Needs a new account');
            if (x.num) await do_.status({ num: x.num, status: 'SKIP', note: 'needs a new account to apply', expect: 'Evaluated' });
          }
          break;
        }
        set(i, sent.state, sent.state === 'applied' ? '' : sent.reason);
        if (sent.state === 'applied') {
          const ok = await do_.status({ num: i.num, status: 'Applied', note: 'applied by the dashboard run', expect: 'Evaluated' });
          if (!ok.ok) set(i, 'applied', 'Sent, but your job list still says Evaluated. Change its status to Applied yourself.');
        } else if (sent.state === 'closed') await do_.status({ num: i.num, status: 'Discarded', note: 'posting closed', expect: 'Evaluated' });
        if (sent.state !== 'closed') do_.outcome(i, sent);
      } catch (e) {
        if (i.state === 'applied') throw e; // it was sent: whatever failed after that doesn't change it
        const limit = e instanceof UsageLimit || e === broken;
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
        first(i, group);
        break;
      }
    }
  };
  // You said yes to a job: it goes next, whatever else the run is doing
  now.stop = (e) => { broken ??= e; };
  now.send = (i) => {
    i.ok = true; set(i, 'to-apply');
    const sent = applying(() => applyTo([i])).then(() => '', (e) => { if (!signal.aborted) broken ??= e; return e.message; }).then((why) => {
      if (i.state === 'to-apply') { i.ok = false; set(i, 'ask', signal.aborted ? '' : why); } // not sent, so ask again
      now.sending.delete(sent);
    });
    now.sending.add(sent);
  };
  if (only) return now.send(only);

  // 1. Find. The jobs already waiting for these countries count too, so a board that is down doesn't end the run.
  r.stage = 'find'; keep();
  try { const s = await do_.scan(j, codes); r.added = s.added; r.failed = s.failed; } catch (e) { stopped(); r.scanError = e.message; }
  stopped();
  const known = new Set([...r.items.map((i) => postingKey(i.url)), ...do_.state().rows.filter((x) => x.url).map((x) => postingKey(x.url))]);
  const had = taken();
  let fresh = 0;
  for (const i of pipeline({ places: codes, limit: Infinity }).items) {
    if (known.has(postingKey(i.url)) || (passed[i.url] && (r.daily || !passed[i.url].failed))) continue;
    if (r.daily && (blocked(i) || had.has(companyKey(i.company)))) continue; // they would use up the day's reading
    if (r.daily && fresh++ >= A_DAY) break; // the newest come first; the rest wait for tomorrow
    known.add(postingKey(i.url));
    r.items.push({ url: i.url, company: i.company, title: i.title, location: i.location, state: 'found', why: '' });
  }

  // 2. The quick look
  r.stage = 'look'; step(j, 'Reading the postings'); keep();
  const applied = taken();
  // A stopped run from before postings were read one by one gets its quick look again
  const found = r.items.filter((i) => i.state === 'found' || (i.state === 'to-rate' && !i.looked));
  for (const i of found) i.state = 'found';
  for (const i of found) {
    if (blocked(i)) set(i, 'passed', 'on your do-not-apply list');
    else if (applied.has(companyKey(i.company))) set(i, 'passed', 'you already applied to this company, or its form waits on you');
  }
  const look = found.filter((i) => i.state === 'found');
  const seen = (i, said) => {
    i.looked = true; i.refused = Boolean(said.refused);
    const why = said.closed ? 'no longer open' : said.why || '';
    if (said.closed || (!said.refused && !said.rate)) { set(i, 'passed', why); later(i, why); } else set(i, 'to-rate', why);
  };
  for (let n = 0; n < look.length; n += BATCH) {
    stopped();
    const part = look.slice(n, n + BATCH);
    step(j, `Reading the postings (${Math.min(n + BATCH, look.length)} of ${look.length})`);
    const said = await do_.look(part, signal);
    part.forEach((i, k) => seen(i, said[k]));
  }

  // 3. Rate, then apply, a company at a time: it gets one application, for its best-rated job
  r.stage = 'rate'; keep();
  const companies = new Map();
  for (const i of r.items) if (OPEN.has(i.state)) companies.set(companyKey(i.company) || i.url, [...(companies.get(companyKey(i.company) || i.url) || []), i]);
  const REFUSES = 'The site refuses to be read by a program. Open it yourself.';
  const again = (i) => reading(async () => {
    if (i.state !== 'to-rate') return; // its site said no again while this one waited
    stopped();
    step(j, `Reading the posting of ${i.company}`);
    try { seen(i, (await do_.look([i], signal, true))[0]); } catch (e) {
      if (signal.aborted || e instanceof UsageLimit) throw e;
      return set(i, 'failed', e.message); // one posting's trouble doesn't end the run
    }
    // A site that still says no after a rest won't say yes to its other postings
    if (i.refused) for (const x of r.items) if (x.refused && x.state === 'to-rate' && new URL(x.url).host === new URL(i.url).host) set(x, 'failed', REFUSES);
  });
  const doCompany = async (group) => {
    for (const i of group) {
      if (met()) return;
      // A great match is applied to at once; the company's other jobs then need no rating
      if (group.some((x) => x.state === 'to-apply' && x.score >= GREAT)) await applying(() => applyTo(group));
      if (i.state !== 'to-rate') continue;
      stopped();
      if (i.refused) { await again(i); if (i.state !== 'to-rate') continue; stopped(); }
      set(i, 'rating'); step(j, `Rating ${i.company}`);
      try {
        i.report = await do_.rate(Object.create(j), i); // its own last words, the run's steps
        const row = rowOf(i);
        if (!row) { set(i, 'failed', 'The posting could not be read, so it has no rating.'); continue; }
        Object.assign(i, { num: row.num, score: parseFloat(row.score) || null, company: row.company || i.company, title: row.role || i.title });
        const no = whyNot(row, taken(), blocked);
        set(i, no ? 'rated' : r.send === false ? 'ready' : 'to-apply', no || '');
      } catch (e) {
        if (signal.aborted || e instanceof UsageLimit || /usage limit/i.test(e.message)) { set(i, 'to-rate'); throw e; }
        set(i, 'failed', e.message);
      }
    }
    if (group.some((x) => x.state === 'to-apply')) await applying(() => applyTo(group));
  };
  // Rated already, then readable, then sites that refused (left alone the longest), then VDAB: mostly
  // agencies that don't name the employer, which career-ops often won't rate
  const rank = (g) => (g.some((i) => i.state === 'to-apply') ? 0 : g.every((i) => vdabId(i.url)) ? 3 : g.some((i) => i.refused) ? 2 : 1);
  const todo = [...companies.values()].sort((a, b) => rank(a) - rank(b));
  await Promise.all(Array.from({ length: SIDE }, async () => {
    try { while (todo.length && !broken && !met()) await doCompany(todo.shift()); } catch (e) { broken ??= e; }
  }));
  if (broken) throw broken;
  // What a daily search couldn't read or rate rests a week, or it would take each day's place again
  if (r.daily) for (const i of r.items) if (i.state === 'failed' && !i.num) later(i, i.why, { failed: true });
  r.met = met();
}

const remembered = () => {
  const { last, passed = {} } = saved();
  for (const [url, p] of Object.entries(passed)) if (Date.now() - p.at > (p.failed ? 7 : 30) * DAY) delete passed[url];
  return { last, passed };
};
// What waits on you stays listed, whichever run it came from, until your job list says it's settled
const waits = () => { const { rows } = state(); return (i) => WAITING.has(i.state) && rows.some((x) => x.num === i.num && x.status === 'Evaluated'); };
function go(j, codes, passed, ready = async () => {}) {
  j.run.auto = sendsAlone();
  current = { j, passed };
  ready().then(() => run(j, codes, passed, steps)).then(() => finish(j, {}), (e) => {
    fail(j, e instanceof UsageLimit || /usage limit/i.test(e.message) ? new Error('Your Claude plan has reached its limit for now. Press the button again later to go on from here.') : e);
  }).finally(() => save(j, passed));
  return publicJob();
}

export function runCountries(codes) {
  if (!codes.length) throw Object.assign(new Error('Pick a country on the map first.'), { code: 409 });
  const missing = !DEMO && missingForApplying();
  if (missing) throw Object.assign(new Error(missing), { code: 409 });
  const { last, passed } = remembered();
  const j = begin('auto', `Find, rate and apply: ${placeNames(codes)}`, { places: codes });
  // What a stopped run for (some of) these countries left open goes first. The finished ones stay
  // for the count, and a failed one isn't rated again until a new run.
  const wait = waits(), same = last?.meta?.places?.length && last.meta.places.every((c) => codes.includes(c));
  j.run = { stage: 'find', items: unfinished(last?.run?.items || []).filter((i) => wait(i) || (same && (OPEN.has(i.state) || i.state === 'found' || (last.state !== 'done' && ['passed', 'rated', 'applied', 'closed', 'failed'].includes(i.state))))) };
  return go(j, codes, passed);
}

/** The daily search (daily.mjs): the same run over your whole search, up to a goal. It sends
 *  applications only with `send`; without it, good matches are left in your list for you. */
export function runDaily({ goal, send }) {
  const missing = send && !DEMO && missingForApplying();
  if (missing) throw Object.assign(new Error(missing), { code: 409 });
  const { last, passed } = remembered();
  const j = begin('auto', 'Daily search', { places: [], daily: true });
  const wait = waits(), carry = last?.meta?.daily && last.run;
  const left = (i) => (i.state === 'to-apply' ? send : OPEN.has(i.state) || i.state === 'found');
  // Going on with today's stopped search keeps its finished jobs in the count
  const today = carry && last.state !== 'done' && new Date(last.startedAt).toDateString() === new Date().toDateString();
  j.run = { stage: 'find', daily: true, goal, send: Boolean(send),
    items: unfinished(last?.run?.items || []).filter((i) => wait(i) || (carry && (left(i) || (today && !OPEN.has(i.state) && !WAITING.has(i.state))))) };
  // Nobody is watching: without a working AI every job would fail one by one, so check it first
  return go(j, [], passed, DEMO ? undefined : async () => { step(j, 'Starting the AI engine'); await startEngine(); await pickCli(); });
}

/** Your answer to a job that waits for your yes. */
export function answer(num, yes) {
  const { j: was, passed } = current || {}, i = was?.run?.items.find((x) => x.num === num && x.state === 'ask');
  if (!i) throw Object.assign(new Error('This application is no longer waiting for your answer.'), { code: 409 });
  if (!yes) { Object.assign(i, { state: 'rated', why: 'you said no', at: Date.now() }); save(was, passed); return jobNow(); }
  const now = live.get(was.run);
  if (now) { now.send(i); return jobNow(); }
  const missing = !DEMO && missingForApplying();
  if (missing) throw Object.assign(new Error(missing), { code: 409 });
  // The run is over: a short one sends this job and leaves the rest as it was
  const j = begin('auto', was.title, was.meta), { stage } = was.run;
  j.run = was.run; j.run.stage = 'rate';
  current = { j, passed };
  run(j, [], passed, steps, undefined, i).catch((e) => step(j, e.message)).finally(() => {
    j.run.stage = stage;
    if (was.state === 'done') finish(j, {}); else fail(j, new Error(was.error || 'Stopped.'));
    save(j, passed);
  });
  return jobNow();
}

/** The task the page shows. Another task doesn't hide a run with applications waiting for your yes. */
export function jobNow() {
  const j = publicJob();
  return j && j.kind !== 'auto' && current?.j.run?.items.some((i) => i.state === 'ask') ? { ...j, asking: shape(current.j) } : j;
}
