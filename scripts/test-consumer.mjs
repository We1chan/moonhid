// Exercise the public package across a module boundary without a registry release.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = process.argv[2] ?? 'js';
assert.ok(['wasm', 'wasm-gc', 'js', 'native'].includes(target));
const cwd = mkdtempSync(join(tmpdir(), 'moonhid-client-'));
function moon(...args) {
  return execFileSync(process.env.MOON_BIN ?? 'moon', args, {cwd, encoding: 'utf8'});
}
try {
  for (const [name, dir] of [['library', root], ['client', join(root, 'examples/keyboard-consumer')]]) {
    for (const file of ['moon.mod', 'src']) {
      cpSync(join(dir, file), join(cwd, name, file), { recursive: true });
    }
  }
  moon('work', 'init', 'library', 'client');
  const tests = moon('test', '-p', 'demo/keycheck', '--target', target);
  assert.match(tests, /Total tests: 4, passed: 4, failed: 0/);
  const output = moon('run', 'client/src', '--target', target).trim().split(/\r?\n/);
  assert.deepEqual(output, ['pass', 'missing_C', 'error_rollover']);
  console.log('Independent demo/keycheck (' + target + '): ' + tests.trim(), ...output);
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
