// Follow-ups from the Today list: "Done" logs one, "Skip" stops them for a job. Both are lines in
// data/follow-ups.md, written as career-ops' own web app writes them and under the same lock
// (followup-seed.mjs), so its cadence rules (followup-cadence.mjs) read them.
import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { writeFileAtomic } from '../../tracker-utils.mjs';
import { localToday } from '../../lib/local-today.mjs';
import { ROOT, read } from './context.mjs';

// Imported here, after --demo picks the data folder (context.mjs): both modules read it on load.
const { FOLLOWUPS_HEADER, withFollowupsLock } = await import('../../followup-seed.mjs');
const { parseFollowups } = await import('../../followup-cadence.mjs');

export const followupsPath = () => process.env.CAREER_OPS_FOLLOWUPS || join(ROOT, 'data', 'follow-ups.md');
export const loggedToday = (content) => parseFollowups(content).filter((f) => f.date === localToday()).length;

const cell = (v, max) => String(v ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '/').trim().slice(0, max);
const NOTE = 'Marked in the dashboard';

/** action: 'done' (a follow-up was sent today) or 'skip' (no follow-ups for this job). undo takes back today's. */
export function markFollowup(row, action, undo = false) {
  const path = followupsPath(), today = localToday();
  return withFollowupsLock(path, () => {
    const text = read(path), eol = /\r\n/.test(text || '') ? '\r\n' : '\n';
    if (undo) {
      const mine = action === 'done'
        ? (l) => l.startsWith('|') && l.includes(NOTE) && parseFollowups(l).some((f) => f.appNum === row.num && f.date === today)
        : (l) => l.startsWith(`- cleared #${row.num} ${today} `) && l.includes(NOTE);
      const lines = (text || '').split('\n'), at = lines.findLastIndex((l) => mine(l.trimEnd()));
      if (at < 0) return { ok: false, message: 'there is nothing to undo' };
      lines.splice(at, 1);
      writeFileAtomic(path, lines.join('\n'));
      return { ok: true };
    }
    const lines = [];
    if (text == null) { mkdirSync(dirname(path), { recursive: true }); lines.push(...FOLLOWUPS_HEADER.split('\n')); }
    else if (action === 'done' && !/^\|\s*(num|#)\s*\|/im.test(text)) lines.push(...FOLLOWUPS_HEADER.split('\n').slice(-2));
    if (action === 'done') {
      const num = Math.max(0, ...parseFollowups(text).map((f) => f.num || 0)) + 1;
      lines.push(`| ${num} | ${row.num} | ${today} | ${cell(row.company, 80)} | ${cell(row.role, 80)} | Other |  | ${NOTE} |`);
    } else lines.push(`- cleared #${row.num} ${today} — ${NOTE}`);
    appendFileSync(path, (text && !text.endsWith('\n') ? eol : '') + lines.join(eol) + eol, 'utf8');
    return { ok: true };
  }, { timeoutMs: 10_000 });
}
