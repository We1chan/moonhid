// The expectations here are handwritten, not serialized from MoonHID.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = process.argv[2] ?? 'js';
assert.ok(['native', 'js'].includes(target));
function build(pkg, backend) {
  const result = spawnSync('moon', ['build', 'src/' + pkg, '--target', backend, '--release'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const dir = join(root, '_build', backend, 'release/build', pkg);
  const outputs = readdirSync(dir).filter(file => file.endsWith(backend === 'js' ? '.js' : '.exe'));
  assert.equal(outputs.length, 1);
  return join(dir, outputs[0]);
}
const cli = build('cmd/moonhid', target);
// Load the standalone ESM without relying on an enclosing package.json.
const source = readFileSync(build('browser', 'js')).toString('base64');
const { keyboard_trace } = await import('data:text/javascript;base64,' + source);
const scratch = mkdtempSync(join(tmpdir(), 'moonhid-keys-'));
const rootCase = join(root, 'examples/keyboard');
const read = name => readFileSync(join(rootCase, name), 'utf8');
const late = read('late-page.hex');
const expected = read('expected.jsonl');
function check(desc, frames, expect, exit, mode = '--keyboard') {
  const strict = mode === '--keyboard-strict';
  writeFileSync(join(scratch, 'd.hex'), desc);
  writeFileSync(join(scratch, 'f.txt'), frames);
  const args = ['replay', mode, 'd.hex', 'f.txt'];
  if (expect !== null) {
    writeFileSync(join(scratch, 'e.jsonl'), expect);
    args.push('--expect', 'e.jsonl');
  }
  const result = spawnSync(target === 'js' ? process.execPath : cli, target === 'js' ? [cli, ...args] : args,
    { cwd: scratch, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  assert.equal(result.status, exit, result.stderr);
  const rows = result.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  const web = JSON.parse(keyboard_trace(desc, frames, strict));
  assert.equal(web.ok, true);
  assert.deepEqual(web.rows, rows.map(({ line, wire_hex, keyboard, diagnostic }) =>
    diagnostic ? { line, diagnostic } : { line, wire_hex, keyboard }));
  return { rows, stderr: result.stderr };
}
// A nonzero exit must preserve all JSONL lines, even if the caller delays
// draining a pipe. Force more data than the pipe can buffer on Linux.
async function checkSlowReader(code, wire) {
  const count = 2048;
  writeFileSync(join(scratch, 'd.hex'), late);
  writeFileSync(join(scratch, 'f.txt'), (wire + '\n').repeat(count));
  writeFileSync(join(scratch, 'e.jsonl'), '{"active":[]}\n'.repeat(count));
  const args = ['replay', '--keyboard', 'd.hex', 'f.txt', '--expect', 'e.jsonl'];
  const child = spawn(target === 'js' ? process.execPath : cli,
    target === 'js' ? [cli, ...args] : args, {cwd: scratch, timeout: 30000});
  const closed = once(child, 'close');
  const chunks = [];
  child.stderr.resume();
  await delay(500);
  child.stdout.on('data', data => chunks.push(data));
  const [status] = await closed;
  assert.equal(status, code);
  const lines = Buffer.concat(chunks).toString('utf8').split(/\r?\n/);
  assert.equal(lines.pop(), '');
  assert.equal(lines.length, count);
  for (const [index, text] of lines.entries()) {
    const row = JSON.parse(text);
    assert.equal(row.line, index + 1);
    assert.equal(row.matched, code === 1 ? null : false);
  }
}
try {
  await checkSlowReader(1, '03 01 01');
  await checkSlowReader(3, '03 04 06');
  const clean = check(late, read('valid.txt'), expected, 0);
  assert.equal(clean.stderr, '');
  assert.ok(clean.rows.every(r => r.matched && r.report_id === 3));
  assert.deepEqual(clean.rows.map(r => r.keyboard.keys), [[], [4], [4, 6], [6], []]);
  assert.deepEqual(clean.rows[2].decoded.values.map(v => v.usage), [{page: 7, id: 4}, {page: 7, id: 6}]);
  assert.deepEqual(clean.rows[2].keyboard.pressed, [6]);
  assert.deepEqual(clean.rows[2].keyboard.held, [4]);
  assert.deepEqual(clean.rows[3].keyboard.released, [4]);
  const missing = check(late, read('missing.txt'), expected, 3);
  assert.match(missing.stderr, /line 3: active: missing Usage 7:6/);
  const extra = check(late, '03 04 06', '{"active":[{"page":7,"id":4}]}', 3);
  assert.match(extra.stderr, /unexpected Usage 7:6/);
  const fault = check(late, read('faults.txt'), expected, 1);
  assert.match(fault.stderr, /keyboard line 3: error_rollover field 0 slot 0/);
  assert.doesNotMatch(fault.stderr, /missing/);
  assert.equal(fault.rows[2].matched, null);
  assert.equal(fault.rows[2].keyboard.keys, null);
  assert.equal(fault.rows[2].keyboard.issues.length, 2);
  assert.equal(fault.rows[2].difference, undefined);
  assert.equal(fault.rows[3].keyboard.state, 'recovered');
  assert.deepEqual(fault.rows[3].keyboard.pressed, []);
  assert.equal(fault.rows[3].matched, true);
  assert.deepEqual(fault.rows[4].keyboard.released, [6]);
  const errors = check(late, '# header\r\n03 02 03 # both\r\nzz\r\n03 00 00', null, 1);
  assert.equal(errors.rows[0].line, 2);
  assert.deepEqual(errors.rows[0].keyboard.issues.map(i => i.code), ['post_fail', 'error_undefined']);
  assert.equal(errors.rows[1].diagnostic.code, 'invalid_hex');
  assert.equal(errors.rows[2].keyboard.state, 'baseline');
  const idle = '{"active":[]}';
  const range = check(late, '03 ff 00', idle, 0);
  assert.equal(range.rows[0].keyboard.issues[0].blocking, false);
  assert.equal(range.rows[0].matched, true);
  const strict = check(late, '03 ff 00', idle, 1, '--keyboard-strict');
  assert.equal(strict.rows[0].matched, null);
  assert.match(strict.stderr, /out_of_range/);
  assert.match(check('05 07 09 04 15 00 25 02 75 08 95 01 81 00', '01', idle, 1, '--keyboard-strict').stderr, /unmapped_selector/);
  const mixed = check('05 07 09 04 0b 01 00 0c 00 09 03 15 01 25 03 75 08 95 02 81 00', '01 02', null, 0);
  assert.deepEqual(mixed.rows[0].keyboard.keys, [4]);
  assert.equal(check('05 09 09 01 15 00 25 01 75 08 95 01 81 02', '01', null, 1).rows[0].diagnostic.code, 'not_keyboard');
  const mediaOnly = '05 0c 09 e9 0b 04 00 07 00 15 00 25 01 75 08 95 01 81 02';
  assert.equal(check(mediaOnly, '01', null, 1).rows[0].diagnostic.code, 'not_keyboard');
  // Two interleaved keyboard IDs, one also carrying a Consumer switch.
  const composite = '05 07 85 01 19 00 29 65 15 00 25 65 75 08 95 01 81 00 ' +
    '85 ff 19 00 29 65 81 00 05 0c 09 e9 25 01 81 02';
  const expect = [{active:[{page:7,id:4}]}, {active:[{page:12,id:233},{page:7,id:6}]},
    {active:[]}, {active:[{page:7,id:6}]}, {active:[]}].map(r => JSON.stringify(r)).join('\n');
  const sequence = check(composite, '01 04\nff 06 01\n01 01\nff 06 00\n01 00', expect, 1);
  assert.deepEqual(sequence.rows.map(r => r.matched), [true, true, null, true, true]);
  assert.deepEqual(sequence.rows.map(r => r.keyboard.state),
    ['baseline', 'baseline', 'unreliable', 'tracked', 'recovered']);
  assert.deepEqual(sequence.rows[3].keyboard.held, [6]);
  assert.deepEqual(sequence.rows[4].keyboard.released, []);
  const short = check(composite, '01 04\nff 06 01\n01\nff 06 00\n01 00', null, 1);
  assert.equal(short.rows[2].diagnostic.code, 'report_length');
  assert.deepEqual(short.rows.slice(3).map(r => r.keyboard.state), ['baseline', 'baseline']);
  console.log('Keyboard ' + target + ' + browser: A+C matched (0), missing C (3), rollover (1), recovery, status codes, ranges, pages and slot locations passed.');
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
