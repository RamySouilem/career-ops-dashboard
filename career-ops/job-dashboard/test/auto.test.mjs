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
const { run, whyNot, appliedTo, blacklist, companyKey, unfinished, vdabText, sendsAlone, setSendsAlone } = await import('../lib/auto.mjs');
const { tex, cvTex, letterTex, saysNot, shown } = await import('../lib/apply.mjs');
const { reportFor } = await import('../lib/engine.mjs');
const { localToday } = await import('../../lib/local-today.mjs');
const { UsageLimit } = await import('../lib/ai.mjs');

const u = (n) => `https://jobs.example.com/jobs/${n}`;
/** A run whose outside steps are stand-ins. scores: url → [score, status]. */
function setup(jobs, scores, over = {}, rows = []) {
  PIPE(jobs);
  const j = { run: { items: [], auto: true }, steps: [], abort: new AbortController() };
  const calls = { sent: [], status: [], outcome: [] };
  const byUrl = new Map(jobs.map(([url, company, role]) => [url, { company, role }]));
  const steps = {
    scan: async () => ({ added: jobs.length, failed: 0 }),
    look: async (part) => part.map(() => ({ rate: true, why: '' })),
    rate: async (_, { url }) => { const num = 100 + rows.length; rows.push({ num, url, report: `reports/${num}.md`, score: `${scores[url][0]}/5`, status: scores[url][1] || 'Evaluated', ...byUrl.get(url) }); return `reports/${num}.md`; },
    docs: async () => ({ folder: 'output/x' }),
    send: async (i) => { calls.sent.push(i.url); return { state: 'applied', confirmation: 'Thanks for applying' }; },
    outcome: (i, s) => calls.outcome.push([i.url, s.state]),
    status: async (c) => { calls.status.push(c); rows.find((r) => r.num === c.num).status = c.status; return { ok: true }; },
    state: () => ({ rows: rows.map((r) => ({ ...r })), log: [] }), ...over,
  };
  const passed = {};
  return { j, calls, rows, passed, steps, go: () => run(j, ['NO'], passed, steps, () => {}), at: (url) => j.run.items.find((i) => i.url === url) };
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
  const t = setup([[u(1), 'A', 'Dev'], [u(2), 'A', 'Dev 2']], { [u(1)]: [3.9], [u(2)]: [3.5] }, { send: async () => { throw lost; } });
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
  assert.ok(n <= 2); // the one beside it had already begun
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

test('a site that refuses gets one more try at the end, then the job is left for you', async () => {
  const looks = [], other = "https://careers.example.org/3";
  const t = setup([[u(1), 'A', 'Dev'], [u(2), 'B', 'Dev'], [other, 'C', 'Dev']], { [u(2)]: [2], [other]: [4] }, {
    look: async (part, _, again = false) => { looks.push([part.map((i) => i.url), again]); return part.map((i) => (i.url === u(1) || (i.url === other && !again) ? { refused: true } : { rate: true, why: '' })); } });
  await t.go();
  assert.deepEqual(looks, [[[u(1), u(2), other], false], [[u(1)], true], [[other], true]]);
  assert.equal(t.at(u(1)).state, 'failed');
  assert.match(t.at(u(1)).why, /Open it yourself/);
  assert.equal(t.rows[0].url, u(2)); // the readable one was rated first
  assert.deepEqual(t.calls.sent, [other]);
});

test('a second look that goes wrong costs only that job, not the run', async () => {
  const t = setup([[u(1), 'A', 'Dev'], [u(2), 'B', 'Dev']], { [u(2)]: [4] }, {
    look: async (part, _, again = false) => { if (again && part[0].url === u(1)) throw new Error('It took longer than 6 minutes.'); return part.map(() => (again ? { rate: true, why: '' } : { refused: true })); } });
  await t.go();
  assert.equal(t.at(u(1)).state, 'failed');
  assert.deepEqual(t.calls.sent, [u(2)]);
});

test('a site that says no again is not asked for its other postings', async () => {
  const looks = [];
  const t = setup([[u(1), 'A', 'Dev'], [u(2), 'B', 'Dev'], [u(3), 'C', 'Dev']], {}, {
    look: async (part, _, again = false) => { if (again) looks.push(part[0].url); return part.map(() => ({ refused: true })); } });
  await t.go();
  assert.deepEqual(looks, [u(1)]);
  assert.deepEqual([1, 2, 3].map((n) => t.at(u(n)).state), ['failed', 'failed', 'failed']);
});

test('companies are rated two at a time, but forms are sent one at a time', async () => {
  let now = 0, most = 0, forms = 0, mostForms = 0;
  const pause = () => new Promise((r) => setTimeout(r, 5)), rows = [];
  const t = setup([1, 2, 3, 4].map((n) => [u(n), `Co${n}`, 'Dev']), {}, {
    rate: async (_, { url }) => { most = Math.max(most, ++now); await pause(); now--; const num = 100 + rows.length; rows.push({ num, url, report: `reports/${num}.md`, score: '4/5', status: 'Evaluated', company: `Co${url.at(-1)}`, role: 'Dev' }); return `reports/${num}.md`; },
    send: async () => { mostForms = Math.max(mostForms, ++forms); await pause(); forms--; return { state: 'applied' }; } }, rows);
  await t.go();
  assert.equal(most, 2);
  assert.equal(mostForms, 1);
  assert.ok(t.j.run.items.every((i) => i.state === 'applied'));
});

test('two names for one company still get one application', async () => {
  const rows = [], t = setup([[u(1), 'Brightpine', 'Dev'], [u(2), 'ictjob.be - Brightpine', 'Dev']], {}, {
    rate: async (_, { url }) => { const num = 100 + rows.length; rows.push({ num, url, report: `reports/${num}.md`, score: '4/5', status: 'Evaluated', company: 'Brightpine', role: 'Dev' }); return `reports/${num}.md`; } }, rows);
  await t.go();
  assert.equal(t.calls.sent.length, 1);
});

test('a limit reached in one company stops the one beside it, and both keep their place', async () => {
  const t = setup([[u(1), 'A', 'Dev'], [u(2), 'B', 'Dev'], [u(3), 'C', 'Dev']], { [u(2)]: [4] }, {});
  const rate = async (j, { url }) => { if (url === u(1)) throw new UsageLimit('limit'); await new Promise((r) => setTimeout(r, 5)); t.rows.push({ num: 100, url, report: 'reports/100.md', score: '4/5', status: 'Evaluated', company: 'B', role: 'Dev' }); return 'reports/100.md'; };
  const steps = { rate };
  const t2 = setup([[u(1), 'A', 'Dev'], [u(2), 'B', 'Dev'], [u(3), 'C', 'Dev']], {}, steps, t.rows);
  await assert.rejects(t2.go(), UsageLimit);
  assert.deepEqual(t2.j.run.items.map((i) => i.state), ['to-rate', 'to-apply', 'to-rate']);
  assert.deepEqual(t2.calls.sent, []);
});

test('VDAB postings are read from the data their page loads', () => {
  const text = vdabText({ functie: { naam: '.NET Developer', omschrijving: { markdown: 'Build APIs.' } }, profiel: { talenKennis: [{ taalCode: { label: 'Nederlands' }, scoreCode: { label: 'Zeer goed' } }], vereisteKwalificaties: { markdown: 'C#' } } });
  assert.equal(text, '.NET Developer\n\nLanguages asked: Nederlands: Zeer goed\n\nBuild APIs.\n\nC#');
  assert.equal(vdabText({}), '');
});

test('a job that takes a new account is skipped, not left for you, and so are the company\'s others', async () => {
  const tries = [];
  const t2 = setup([[u(1), 'A', 'Dev'], [u(2), 'A', 'Dev 2'], [u(3), 'B', 'Dev']], { [u(1)]: [3.9], [u(2)]: [3.5], [u(3)]: [4] }, {
    send: async (i) => { tries.push(i.url); return { state: i.url === u(3) ? 'applied' : 'account' }; } });
  await t2.go();
  assert.deepEqual(tries.sort(), [u(1), u(3)]);
  assert.deepEqual([t2.at(u(1)), t2.at(u(2))].map((i) => [i.state, i.why]), Array(2).fill(['rated', 'Needs a new account']));
  assert.deepEqual(t2.rows.map((r) => r.status).sort(), ['Applied', 'SKIP', 'SKIP']);
  assert.deepEqual(t2.calls.outcome, [[u(3), 'applied']]); // nothing on your waiting list
});

test('an evaluation that names the employer\'s link is still found, another company\'s is not', () => {
  const body = (url) => `# X\n\n**URL:** ${url}\n`, board = 'https://board.example.com/jobs/1';
  assert.ok(reportFor('reports/378-north-harbour-2026-12-24.md', body('https://north.example.org/job/9'), board, 'North Harbour'));
  assert.ok(!reportFor('reports/379-copperleaf-2026-12-24.md', body('https://north.example.org/job/9'), board, 'North Harbour'));
  assert.ok(!reportFor('reports/378-north-harbour-2026-12-24.md', body('https://board.example.com/jobs/2'), board, 'North Harbour'));
});

test('a great match is applied to at once, and Belgian agency jobs come last', async () => {
  const order = [], rows = [], vdab = 'https://www.vdab.be/vindeenjob/vacatures/1';
  const t = setup([[vdab, 'Agency', 'Dev'], [u(1), 'A', 'Dev'], [u(2), 'A', 'Dev 2'], [u(3), 'B', 'Dev']], {}, {
    rate: async (_, { url, company }) => { order.push(url); const num = 100 + rows.length; rows.push({ num, url, report: `reports/${num}.md`, score: `${url === u(1) ? 4.2 : 2}/5`, status: 'Evaluated', company, role: 'Dev' }); return `reports/${num}.md`; } }, rows);
  await t.go();
  assert.deepEqual(t.calls.sent, [u(1)]);
  assert.equal(t.at(u(2)).state, 'passed');
  assert.deepEqual([order.includes(u(2)), order.at(-1)], [false, vdab]);
});

test('a daily goal counts what you sent today and stops before the next form', async () => {
  const rows = [], log = [{ num: 1, to: 'Applied', date: localToday() }, { num: 2, to: 'Applied', date: '2020-01-01' }];
  const t = setup([1, 2, 3, 4].map((n) => [u(n), `Co${n}`, 'Dev']), Object.fromEntries([1, 2, 3, 4].map((n) => [u(n), [3.5]])), {}, rows);
  t.steps.state = () => ({ rows: rows.map((r) => ({ ...r })), log });
  t.steps.status = async ({ num, status }) => { rows.find((r) => r.num === num).status = status; log.push({ num, to: status, date: localToday() }); return { ok: true }; };
  Object.assign(t.j.run, { daily: true, goal: 3, send: true });
  await t.go();
  assert.equal(t.calls.sent.length, 2);
  assert.equal(t.j.run.met, true);
});

test('a daily search without sending never opens a form', async () => {
  const t = setup([[u(1), 'A', 'Dev'], [u(2), 'B', 'Dev'], [u(3), 'C', 'Dev']], { [u(1)]: [4.5], [u(2)]: [2], [u(3)]: [3.2] });
  Object.assign(t.j.run, { daily: true, goal: 5, send: false });
  await t.go();
  assert.deepEqual([t.calls.sent, t.calls.status, t.calls.outcome], [[], [], []]);
  assert.deepEqual([1, 2, 3].map((n) => t.at(u(n)).state), ['ready', 'rated', 'ready']);
  assert.equal(t.j.run.met, false);
});

test('a daily search reads 60 new postings at most, and rests the ones that failed', async () => {
  const jobs = Array.from({ length: 70 }, (_, n) => [u(n + 1), `Co${n}`, 'Dev']);
  const t = setup(jobs, {}, { rate: async () => { throw new Error('no answer'); } });
  Object.assign(t.j.run, { daily: true, goal: 5, send: false });
  await t.go();
  assert.equal(t.j.run.items.length, 60);
  assert.equal(Object.values(t.passed).filter((p) => p.failed).length, 60);
  t.j.run = { items: [], auto: true, daily: true, goal: 5, send: false };
  await t.go();
  assert.equal(t.j.run.items.length, 10);
});

test('asks before each application, and sends only after a yes', async () => {
  const t = setup([[u(1), 'A', 'Dev'], [u(2), 'A', 'Dev 2'], [u(3), 'B', 'Dev']], { [u(1)]: [3.5], [u(2)]: [3.9], [u(3)]: [3.2] });
  delete t.j.run.auto; // the default: nothing said means ask
  await t.go();
  assert.deepEqual([t.calls.sent, t.calls.status], [[], []]);
  assert.deepEqual([1, 2, 3].map((n) => t.at(u(n)).state), ['rated', 'ask', 'ask']);
  assert.equal(t.at(u(2)).folder, 'output/x'); // the CV and letter are there to read first
  await run(t.j, [], t.passed, t.steps, () => {}, t.at(u(2)));
  assert.deepEqual(t.calls.sent, [u(2)]);
  assert.deepEqual([t.at(u(2)).state, t.at(u(3)).state], ['applied', 'ask']);
});

test('a yes that could not be acted on is asked for again', async () => {
  const t = setup([[u(1), 'A', 'Dev']], { [u(1)]: [3.5] }, { send: async () => { throw new UsageLimit('limit'); } });
  t.j.run.auto = false;
  await t.go();
  await run(t.j, [], t.passed, t.steps, () => {}, t.at(u(1)));
  assert.deepEqual([t.at(u(1)).state, t.at(u(1)).ok], ['ask', false]);
  assert.deepEqual(unfinished([{ state: 'to-apply', ok: true }, { state: 'ask' }]).map((i) => i.state), ['ask', 'ask']);
});

test('applications waiting for a yes count toward the daily goal', async () => {
  const t = setup([1, 2, 3, 4].map((n) => [u(n), `Co${n}`, 'Dev']), Object.fromEntries([1, 2, 3, 4].map((n) => [u(n), [3.5]])));
  Object.assign(t.j.run, { auto: false, daily: true, goal: 2, send: true });
  await t.go();
  assert.equal(t.calls.sent.length, 0);
  assert.equal(t.j.run.items.filter((i) => i.state === 'ask').length, 2);
  assert.equal(t.j.run.met, true);
});

test('sending without asking is off unless clearly switched on', () => {
  const file = join(process.env.CAREER_OPS_ROOT, 'data', 'dashboard-apply.json');
  assert.equal(sendsAlone(), false);
  for (const odd of ['{"auto":"yes"}', '{"auto":1}', 'null', '{']) { writeFileSync(file, odd); assert.equal(sendsAlone(), false); }
  assert.equal(setSendsAlone('true').auto, false);
  assert.equal(setSendsAlone(true).auto, true);
  assert.equal(setSendsAlone(false).auto, false);
});
