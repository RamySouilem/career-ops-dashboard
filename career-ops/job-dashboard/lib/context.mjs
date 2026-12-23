// Where things are, and the small helpers every part of the dashboard shares.
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCareerOpsRoot } from '../../path-resolver.mjs';

/** The job-dashboard folder, and the career-ops checkout it lives in. */
export const DASH = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CODE = join(DASH, '..');

// --demo shows made-up sample data, so you can try the dashboard before setting anything up. It
// works on a temporary copy, so a pretend run can add jobs to the list and the next start is fresh.
export const DEMO = process.argv.includes('--demo');
if (DEMO) {
  const copy = mkdtempSync(join(tmpdir(), 'job-dashboard-demo-'));
  cpSync(join(DASH, 'demo'), copy, { recursive: true });
  process.on('exit', () => { try { rmSync(copy, { recursive: true, force: true }); } catch { /* the system clears its temp folder */ } });
  process.env.CAREER_OPS_ROOT = copy; delete process.env.CAREER_OPS_DATA_DIR; delete process.env.CAREER_OPS_TRACKER;
}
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
