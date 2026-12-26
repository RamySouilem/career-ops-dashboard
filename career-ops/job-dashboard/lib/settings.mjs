// The Settings panel and the setup checklist: what steers scans and scoring, read from the
// user's files, plus the On and Off switches for sources in portals.yml.
import { execFile } from 'node:child_process';
import { existsSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { load as loadYaml } from 'js-yaml';
import { resolveTrackerPath } from '../../path-resolver.mjs';
import { CODE, DASH, DEMO, ROOT, read } from './context.mjs';
import { state, emailStatus } from './tracker.mjs';
import { rulesState } from './search.mjs';
import { dailyState } from './daily.mjs';

// The user-layer files that steer scans and scoring, shown read-only on the Settings panel.
const SETTINGS_FILES = { portals: 'portals.yml', profile: 'config/profile.yml', cv: 'cv.md', rules: 'modes/_profile.md', custom: 'modes/_custom.md' };

// Contact details and stored form answers stay out of the browser: they don't change results.
const PROFILE_KEYS = ['target_roles', 'narrative', 'location', 'compensation', 'language', 'languages', 'auto_pdf_score_threshold', 'spend_tier', 'cv'];

export function settings() {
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
    emailPrompt: read(join(DASH, 'docs', 'gmail-check.example.md'))?.split(/^---$/m).slice(1).join('---').trim() || null,
  };
}

// Switch one job board, search query or company on or off in portals.yml. Edits only that
// entry's `enabled:` line, so comments and layout stay as they were, then re-reads the file
// and refuses to save unless that one value is all that changed.
const TOGGLE_LISTS = { boards: 'job_boards', queries: 'search_queries', companies: 'tracked_companies' };

export function togglePortal(listKey, name, enabled) {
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

// First-run checklist, from career-ops' own setup check (doctor.mjs), so the two never disagree.
let setupCache = null;

function doctor() {
  return new Promise((done) => execFile(process.execPath, [join(CODE, 'doctor.mjs'), '--json'],
    { cwd: CODE, env: { ...process.env, CAREER_OPS_ROOT: ROOT }, timeout: 20000, maxBuffer: 4e6 },
    (err, stdout) => { try { done(JSON.parse(stdout)); } catch { done(null); } }));
}

export async function setup() {
  if (setupCache && Date.now() - setupCache.at < 15000) return setupCache.value;
  const d = await doctor();
  const missing = new Set(d?.missing || []);
  const unpersonalized = (d?.unpersonalized || []).filter((u) => u && u.path);
  const ready = (p) => (d ? !missing.has(p) : existsSync(join(ROOT, p))) && !unpersonalized.some((u) => u.path === p);
  // The setup questions fill the target roles, salary and location sections of modes/_profile.md;
  // the rest of it is advice for later, so it doesn't hold this step open.
  const rules = await rulesState().catch(() => null);
  const rolesSet = ready('modes/_profile.md') || Boolean(rules?.find((x) => x.id === 'targetRoles' && x.state === 'filled'));
  const value = {
    demo: DEMO,
    steps: [
      { key: 'cv', done: ready('cv.md') },
      { key: 'profile', done: ready('config/profile.yml') && rolesSet },
      { key: 'boards', done: ready('portals.yml') },
      { key: 'first', done: existsSync(resolveTrackerPath(ROOT)) && state().rows.length > 0 },
      { key: 'daily', done: dailyState().on },
      { key: 'email', done: Boolean(emailStatus()) },
    ],
    unpersonalized: unpersonalized.map((u) => ({ path: u.path, impact: u.impact || '' })),
  };
  setupCache = { at: Date.now(), value };
  return value;
}

/** Forget the cached checklist, after a change that can tick a step off. */
export const resetSetup = () => { setupCache = null; };
