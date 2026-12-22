// The buttons that start long tasks: find new jobs (career-ops' scan.mjs), and rate a job,
// make a CV and read a CV, which run in career-ops' own web app (web/). That app decides
// which tools the AI may use on each kind of run and writes the results itself, so the
// dashboard never hands the AI more than career-ops does. One task runs at a time; it is
// kept here, so a page reload doesn't lose it.
import { spawn } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CODE, ROOT, PORT, last } from './context.mjs';

const WEB = join(CODE, 'web');
const ENGINE_PORT = Number(process.env.ENGINE_PORT) || PORT + 1;
const ENGINE = `http://127.0.0.1:${ENGINE_PORT}`;

// ── The AI engine: career-ops' web app ──
const installed = () => existsSync(join(WEB, 'node_modules', 'next')) && existsSync(join(WEB, '.next', 'BUILD_ID'));
let engine = null; // { proc, ready: Promise<void>, log: string[] }
let install = null; // { state: 'running'|'done'|'error', step, error }

async function alive() {
  try { const r = await fetch(`${ENGINE}/api/version`, { signal: AbortSignal.timeout(1500) }); return r.ok; } catch { return false; }
}
function startEngine() {
  if (engine) return engine.ready;
  if (!installed()) return Promise.reject(new Error('The AI part is not installed yet. Open “Rate a job” to install it.'));
  const log = [];
  // Newer career-ops starts the app through web/server.mjs (it picks the safe bind); older
  // releases run next directly, so bind it to this machine only ourselves.
  const args = existsSync(join(WEB, 'server.mjs'))
    ? ['server.mjs', 'start', '-p', String(ENGINE_PORT)]
    : [join(WEB, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-H', '127.0.0.1', '-p', String(ENGINE_PORT)];
  const proc = spawn(process.execPath, args, {
    cwd: WEB, env: { ...process.env, CAREER_OPS_ROOT: ROOT, NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  const keep = (c) => { log.push(...String(c).split(/\r?\n/).filter(Boolean)); log.splice(0, Math.max(0, log.length - 40)); };
  proc.stdout.on('data', keep); proc.stderr.on('data', keep);
  const ready = (async () => {
    for (let i = 0; i < 180; i++) {
      if (proc.exitCode !== null) throw new Error(`The AI engine stopped: ${log.at(-1) || 'no message'}`);
      if (await alive()) return;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('The AI engine did not start within 90 seconds.');
  })();
  engine = { proc, ready, log };
  proc.on('exit', () => { if (engine?.proc === proc) engine = null; });
  ready.catch(() => { proc.kill(); if (engine?.proc === proc) engine = null; });
  return ready;
}
process.on('exit', () => engine?.proc.kill());
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));

async function engineJson(path, init) {
  await startEngine();
  const res = await fetch(`${ENGINE}${path}`, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || body.message || `The AI engine answered ${res.status}`);
  return body;
}

// The AI tool the person has (Claude Code, Codex, Gemini…), as career-ops' web app detects it
async function pickCli() {
  const { clis = [], remembered } = await engineJson('/api/clis');
  const have = clis.filter((c) => c.installed);
  const cli = have.find((c) => c.id === remembered) || have.find((c) => c.id === 'claude') || have[0];
  if (!cli) throw new Error('No AI tool found. Install Claude Code (or another supported AI tool), sign in once, then try again.');
  return cli;
}

export async function aiStatus() {
  const base = { installed: installed(), install, running: Boolean(engine) };
  if (!base.installed || !engine) return base;
  try { await engine.ready; const { clis = [] } = await engineJson('/api/clis'); return { ...base, ready: true, clis: clis.filter((c) => c.installed).map((c) => c.name) }; }
  catch (e) { return { ...base, error: e.message }; }
}

// One-time install of the web app's packages, for people who skipped it in the installer
export function installEngine() {
  if (install?.state === 'running') return install;
  install = { state: 'running', step: 'Downloading packages (a few minutes)' };
  const npm = (args) => new Promise((done, fail) => {
    const p = spawn('npm', args, { cwd: WEB, shell: process.platform === 'win32', stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let err = ''; p.stderr.on('data', (c) => { err = (err + c).slice(-4000); });
    p.on('error', fail);
    p.on('exit', (code) => (code === 0 ? done() : fail(new Error(last(err) || `npm ${args[0]} failed`))));
  });
  (async () => {
    try {
      await npm(['ci', '--no-audit', '--no-fund']);
      install.step = 'Building (a minute or two)';
      await npm(['run', 'build']);
      install = { state: 'done', step: 'Installed' };
    } catch (e) { install = { state: 'error', step: 'Failed', error: e.message }; }
  })();
  return install;
}

// ── Jobs: one long task at a time, kept here so a page reload doesn't lose it ──
let job = null;
const TOOL_WORDS = { WebFetch: 'Reading the job posting', WebSearch: 'Looking up the company', Read: 'Reading your CV and profile', Glob: 'Reading your career-ops files', Grep: 'Reading your career-ops files', Bash: 'Running a career-ops check' };
export const publicJob = () => job && { id: job.id, kind: job.kind, title: job.title, meta: job.meta, state: job.state, steps: job.steps.slice(-6), startedAt: job.startedAt, endedAt: job.endedAt, error: job.error, result: job.result };

function begin(kind, title, meta = null) {
  if (job?.state === 'running') { const e = new Error(`Wait for “${job.title}” to finish first.`); e.code = 409; throw e; }
  job = { id: Date.now(), kind, title, meta, state: 'running', steps: [], startedAt: Date.now(), abort: new AbortController() };
  return job;
}
const step = (j, text) => { if (text && j.steps.at(-1) !== text) j.steps.push(text); };
const finish = (j, result) => { j.state = 'done'; j.result = result; j.endedAt = Date.now(); step(j, 'Done'); };
const fail = (j, e) => { j.state = j.abort.signal.aborted ? 'stopped' : 'error'; j.error = j.abort.signal.aborted ? 'Stopped.' : e.message; j.endedAt = Date.now(); };

// kind: 'evaluate' (input: a posting URL or its text) or 'pdf' (input: the report number)
export function runAi(kind, input, title, meta) {
  const j = begin(kind, title, meta);
  (async () => {
    try {
      step(j, 'Starting the AI engine');
      await startEngine();
      const cli = await pickCli();
      step(j, `Asking ${cli.name}`);
      const reports = () => { try { return readdirSync(join(ROOT, 'reports')).filter((n) => /^\d+-.*\.md$/.test(n)); } catch { return []; } };
      const before = new Set(reports());
      const res = await fetch(`${ENGINE}/api/run`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: j.abort.signal,
        body: JSON.stringify({ kind, input, cliId: cli.id }),
      });
      if (!res.ok) { const b = await res.json().catch(() => ({})); throw new Error(b.error || b.message || `The AI engine answered ${res.status}`); }
      let buf = '', done = null, error = null, wrote = false;
      const decoder = new TextDecoder();
      for await (const chunk of res.body) {
        buf += decoder.decode(chunk, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
          let ev; try { ev = JSON.parse(line); } catch { continue; }
          if (ev.type === 'status') step(j, String(ev.label || '').replace(/…$/, ''));
          else if (ev.type === 'tool') step(j, TOOL_WORDS[ev.name] || 'Working');
          else if (ev.type === 'text' && !wrote) { wrote = true; step(j, kind === 'pdf' ? 'Writing your tailored CV' : 'Writing the evaluation'); }
          else if (ev.type === 'error') error ??= plainError(ev.msg); // the first error is the cause; later ones follow from it
          else if (ev.type === 'done') done = ev;
        }
      }
      if (error || !done) throw new Error(error || 'The AI run ended without a result.');
      // The engine names no report number, so find the evaluation this run wrote
      const made = reports().filter((n) => !before.has(n)).sort().pop();
      finish(j, { report: made ? `reports/${made}` : null });
    } catch (e) { fail(j, e); }
  })();
  return publicJob();
}

// Find new jobs: career-ops' zero-token scanner over the job boards in portals.yml
export function runScan() {
  const j = begin('scan', 'Find new jobs');
  step(j, 'Checking your job boards and companies');
  const p = spawn(process.execPath, [join(CODE, 'scan.mjs'), '--json', '--quiet'], {
    cwd: CODE, env: { ...process.env, CAREER_OPS_ROOT: ROOT }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  j.abort.signal.addEventListener('abort', () => p.kill());
  let out = '', err = '';
  p.stdout.on('data', (c) => { out += c; });
  p.stderr.on('data', (c) => { err = (err + c).slice(-8000); });
  const timer = setTimeout(() => p.kill(), 20 * 60 * 1000);
  p.on('exit', () => {
    clearTimeout(timer);
    let receipt = null;
    for (const l of out.split(/\r?\n/).reverse()) { try { const x = JSON.parse(l); if (x?.version?.startsWith('careerops.scan.receipt')) { receipt = x; break; } } catch { /* not the receipt */ } }
    if (!receipt) return fail(j, new Error(last(err) || 'The scan stopped without a result.'));
    finish(j, { added: receipt.added, urls: receipt.added_urls || [], scanned: receipt.scanned, failed: (receipt.failed_boards || []).length });
  });
  p.on('error', (e) => fail(j, e));
  return publicJob();
}

// The engine's errors, in words a non-technical person can act on
function plainError(msg) {
  // Warnings come before the error and use up the little text career-ops' web app passes on
  const m = String(msg || 'The AI run failed.').split(/\r?\n/).filter((l) => !l.startsWith('⚠')).join('\n').trim() || 'The AI run failed.';
  // The web app cuts the PDF step's message short, so the reason itself rarely arrives
  if (/fact check failed/i.test(m) || /PDF generation failed/i.test(m)) return 'The tailored CV was written, but career-ops stopped before making the PDF. Usually that is its fact check: the new CV said something it could not match to your cv.md, so nothing was saved. Try again: each run writes the CV fresh.';
  if (/authenticat|oauth|log ?in|sign ?in|api key/i.test(m)) return 'Your AI tool is not signed in. Open Claude Code (or your AI tool) once, sign in, then try again.';
  if (/rate limit|usage limit|quota|overloaded/i.test(m)) return 'Your AI account has hit its usage limit for now. Try again later.';
  return m;
}

export function stopJob() { if (job?.state === 'running') job.abort.abort(); return publicJob(); }

// ── Your CV: import a PDF, Word or text CV with the AI, then save it as cv.md ──
export async function importCv({ text, file, filename, type }) {
  const j = begin('cv', 'Read your CV');
  (async () => {
    try {
      step(j, 'Starting the AI engine');
      await startEngine();
      const cli = await pickCli();
      step(j, `Reading your CV with ${cli.name}`);
      let init;
      if (file) {
        const form = new FormData();
        form.set('cliId', cli.id);
        form.set('file', new Blob([file], { type: type || 'application/octet-stream' }), filename || 'cv');
        init = { method: 'POST', body: form, signal: j.abort.signal };
      } else {
        init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, cliId: cli.id }), signal: j.abort.signal };
      }
      const res = await fetch(`${ENGINE}/api/cv/ingest`, init);
      if (!res.ok) { const b = await res.json().catch(() => ({})); throw new Error(b.error || `The AI engine answered ${res.status}`); }
      const out = await res.text();
      if (/<<cv:error>>/.test(out)) throw new Error('The AI could not read that file. Try another format, or paste the text.');
      const md = out.match(/<<cv:start>>\s*\n([\s\S]*?)\n\s*<<cv:end>>/)?.[1]?.trim();
      if (!md) throw new Error('The AI did not return a CV. Try again.');
      let seed = null;
      try { seed = JSON.parse(out.match(/<<cv:seed>>(\{.*\})/)?.[1] || 'null'); } catch { seed = null; }
      const cur = await engineJson('/api/cv');
      finish(j, { markdown: md, seed, base: { hash: cur.hash || '', exists: Boolean(cur.exists) } });
    } catch (e) { fail(j, e); }
  })();
  return publicJob();
}
export async function saveCv(content, base) {
  return engineJson('/api/cv', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content, expected: base }) });
}
