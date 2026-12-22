#!/usr/bin/env node
// Local job search dashboard.
//   node job-dashboard/server.mjs        → http://localhost:4321
// Reads the tracker, reports and output/ files. It writes only when you ask on the page:
// a status change (through career-ops' own set-status.mjs), archiving quiet applications
// (close-stale.mjs), switching a source on or off in portals.yml, saving your search
// settings, and the buttons in actions.mjs (find jobs, rate a job, tailor a CV, import a CV).

import { createServer } from 'node:http';
import { spawn, execFile } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, statSync, createReadStream, writeFileSync, renameSync } from 'node:fs';
import { join, resolve, dirname, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCareerOpsRoot, resolveTrackerPath } from '../path-resolver.mjs';
import { resolveColumns, parseTrackerRow, parseScore } from '../tracker-parse.mjs';
import { loadCanonicalStates, resolveCanonicalState, stripStatusDecoration } from '../tracker-utils.mjs';
import { load as loadYaml } from 'js-yaml';
import { createActions } from './actions.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
// --demo shows made-up sample data, so you can try the dashboard before setting anything up.
const DEMO = process.argv.includes('--demo');
if (DEMO) { process.env.CAREER_OPS_ROOT = join(HERE, 'demo'); delete process.env.CAREER_OPS_DATA_DIR; delete process.env.CAREER_OPS_TRACKER; }
const ROOT = getCareerOpsRoot();
// Imported here, after --demo picks the data folder: the module reads it on load.
const { analyzeFromContent, loadFollowupsEnabled } = await import('../followup-cadence.mjs');
const PORT = Number(process.env.PORT) || 4321;
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const actions = createActions({ ROOT, CODE: join(HERE, '..'), PORT });
const STATES = loadCanonicalStates(join(HERE, '..', 'templates', 'states.yml'));
// "applied", "**Aplicado**" or "Interview 2026-12-01" all read as the canonical label
const canonicalStatus = (s) => resolveCanonicalState(stripStatusDecoration(s), STATES) || s;

const read = (p) => { try { return readFileSync(p, 'utf8'); } catch { return null; } };
const rel = (p) => p.slice(ROOT.length + 1).split(sep).join('/');
const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const mdLinkTarget = (cell) => cell.match(/\]\(([^)]+)\)/)?.[1] ?? null;

// output/applications-*/<company>/ folders, keyed by report number from notes.md
function applicationFolders() {
  const out = join(ROOT, 'output');
  const byReport = new Map();
  const byCompany = new Map();
  if (!existsSync(out)) return { byReport, byCompany };
  for (const batch of readdirSync(out).filter((d) => d.startsWith('applications-')).sort()) {
    if (!statSync(join(out, batch)).isDirectory()) continue;
    for (const company of readdirSync(join(out, batch))) {
      const dir = join(out, batch, company);
      if (!statSync(dir).isDirectory()) continue;
      const file = (n) => (existsSync(join(dir, n)) ? rel(join(dir, n)) : null);
      const notes = read(join(dir, 'notes.md')) || '';
      const app = { folder: rel(dir), cv: file('cv.pdf'), cover: file('cover-letter.pdf'), notes: file('notes.md') };
      const num = notes.match(/reports\/(\d+)-/)?.[1];
      if (num) byReport.set(Number(num), app);
      byCompany.set(company, app);
    }
  }
  return { byReport, byCompany };
}

// Older tailored CVs live loose in output/: cv-<name>-<company>[-date].pdf
function looseCvs() {
  const out = join(ROOT, 'output');
  if (!existsSync(out)) return [];
  return readdirSync(out).filter((f) => /^cv-.*\.pdf$/i.test(f)).sort().map((f) => `output/${f}`);
}

function statusLog(trackerPath) {
  const text = read(join(dirname(trackerPath), 'status-log.tsv'));
  if (!text) return [];
  return text.split(/\r?\n/).filter(Boolean).map((l) => {
    const [num, date, from, to, source, note] = l.split('\t');
    return { num: Number(num), date, from, to, source, note };
  }).filter((e) => !Number.isNaN(e.num) && e.date && e.to).reduce((out, e) => {
    // A "-" line retracts that row's last change (set-status --undo): drop both.
    if (e.to === '-') { const i = out.findLastIndex((x) => x.num === e.num); if (i >= 0) out.splice(i, 1); return out; }
    out.push(e); return out;
  }, []);
}

function replies() {
  const text = read(join(ROOT, 'data', 'reply-candidates.json'));
  if (!text) return [];
  try {
    const j = JSON.parse(text);
    const list = Array.isArray(j) ? j : j?.candidates;
    return Array.isArray(list) ? list.filter((m) => m && typeof m === 'object') : [];
  } catch { return []; }
}

// Replies with no tracker_num (paste-reply.mjs, reply-watch.mjs): match the sender's domain
// to a company name, but only when exactly one company fits. Mail and ATS domains never match.
const SHARED_DOMAINS = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|proton|protonmail|gmx|web|t-online|greenhouse|greenhouse-mail|lever|hire|ashbyhq|workable|smartrecruiters|myworkday|workday|personio|recruitee|teamtailor|bamboohr|jobvite|icims|successfactors|linkedin|indeed|xing|stepstone)$/;
function matchByDomain(from, rows) {
  const domain = String(from || '').match(/@([^>\s]+)/)?.[1]?.toLowerCase();
  if (!domain) return null;
  const parts = domain.split('.').slice(0, -1);
  if (parts.some((l) => SHARED_DOMAINS.test(l))) return null;
  const labels = parts.map((l) => l.replace(/-/g, '')).filter((l) => l.length >= 3);
  const hits = rows.filter((r) => {
    const c = slug(r.company).replace(/-/g, '');
    if (c.length < 3) return false;
    return labels.some((l) => l === c || (Math.min(l.length, c.length) >= 5 && (l.startsWith(c) || c.startsWith(l))));
  });
  return new Set(hits.map((r) => r.company.toLowerCase())).size === 1 ? hits : null;
}

// Follow-ups that are due, from career-ops' own cadence rules (followup-cadence.mjs).
function dueFollowups(trackerPath) {
  try {
    const followupsPath = process.env.CAREER_OPS_FOLLOWUPS || join(ROOT, 'data', 'follow-ups.md');
    const result = analyzeFromContent(read(trackerPath) || '', read(followupsPath) || '', {
      enabled: loadFollowupsEnabled(),
      statusLogContent: read(join(dirname(trackerPath), 'status-log.tsv')) || '',
    });
    return (result.entries || [])
      .filter((e) => e.urgency === 'overdue' || e.urgency === 'urgent')
      .map((e) => ({ num: e.num, urgency: e.urgency, days: e.daysSinceApplication, followups: e.followupCount }));
  } catch { return []; }
}

// Status changes go through career-ops' own writer, set-status.mjs: locked, validated,
// logged to status-log.tsv. The dashboard never edits the tracker itself.
const SET_STATUS = join(HERE, '..', 'set-status.mjs');
function setStatus({ num, status, note, expect, undo }) {
  const args = [SET_STATUS, '--row', String(num)];
  if (undo) args.push('--undo');
  else {
    args.push(status, '--source', 'web', '--detach-jd-archive');
    if (expect) args.push('--expect-status', expect);
    if (note) args.push('--note', note);
  }
  args.push('--json');
  return new Promise((done) => {
    execFile(process.execPath, args, { cwd: join(HERE, '..'), env: { ...process.env, CAREER_OPS_ROOT: ROOT }, timeout: 30000 },
      (err, stdout, stderr) => {
        const code = err ? (typeof err.code === 'number' ? err.code : 1) : 0;
        const message = String(stderr || stdout || err?.message || '').trim().split(/\r?\n/).filter(Boolean).pop() || '';
        done({ ok: code === 0, code, message });
      });
  });
}
function readJson(req, limit = 4096) {
  return new Promise((done, fail) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { body += c; if (body.length > limit) { fail(new Error('too large')); req.destroy(); } });
    req.on('end', () => { try { done(JSON.parse(body)); } catch { fail(new Error('bad json')); } });
    req.on('error', fail);
  });
}

// When email was last checked. The email task writes data/email-check.json after each
// run; older setups only have the replies file, whose time is the last new reply.
function emailStatus() {
  const checked = (() => { try { return JSON.parse(read(join(ROOT, 'data', 'email-check.json')) || 'null')?.checked_at; } catch { return null; } })();
  if (checked && !Number.isNaN(Date.parse(checked))) return { at: Date.parse(checked), kind: 'check' };
  const replies = join(ROOT, 'data', 'reply-candidates.json');
  return existsSync(replies) ? { at: statSync(replies).mtimeMs, kind: 'reply' } : null;
}

// First-run checklist, from career-ops' own setup check (doctor.mjs), so the two never disagree.
let setupCache = null;
function doctor() {
  return new Promise((done) => execFile(process.execPath, [join(HERE, '..', 'doctor.mjs'), '--json'],
    { cwd: join(HERE, '..'), env: { ...process.env, CAREER_OPS_ROOT: ROOT }, timeout: 20000, maxBuffer: 4e6 },
    (err, stdout) => { try { done(JSON.parse(stdout)); } catch { done(null); } }));
}
async function setup() {
  if (setupCache && Date.now() - setupCache.at < 15000) return setupCache.value;
  const d = await doctor();
  const missing = new Set(d?.missing || []);
  const unpersonalized = (d?.unpersonalized || []).filter((u) => u && u.path);
  const ready = (p) => (d ? !missing.has(p) : existsSync(join(ROOT, p))) && !unpersonalized.some((u) => u.path === p);
  // The setup questions fill the target roles, salary and location sections of modes/_profile.md;
  // the rest of it is advice for later, so it doesn't hold this step open.
  const rules = await actions.rulesState().catch(() => null);
  const rolesSet = ready('modes/_profile.md') || Boolean(rules?.find((x) => x.id === 'targetRoles' && x.state === 'filled'));
  const value = {
    demo: DEMO,
    steps: [
      { key: 'cv', done: ready('cv.md') },
      { key: 'profile', done: ready('config/profile.yml') && rolesSet },
      { key: 'boards', done: ready('portals.yml') },
      { key: 'first', done: existsSync(resolveTrackerPath(ROOT)) && state().rows.length > 0 },
      { key: 'email', done: Boolean(emailStatus()) },
    ],
    unpersonalized: unpersonalized.map((u) => ({ path: u.path, impact: u.impact || '' })),
  };
  setupCache = { at: Date.now(), value };
  return value;
}

function state() {
  const trackerPath = resolveTrackerPath(ROOT);
  const lines = (read(trackerPath) || '').split(/\r?\n/);
  const colmap = resolveColumns(lines);
  const { byReport, byCompany } = applicationFolders();
  const cvs = looseCvs();
  const rows = lines.map((l) => parseTrackerRow(l, colmap)).filter(Boolean).map((r) => {
    const reportLink = mdLinkTarget(r.report);
    const reportPath = reportLink ? rel(resolve(dirname(trackerPath), reportLink)) : null;
    const reportNum = Number(r.report.match(/\[(\d+)\]/)?.[1]) || r.num;
    const app = byReport.get(reportNum) || byReport.get(r.num) || null;
    const cs = slug(r.company);
    const cv = app?.cv || (cs && [...cvs].reverse().find((f) => f.includes(`-${cs}`))) || null;
    return {
      num: r.num, date: r.date, company: r.company, role: r.role,
      score: parseScore(r.score) || null, status: canonicalStatus(r.status), notes: r.notes,
      url: r.url || null, report: reportPath && existsSync(join(ROOT, reportPath)) ? reportPath : null,
      cv, cover: app?.cover || null, prep: app?.notes || null, folder: app?.folder || null,
      hasFolder: Boolean(app || byCompany.get(cs)),
      email: null,
    };
  });
  // Latest classified email reply per row: tracker_num (the Gmail check) or the sender's domain
  const reps = replies();
  const latest = new Map();
  for (const m of reps) {
    const n = Number(m.tracker_num);
    const hits = n ? rows.filter((r) => r.num === n) : matchByDomain(m.from, rows);
    if (!hits) continue;
    if (!n && hits.length === 1) m.tracker_num = hits[0].num;
    for (const r of hits) {
      if (!m.signal) continue;
      const cur = latest.get(r.num);
      if (!cur || String(m.date || '') >= String(cur.date || '')) latest.set(r.num, m);
    }
  }
  for (const r of rows) r.email = latest.get(r.num)?.signal || null;
  const found = existsSync(trackerPath);
  return { rows, log: statusLog(trackerPath).map((e) => ({ ...e, to: canonicalStatus(e.to) })), replies: reps,
    updated: found ? statSync(trackerPath).mtimeMs : 0, tracker: found ? null : trackerPath,
    followups: found ? dueFollowups(trackerPath) : [], states: STATES.map((s) => s.label), email: emailStatus(), demo: DEMO,
    // The page reloads itself when this changes, so an open tab never runs an old version
    build: statSync(join(HERE, 'index.html')).mtimeMs };
}

// Evaluation report → { title, meta: {Score, URL, …}, summary: Machine Summary YAML, body: remaining markdown }
function parseReport(text) {
  const title = text.match(/^# (.+)$/m)?.[1]?.replace(/^Evaluation:\s*/, '') || '';
  const firstSection = text.search(/^## /m);
  const head = firstSection < 0 ? text : text.slice(0, firstSection);
  const meta = {};
  for (const m of head.matchAll(/^\*\*([^*]+):\*\*\s*(.+)$/gm)) meta[m[1]] = m[2].trim();
  let summary = null;
  const ms = text.match(/## Machine Summary\s*```ya?ml\r?\n([\s\S]*?)```/);
  if (ms) { try { summary = loadYaml(ms[1]); } catch { summary = null; } }
  const body = (firstSection < 0 ? '' : text.slice(firstSection))
    .replace(/## Machine Summary\s*```ya?ml[\s\S]*?```\s*/, '');
  return { title, meta, summary, body };
}

// The user-layer files that steer scans and scoring, shown read-only on the Settings panel.
const SETTINGS_FILES = { portals: 'portals.yml', profile: 'config/profile.yml', cv: 'cv.md', rules: 'modes/_profile.md', custom: 'modes/_custom.md' };
// Contact details and stored form answers stay out of the browser: they don't change results.
const PROFILE_KEYS = ['target_roles', 'narrative', 'location', 'compensation', 'language', 'languages', 'auto_pdf_score_threshold', 'spend_tier', 'cv'];

function settings() {
  const yaml = (p) => {
    const text = read(join(ROOT, p));
    if (text == null) return null;
    try { return loadYaml(text) || {}; } catch (err) { return { error: `Could not read ${p}: ${err.message.split('\n')[0]}` }; }
  };
  const on = (x) => x?.enabled !== false;
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const portals = yaml(SETTINGS_FILES.portals);
  const profile = yaml(SETTINGS_FILES.profile);
  const cv = read(join(ROOT, SETTINGS_FILES.cv));
  return {
    files: Object.fromEntries(Object.entries(SETTINGS_FILES).map(([k, p]) => [k, existsSync(join(ROOT, p)) ? p : null])),
    search: portals && {
      error: portals.error || null,
      boards: list(portals.job_boards).map((b) => ({ name: b.name, provider: b.provider, enabled: on(b), notes: b.notes || '' })),
      queries: list(portals.search_queries).map((q) => ({ name: q.name, query: q.query, enabled: on(q) })),
      companies: list(portals.tracked_companies).map((c) => ({ name: c.name, enabled: on(c) })),
      title_filter: portals.title_filter || null,
      location_filter: portals.location_filter || null,
    },
    profile: profile && (profile.error ? { error: profile.error } : Object.fromEntries(PROFILE_KEYS.filter((k) => profile[k] != null).map((k) => [k, profile[k]]))),
    skills: cv?.match(/^##[^\n]*skill[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/im)?.[1]?.trim() || null,
    rules: read(join(ROOT, SETTINGS_FILES.rules)),
    custom: read(join(ROOT, SETTINGS_FILES.custom)),
    emailPrompt: read(join(HERE, 'gmail-check.example.md'))?.split(/^---$/m).slice(1).join('---').trim() || null,
  };
}

// Switch one job board, search query or company on or off in portals.yml. Edits only that
// entry's `enabled:` line, so comments and layout stay as they were, then re-reads the file
// and refuses to save unless that one value is all that changed.
const TOGGLE_LISTS = { boards: 'job_boards', queries: 'search_queries', companies: 'tracked_companies' };
function togglePortal(listKey, name, enabled) {
  const key = TOGGLE_LISTS[listKey];
  const path = join(ROOT, SETTINGS_FILES.portals);
  const text = read(path);
  if (!key || text == null) return 'portals.yml was not found';
  const before = loadYaml(text);
  const items = Array.isArray(before?.[key]) ? before[key] : [];
  const hits = items.map((x, i) => [x, i]).filter(([x]) => x && typeof x === 'object' && x.name === name);
  if (hits.length !== 1) return hits.length ? `more than one entry is named “${name}”` : `no entry named “${name}”`;
  const index = hits[0][1];

  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => new RegExp(`^${key}:\\s*(#.*)?$`).test(l));
  if (start < 0) return `portals.yml has no top-level ${key} list`;
  let end = lines.findIndex((l, i) => i > start && /^[A-Za-z_][\w-]*\s*:/.test(l));
  if (end < 0) end = lines.length;
  const dashes = [];
  let dashIndent = null;
  for (let i = start + 1; i < end; i++) {
    const m = lines[i].match(/^(\s*)-(\s+|$)/);
    if (!m) continue;
    if (dashIndent === null) dashIndent = m[1].length;
    if (m[1].length === dashIndent) dashes.push(i);
  }
  if (dashes.length !== items.length) return 'portals.yml has a layout the dashboard can\'t edit safely; edit it by hand';
  const from = dashes[index], to = dashes[index + 1] ?? end;
  const keyIndent = lines[from].match(/^(\s*-\s+)/)[1].length;
  const value = enabled ? 'true' : 'false';
  let done = false;
  for (let i = from; i < to && !done; i++) {
    const m = lines[i].match(/^(\s*-\s+|\s*)enabled:(\s*)(true|false|yes|no|on|off)\b(.*)$/i);
    if (m && m[1].length === keyIndent) { lines[i] = `${m[1]}enabled:${m[2] || ' '}${value}${m[4]}`; done = true; }
  }
  if (!done) {
    // No enabled: line yet: add one right after the entry's first line
    lines.splice(from + 1, 0, `${' '.repeat(keyIndent)}enabled: ${value}`);
  }
  const out = lines.join(eol);
  let after;
  try { after = loadYaml(out); } catch { return 'the edit would break portals.yml; nothing was saved'; }
  const expected = structuredClone(before);
  expected[key][index].enabled = enabled;
  const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => p.localeCompare(q))) : x));
  if (canon(after) !== canon(expected)) return 'the edit would change more than that entry; nothing was saved';
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, out);
  renameSync(tmp, path);
  return null;
}
// Quiet applications: career-ops' own close-stale.mjs finds Applied rows with no reply for
// N days and, when you confirm, marks them Discarded with a "no response" note and a log line.
function closeStale(days, confirm) {
  const args = [join(HERE, '..', 'close-stale.mjs'), '--days', String(days)];
  if (confirm) args.push('--confirm');
  return new Promise((done) => execFile(process.execPath, args,
    { cwd: join(HERE, '..'), env: { ...process.env, CAREER_OPS_ROOT: ROOT }, timeout: 30000, maxBuffer: 4e6 },
    (err, stdout, stderr) => {
      try { done({ ok: !err, ...JSON.parse(stdout) }); }
      catch { done({ ok: false, message: String(stderr || err?.message || '').trim().split(/\r?\n/).pop() }); }
    }));
}
const staleDays = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 14 && n <= 365 ? n : null; };
const sameOrigin = (req) => {
  const origin = req.headers.origin;
  return Boolean(origin) && HOSTS.has(origin.replace(/^http:\/\//, '')) && String(req.headers['content-type']).startsWith('application/json');
};

const TYPES = { '.pdf': 'application/pdf', '.md': 'text/plain; charset=utf-8', '.tex': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8' };
const SERVABLE = ['output', 'reports', 'jds'];

createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  // Only answer requests addressed to this machine by name, so a web page can't
  // read your job data through DNS rebinding.
  if (!HOSTS.has(String(req.headers.host).toLowerCase())) { res.writeHead(421); return res.end('Misdirected request'); }
  try {
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(readFileSync(join(HERE, 'index.html')));
    }
    if (url.pathname === '/api/state') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify(state()));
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
      if (DEMO) { res.writeHead(403, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: false, message: 'this is the demo, so status changes are off' })); }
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
    if (url.pathname === '/api/job') return json(200, actions.job());
    if (url.pathname === '/api/ai') return actions.aiStatus().then((v) => json(200, v), failed);
    if (url.pathname === '/api/pipeline') {
      const fresh = url.searchParams.get('new') === '1' ? actions.job()?.result?.urls || [] : null;
      return json(200, actions.pipeline({ q: url.searchParams.get('q') || '', offset: Number(url.searchParams.get('offset')) || 0, urls: fresh }));
    }
    if (url.pathname === '/api/search' && req.method === 'GET') return actions.rulesState().then((rules) => json(200, { ...actions.searchSettings(), rules }), failed);
    const ACTIONS = ['/api/ai/install', '/api/job/stop', '/api/find', '/api/rate', '/api/tailor', '/api/search', '/api/cv/import', '/api/cv/save'];
    if (ACTIONS.includes(url.pathname) && req.method === 'POST') {
      // Same-origin JSON only: no other website can start a run or change your files.
      if (!sameOrigin(req)) { res.writeHead(403); return res.end(); }
      if (DEMO) return json(403, { ok: false, message: 'this is the demo, so these buttons are off. Run the dashboard without --demo to use them.' });
      return readJson(req, url.pathname === '/api/cv/import' ? 15e6 : 200e3).then(async (b) => {
        try {
          if (url.pathname === '/api/ai/install') return json(200, actions.installEngine());
          if (url.pathname === '/api/job/stop') return json(200, actions.stopJob());
          if (url.pathname === '/api/find') return json(200, actions.runScan());
          if (url.pathname === '/api/rate') {
            const input = typeof b.input === 'string' ? b.input.trim() : '';
            if (input.length < 12 || input.length > 60000) return json(400, { ok: false, message: 'Paste the job link, or the whole job description.' });
            if (/^\S+$/.test(input) && !/^https?:\/\//i.test(input)) return json(400, { ok: false, message: 'That link should start with https://' });
            // Name the job when a scan found it; otherwise the site it's on
            const isUrl = /^https?:\/\//i.test(input);
            const found = isUrl && actions.pipeline({ urls: [input] }).items[0];
            let site = '';
            try { site = isUrl ? new URL(input).hostname.replace(/^www\./, '') : ''; } catch { /* not a valid link */ }
            const title = found ? `Rate ${found.company}: ${found.title}`.slice(0, 90) : site ? `Rate a job on ${site}` : 'Rate a pasted job';
            return json(200, actions.runAi('evaluate', input, title));
          }
          if (url.pathname === '/api/tailor') {
            const row = state().rows.find((r) => r.num === Number(b.num));
            const reportNum = row?.report?.match(/reports\/(\d+)-/)?.[1];
            if (!reportNum) return json(400, { ok: false, message: 'This job has no evaluation yet. Rate it first.' });
            return json(200, actions.runAi('pdf', reportNum, `Make a CV for ${row.company}`, { num: row.num }));
          }
          if (url.pathname === '/api/search') { setupCache = null; return json(200, await actions.saveSearch(b)); }
          if (url.pathname === '/api/cv/import') {
            const text = typeof b.text === 'string' ? b.text.trim() : '';
            const file = typeof b.data === 'string' ? Buffer.from(b.data, 'base64') : null;
            if (!text && !file?.length) return json(400, { ok: false, message: 'Choose your CV file, or paste its text.' });
            if (file && file.length > 10e6) return json(413, { ok: false, message: 'That file is too large. Choose a CV under 10 MB.' });
            return json(200, await actions.importCv({ text, file, filename: String(b.filename || 'cv').slice(0, 120), type: String(b.type || '') }));
          }
          if (url.pathname === '/api/cv/save') {
            if (typeof b.markdown !== 'string' || !b.markdown.trim() || !b.base) return json(400, { ok: false, message: 'Nothing to save.' });
            setupCache = null;
            return json(200, await actions.saveCv(b.markdown, { hash: String(b.base.hash || ''), exists: Boolean(b.base.exists) }));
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
    res.writeHead(500); res.end(String(err.message));
  }
})
  .on('error', (err) => {
    console.error(err.code === 'EADDRINUSE'
      ? `Port ${PORT} is already in use. Is the dashboard already running? Open http://localhost:${PORT}, or set the PORT environment variable to use another port.`
      : err.message);
    process.exit(1);
  })
  .listen(PORT, '127.0.0.1', () => {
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
