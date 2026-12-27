#!/usr/bin/env node
// Local job search dashboard for career-ops.
//   node job-dashboard/server.mjs [--demo] [--no-open]   → http://localhost:4321
//
// This file is the HTTP layer: it answers only this machine, and every change comes as
// same-origin JSON from the page. The work lives in lib/:
//   context.mjs   where things are (data folder, checkout, demo mode) and shared helpers
//   tracker.mjs   the job list, documents, replies and follow-ups; status writes and archiving
//   settings.mjs  the Settings panel, source switches and the setup checklist
//   search.mjs    what you're looking for (profile.yml, portals.yml, _profile.md) and jobs to rate
//   followups.mjs a follow-up marked done or skipped, written to follow-ups.md
//   engine.mjs    long tasks: find jobs, rate a job, make a CV, read a CV
//   auto.mjs      find, rate and apply for the countries picked on the map, in one run
//   daily.mjs     the same run every day at a time you choose, up to a goal
//   apply.mjs     the CV, letter and form for one job; ai.mjs asks the AI for them
//   demo-run.mjs  the pretend run of the demo
// The page itself is public/index.html, app.css and app.js.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, existsSync, statSync, createReadStream } from 'node:fs';
import { join, resolve, dirname, sep, extname } from 'node:path';
import { resolveTrackerPath } from '../path-resolver.mjs';
import { DEMO, ROOT, PORT, PUBLIC, read } from './lib/context.mjs';
import { STATES, state, parseReport, setStatus, closeStale, staleDays } from './lib/tracker.mjs';
import { markFollowup } from './lib/followups.mjs';
import { settings, togglePortal, setup, resetSetup } from './lib/settings.mjs';
import { pipeline, saveSearch, searchSettings, rulesState } from './lib/search.mjs';
import { REGIONS } from './lib/regions.mjs';
import { placeWords } from './lib/places.mjs';
import { aiStatus, installEngine, runAi, runScan, stopJob, publicJob, importCv, saveCv } from './lib/engine.mjs';
import { answer, jobNow, runCountries, sendsAlone, setSendsAlone } from './lib/auto.mjs';
import { dailyState, saveDaily, resumeDaily, startDaily } from './lib/daily.mjs';

const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
// Only JSON from this page: a form or script on another website can't send it
const sameOrigin = (req) => {
  const origin = req.headers.origin;
  return Boolean(origin) && HOSTS.has(origin.replace(/^http:\/\//, '')) && String(req.headers['content-type']).startsWith('application/json');
};
function readJson(req, limit = 4096) {
  return new Promise((done, fail) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { body += c; if (body.length > limit) { fail(new Error('too large')); req.destroy(); } });
    req.on('end', () => { try { done(JSON.parse(body)); } catch { fail(new Error('bad json')); } });
    req.on('error', fail);
  });
}

/** The country and region codes in a list sent by the page; anything else is dropped. */
const areas = (list) => [...new Set(Array.isArray(list) ? list : [])].filter((c) => placeWords(c));

const PAGE = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.css': ['app.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/map.js': ['map.js', 'text/javascript; charset=utf-8'],
  '/daily.js': ['daily.js', 'text/javascript; charset=utf-8'],
  '/run.js': ['run.js', 'text/javascript; charset=utf-8'],
  '/world-map.json': ['world-map.json', 'application/json'],
  ...Object.fromEntries([...new Set([...REGIONS.keys()].map((r) => r.slice(0, 2)))].map((c) => [`/regions/${c}.json`, [`regions/${c}.json`, 'application/json']])),
  '/favicon.svg': ['favicon.svg', 'image/svg+xml'],
  '/schibsted-grotesk.woff2': ['schibsted-grotesk.woff2', 'font/woff2'],
};
const TYPES = { '.pdf': 'application/pdf', '.md': 'text/plain; charset=utf-8', '.tex': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8' };
const SERVABLE = ['output', 'reports', 'jds'];

createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  // Only answer requests addressed to this machine by name, so a web page can't
  // read your job data through DNS rebinding.
  if (!HOSTS.has(String(req.headers.host).toLowerCase())) { res.writeHead(421); return res.end('Misdirected request'); }
  try {
    const page = PAGE[url.pathname];
    if (page) {
      res.writeHead(200, { 'content-type': page[1], 'cache-control': 'no-store' });
      return res.end(readFileSync(join(PUBLIC, page[0])));
    }
    if (url.pathname === '/api/state') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify({ ...state(), sendsAlone: sendsAlone() }));
    }
    if (url.pathname === '/api/setup') {
      return setup().then((v) => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)); });
    }
    if (url.pathname === '/api/settings') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify(settings()));
    }
    if (url.pathname === '/api/report') {
      const p = resolve(ROOT, url.searchParams.get('p') || '');
      const text = p.startsWith(join(ROOT, 'reports') + sep) ? read(p) : null;
      if (text == null) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify(parseReport(text)));
    }
    if (url.pathname === '/api/stale') {
      const days = staleDays(url.searchParams.get('days') || 60);
      if (!days) { res.writeHead(400); return res.end(); }
      return closeStale(days, false).then((out) => {
        res.writeHead(out.ok ? 200 : 500, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end(JSON.stringify(out.ok ? { days, candidates: (out.candidates || []).map(({ num, company, role, ageDays }) => ({ num, company, role, ageDays })), skipped: (out.skipped || []).length } : { message: out.message }));
      });
    }
    if (url.pathname === '/api/archive' && req.method === 'POST') {
      if (!sameOrigin(req)) { res.writeHead(403); return res.end(); }
      if (DEMO) { res.writeHead(403, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: false, message: 'this is the demo, so archiving is off' })); }
      return readJson(req).then(async (b) => {
        const days = staleDays(b.days);
        if (!days) { res.writeHead(400); return res.end(); }
        const out = await closeStale(days, true);
        res.writeHead(out.ok ? 200 : 409, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: out.ok, closed: out.metadata?.closed ?? 0, message: out.message }));
      }, () => { res.writeHead(400); res.end(); });
    }
    if (url.pathname === '/api/toggle' && req.method === 'POST') {
      if (!sameOrigin(req)) { res.writeHead(403); return res.end(); }
      if (DEMO) { res.writeHead(403, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: false, message: 'this is the demo, so settings can\'t be changed' })); }
      return readJson(req).then((b) => {
        const error = typeof b.name === 'string' && typeof b.enabled === 'boolean' ? togglePortal(b.list, b.name, b.enabled) : 'bad request';
        res.writeHead(error ? 409 : 200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(error ? { ok: false, message: error } : { ok: true }));
      }, () => { res.writeHead(400); res.end(); });
    }
    if (url.pathname === '/api/status' && req.method === 'POST') {
      // Same-origin JSON only, so no other site can change your tracker.
      if (!sameOrigin(req)) { res.writeHead(403); return res.end(); }
      return readJson(req).then(async (b) => {
        const labels = STATES.map((s) => s.label);
        const num = Number(b.num);
        const note = typeof b.note === 'string' ? b.note.replace(/\s*[\r\n|]+\s*/g, ' ').trim().slice(0, 300) : '';
        if (!Number.isInteger(num) || num < 1 || (!b.undo && !labels.includes(b.status))) { res.writeHead(400); return res.end(JSON.stringify({ ok: false, message: 'Unknown job or status' })); }
        const out = await setStatus({ num, status: b.status, note, expect: labels.includes(b.expect) ? b.expect : null, undo: Boolean(b.undo) });
        res.writeHead(out.ok ? 200 : out.code === 4 ? 503 : 409, { 'content-type': 'application/json' });
        res.end(JSON.stringify(out));
      }, () => { res.writeHead(400); res.end(); });
    }
    // ── Actions: find jobs, rate a job, tailor a CV, import a CV, search settings ──
    const json = (code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body ?? null)); };
    const failed = (e) => json(e.code === 409 ? 409 : 500, { ok: false, message: e.message });
    if (url.pathname === '/api/job') return json(200, jobNow());
    if (url.pathname === '/api/daily' && req.method === 'GET') return json(200, dailyState());
    if (url.pathname === '/api/ai') return aiStatus().then((v) => json(200, v), failed);
    if (url.pathname === '/api/pipeline') {
      const fresh = url.searchParams.get('new') === '1' ? publicJob()?.result?.urls || [] : null;
      return json(200, pipeline({ q: url.searchParams.get('q') || '', offset: Number(url.searchParams.get('offset')) || 0, urls: fresh, places: areas((url.searchParams.get('places') || '').split(',')) }));
    }
    if (url.pathname === '/api/search' && req.method === 'GET') return rulesState().then((rules) => json(200, { ...searchSettings(), rules }), failed);
    if (url.pathname === '/api/followup' && req.method === 'POST') {
      if (!sameOrigin(req)) { res.writeHead(403); return res.end(); }
      if (DEMO) return json(403, { ok: false, message: 'this is the demo, so follow-ups can\'t be changed' });
      return readJson(req).then((b) => {
        const row = ['done', 'skip'].includes(b?.action) && state().rows.find((r) => r.num === Number(b.num));
        return row ? markFollowup(row, b.action, b.undo === true).then((out) => json(out.ok ? 200 : 409, out), failed) : json(400, { ok: false, message: 'Unknown job' });
      }, () => json(400, { ok: false, message: 'Bad request' }));
    }
    const ACTIONS = ['/api/ai/install', '/api/job/stop', '/api/find', '/api/auto', '/api/auto/answer', '/api/auto/choice', '/api/daily', '/api/daily/resume', '/api/rate', '/api/tailor', '/api/search', '/api/cv/import', '/api/cv/save'];
    if (ACTIONS.includes(url.pathname) && req.method === 'POST') {
      // Same-origin JSON only: no other website can start a run or change your files.
      if (!sameOrigin(req)) { res.writeHead(403); return res.end(); }
      // In the demo only the pretend run works, with answering and stopping it
      if (DEMO && !['/api/auto', '/api/auto/answer', '/api/job/stop'].includes(url.pathname)) return json(403, { ok: false, message: 'this is the demo, so these buttons are off. Run the dashboard without --demo to use them.' });
      return readJson(req, url.pathname === '/api/cv/import' ? 15e6 : 200e3).then(async (b) => {
        try {
          if (url.pathname === '/api/ai/install') return json(200, installEngine());
          if (url.pathname === '/api/job/stop') return json(200, stopJob());
          if (url.pathname === '/api/find') return json(200, runScan(areas(b?.places)));
          if (url.pathname === '/api/auto') return json(200, runCountries(areas(b?.places)));
          if (url.pathname === '/api/auto/answer') {
            if (!Number.isInteger(b?.num) || typeof b.yes !== 'boolean') return json(400, { ok: false, message: 'Unknown job' });
            return json(200, answer(b.num, b.yes));
          }
          if (url.pathname === '/api/auto/choice') return json(200, setSendsAlone(b?.auto === true));
          if (url.pathname === '/api/daily') { resetSetup(); return json(200, saveDaily(b)); }
          if (url.pathname === '/api/daily/resume') return json(200, resumeDaily());
          if (url.pathname === '/api/rate') {
            const input = typeof b.input === 'string' ? b.input.trim() : '';
            if (input.length < 12 || input.length > 60000) return json(400, { ok: false, message: 'Paste the job link, or the whole job description.' });
            if (/^\S+$/.test(input) && !/^https?:\/\//i.test(input)) return json(400, { ok: false, message: 'That link should start with https://' });
            // Name the job when a scan found it; otherwise the site it's on
            const isUrl = /^https?:\/\//i.test(input);
            const found = isUrl && pipeline({ urls: [input] }).items[0];
            let site = '';
            try { site = isUrl ? new URL(input).hostname.replace(/^www\./, '') : ''; } catch { /* not a valid link */ }
            const title = found ? `Rate ${found.company}: ${found.title}`.slice(0, 90) : site ? `Rate a job on ${site}` : 'Rate a pasted job';
            return json(200, runAi('evaluate', input, title));
          }
          if (url.pathname === '/api/tailor') {
            const row = state().rows.find((r) => r.num === Number(b.num));
            const reportNum = row?.report?.match(/reports\/(\d+)-/)?.[1];
            if (!reportNum) return json(400, { ok: false, message: 'This job has no evaluation yet. Rate it first.' });
            return json(200, runAi('pdf', reportNum, `Make a CV for ${row.company}`, { num: row.num }));
          }
          if (url.pathname === '/api/search') { resetSetup(); return json(200, await saveSearch(b)); }
          if (url.pathname === '/api/cv/import') {
            const text = typeof b.text === 'string' ? b.text.trim() : '';
            const file = typeof b.data === 'string' ? Buffer.from(b.data, 'base64') : null;
            if (!text && !file?.length) return json(400, { ok: false, message: 'Choose your CV file, or paste its text.' });
            if (file && file.length > 10e6) return json(413, { ok: false, message: 'That file is too large. Choose a CV under 10 MB.' });
            return json(200, await importCv({ text, file, filename: String(b.filename || 'cv').slice(0, 120), type: String(b.type || '') }));
          }
          if (url.pathname === '/api/cv/save') {
            if (typeof b.markdown !== 'string' || !b.markdown.trim() || !b.base) return json(400, { ok: false, message: 'Nothing to save.' });
            resetSetup();
            return json(200, await saveCv(b.markdown, { hash: String(b.base.hash || ''), exists: Boolean(b.base.exists) }));
          }
        } catch (e) { return failed(e); }
      }, () => json(400, { ok: false, message: 'Bad request' }));
    }
    if (url.pathname === '/api/reveal' && req.method === 'POST') {
      // Opens the file manager with the file selected. Same-origin only, so other sites can't trigger it.
      const origin = req.headers.origin;
      if (!origin || !HOSTS.has(origin.replace(/^http:\/\//, ''))) { res.writeHead(403); return res.end(); }
      const p = resolve(ROOT, url.searchParams.get('p') || '');
      const allowed = p.startsWith(join(ROOT, 'output') + sep) || Object.values(SETTINGS_FILES).some((f) => p === join(ROOT, f));
      if (!allowed || !existsSync(p)) { res.writeHead(404); return res.end('Not found'); }
      if (process.platform === 'win32') spawn('explorer.exe', [`/select,${p}`], { detached: true, stdio: 'ignore' }).unref();
      else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', process.platform === 'darwin' ? ['-R', p] : [dirname(p)], { detached: true, stdio: 'ignore' }).unref();
      res.writeHead(204); return res.end();
    }
    if (url.pathname === '/file') {
      const p = resolve(ROOT, url.searchParams.get('p') || '');
      const inside = SERVABLE.some((d) => p.startsWith(join(ROOT, d) + sep));
      if (!inside || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); return res.end('Not found'); }
      const type = TYPES[extname(p).toLowerCase()] || 'application/octet-stream';
      const headers = { 'content-type': type, 'x-content-type-options': 'nosniff' };
      // HTML from output/ or jds/ is shown, never run: no scripts, no access to this page.
      // (PDFs are left alone: a sandboxed PDF won't open in Chrome's viewer.)
      if (type.startsWith('text/html')) headers['content-security-policy'] = 'sandbox';
      res.writeHead(200, headers);
      return createReadStream(p).pipe(res);
    }
    res.writeHead(404); res.end('Not found');
  } catch (err) {
    // A route that already started its answer can't switch to an error page
    if (!res.headersSent) res.writeHead(500);
    res.end(String(err.message));
  }
})
  .on('error', (err) => {
    console.error(err.code === 'EADDRINUSE'
      ? `Port ${PORT} is already in use. Is the dashboard already running? Open http://localhost:${PORT}, or set the PORT environment variable to use another port.`
      : err.message);
    process.exit(1);
  })
  .listen(PORT, '127.0.0.1', () => {
    startDaily();
    const tracker = resolveTrackerPath(ROOT);
    console.log(`Job dashboard: http://localhost:${PORT}`);
    console.log(DEMO ? 'Demo mode: made-up sample data. Run without --demo to see your own.' : `Data folder:   ${ROOT}`);
    if (!existsSync(tracker)) console.log(`No tracker yet at ${tracker}. Jobs show up once career-ops evaluates its first one.`);
    // Open the page, unless asked not to (--no-open, or NO_OPEN / CI set)
    if (process.argv.includes('--no-open') || process.env.NO_OPEN || process.env.CI) return;
    const url = `http://localhost:${PORT}`;
    const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]]
      : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    try { spawn(cmd, args, { stdio: 'ignore', detached: true, windowsVerbatimArguments: process.platform === 'win32' }).on('error', () => {}).unref(); } catch { /* no browser to open */ }
  });