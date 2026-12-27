import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runSteps, acceptanceFailed, validateMoonc, windowsNativeSkipReason } from './acceptance.mjs';

for (const version of ['0.10.20', '1.0.0-rc1', '1.0.0-rc2']) {
  assert.match(validateMoonc(`moon 0.1.20261218\r\nmoonc v${version}+abcdef (2026-12-22)`), /1\.0\.0-rc3/);
}
for (const version of ['1.0.0-rc3+59b6157b9', '1.0.0-rc10', '1.0.0', '1.0.1', '1.1.0-rc1', '2.0.0']) {
  assert.equal(validateMoonc(`moonc v${version}\n`), undefined);
}
assert.match(validateMoonc('moon 0.1.20261218'), /无法识别/);

// Windows native detection mirrors moon: MOON_CC, a developer shell, then vswhere.
{
  const queried = [];
  const none = { find: async () => null, query: (command, args) => { queried.push(args); return ''; } };
  assert.equal(await windowsNativeSkipReason({ platform: 'linux', env: {}, ...none }), null);
  assert.equal(await windowsNativeSkipReason({ platform: 'darwin', env: {}, ...none }), null);
  assert.match(await windowsNativeSkipReason({ platform: 'win32', arch: 'x64', env: {}, ...none }), /MSVC.*MinGW/s);
  assert.ok(queried.at(-1).includes('Microsoft.VisualStudio.Component.VC.Tools.x86.x64'));
  await windowsNativeSkipReason({ platform: 'win32', arch: 'arm64', env: {}, ...none });
  assert.ok(queried.at(-1).includes('Microsoft.VisualStudio.Component.VC.Tools.ARM64'));
  assert.equal(await windowsNativeSkipReason({ platform: 'win32', env: { MOON_CC: 'cl.exe' }, ...none }), null);
  const cl = { ...none, platform: 'win32', arch: 'x64', find: async names => names.includes('cl') ? 'C:/VC/cl.exe' : null };
  assert.equal(await windowsNativeSkipReason({ ...cl, env: { VCINSTALLDIR: 'C:/VC/' } }), null);
  assert.equal(await windowsNativeSkipReason({ ...cl, env: { VCINSTALLDIR: 'C:/VC/', VSCMD_ARG_TGT_ARCH: 'x64' } }), null);
  // moon ignores a bare cl.exe on PATH (for example from CUDA) and picks gcc.
  assert.match(await windowsNativeSkipReason({ ...cl, env: {} }), /C:\/VC\/cl\.exe.*MOON_CC/s);
  assert.match(await windowsNativeSkipReason({ ...cl, env: { VCINSTALLDIR: 'C:/VC/', VSCMD_ARG_TGT_ARCH: 'x86' } }), /C:\/VC\/cl\.exe/);
  assert.match(await windowsNativeSkipReason({ ...none, platform: 'win32', arch: 'x64', env: { VCINSTALLDIR: 'C:/VC/' } }), /MSVC/);
  assert.equal(await windowsNativeSkipReason({ platform: 'win32', env: {}, ...none, query: () => 'C:\\Program Files\\Microsoft Visual Studio\\2022\\BuildTools' }), null);
}

const scratch = await mkdtemp(join(tmpdir(), 'moonhid 验收 with spaces-'));
try {
  const results = await runSteps([
    { id: 'argv', name: 'Unicode argv', command: process.execPath, args: ['-e', 'process.stdout.write(process.argv[1])', '值 with spaces; $literal'] },
    { id: 'failure', name: 'Process failure', command: process.execPath, args: ['-e', 'console.error("deliberate failure");process.exit(7)'] },
    { id: 'dependent', name: 'Must not run', command: 'missing-executable', needs: ['failure'] },
    { id: 'optional', name: 'Missing optional dependency', required: false, skipReason: 'install dependency' },
    { id: 'missing', name: 'Missing executable', command: join(scratch, 'missing.exe'), required: false },
    { id: 'old', name: 'Old compiler', command: process.execPath, args: ['-e', 'console.log("moonc v1.0.0-rc2")'], validate: validateMoonc },
    { id: 'blocked', name: 'Needs RC3', command: 'missing-executable', needs: ['old'] },
  ], { cwd: scratch, logDirectory: join(scratch, 'logs') });
  assert.deepEqual(results.map(result => result.status), ['PASS', 'FAIL', 'SKIP', 'SKIP', 'FAIL', 'FAIL', 'SKIP']);
  assert.equal(results[5].exit_code, 0);
  assert.match(results[5].output_tail, /1\.0\.0-rc3/);
  assert.equal(await readFile(results[0].log, 'utf8'), '值 with spaces; $literal');
  assert.equal(results[1].exit_code, 7);
  assert.match(results[1].output_tail, /deliberate failure/);
  assert.match(results[2].reason, /failure/);
  assert.equal(acceptanceFailed(results), true);
  assert.equal(acceptanceFailed([results[0], results[3]]), false);
  assert.equal(acceptanceFailed([results[2]]), true, 'Required SKIP must not look successful');
  assert.equal(acceptanceFailed([results[4]]), true, 'An available optional check failing must not look successful');
  console.log('验收脚本：真实进程退出码、Unicode/空格参数、失败后跳过依赖、可选缺依赖、Windows MSVC 检测和报告判定通过。');
} finally {
  await rm(scratch, { recursive: true, force: true });
}
