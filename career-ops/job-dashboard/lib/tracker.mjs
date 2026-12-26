// The job list: the tracker, its reports and documents, status history, email replies and
// follow-ups, read from the user's career-ops files. Writes go only through career-ops'
// own scripts: set-status.mjs for a status, close-stale.mjs for archiving.
import { execFile } from 'node:child_process';
import { readdirSync, existsSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { load as loadYaml } from 'js-yaml';
import { resolveTrackerPath } from '../../path-resolver.mjs';
import { resolveColumns, parseTrackerRow, parseScore } from '../../tracker-parse.mjs';
import { loadCanonicalStates, resolveCanonicalState, stripStatusDecoration } from '../../tracker-utils.mjs';
import { CODE, DEMO, ROOT, read, rel, slug, mdLinkTarget, pageBuild } from './context.mjs';
import { followupsPath, loggedToday } from './followups.mjs';
import { reportCountries } from './places.mjs';

// Imported here, after --demo picks the data folder (context.mjs): the module reads it on load.
const { analyzeFromContent, loadFollowupsEnabled, parseAppliedDate, statusLogAppliedDates } = await import('../../followup-cadence.mjs');

export const STATES = loadCanonicalStates(join(CODE, 'templates', 'states.yml'));

// "applied", "**Aplicado**" or "Interview 2026-12-01" all read as the canonical label
const canonicalStatus = (s) => resolveCanonicalState(stripStatusDecoration(s), STATES) || s;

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
    const result = analyzeFromContent(read(trackerPath) || '', read(followupsPath()) || '', {
      enabled: loadFollowupsEnabled(),
      statusLogContent: read(join(dirname(trackerPath), 'status-log.tsv')) || '',
    });
    return (result.entries || [])
      .filter((e) => e.urgency === 'overdue' || e.urgency === 'urgent')
      .map((e) => ({ num: e.num, urgency: e.urgency, days: e.daysSinceApplication, followups: e.followupCount }));
  } catch { return []; }
}

// The day each job was applied to: the date in its notes, else the status log, else the row's own date
const noteDates = new Map(); // notes → date: the page asks every 5 seconds
function appliedOn(r, status, logDates) {
  if (!noteDates.has(r.notes)) noteDates.set(r.notes, parseAppliedDate(r.notes, { requireValidCalendarDate: true }));
  return noteDates.get(r.notes) || logDates.get(r.num) || (status === 'Applied' ? r.date : null);
}

// When email was last checked. The email task writes data/email-check.json after each
// run; older setups only have the replies file, whose time is the last new reply.
export function emailStatus() {
  const checked = (() => { try { return JSON.parse(read(join(ROOT, 'data', 'email-check.json')) || 'null')?.checked_at; } catch { return null; } })();
  if (checked && !Number.isNaN(Date.parse(checked))) return { at: Date.parse(checked), kind: 'check' };
  const replies = join(ROOT, 'data', 'reply-candidates.json');
  return existsSync(replies) ? { at: statSync(replies).mtimeMs, kind: 'reply' } : null;
}

export function state() {
  const trackerPath = resolveTrackerPath(ROOT);
  const lines = (read(trackerPath) || '').split(/\r?\n/);
  const colmap = resolveColumns(lines);
  const { byReport, byCompany } = applicationFolders();
  const cvs = looseCvs();
  const logDates = statusLogAppliedDates(read(join(dirname(trackerPath), 'status-log.tsv')) || '');
  const rows = lines.map((l) => parseTrackerRow(l, colmap)).filter(Boolean).map((r) => {
    const reportLink = mdLinkTarget(r.report);
    const reportPath = reportLink ? rel(resolve(dirname(trackerPath), reportLink)) : null;
    const reportNum = Number(r.report.match(/\[(\d+)\]/)?.[1]) || r.num;
    const app = byReport.get(reportNum) || byReport.get(r.num) || null;
    const cs = slug(r.company);
    const cv = app?.cv || (cs && [...cvs].reverse().find((f) => f.includes(`-${cs}`))) || null;
    const report = reportPath && existsSync(join(ROOT, reportPath)) ? reportPath : null;
    const { countries, regions, remote } = reportCountries(report);
    return {
      num: r.num, date: r.date, applied: appliedOn(r, canonicalStatus(r.status), logDates), company: r.company, role: r.role,
      score: parseScore(r.score) || null, status: canonicalStatus(r.status), notes: r.notes,
      url: r.url || null, report,
      countries, regions, remote, // for the map filter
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
    followups: found ? dueFollowups(trackerPath) : [], followedUp: loggedToday(read(followupsPath()) || ''), states: STATES.map((s) => s.label), email: emailStatus(), demo: DEMO,
    // The page reloads itself when this changes, so an open tab never runs an old version
    build: pageBuild() };
}

// Evaluation report → { title, meta: {Score, URL, …}, summary: Machine Summary YAML, body: remaining markdown }
export function parseReport(text) {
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

// Status changes go through career-ops' own writer, set-status.mjs: locked, validated,
// logged to status-log.tsv. The dashboard never edits the tracker itself.
const SET_STATUS = join(CODE, 'set-status.mjs');

export function setStatus({ num, status, note, expect, undo }) {
  const args = [SET_STATUS, '--row', String(num)];
  if (undo) args.push('--undo');
  else {
    args.push(status, '--source', 'web', '--detach-jd-archive');
    if (expect) args.push('--expect-status', expect);
    if (note) args.push('--note', note);
  }
  args.push('--json');
  return new Promise((done) => {
    execFile(process.execPath, args, { cwd: CODE, env: { ...process.env, CAREER_OPS_ROOT: ROOT }, timeout: 30000 },
      (err, stdout, stderr) => {
        const code = err ? (typeof err.code === 'number' ? err.code : 1) : 0;
        const message = String(stderr || stdout || err?.message || '').trim().split(/\r?\n/).filter(Boolean).pop() || '';
        done({ ok: code === 0, code, message });
      });
  });
}

// Quiet applications: career-ops' own close-stale.mjs finds Applied rows with no reply for
// N days and, when you confirm, marks them Discarded with a "no response" note and a log line.
export function closeStale(days, confirm) {
  const args = [join(CODE, 'close-stale.mjs'), '--days', String(days)];
  if (confirm) args.push('--confirm');
  return new Promise((done) => execFile(process.execPath, args,
    { cwd: CODE, env: { ...process.env, CAREER_OPS_ROOT: ROOT }, timeout: 30000, maxBuffer: 4e6 },
    (err, stdout, stderr) => {
      try { done({ ok: !err, ...JSON.parse(stdout) }); }
      catch { done({ ok: false, message: String(stderr || err?.message || '').trim().split(/\r?\n/).pop() }); }
    }));
}

export const staleDays = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 14 && n <= 365 ? n : null; };
