// Helps "Make my CV" get past career-ops' fact check, without loosening it.
//
// career-ops' web app tailors the CV, then renders it only if verify-cv-facts.mjs finds
// nothing in it that cv.md doesn't back. On a web run the AI never sees that check, so a
// reworded skill ("Laravel/PHP" for cv.md's "Laravel (PHP)") or a new verb stops the PDF,
// and the web app passes on only a cut-off error. So for each CV run the dashboard:
//   1. tells the AI to keep cv.md's own wording, through the web app's own notes channel
//      (the co-web-notes block in modes/_profile.md, which it puts into every prompt);
//      the note is there only while the run lasts;
//   2. keeps a copy of the CV the AI wrote, runs the same fact check on it, and turns
//      what it flags into corrections for one more try;
//   3. if the AI still cannot get it right, puts cv.md's own words back in the flagged
//      lines (or takes them out), checks again, and renders the PDF the way the web app does.
import { execFile, spawn } from 'node:child_process';
import { writeFileSync, renameSync, existsSync, mkdirSync, copyFileSync, statSync, rmSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { load as loadYaml } from 'js-yaml';
import { CODE, ROOT, read } from './context.mjs';

const RULE = [
  'For this CV, career-ops will reject any wording it cannot match to cv.md, so:',
  '- write every skill, tool and technology exactly as cv.md writes it, one at a time (never merge two into one with "&" or "/", never add a version or a qualifier);',
  '- keep each bullet\'s opening verb from cv.md (do not turn "Built" into "Designed and built");',
  '- add no figure, scope or fact that cv.md does not state.',
].join('\n');

// ── 1. The note, inside the web app's notes block ──
const PROFILE = () => join(ROOT, 'modes', '_profile.md');
const NOTES = ['<!-- co-web-notes:start -->', '<!-- co-web-notes:end -->'];
const OURS = ['<!-- job-dashboard:cv-run:start -->', '<!-- job-dashboard:cv-run:end -->'];
const ADDED = '<!-- job-dashboard:cv-run:added-notes-block -->';

function writeAtomic(file, text) { const tmp = `${file}.job-dashboard.tmp`; writeFileSync(tmp, text); renameSync(tmp, file); }

/** Take the note out again, and the notes block too when it was ours. Safe to call any time. */
export function clearRunNote() {
  const text = read(PROFILE());
  if (text === null || !text.includes(OURS[0])) return;
  // Exactly what setRunNote added, so the file ends up as it was
  let out = text.replace(new RegExp(`${OURS[0]}[\\s\\S]*?${OURS[1]}\\n`), '');
  out = out.replace(`\n${ADDED}\n${NOTES[0]}\n${NOTES[1]}\n`, '');
  writeAtomic(PROFILE(), out);
}

function setRunNote(extra = '') {
  clearRunNote();
  const text = read(PROFILE());
  if (text === null) return false; // no _profile.md: the web app has nowhere to read notes from
  const pages = maxPages();
  const fit = pages > 1
    ? `- Aim for one page: pick the roles, bullets and projects that matter most for this job and leave the rest out. Go up to ${pages} pages (cv.max_pages in config/profile.yml) only when one page would leave out something this job needs; career-ops will not make a longer PDF.`
    : '- The CV must fit in 1 page (cv.max_pages in config/profile.yml); career-ops will not make a longer PDF. Pick the roles, bullets and projects that matter most for this job and leave the rest out.';
  const note = `${OURS[0]}\n${RULE}\n${fit}${extra ? `\n\n${extra}` : ''}\n${OURS[1]}`;
  const end = text.indexOf(NOTES[1]);
  const out = text.includes(NOTES[0]) && end > text.indexOf(NOTES[0])
    ? `${text.slice(0, end)}${note}\n${text.slice(end)}`
    : `${text}${text.endsWith('\n') ? '' : '\n'}\n${ADDED}\n${NOTES[0]}\n${note}\n${NOTES[1]}\n`;
  writeAtomic(PROFILE(), out);
  return true;
}

/** Run fn with the note in place; the note goes again whatever happens. */
export async function withRunNote(extra, fn) {
  setRunNote(extra);
  try { return await fn(); } finally { clearRunNote(); }
}

// ── 2. A copy of the CV the AI wrote, before the web app tidies it away ──
const KEEP = join(ROOT, '.career-ops-web', 'job-dashboard');

/** Copy the run's CV HTML as it appears; returns { stop(), file() }. */
export function keepCvHtml(num) {
  const src = join(ROOT, '.career-ops-web', 'pdf-tmp', `cv-web-${num}.html`);
  const dst = join(KEEP, `cv-${num}.html`);
  rmSync(dst, { force: true });
  let seen = 0;
  const timer = setInterval(() => {
    try {
      const m = statSync(src).mtimeMs;
      if (m !== seen) { mkdirSync(KEEP, { recursive: true }); copyFileSync(src, dst); seen = m; }
    } catch { /* not written yet, or already removed */ }
  }, 200);
  return { stop: () => clearInterval(timer), file: () => (existsSync(dst) ? dst : null), remove: () => rmSync(dst, { force: true }) };
}

// ── The same fact check generate-pdf.mjs runs ──
export function factCheck(file) {
  return new Promise((done) => execFile(process.execPath, [join(CODE, 'verify-cv-facts.mjs'), file, '--json'],
    { cwd: CODE, env: { ...process.env, CAREER_OPS_ROOT: ROOT }, timeout: 60000, maxBuffer: 8e6, windowsHide: true },
    (err, stdout) => { try { done(JSON.parse(stdout)); } catch { done(null); } }));
}

const clip = (s, n = 220) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

/** What the fact check flagged, one line each. */
export function findings(result) {
  if (!result || result.verdict !== 'block') return [];
  const out = [];
  for (const claim of result.invented || []) out.push({ cv: claim, fix: 'cv.md has no such figure: leave it out.' });
  for (const f of result.unsupportedFacts || []) {
    const cv = f.line && f.line !== f.value ? f.line : f.value;
    if (f.kind === 'drift' && f.sourceLine) out.push({ cv, fix: `start it with cv.md's own verb, as in: "${clip(f.sourceLine)}"` });
    else if (f.kind === 'tool' || f.kind === 'skill') out.push({ cv: f.value, fix: 'write it exactly as cv.md does, or leave it out' });
    else if (f.sourceLine) out.push({ cv, fix: `cv.md says: "${clip(f.sourceLine)}"` });
    else out.push({ cv, fix: 'cv.md does not say this: leave it out' });
  }
  for (const p of result.forbidden || []) out.push({ cv: p, fix: 'remove this phrase' });
  for (const e of result.errors || []) out.push({ cv: 'the fact check itself', fix: clip(e) });
  return out;
}

/** The corrections for the next try, as a note to the AI. */
export const correctionNote = (list) => [
  'A first CV for this job was rejected by the fact check. Write the whole CV again, as your instructions say (the complete HTML, in its envelope), and this time word these lines the way cv.md does, or leave them out:',
  ...list.map((f) => `- "${clip(f.cv, 160)}": ${f.fix}`),
].join('\n');

// ── 3. Last resort: put cv.md's own words back ──
// When the AI can't get past the check, the dashboard edits the CV itself, and only ever
// toward cv.md: a bullet whose verb drifted gets cv.md's bullet back word for word, and a
// skill, figure or line cv.md doesn't back is taken out. Nothing is added.
const decode = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&');
const norm = (s) => decode(String(s || '')).toLowerCase().replace(/[^\p{L}\p{N}%$€£+#./&-]+/gu, ' ').replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fromMarkdown = (s) => String(s).replace(/^\s*(?:[-*]|\d+\.)\s+/, '').replace(/\*\*|__/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
// An element with no block element inside it: a bullet, a skill tag, a table cell, a line
const LEAF = /<(li|span|td|p|div)\b[^>]*>((?:(?!<\/?(?:li|p|div|ul|ol|table|section|article)\b)[\s\S])*?)<\/\1>/gi;

// Employer, school, degree, certificate and award fields pass when cv.md contains them, so
// a field cv.md words differently (a "—" where cv.md has ";") gets cv.md's own words, and a
// field cv.md doesn't have at all is emptied.
const FIELDS = new Set(['employer', 'education', 'certification', 'award']);
const words = (s) => [...decode(String(s || '')).matchAll(/[\p{L}\p{N}]+/gu)];
const said = (s) => words(s).map((w) => w[0].toLowerCase()).join(' ');

/** cv.md's own wording of these words in this order, or null. */
export function sourceSpan(value, sources) {
  const want = words(value).map((w) => w[0].toLowerCase());
  if (!want.length) return null;
  for (const raw of String(sources || '').split('\n')) {
    const line = fromMarkdown(raw), have = words(line);
    for (let i = 0; i + want.length <= have.length; i += 1) {
      if (want.every((w, k) => have[i + k][0].toLowerCase() === w)) {
        const last = have[i + want.length - 1];
        return line.slice(have[i].index, last.index + last[0].length);
      }
    }
  }
  return null;
}

function fixField(html, value, sources) {
  const target = said(value);
  if (!target) return null;
  for (const m of html.matchAll(LEAF)) {
    if (said(m[2]) !== target) continue;
    const open = m[0].slice(0, m[0].length - m[2].length - `</${m[1]}>`.length);
    const span = sourceSpan(value, sources);
    return html.slice(0, m.index) + open + (span ? esc(span) : '') + `</${m[1]}>` + html.slice(m.index + m[0].length);
  }
  return null;
}

function fixOne(html, { needle, source, field, sources }) {
  if (field) return fixField(html, needle, sources);
  const n = norm(needle).replace(/[./&-]+$/, '').slice(0, 80);
  if (n.length < 3) return null;
  let best = null;
  for (const m of html.matchAll(LEAF)) if (norm(m[2]).includes(n) && (!best || m[0].length < best[0].length)) best = m;
  if (!best) return null;
  const [whole, tag, inner] = best;
  const open = whole.slice(0, whole.length - inner.length - `</${tag}>`.length);
  let next;
  if (source && /^li$/i.test(tag)) next = `${open}${esc(fromMarkdown(source))}</${tag}>`;
  else if (/^(li|span|td)$/i.test(tag) && norm(inner).length <= n.length + 40) next = '';
  else {
    // A longer line: take out only the list item or sentence that holds the claim
    const parts = inner.split(/(?<=[,;·|])\s*|(?<=\.)\s+(?=[A-Z<])/);
    const keep = parts.filter((p) => !norm(p).includes(n.slice(0, 40)));
    if (keep.length === parts.length || !keep.length) return null;
    next = `${open}${keep.join(' ').replace(/\s*[,;·|]\s*$/, '')}</${tag}>`;
  }
  return html.slice(0, best.index) + next + html.slice(best.index + whole.length);
}

/** Apply what the fact check flagged; returns the new HTML and how many lines changed. */
export function repairHtml(html, result, sources = [read(join(ROOT, 'cv.md')), read(join(ROOT, 'article-digest.md'))].filter(Boolean).join('\n')) {
  const items = [
    ...(result?.unsupportedFacts || []).map((f) => (FIELDS.has(f.kind)
      ? { needle: f.value, field: true, sources }
      : { needle: f.line && f.line !== f.value ? f.line : f.value, source: f.kind === 'drift' ? f.sourceLine : null })),
    ...(result?.invented || []).map((c) => ({ needle: c })),
    ...(result?.forbidden || []).map((p) => ({ needle: p })),
  ];
  let out = html, changed = 0;
  for (const it of items) { const next = fixOne(out, it); if (next !== null && next !== out) { out = next; changed += 1; } }
  return { html: out, changed };
}

const findReport = (num) => {
  try { const f = readdirSync(join(ROOT, 'reports')).find((n) => new RegExp(`^0*${Number(num)}-.*\\.md$`).test(n)); return f ? join(ROOT, 'reports', f) : null; }
  catch { return null; }
};

/**
 * Repair the kept CV toward cv.md until the fact check passes (at most 3 rounds), then
 * render and mark it exactly the way career-ops' web app does, with its own helpers.
 * Returns { ok, changed } or { ok: false, left: findings, error }.
 */
export async function repairAndRender(num, file, firstResult) {
  let html = read(file) || '', result = firstResult, changed = 0;
  for (let round = 0; round < 3 && result?.verdict === 'block'; round += 1) {
    const r = repairHtml(html, result);
    if (!r.changed) break;
    html = r.html; changed += r.changed;
    writeFileSync(file, html);
    result = await factCheck(file);
  }
  if (!result || result.verdict === 'block') return { ok: false, left: findings(result) };
  const format = /max-width:\s*8\.5in/.test(html) ? 'letter' : 'a4'; // the template's page width, set from the format
  const fit = await fitToPages(html, maxPages(), format, undefined, { prefer: 1 });
  html = fit.html;
  const [{ resolvePdfPaths }, { renderAndMarkPdf }] = await Promise.all([webLib('pdf-paths.mjs'), webLib('pdf-render.mjs')]);
  const found = resolvePdfPaths(String(num), new Date().toISOString().slice(0, 10), ROOT, findReport);
  if (!found.ok) return { ok: false, left: [], error: found.error };
  writeFileSync(found.paths.html, html);
  const out = await renderAndMarkPdf({ spawnFn: spawn, execPath: process.execPath, root: ROOT, coreRoot: CODE, dataRoot: ROOT, pdfPaths: found.paths, format, reportNum: String(num) } /* root: older web apps; coreRoot and dataRoot: newer */);
  if (out.kind !== 'rendered') {
    // Keep what was rendered next to the over-length draft, so it can be read and trimmed
    try { writeFileSync(found.paths.finalPdf.replace(/\.pdf$/, '.overflow.html'), html); } catch { /* the PDF error is what matters */ }
    return { ok: false, left: [], error: out.error };
  }
  return { ok: true, changed, dropped: fit.dropped };
}

// ── 4. The page limit ──
// The web AI never sees the rendered PDF, so it can't tell when its CV runs long. Here the
// dashboard measures with career-ops' own renderer and, if needed, leaves out bullets until
// it fits: always the last bullet of the longest list, never below two in a list. Leaving
// out only ever moves the CV toward cv.md, so the fact check still passes.
const LIST = /<(ul|ol)\b[^>]*>([\s\S]*?)<\/\1>/gi;
const ITEM = /<li\b[^>]*>[\s\S]*?<\/li>\s*/gi;

/** The HTML with k bullets left out, or null when no list has more than min left. */
export function dropBullets(html, k, min = 2) {
  let out = html;
  for (let i = 0; i < k; i += 1) {
    let pick = null;
    for (const m of out.matchAll(LIST)) {
      const items = [...m[2].matchAll(ITEM)];
      if (items.length > min && (!pick || items.length >= pick.items.length)) pick = { m, items };
    }
    if (!pick) return null;
    const { m, items } = pick, last = items[items.length - 1];
    const at = m.index + m[0].indexOf(m[2]) + last.index;
    out = out.slice(0, at) + out.slice(at + last[0].length);
  }
  return out;
}

async function pageCount(html, format) {
  const { renderHtmlToPdf } = await import(pathToFileURL(join(CODE, 'generate-pdf.mjs')).href);
  const dir = join(ROOT, '.career-ops-web', 'job-dashboard');
  mkdirSync(dir, { recursive: true });
  const out = join(dir, 'fit.pdf'), index = join(dir, 'fit-index.tsv');
  // A measuring render must not land in the user's data/pdf-index.tsv: point the manifest,
  // which generate-pdf reads from this variable on every render, at a scratch file
  const before = process.env.CAREER_OPS_PDF_INDEX;
  process.env.CAREER_OPS_PDF_INDEX = index;
  try { return (await renderHtmlToPdf(html, out, { format, maxPages: 99, baseDir: dir, workspaceRoot: ROOT })).pageCount; }
  finally {
    if (before === undefined) delete process.env.CAREER_OPS_PDF_INDEX; else process.env.CAREER_OPS_PDF_INDEX = before;
    rmSync(out, { force: true }); rmSync(index, { force: true }); rmSync(`${index}.lock`, { force: true, recursive: true });
  }
}

/** Fewest bullets left out so the CV fits in pages: two kept per list if that is enough, else one.
 *  With prefer (fewer than pages), a light trim to that many pages is tried first. */
export async function fitToPages(html, pages, format, count = pageCount, { prefer = pages } = {}) {
  const now = await count(html, format);
  // One page when a light trim (two bullets kept in each list) gets there; else up to the limit
  if (prefer < pages && now > prefer) {
    const light = await fitWithFloor(html, prefer, format, count, 2);
    if (light.dropped) return light;
  }
  if (now <= pages) return { html, dropped: 0 };
  for (const min of [2, 1]) {
    const fit = await fitWithFloor(html, pages, format, count, min);
    if (fit.dropped) return fit;
  }
  return { html, dropped: 0 };
}

// A doubling, then a binary search, over how many bullets to leave out
async function fitWithFloor(html, pages, format, count, min) {
  const drop = (k) => dropBullets(html, k, min);
  let lo = 0, hi = 1, best = null;
  for (;;) {
    const next = drop(hi);
    if (!next) break;
    if ((await count(next, format)) <= pages) { best = { html: next, dropped: hi }; break; }
    lo = hi; hi *= 2;
  }
  if (!best) { // hi went past what can be left out: search up to the most that can
    let max = lo; while (drop(max + 1)) max += 1;
    if (max === lo || (await count(drop(max), format)) > pages) return { html, dropped: 0 };
    best = { html: drop(max), dropped: max }; hi = max;
  }
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1, next = drop(mid);
    if ((await count(next, format)) <= pages) { best = { html: next, dropped: mid }; hi = mid; } else lo = mid;
  }
  return best;
}

// ── How a CV run ended ──
const webLib = (name) => import(pathToFileURL(join(CODE, 'web', 'src', 'lib', name)).href);
const freshSince = (file, since) => { try { return statSync(file).mtimeMs >= since; } catch { return false; } };

/** The page limit career-ops renders against: cv.max_pages in config/profile.yml (2 if unset). */
function maxPages() {
  try { const n = Number(loadYaml(read(join(ROOT, 'config', 'profile.yml')) || '')?.cv?.max_pages); return n > 0 ? n : 2; } catch { return 2; }
}

/**
 * Did this run leave a PDF? If not, why, and what to ask for on the next try:
 * { ok } · { overflow: draft path, pages, retry, why } · { flagged, retry, why, error } · { error }
 */
export async function cvOutcome(num, since, error, kept) {
  const { resolvePdfPaths } = await webLib('pdf-paths.mjs');
  const found = resolvePdfPaths(String(num), new Date().toISOString().slice(0, 10), ROOT, findReport);
  if (found.ok && freshSince(found.paths.finalPdf, since)) return { ok: true };
  if (found.ok) {
    // Over the page limit, career-ops writes the render beside the final path as a draft
    const dir = join(found.paths.finalPdf, '..'), stem = found.paths.finalPdf.slice(dir.length + 1).replace(/\.pdf$/, '');
    const draft = (() => { try { return readdirSync(dir).filter((n) => n.startsWith(`${stem}.overflow`) && n.endsWith('.pdf')).map((n) => join(dir, n)).find((p) => freshSince(p, since)); } catch { return null; } })();
    if (draft) {
      const pages = maxPages();
      return {
        overflow: draft, pages,
        why: `The CV came out longer than ${pages} page${pages > 1 ? 's' : ''}; asking for a shorter one`,
        retry: `A first CV for this job came out longer than ${pages} page${pages > 1 ? 's' : ''}, the limit cv.max_pages sets in config/profile.yml. Write the whole CV again (the complete HTML, in its envelope) so it fits: keep the roles, bullets and projects that matter most for this job and leave out the rest. Shorten by leaving things out, never by rewording cv.md.`,
      };
    }
  }
  const file = kept.file();
  const flagged = file ? findings(await factCheck(file)) : [];
  if (flagged.length) return { flagged, why: `The fact check flagged ${flagged.length} line${flagged.length > 1 ? 's' : ''}; asking for a corrected CV`, retry: correctionNote(flagged), error };
  // The AI answered without the CV (it asked something, or stopped early): ask once more
  if (found.ok && /no <<cv-html>> envelope|didn't produce a tailored CV/i.test(error || '')) {
    return { why: 'The AI answered without a CV; asking again', retry: 'Your last answer had no CV in it. Do not ask questions: write the whole tailored CV now, as your instructions say (the complete HTML, in its envelope).', error };
  }
  return { error: error || (found.ok ? 'The CV run ended without a PDF.' : found.error) };
}
