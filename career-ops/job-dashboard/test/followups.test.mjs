// Done and Skip on a follow-up: career-ops' own cadence reads what the dashboard writes
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'job-dashboard-followups-'));
process.env.CAREER_OPS_ROOT = root;
for (const k of ['CAREER_OPS_DATA_DIR', 'CAREER_OPS_TRACKER', 'CAREER_OPS_FOLLOWUPS']) delete process.env[k];
mkdirSync(join(root, 'data'));
test.after(() => rmSync(root, { recursive: true, force: true }));

const { markFollowup, loggedToday } = await import('../lib/followups.mjs');
const { analyzeFromContent } = await import('../../followup-cadence.mjs');
const FILE = join(root, 'data', 'follow-ups.md');
const day = (ago) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
const TRACKER = `| # | Date | Company | Role | Score | Status | PDF | Report | Notes |
|---|---|---|---|---|---|---|---|---|
| 7 | ${day(9)} | Acme | Engineer | 4.0/5 | Applied | ✅ | [7](x.md) | Applied ${day(9)} |
`;
const row = { num: 7, company: 'Acme | Co', role: 'Engineer' };
const text = () => readFileSync(FILE, 'utf8');
const urgency = () => analyzeFromContent(TRACKER, text(), { enabled: true }).entries[0]?.urgency ?? 'gone';

for (const eol of ['\n', '\r\n']) {
  test(`done and skip clear a due follow-up, and undo brings it back (${eol === '\n' ? 'LF' : 'CRLF'})`, async () => {
    const start = ['# Follow-ups', '', '| num | appNum | date | company | role | channel | contact | notes |', '|---|---|---|---|---|---|---|---|', `- next #7 ${day(2)} (set ${day(9)})`, ''].join(eol);
    writeFileSync(FILE, start);
    assert.equal(urgency(), 'overdue');
    for (const [action, after] of [['done', 'waiting'], ['skip', 'gone']]) {
      assert.equal((await markFollowup(row, action)).ok, true);
      assert.equal(urgency(), after);
      assert.equal(loggedToday(text()), action === 'done' ? 1 : 0);
      assert.equal((await markFollowup(row, action, true)).ok, true);
      assert.equal(text(), start);
    }
    assert.equal((await markFollowup(row, 'done', true)).ok, false);
    assert.equal(text(), start);
  });
}

test('the file is made when there is none, and undo never takes a line the dashboard did not write', async () => {
  rmSync(FILE);
  await markFollowup(row, 'done');
  assert.equal(urgency(), 'waiting');
  writeFileSync(FILE, text().replace('Marked in the dashboard', 'Sent by me'));
  assert.equal((await markFollowup(row, 'done', true)).ok, false);
});
