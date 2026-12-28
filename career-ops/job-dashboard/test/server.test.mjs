import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The real server on the demo data, asked the way the page asks it
const DASH = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4397, BASE = `http://localhost:${PORT}`;
let server;
const get = (path) => fetch(BASE + path);
const post = (path, body, headers = {}) => fetch(BASE + path, { method: 'POST', headers: { origin: BASE, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const until = async (check, what) => {
  for (let n = 0; n < 200; n++) { const v = await check().catch(() => null); if (v) return v; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`Waited 20 seconds for ${what}`);
};

before(async () => {
  server = spawn(process.execPath, [join(DASH, 'server.mjs'), '--demo'], { env: { ...process.env, PORT: String(PORT), NO_OPEN: '1', DEMO_SPEED: '200' }, stdio: 'ignore' });
  await until(() => get('/api/state').then((r) => r.ok), 'the server');
});
after(() => server.kill());

test('serves the page and every file it links to', async () => {
  const html = await (await get('/')).text();
  const files = [...html.matchAll(/(?:src|href)="(\/[^"#?]+)"/g)].map((m) => m[1]);
  assert.ok(files.includes('/app.js') && files.includes('/app.css'));
  for (const f of [...files, '/world-map.json']) assert.equal((await get(f)).status, 200, f);
});

test('lists the jobs, and their evaluations open', async () => {
  const { rows } = await (await get('/api/state')).json();
  assert.ok(rows.length >= 7);
  const { report } = rows.find((r) => r.report);
  assert.equal((await get(`/api/report?p=${encodeURIComponent(report)}`)).status, 200);
});

test('serves nothing outside the job folders', async () => {
  for (const p of ['/output/../run.json', '/output/%2e%2e/run.json', '/data/applications.md', '/api/report?p=../../../package.json']) assert.equal((await get(p)).status, 404, p);
});

test('other websites can\'t read your jobs or press a button', async () => {
  const status = await new Promise((done, fail) => request({ host: '127.0.0.1', port: PORT, path: '/api/state', headers: { host: 'evil.example' } }, (r) => { r.resume(); done(r.statusCode); }).on('error', fail).end());
  assert.equal(status, 421);
  for (const path of ['/api/auto', '/api/auto/answer', '/api/auto/choice', '/api/status', '/api/daily']) {
    assert.equal((await post(path, {}, { origin: 'https://evil.example' })).status, 403, path);
    assert.equal((await post(path, {}, { 'content-type': 'text/plain' })).status, 403, path);
  }
});

test('Find, rate and apply waits for a yes, then sends only that job', async () => {
  const job = async () => (await get('/api/job')).json();
  assert.equal((await post('/api/auto', { places: [] })).status, 409);
  assert.equal((await post('/api/auto', { places: ['DE'] })).status, 200);
  const ended = () => until(async () => { const j = await job(); return j.state !== 'running' && j; }, 'the run');
  const asks = (j) => j.run.items.filter((i) => i.state === 'ask');
  let j = await ended();
  assert.equal(j.state, 'done');
  assert.ok(asks(j).length >= 2);
  assert.equal(j.run.items.filter((i) => i.state === 'applied').length, 0);
  const [yes, no] = [asks(j).find((i) => i.company === 'Tidewater Maps'), asks(j).find((i) => i.company !== 'Tidewater Maps')];
  assert.equal((await post('/api/auto/answer', { num: yes.num })).status, 400); // no clear answer is no answer
  assert.equal((await post('/api/auto/answer', { num: no.num, yes: false })).status, 200);
  assert.equal((await post('/api/auto/answer', { num: yes.num, yes: true })).status, 200);
  j = await ended();
  assert.deepEqual(j.run.items.filter((i) => i.state === 'applied').map((i) => i.company), ['Tidewater Maps']);
  const { rows } = await (await get('/api/state')).json();
  assert.equal(rows.find((r) => r.num === yes.num).status, 'Applied');
  assert.equal(rows.find((r) => r.num === no.num).status, 'Evaluated');
});
