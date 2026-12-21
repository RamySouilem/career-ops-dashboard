#!/usr/bin/env node
// Local, read-only job search dashboard.
//   node job-dashboard/server.mjs        → http://localhost:4321
// Reads the tracker, reports and output/ files; never writes anything.

import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, statSync, createReadStream } from 'node:fs';
import { join, resolve, dirname, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCareerOpsRoot, resolveTrackerPath } from '../path-resolver.mjs';
import { resolveColumns, parseTrackerRow } from '../tracker-parse.mjs';
import { load as loadYaml } from 'js-yaml';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = getCareerOpsRoot();
const PORT = Number(process.env.PORT) || 4321;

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
  }).filter((e) => !Number.isNaN(e.num));
}

function replies() {
  const text = read(join(ROOT, 'data', 'reply-candidates.json'));
  if (!text) return [];
  try { const j = JSON.parse(text); return Array.isArray(j) ? j : j.candidates || []; } catch { return []; }
}

function state() {
  const trackerPath = resolveTrackerPath(ROOT);
  const lines = (read(trackerPath) || '').split(/\r?\n/);
  const colmap = resolveColumns(lines);
  const { byReport, byCompany } = applicationFolders();
  const cvs = looseCvs();
  const reps = replies();
  // Latest email reply per tracker row (written by the Gmail check as `tracker_num`)
  const lastReply = new Map();
  for (const m of reps) {
    const n = Number(m.tracker_num);
    if (!n) continue;
    if (!lastReply.has(n) || String(m.date || '') > String(lastReply.get(n).date || '')) lastReply.set(n, m);
  }
  const rows = lines.map((l) => parseTrackerRow(l, colmap)).filter(Boolean).map((r) => {
    const reportLink = mdLinkTarget(r.report);
    const reportPath = reportLink ? rel(resolve(dirname(trackerPath), reportLink)) : null;
    const reportNum = Number(r.report.match(/\[(\d+)\]/)?.[1]) || r.num;
    const app = byReport.get(reportNum) || byReport.get(r.num) || null;
    const cs = slug(r.company);
    const cv = app?.cv || [...cvs].reverse().find((f) => f.includes(`-${cs}`)) || null;
    return {
      num: r.num, date: r.date, company: r.company, role: r.role,
      score: parseFloat(r.score) || null, status: r.status, notes: r.notes,
      url: r.url || null, report: reportPath && existsSync(join(ROOT, reportPath)) ? reportPath : null,
      cv, cover: app?.cover || null, prep: app?.notes || null, folder: app?.folder || null,
      hasFolder: Boolean(app || byCompany.get(cs)),
      email: lastReply.get(r.num)?.signal || null,
    };
  });
  return { rows, log: statusLog(trackerPath), replies: reps, updated: existsSync(trackerPath) ? statSync(trackerPath).mtimeMs : 0 };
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

const TYPES = { '.pdf': 'application/pdf', '.md': 'text/plain; charset=utf-8', '.tex': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8' };
const SERVABLE = ['output', 'reports', 'jds'];

createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(readFileSync(join(HERE, 'index.html')));
    }
    if (url.pathname === '/api/state') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify(state()));
    }
    if (url.pathname === '/api/report') {
      const p = resolve(ROOT, url.searchParams.get('p') || '');
      const text = p.startsWith(join(ROOT, 'reports') + sep) ? read(p) : null;
      if (text == null) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify(parseReport(text)));
    }
    if (url.pathname === '/api/reveal' && req.method === 'POST') {
      // Opens File Explorer with the file selected. Same-origin only, so other sites can't trigger it.
      const origin = req.headers.origin;
      if (origin && origin !== `http://localhost:${PORT}` && origin !== `http://127.0.0.1:${PORT}`) { res.writeHead(403); return res.end(); }
      const p = resolve(ROOT, url.searchParams.get('p') || '');
      if (!p.startsWith(join(ROOT, 'output') + sep) || !existsSync(p)) { res.writeHead(404); return res.end('Not found'); }
      if (process.platform === 'win32') spawn('explorer.exe', [`/select,${p}`], { detached: true, stdio: 'ignore' }).unref();
      else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', process.platform === 'darwin' ? ['-R', p] : [dirname(p)], { detached: true, stdio: 'ignore' }).unref();
      res.writeHead(204); return res.end();
    }
    if (url.pathname === '/file') {
      const p = resolve(ROOT, url.searchParams.get('p') || '');
      const inside = SERVABLE.some((d) => p.startsWith(join(ROOT, d) + sep));
      if (!inside || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'content-type': TYPES[extname(p).toLowerCase()] || 'application/octet-stream' });
      return createReadStream(p).pipe(res);
    }
    res.writeHead(404); res.end('Not found');
  } catch (err) {
    res.writeHead(500); res.end(String(err.message));
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Job dashboard: http://localhost:${PORT}`));
