import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMarked, markOf, nodeOk } from '../start.mjs';

const CODE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('says which Node.js versions work, the same ones as package.json', () => {
  assert.deepEqual(['v22.19.0', 'v23.4.0', 'v24.16.0', 'v26.0.0'].map(nodeOk), [true, true, true, true]);
  assert.deepEqual(['v18.20.0', 'v20.11.1', 'v22.18.9', 'v23.3.0'].map(nodeOk), [false, false, false, false]);
  assert.equal(JSON.parse(readFileSync(join(CODE, 'package.json'), 'utf8')).engines.node, '^22.19.0 || >=23.4.0');
});

test('installs again only when what decides the install changed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'job-dashboard-start-')), list = join(dir, 'package.json'), done = join(dir, 'ready');
  writeFileSync(list, '{\n"a": 1\n}');
  assert.equal(isMarked(done, markOf([list])), false);
  writeFileSync(done, markOf([list]));
  assert.equal(isMarked(done, markOf([list])), true);
  writeFileSync(list, '{\r\n"a": 1\r\n}'); // Windows line endings are not a change
  assert.equal(isMarked(done, markOf([list])), true);
  writeFileSync(list, '{\n"a": 2\n}');
  assert.equal(isMarked(done, markOf([list])), false);
});

// What stopped the first outside tester: next wanted a newer sharp than the lock file had
test('the AI part\'s package-lock.json fits its package.json', () => {
  const lock = JSON.parse(readFileSync(join(CODE, 'web', 'package-lock.json'), 'utf8')).packages;
  const pkg = JSON.parse(readFileSync(join(CODE, 'web', 'package.json'), 'utf8'));
  for (const kind of ['dependencies', 'devDependencies']) assert.deepEqual(lock[''][kind], pkg[kind]);
  const num = (v) => v.split('.').map(Number);
  const old = [];
  for (const [path, p] of Object.entries(lock)) {
    for (const [name, range] of Object.entries({ ...p.dependencies, ...p.optionalDependencies })) {
      const want = /^\^(\d+\.\d+\.\d+)$/.exec(range)?.[1];
      // The copy npm would load: the nearest node_modules above the package
      let at = path, got;
      for (;;) {
        got = lock[`${at ? `${at}/` : ''}node_modules/${name}`]?.version;
        if (got || !at) break;
        at = at.includes('/node_modules/') ? at.slice(0, at.lastIndexOf('/node_modules/')) : '';
      }
      if (!want || !/^\d+\.\d+\.\d+$/.test(got || '')) continue;
      const [a, b] = [num(got), num(want)];
      if (a[0] !== b[0] || a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])) old.push(`${path || 'web'} needs ${name} ${range}, the lock has ${got}`);
    }
  }
  assert.deepEqual(old, []);
});
