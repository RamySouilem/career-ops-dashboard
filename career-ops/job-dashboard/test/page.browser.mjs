// The page in a real browser, on the demo data: npm run test:browser. Not part of the quick tests,
// because it needs the browser that `npm start` downloads. CHROME can name another one.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const DASH = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://localhost:4398';
let server, browser, page;
const errors = [];

before(async () => {
  server = spawn(process.execPath, [join(DASH, 'server.mjs'), '--demo'], { env: { ...process.env, PORT: '4398', NO_OPEN: '1', DEMO_SPEED: '20' }, stdio: 'ignore' });
  for (let n = 0; n < 100 && !await fetch(URL).then(() => true, () => false); n++) await new Promise((r) => setTimeout(r, 100));
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL);
  await page.getByText('Northwind Robotics').first().waitFor();
  await page.keyboard.press('Escape'); // the first-visit tour
});
after(async () => { await browser?.close(); server?.kill(); });

test('search narrows the list', async () => {
  const box = page.locator('#q');
  await box.fill('kestrel');
  await page.locator('tbody').getByText('Northwind Robotics').waitFor({ state: 'hidden' });
  assert.ok(await page.locator('tbody').getByText('Kestrel Analytics').isVisible());
  await box.fill('');
  await page.locator('tbody').getByText('Northwind Robotics').waitFor();
});

test('every Settings tab opens, and sending without asking starts off', async () => {
  await page.locator('#settingsBtn').click();
  for (const tab of await page.locator('#dtabs button').allInnerTexts()) {
    await page.locator('#dtabs').getByText(tab, { exact: true }).click();
    assert.equal(await page.getByText('Could not load your settings.').count(), 0, tab);
  }
  await page.locator('#dtabs [data-tab=daily]').click();
  await page.getByText('Advanced').click();
  assert.equal(await page.locator('#sendsAlone').isChecked(), false);
  await page.keyboard.press('Escape');
});

test('Find, rate and apply asks first; Apply and Don\'t apply do what they say', async () => {
  if (!await page.locator('#mapBody').isVisible()) await page.locator('#mapToggle').click();
  await page.locator('#places [data-p=DE]').click();
  assert.match(await page.locator('#mapNote').innerText(), /Asks you before each application/);
  await page.locator('#mapAuto').click();
  await page.locator('#run .rnow', { hasText: /^Done/ }).waitFor();
  assert.equal(await page.locator('#run [data-list=sent] b').innerText(), '0');
  const asks = page.locator('#run [data-answer=yes]'), before = await asks.count();
  assert.ok(before >= 2);
  await asks.first().click();
  await page.locator('#run [data-list=sent] b', { hasText: '1' }).waitFor();
  await page.locator('#run .rnow', { hasText: /^Done/ }).waitFor();
  await page.locator('#run [data-answer=no]').first().click();
  for (let n = 0; n < 50 && await asks.count() !== before - 2; n++) await page.waitForTimeout(100);
  assert.equal(await asks.count(), before - 2);
  assert.equal(await page.locator('#run [data-list=sent] b').innerText(), '1');
});

test('nothing went wrong in the page', () => assert.deepEqual(errors, []));
