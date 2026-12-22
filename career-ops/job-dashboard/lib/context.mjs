// Where things are, and the small helpers every part of the dashboard shares.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCareerOpsRoot } from '../../path-resolver.mjs';

/** The job-dashboard folder, and the career-ops checkout it lives in. */
export const DASH = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CODE = join(DASH, '..');

// --demo shows made-up sample data, so you can try the dashboard before setting anything up.
export const DEMO = process.argv.includes('--demo');
if (DEMO) { process.env.CAREER_OPS_ROOT = join(DASH, 'demo'); delete process.env.CAREER_OPS_DATA_DIR; delete process.env.CAREER_OPS_TRACKER; }
/** Where the user's career-ops data lives (tracker, reports, CV, settings). */
export const ROOT = getCareerOpsRoot();
export const PORT = Number(process.env.PORT) || 4321;

export const read = (p) => { try { return readFileSync(p, 'utf8'); } catch { return null; } };
export const rel = (p) => p.slice(ROOT.length + 1).split(sep).join('/');
export const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const mdLinkTarget = (cell) => cell.match(/\]\(([^)]+)\)/)?.[1] ?? null;
export const last = (text, n = 400) => String(text || '').trim().split(/\r?\n/).filter(Boolean).pop()?.slice(0, n) || '';

/** The newest change to the page's files: an open page reloads itself when this moves. */
export const PUBLIC = join(DASH, 'public');
export const pageBuild = () => Math.max(...readdirSync(PUBLIC).map((f) => statSync(join(PUBLIC, f)).mtimeMs));
