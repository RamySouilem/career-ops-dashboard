// Installs what is missing, then opens the dashboard. This is what `npm start` runs, and the
// double-click installers and the "Job search" icon use it too, so there is one way to set up.
//   (nothing)   install if needed, open your dashboard
//   --demo      made-up sample jobs; skips the browser and the AI part, so it starts in seconds
//   --setup     install only
//   --test      install what the tests need, then run them
// It runs before anything is installed, so it uses nothing but Node.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CODE = join(HERE, '..'), WEB = join(CODE, 'web');
const HELP = 'https://github.com/RamySouilem/career-ops-dashboard/blob/main/GUIDE.md#when-something-goes-wrong';

/** career-ops needs Node.js 22.19 or newer, but not 23.0 to 23.3 (see "engines" in package.json). */
export function nodeOk(version) {
  const [a, b] = version.replace(/^v/, '').split('.').map(Number);
  return a > 23 || (a === 23 && b >= 4) || (a === 22 && b >= 19);
}

// Each part leaves a mark once it is in, made from the files that decide what gets installed.
// After a `git pull` that changes them the mark no longer fits, and the part is installed again.
export const markOf = (files) => {
  const h = createHash('sha256');
  for (const f of files) h.update(existsSync(f) ? readFileSync(f, 'utf8').replace(/\r\n/g, '\n') : 'none');
  return h.digest('hex').slice(0, 16);
};
export const isMarked = (file, mark) => existsSync(file) && readFileSync(file, 'utf8') === mark;
const filesIn = (dir) => readdirSync(dir, { withFileTypes: true, recursive: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)).sort();

const say = (text) => console.log(`\n\x1b[36m${text}\x1b[0m`);
/** Runs npm or npx in a folder, showing its output. Resolves to whether it worked. */
function sh(line, cwd, env) {
  return spawnSync(line, { cwd, shell: true, stdio: 'inherit', env: { ...process.env, ...env } }).status === 0;
}
const has = (command) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [command], { stdio: 'ignore' }).status === 0;

/** career-ops' own packages: nothing runs without them. */
function core() {
  const done = join(CODE, 'node_modules', '.dashboard-ready'), mark = markOf([join(CODE, 'package.json')]);
  if (isMarked(done, mark)) return true;
  say('Installing career-ops (once, under a minute)');
  // Its own install step would fetch the browser too; that is a step of its own here
  if (!sh('npm install --no-fund --no-audit', CODE, { PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1' })) return false;
  writeFileSync(done, mark);
  return true;
}
/** The browser that makes PDFs and reads job pages. */
async function browser() {
  const { chromium } = await import(pathToFileURL(join(CODE, 'node_modules', 'playwright', 'index.mjs')).href);
  if (existsSync(chromium.executablePath())) return true;
  say('Downloading a browser for PDFs and job pages (once, about 150 MB)');
  return sh('npx playwright install chromium', CODE);
}
/** career-ops' web app, which runs the AI: rating jobs, writing CVs. */
function ai() {
  const done = join(WEB, '.next', 'dashboard-ready');
  const mark = markOf([join(WEB, 'package.json'), join(WEB, 'package-lock.json'), ...filesIn(join(WEB, 'src'))]);
  if (isMarked(done, mark) && existsSync(join(WEB, 'node_modules', 'next'))) return true;
  say('Installing the AI part, which rates jobs and writes CVs (once, a few minutes)');
  // npm ci installs the exact versions in package-lock.json, and refuses if that list is out of
  // step with package.json. npm install sorts that out by itself.
  if (!sh('npm ci --no-fund --no-audit', WEB)) {
    console.log('That did not work. Trying another way...');
    if (!sh('npm install --no-fund --no-audit', WEB)) return false;
  }
  if (!sh('npm run build', WEB, { NEXT_TELEMETRY_DISABLED: '1' })) return false;
  writeFileSync(done, mark);
  return true;
}

async function main(args) {
  const on = (flag) => args.includes(flag);
  if (!nodeOk(process.version)) {
    console.error(`\nThis needs Node.js 22.19 or newer. You have ${process.version}.\nGet the LTS version from https://nodejs.org, open a new terminal, and run the same command again.\n`);
    return 1;
  }
  if (!core()) {
    console.error(`\nThe install stopped. The lines above say why. If they mention the network, check your connection and run the same command again.\nMore help: ${HELP}\n`);
    return 1;
  }
  if (on('--test')) return sh('node --test "job-dashboard/test/*.test.mjs"', CODE) ? 0 : 1;
  if (!on('--demo')) {
    // The dashboard opens without these; it only can't do everything, and says so
    const missing = [];
    if (!await browser()) missing.push('The browser did not install, so PDFs will not work yet.');
    if (!ai()) missing.push('The AI part did not install, so rating jobs and writing CVs will not work yet.');
    if (missing.length) console.log(`\n\x1b[33m${missing.join('\n')}\nThe lines above say why. Run the same command again to retry. More help: ${HELP}\x1b[0m`);
    if (!has('claude')) console.log('\nOne thing left for the AI buttons: install Claude Code and sign in once.\nhttps://code.claude.com/docs/en/quickstart');
    if (on('--setup')) return missing.length ? 1 : 0;
  }
  process.chdir(CODE);
  await import('./server.mjs');
  return null; // the server keeps running
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const code = await main(process.argv.slice(2));
  if (code !== null) process.exit(code);
}
