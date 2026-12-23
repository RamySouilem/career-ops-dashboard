// What you're looking for: job titles, places, salary and visa, saved to config/profile.yml,
// portals.yml and modes/_profile.md one key at a time, line by line, so comments and layout
// stay as they were. Also the list of jobs scans found that wait to be rated.
import { existsSync, writeFileSync, renameSync, copyFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { load as loadYaml } from 'js-yaml';
import { CODE, ROOT, read } from './context.mjs';
import { jobPlace } from './places.mjs';

// ── Jobs found by scans, waiting to be rated (data/pipeline.md → Pending) ──
export function pipeline({ q = '', limit = 50, offset = 0, urls = null, places = [] } = {}) {
  const text = read(join(ROOT, 'data', 'pipeline.md')) || '';
  const pending = text.split(/^## /m).find((s) => /^Pending\b/i.test(s)) || '';
  let items = pending.split(/\r?\n/).map((l) => l.match(/^- \[ \] (\S+)(.*)$/)).filter(Boolean).map(([, url, rest]) => {
    const parts = rest.split('|').map((s) => s.trim()).filter(Boolean);
    const posted = parts.find((s) => /^posted:/i.test(s))?.replace(/^posted:\s*/i, '') || '';
    const [company = '', title = '', location = ''] = parts.filter((s) => !/^posted:/i.test(s));
    return { url, company, title, location, posted };
  });
  // The scan reports a link as found; pipeline.md has it without its utm_ tracking tags
  const plain = (u) => u.replace(/([?&])utm_[^&#]*/g, '$1').replace(/&{2,}/g, '&').replace(/\?&/, '?').replace(/[?&](?=#|$)/, '');
  if (urls) { const want = new Set(urls.map(plain)); items = items.filter((i) => want.has(plain(i.url))); }
  if (places.length) items = items.filter((i) => { const at = jobPlace(i.location); return [...at.countries, ...at.regions].some((c) => places.includes(c)); });
  const needle = q.trim().toLowerCase();
  if (needle) items = items.filter((i) => `${i.company} ${i.title} ${i.location}`.toLowerCase().includes(needle));
  items.sort((a, b) => String(b.posted).localeCompare(String(a.posted)));
  return { total: items.length, items: items.slice(offset, offset + limit) };
}

// ── Your search settings ──
// Written to config/profile.yml and portals.yml one key at a time, line by line, so
// comments and layout stay as they were. Lists keep their comments: removed items are
// deleted, new ones are added at the end. Each file is then read back and saved only
// if the keys you changed are the only difference.
const profileFile = () => process.env.CAREER_OPS_PROFILE || join(ROOT, 'config', 'profile.yml');
const portalsFile = () => join(ROOT, 'portals.yml');
const isMap = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const canon = (v) => JSON.stringify(v, (k, x) => (isMap(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => p.localeCompare(q))) : x));
const indentOf = (l) => l.match(/^\s*/)[0].length;
const isNote = (l) => !l.trim() || l.trim().startsWith('#');

// changes: [[section, key, value]], value a string, number, boolean or list of strings
export function setYamlKeys(file, changes) {
  const name = file.slice(ROOT.length + 1).replace(/\\/g, '/');
  const text = read(file);
  if (text == null) throw new Error(`${name} was not found.`);
  const before = loadYaml(text) || {};
  if (!isMap(before)) throw new Error(`${name} is not in the expected shape; edit it by hand.`);
  const expected = structuredClone(before);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  for (const [section, key, value] of changes) {
    const old = isMap(before[section]) ? before[section][key] : undefined;
    let head = lines.findIndex((l) => new RegExp(`^${section}:\\s*(#.*)?$`).test(l));
    if (head < 0 && lines.some((l) => l.startsWith(`${section}:`))) throw new Error(`${name} writes ${section} on one line; edit it by hand.`);
    if (head < 0) {
      while (lines.length && lines.at(-1).trim() === '') lines.pop();
      lines.push('', `${section}:`);
      head = lines.length - 1;
    }
    let end = head + 1;
    while (end < lines.length && (isNote(lines[end]) || indentOf(lines[end]) > 0)) end++;
    // Blank lines and column-0 comments at the end belong to whatever comes next
    while (end > head + 1 && (!lines[end - 1].trim() || /^#/.test(lines[end - 1]))) end--;
    const child = lines.slice(head + 1, end).find((l) => !isNote(l));
    const pad = child ? ' '.repeat(indentOf(child)) : '  ';
    const at = lines.findIndex((l, i) => i > head && i < end && new RegExp(`^${pad}${key}:(\\s|$)`).test(l));
    expected[section] = { ...(isMap(expected[section]) ? expected[section] : {}) };
    if (Array.isArray(value)) {
      const inline = at >= 0 ? lines[at].slice(pad.length + key.length + 1).replace(/\s+#.*$/, '').trim() : '';
      if (at >= 0 && inline === '' && Array.isArray(old)) {
        // A block list: delete removed items, add new ones after the last item
        const want = new Set(value);
        let last = at, itemPad = null;
        const drop = [];
        for (let i = at + 1; i < end; i++) {
          if (isNote(lines[i])) continue;
          if (indentOf(lines[i]) <= pad.length && !lines[i].trimStart().startsWith('- ')) break;
          if (!lines[i].trimStart().startsWith('- ')) throw new Error(`${name}: ${section}.${key} has a layout the dashboard can't edit; edit it by hand.`);
          itemPad ??= ' '.repeat(indentOf(lines[i]));
          let item; try { item = loadYaml(lines[i].trimStart().slice(2)); } catch { item = undefined; }
          if (!want.has(String(item))) drop.push(i);
          last = i;
        }
        itemPad ??= `${pad}  `;
        const kept = old.map(String).filter((x) => want.has(x));
        const added = value.filter((x) => !kept.includes(x));
        lines.splice(last + 1, 0, ...added.map((x) => `${itemPad}- ${JSON.stringify(x)}`));
        for (const i of drop.reverse()) lines.splice(i, 1);
        expected[section][key] = [...kept, ...added];
      } else {
        const block = [`${pad}${key}:`, ...value.map((x) => `${pad}  - ${JSON.stringify(x)}`)];
        if (at >= 0) lines.splice(at, 1, ...block); else lines.splice(end, 0, ...block);
        expected[section][key] = [...value];
      }
    } else {
      const line = `${pad}${key}: ${JSON.stringify(value)}`;
      if (at >= 0) {
        const inline = lines[at].slice(pad.length + key.length + 1).replace(/\s+#.*$/, '').trim();
        if (inline === '' || inline === '|' || inline === '>') throw new Error(`${name}: ${section}.${key} has a layout the dashboard can't edit; edit it by hand.`);
        lines[at] = line + (lines[at].match(/\s+#.*$/)?.[0] || '');
      } else lines.splice(end, 0, line);
      expected[section][key] = value;
    }
  }
  const out = lines.join(eol);
  let after;
  try { after = loadYaml(out); } catch { throw new Error(`Saving would break ${name}, so nothing was saved.`); }
  if (canon(after) !== canon(expected)) throw new Error(`${name} has a layout the dashboard can't edit safely, so nothing was saved.`);
  copyFileSync(file, `${file}.bak`);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, out);
  renameSync(tmp, file);
}

// A new install has no profile.yml or portals.yml yet: start each from career-ops' own example,
// the same copy career-ops' onboarding makes, then fill in your answers.
function fromTemplate(file, example) {
  if (existsSync(file)) return;
  mkdirSync(dirname(file), { recursive: true });
  copyFileSync(join(CODE, example), file);
}

const money = (s) => { const m = String(s || '').match(/(\d[\d.,]*)\s*([kK])?/); if (!m) return null; const n = Number(m[1].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.')); return Math.round(m[2] ? n * 1000 : n); };

// body: { name, email, location, roles[], places[], remote, compMin, compMax, currency, needsSponsorship, authorizedIn[] }
export async function saveSearch(body) {
  const str = (v, n = 120) => (typeof v === 'string' ? v.replace(/[\r\n]+/g, ' ').trim().slice(0, n) : '');
  const list = (v) => (Array.isArray(v) ? [...new Set(v.map((x) => str(x, 80)).filter(Boolean))].slice(0, 200) : []);
  const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);
  const roles = list(body.roles), places = list(body.places), authorizedIn = list(body.authorizedIn);
  if (!roles.length) throw new Error('Add at least one job title.');
  const compMin = num(body.compMin), compMax = num(body.compMax);
  if (Boolean(compMin) !== Boolean(compMax)) throw new Error('Give both a lowest and a highest salary, or neither.');
  if (compMin && compMax && compMin > compMax) throw new Error('The lowest salary is higher than the highest.');

  const fresh = !existsSync(profileFile());
  fromTemplate(profileFile(), 'config/profile.example.yml');
  fromTemplate(portalsFile(), 'templates/portals.example.yml');
  const cur = searchSettings();
  const same = (a, b) => canon(a ?? null) === canon(b ?? null);
  const profile = [], portals = [];
  const set = (out, section, key, value, now) => { if (!same(value, now)) out.push([section, key, value]); };
  if (str(body.name)) set(profile, 'candidate', 'full_name', str(body.name), fresh ? null : cur.name);
  if (str(body.email)) set(profile, 'candidate', 'email', str(body.email), fresh ? null : cur.email);
  if (str(body.location)) set(profile, 'candidate', 'location', str(body.location), fresh ? null : cur.location);
  // location.city and .country are what evaluations read for relocation; keep them in step
  const place = str(body.location).split(",").map((p) => p.trim()).filter(Boolean);
  if (place.length && (fresh || str(body.location) !== cur.location)) {
    profile.push(["location", "country", place.at(-1)]);
    if (place.length > 1) profile.push(["location", "city", place[0]]);
  }
  // The template's sample roles are replaced; your own written roles are left alone
  if (fresh || !cur.targetRoles.length) set(profile, 'target_roles', 'primary', roles.slice(0, 6), null);
  if (compMin && (fresh || compMin !== cur.compMin || compMax !== cur.compMax)) profile.push(['compensation', 'target_range', `${compMin}-${compMax}`]);
  if (str(body.currency)) set(profile, 'compensation', 'currency', str(body.currency), fresh ? null : cur.currency);
  if (str(body.remote, 1000)) set(profile, 'compensation', 'location_flexibility', str(body.remote, 1000), fresh ? null : cur.remote);
  if (typeof body.needsSponsorship === "boolean" && (fresh || body.needsSponsorship !== cur.needsSponsorship)) {
    profile.push(["location", "needs_sponsorship", body.needsSponsorship]);
    profile.push(["location", "visa_status", body.needsSponsorship ? "Needs visa sponsorship" : "No sponsorship needed"]);
  }
  if (Array.isArray(body.authorizedIn)) set(profile, 'location', 'authorized_in', authorizedIn, fresh ? null : cur.authorizedIn);
  set(portals, 'title_filter', 'positive', roles, cur.roles);
  if (Array.isArray(body.places) && (places.length || cur.places.length)) set(portals, 'location_filter', 'allow', places, cur.places);
  if (profile.length) setYamlKeys(profileFile(), profile);
  if (portals.length) setYamlKeys(portalsFile(), portals);
  const rules = await fillRules({ roles, places, authorizedIn, compMin, compMax, currency: str(body.currency), location: str(body.location), remote: str(body.remote, 1000), needsSponsorship: typeof body.needsSponsorship === 'boolean' ? body.needsSponsorship : null });
  return { ok: true, changed: profile.length + portals.length + rules.length, rules };
}

// ── modes/_profile.md: the scoring rules every evaluation reads ──
// From your answers the dashboard can fill three of its sections: target roles, salary
// and location. Only a section still holding career-ops' template text is filled; one
// you (or career-ops) already wrote is never touched. The other sections (how to pitch
// your experience, and so on) need your CV and an AI conversation.
const RULES = 'modes/_profile.md';
const coreLib = () => import(pathToFileURL(join(CODE, 'lib', 'personalization.mjs')).href);
export async function rulesState() {
  const text = read(join(ROOT, RULES)), tpl = read(join(CODE, 'modes', '_profile.template.md'));
  if (text == null || tpl == null) return null;
  const { sectionState } = await coreLib();
  return sectionState(text, tpl);
}
async function fillRules(a) {
  const file = join(ROOT, RULES), tplFile = join(CODE, 'modes', '_profile.template.md');
  const tpl = read(tplFile);
  if (tpl == null) return [];
  if (!existsSync(file)) { mkdirSync(dirname(file), { recursive: true }); copyFileSync(tplFile, file); }
  const { scanHeadings, sectionState } = await coreLib();
  let text = read(file);
  const { heads, unsure } = scanHeadings(text);
  if (unsure) return [];
  const open = new Set(sectionState(text, tpl).filter((s) => s.state === 'template').map((s) => s.heading));
  const tplBody = (heading) => { const h = scanHeadings(tpl).heads.find((x) => x.heading === heading); return h ? tpl.slice(h.bodyStart, h.end).trim() : ''; };
  const list = (xs) => xs.map((x) => `- ${x}`).join('\n');
  const bodies = {
    '## Your Target Roles': a.roles.length && `Roles I'm looking for (from my answers in the dashboard):\n\n${list(a.roles)}`,
    '## Your Comp Targets': a.compMin && `**My target:** ${a.compMin}-${a.compMax} ${a.currency || ''} a year, gross.`.replace(' ,', ',') + `\n\n${tplBody('## Your Comp Targets')}`,
    '## Your Location Policy': (a.location || a.places.length || a.remote || typeof a.needsSponsorship === 'boolean') && [
      a.location && `- I live in ${a.location}.`,
      a.places.length && `- Where I want to work: ${a.places.join(', ')}.`,
      a.remote && `- Work style: ${a.remote}.`,
      a.needsSponsorship === true && '- I need visa sponsorship to work outside the countries where I am already authorized.',
      a.needsSponsorship === false && '- I do not need visa sponsorship.',
      a.authorizedIn.length && `- Already authorized to work in: ${a.authorizedIn.join(', ')}.`,
    ].filter(Boolean).join('\n') + `\n\n${tplBody('## Your Location Policy')}`,
  };
  const filled = [];
  // Splice from the end so earlier offsets stay valid
  for (const h of [...heads].reverse()) {
    const body = bodies[h.heading];
    if (!body || !open.has(h.heading)) continue;
    text = `${text.slice(0, h.bodyStart)}\n${body.trim()}\n\n${text.slice(h.end)}`;
    filled.push(h.heading.replace(/^## Your /, ''));
  }
  if (filled.length) {
    copyFileSync(file, `${file}.bak`);
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, text);
    renameSync(tmp, file);
  }
  return filled.reverse();
}

// Your search settings as they stand, for the setup wizard and Settings
export function searchSettings() {
  const y = (p) => { try { const v = loadYaml(read(p) || ''); return isMap(v) ? v : {}; } catch { return {}; } };
  const profile = y(profileFile());
  const portals = y(portalsFile());
  const [lo, hi] = String(profile.compensation?.target_range || '').split(/\s*[-–]\s*/);
  const loc = isMap(portals.location_filter) ? portals.location_filter : {};
  const strs = (v) => (Array.isArray(v) ? v.map(String) : []);
  return {
    name: profile.candidate?.full_name || '',
    email: profile.candidate?.email || '',
    location: profile.candidate?.location || '',
    targetRoles: strs(profile.target_roles?.primary),
    roles: strs(portals.title_filter?.positive),
    places: strs(loc.allow),
    // Other place rules (always_allow, block…) the dashboard shows but leaves alone
    otherPlaceRules: Object.keys(loc).filter((k) => k !== 'allow'),
    remote: typeof profile.compensation?.location_flexibility === 'string' ? profile.compensation.location_flexibility : '',
    compMin: money(lo), compMax: money(hi || lo),
    currency: typeof profile.compensation?.currency === 'string' ? profile.compensation.currency : '',
    needsSponsorship: typeof profile.location?.needs_sponsorship === 'boolean' ? profile.location.needs_sponsorship : null,
    authorizedIn: strs(profile.location?.authorized_in),
  };
}

