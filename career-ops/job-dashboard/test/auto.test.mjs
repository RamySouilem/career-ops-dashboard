import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A made-up data folder: nothing here touches yours, no AI runs and nothing is sent
const root = mkdtempSync(join(tmpdir(), 'job-dashboard-test-'));
mkdirSync(join(root, 'data'));
process.env.CAREER_OPS_ROOT = root;
delete process.env.CAREER_OPS_DATA_DIR; delete process.env.CAREER_OPS_TRACKER;
const PIPE = (jobs) => writeFileSync(join(root, 'data', 'pipeline.md'), `# Pipeline\n\n## Pending\n\n${jobs.map(([url, co, t]) => `- [ ] ${url} | ${co} | ${t} | Oslo, Norway`).join('\n')}\n`);
const { run, whyNot, appliedTo, blacklist, companyKey, unfinished } = await import('../lib/auto.mjs');
const { tex, cvTex, letterTex, saysNot, shown } = await import('../lib/apply.mjs');
const { UsageLimit } = await import('../lib/ai.mjs');

const u = (n) => `https://jobs.example.com/jobs/${n}`;
/** A run whose outside steps are stand-ins. scores: url → [score, status]. */
function setup(jobs, scores, over = {}, rows = []) {
  PIPE(jobs);
  const j = { run: { items: [] }, steps: [], abort: new AbortController() };
  const calls = { sent: [], status: [], outcome: [] };
  const byUrl = new Map(jobs.map(([url, company, role]) => [url, { company, role }]));
  const steps = {
    scan: async () => ({ added: jobs.length, failed: 0 }),
    look: async (part) => part.map(() => ({ rate: true, why: '' })),
    rate: async (_, url) => { const num = 100 + rows.length; rows.push({ num, url, report: `reports/${num}.md`, score: `${scores[url][0]}/5`, status: scores[url][1] || 'Evaluated', ...byUrl.get(url) }); return `reports/${num}.md`; },
    docs: async () => ({ folder: 'output/x' }),
    send: async (i) => { calls.sent.push(i.url); return { state: 'applied', confirmation: 'Thanks for applying' }; },
    outcome: (i, s) => calls.outcome.push([i.url, s.state]),
    status: async (c) => { calls.status.push(c); rows.find((r) => r.num === c.num).status = c.status; return { ok: true }; },
    state: () => ({ rows: rows.map((r) => ({ ...r })), log: [] }), ...over,
  };
  const passed = {};
  return { j, calls, rows, passed, go: () => run(j, ['NO'], passed, steps, () => {}), at: (url) => j.run.items.find((i) => i.url === url) };
}

test('applies only above 3, and only when the evaluation does not say skip', async () => {
  const t = setup([[u(1), 'A', 'Dev'], [u(2), 'B', 'Dev'], [u(3), 'C', 'Dev'], [u(4), 'D', 'Dev']], { [u(1)]: [3.1], [u(2)]: [3], [u(3)]: [2.9], [u(4)]: [3.8, 'SKIP'] });
  await t.go();
  assert.deepEqual(t.calls.sent, [u(1)]);
  assert.deepEqual(t.calls.status.map((s) => [s.num, s.status, s.expect]), [[t.at(u(1)).num, 'Applied', 'Evaluated']]);
  assert.match(t.at(u(4)).why, /says to skip/);
});

test('one application per company, for its best-rated job, and none where you already applied', async () => {
  const rows = [{ num: 5, company: 'Old Co AS', role: 'X', score: '4', status: 'Rejected', url: u(90), report: null }];
  const t = setup([[u(1), 'Acme', 'Dev'], [u(2), 'ACME GmbH', 'Lead dev'], [u(3), 'Old Co', 'Dev']], { [u(1)]: [3.4], [u(2)]: [4.1] }, {}, rows);
  await t.go();
  assert.deepEqual(t.calls.sent, [u(2)]);
  assert.equal(t.at(u(1)).state, 'rated');
  assert.equal(t.at(u(3)).state, 'passed'); // never rated: no time spent on it
});

test('a form that may have been sent is never sent again', async () => {
  const lost = Object.assign(new Error('It took longer than 15 minutes.'), { mayBeSent: true });
  const t = setup([[u(1), 'A', 'Dev'], [u(2), 'A', 'Dev 2']], { [u(1)]: [4], [u(2)]: [3.5] }, { send: async () => { throw lost; } });
  await t.go();
  assert.equal(t.at(u(1)).state, 'unsure');
  assert.equal(t.at(u(2)).state, 'rated');
  assert.deepEqual(t.calls.status, []);
  assert.deepEqual(t.calls.outcome, [[u(1), 'unsure']]);
  assert.deepEqual(unfinished([{ state: 'applying' }, { state: 'writing' }, { state: 'rating' }]).map((i) => i.state), ['unsure', 'to-apply', 'to-rate']);
});

test('Claude\'s limit stops the run and keeps its place', async () => {
  let n = 0;
  const t = setup([[u(1), 'A', 'Dev'], [u(2), 'B', 'Dev']], {}, { rate: async () => { n++; throw new UsageLimit('limit'); } });
  await assert.rejects(t.go(), UsageLimit);
  assert.equal(n, 1);
  assert.deepEqual(t.j.run.items.map((i) => i.state), ['to-rate', 'to-rate']);
});

test('one job that fails does not end the run; a scan that fails still uses jobs found before', async () => {
  const t = setup([[u(1), 'A', 'Dev'], [u(2), 'B', 'Dev']], { [u(2)]: [4] }, { scan: async () => { throw new Error('offline'); } });
  await t.go();
  assert.equal(t.at(u(1)).state, 'failed');
  assert.equal(t.at(u(2)).state, 'applied');
  assert.equal(t.j.run.scanError, 'offline');
});

test('stopping ends it before the next form', async () => {
  const t = setup([[u(1), 'A', 'Dev']], { [u(1)]: [4] }, {});
  const send = t.go(); t.j.abort.abort();
  await assert.rejects(send, /Stopped/);
  assert.deepEqual(t.calls.sent, []);
});

test('jobs left out are remembered and not read again', async () => {
  const t = setup([[u(1), 'A', 'Java dev'], [u(2), 'B', 'Dev']], {}, { look: async () => [{ rate: false, why: 'Java only' }, { closed: true }] });
  await t.go();
  assert.deepEqual(Object.values(t.passed).map((p) => p.why).sort(), ['Java only', 'no longer open']);
});

test('rules read the tracker and the do-not-apply list', () => {
  assert.equal(companyKey('Just Eat Takeaway.com'), companyKey('just eat takeaway com'));
  const log = [{ num: 7, to: 'Applied' }];
  assert.ok(appliedTo({ rows: [{ num: 7, company: 'Quiet Ltd', status: 'Discarded' }], log }).has(companyKey('Quiet')));
  const no = blacklist('| Company | Since | Scope | Reason |\n|---|---|---|---|\n| Palantir | 2026 | company | x |\n| bad.io | 2026 | domain | x |');
  assert.ok(no({ company: 'PALANTIR', url: u(1) }) && no({ company: 'Z', url: 'https://jobs.bad.io/1' }) && !no({ company: 'Z', url: u(1) }));
  assert.match(whyNot({ score: '4', status: 'Evaluated', company: 'Palantir', url: u(1) }, new Set(), no), /do-not-apply/);
});

test('what the AI writes cannot run as LaTeX, and only the summary and letter change', () => {
  assert.equal(tex('C# & 100% \\input{x}'), 'C\\# \\& 100\\% \\textbackslash{}input\\{x\\}');
  assert.equal(cvTex('a\n\\section{Summary}\n\\small{old}\n\n% EXPERIENCE', 'new'), 'a\n\\section{Summary}\n\\small{new}\n\n% EXPERIENCE');
  assert.match(letterTex('Dear Hiring Team,\n\n\\noindent\nold\n\n\\bigskip end', ['One.', 'Two.']), /noindent\nOne\.\n\nTwo\.\n\n\\bigskip end$/);
});

test('a confirmation counts only when the page showed it after the last click', () => {
  const page = '- heading "Application received" [level=1] [ref=e2]\n- paragraph [ref=e3]: Thank you for applying to Acme. We will be in touch.';
  assert.ok(shown('Application received\nThank you for applying to Acme.', page, '- button "Submit application"'));
  assert.ok(!shown('Thank you for applying to Acme', '- button "Submit application"'));
  assert.ok(!shown('Full-Stack Developer at Acme', '- heading "Full-Stack Developer at Acme"', '- heading "Full-Stack Developer at Acme"')); // it was there all along
  assert.ok(!shown('OK', 'ok'));
});

test('naming a gap is not a claim, naming a skill still is', () => {
  assert.ok(saysNot('saml or scim', "I build APIs. I haven't worked with SAML or SCIM."));
  assert.ok(!saysNot('kafka', "I haven't used Go, but I run Kafka every day."));
  assert.ok(!saysNot('go', 'I write Go.'));
});

test('a company whose form waits on you gets no second application in a later run', async () => {
  for (const state of ['needs-you', 'unsure']) {
    const t = setup([[u(2), 'Acme GmbH', 'Dev 2'], [u(3), 'B', 'Dev']], { [u(2)]: [5], [u(3)]: [4] });
    t.j.run.items = [{ url: u(1), num: 1, company: 'Acme', title: 'Dev', state, why: 'x' }];
    await t.go();
    assert.deepEqual(t.calls.sent, [u(3)]);
    assert.equal(t.at(u(1)).state, state);
  }
});
