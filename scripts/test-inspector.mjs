import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const chromeBin = process.env.CHROME_BIN ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const profile = await mkdtemp(join(tmpdir(), 'moonhid-chrome-'));
const listener = net.createServer();
listener.listen(0, '127.0.0.1');
await once(listener, 'listening');
const port = listener.address().port;
await new Promise(resolve => listener.close(resolve));
const server = spawn(process.env.PYTHON ?? 'python3', ['scripts/serve-web.py', '--port', String(port)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
let chrome;
let socket;
const errors = [];

async function stopProcess(child, ownGroup = false) {
  if (!child?.pid) return;
  const exited = child.exitCode !== null || child.signalCode !== null;
  const done = exited ? Promise.resolve(true) : once(child, 'exit').then(() => true);
  const signal = name => {
    try {
      if (ownGroup) process.kill(-child.pid, name);
      else child.kill(name);
    } catch (error) { if (error.code !== 'ESRCH') throw error; }
  };
  const wait = async () => {
    let timer;
    try { return await Promise.race([done, new Promise(resolve => { timer = setTimeout(() => resolve(false), 3000); })]); }
    finally { clearTimeout(timer); }
  };
  signal('SIGTERM');
  if (!await wait()) {
    signal('SIGKILL');
    if (!await wait()) throw new Error(`Test process did not exit: ${child.pid}`);
  }
}

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Inspector server startup timed out')), 15000);
    server.stdout.on('data', () => { clearTimeout(timer); resolve(); });
    server.once('error', reject);
    server.once('exit', code => reject(new Error(`Inspector server exited: ${code}`)));
  });
  chrome = spawn(chromeBin, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], { detached: process.platform !== 'win32', stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome startup timed out')), 15000);
    let log = '';
    chrome.stderr.on('data', bytes => {
      log += bytes;
      const match = log.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    chrome.once('error', reject);
    chrome.once('exit', code => reject(new Error(`Chrome exited: ${code}`)));
  });
  socket = new WebSocket(endpoint);
  await once(socket, 'open');
  let nextId = 0;
  const pending = new Map();
  const pausedCore = [];
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject, timer } = pending.get(message.id);
      clearTimeout(timer); pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error))); else resolve(message.result);
    } else if (message.method === 'Fetch.requestPaused') pausedCore.push(message.params.requestId);
    else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
    else if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params.type)) errors.push(JSON.stringify(message.params.args));
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out`)); }, 15000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  await call('Runtime.enable');
  await call('Page.enable');
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  // Hold the parser download so early input and restored form values are exercised.
  await call('Fetch.enable', { patterns: [{ urlPattern: '*moonhid-core.js*', requestStage: 'Request' }] });
  await call('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  const waitForCoreRequest = () => new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      if (pausedCore.length) resolve();
      else if (Date.now() - start > 10000) reject(new Error('Parser interception timed out'));
      else setTimeout(check, 20);
    };
    check();
  });
  await waitForCoreRequest();
  const earlyDescriptor = '05 01 09 30 15 81 25 7f 75 08 95 01 81 06';
  await evaluate(`document.getElementById('descriptor').value = ${JSON.stringify(earlyDescriptor)}; document.getElementById('descriptor').dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('report').value = 'ff'; new Promise(resolve => setTimeout(resolve, 220))`);
  await call('Fetch.continueRequest', { requestId: pausedCore[0] });
  await call('Fetch.disable');
  await evaluate(`new Promise((resolve, reject) => { const start = Date.now(); const check = () => { if (document.querySelector('[data-fixture="mouse"]')) resolve(true); else if (Date.now() - start > 10000) reject(new Error('Core loading timed out')); else setTimeout(check, 20); }; check(); })`);
  assert.equal(await evaluate('document.getElementById("descriptor").value'), earlyDescriptor);
  assert.equal(await evaluate('document.getElementById("report").value'), 'ff');
  assert.match(await evaluate('document.getElementById("values").textContent'), /-1/);
  pausedCore.length = 0;
  await call('Fetch.enable', { patterns: [{ urlPattern: '*moonhid-core.js*', requestStage: 'Request' }] });
  await call('Page.reload', { ignoreCache: true });
  await waitForCoreRequest();
  await evaluate(`document.getElementById('descriptor').value = '05 q1'; document.getElementById('descriptor').dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('report').value = 'ff';`);
  await call('Fetch.continueRequest', { requestId: pausedCore[0] });
  await call('Fetch.disable');
  await evaluate(`new Promise((resolve, reject) => { const start = Date.now(); const check = () => { if (document.querySelector('[data-fixture="mouse"]')) resolve(true); else if (Date.now() - start > 10000) reject(new Error('Invalid input page loading timed out')); else setTimeout(check, 20); }; check(); })`);
  assert.equal(await evaluate('document.getElementById("descriptor").value'), '05 q1');
  assert.equal(await evaluate('document.getElementById("report").value'), 'ff');
  assert.match(await evaluate('document.getElementById("descriptor-status").textContent'), /invalid_hex/);
  assert.equal(await evaluate('document.getElementById("export").disabled'), true);
  await evaluate(`document.getElementById('descriptor').value = ${JSON.stringify(earlyDescriptor)}; document.getElementById('descriptor').dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('descriptor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));`);
  assert.equal(await evaluate('document.getElementById("report").value'), 'ff');
  assert.match(await evaluate('document.getElementById("values").textContent'), /-1/);
  // Explicitly clearing the descriptor while loading must leave an empty editor.
  pausedCore.length = 0;
  await call('Fetch.enable', { patterns: [{ urlPattern: '*moonhid-core.js*', requestStage: 'Request' }] });
  await call('Page.reload', { ignoreCache: true });
  await waitForCoreRequest();
  await evaluate(`document.getElementById('descriptor').dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('report').value = 'ff';`);
  await call('Fetch.continueRequest', { requestId: pausedCore[0] });
  await call('Fetch.disable');
  await evaluate(`new Promise((resolve, reject) => { const start = Date.now(); const check = () => { if (document.querySelector('[data-fixture="mouse"]')) resolve(true); else if (Date.now() - start > 10000) reject(new Error('Empty input page loading timed out')); else setTimeout(check, 20); }; check(); })`);
  assert.equal(await evaluate('document.getElementById("descriptor").value'), '');
  assert.equal(await evaluate('document.getElementById("report").value'), 'ff');
  assert.equal(await evaluate('document.getElementById("export").disabled'), true);
  await evaluate(`document.querySelector('[data-fixture="mouse"]').click()`);
  const fixtures = [...(await readFile(join(root, 'src/real_devices_test.mbt'), 'utf8')).matchAll(/fn real_device_([a-g])\(\) -> String \{\s*"([^"]+)"/g)];
  const setText = (id, value) => evaluate(`(() => { const node = document.getElementById(${JSON.stringify(id)}); node.value = ${JSON.stringify(value)}; node.dispatchEvent(new Event('input', { bubbles: true })); node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })); })()`);
  const text = id => evaluate(`document.getElementById(${JSON.stringify(id)}).textContent`);
  const field = index => evaluate(`document.querySelector('#values button.field-ref') && [...document.querySelectorAll('#values button.field-ref')].find(b => b.textContent === '#${index}')?.click()`);
  // Edit and click export in the same browser task, before either debounce fires.
  const exportAfterInput = (id, value) => evaluate(`(async () => {
    const editor = document.getElementById(${JSON.stringify(id)});
    editor.value = ${JSON.stringify(value)};
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    const enabled = !document.getElementById('export').disabled;
    let blob;
    const create = URL.createObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = value => { blob = value; return create(value); };
    HTMLAnchorElement.prototype.click = () => {};
    try { document.getElementById('export').click(); }
    finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
    return { enabled, data: blob ? JSON.parse(await blob.text()) : null };
  })()`);
  const editedReport = await exportAfterInput('report', '00 00 00 00');
  assert.equal(editedReport.enabled, true);
  assert.equal(editedReport.data.wire_hex, '00 00 00 00');
  assert.ok(editedReport.data.decoded.values.every(value => value.value === 0));
  const invalidReport = await exportAfterInput('report', '00 zz');
  assert.equal(invalidReport.data.wire_hex, null);
  assert.equal(invalidReport.data.decoded, null);
  const editedDescriptor = await exportAfterInput('descriptor', '05 q1');
  assert.deepEqual(editedDescriptor, { enabled: false, data: null });
  assert.equal(await evaluate('document.querySelectorAll("#values tbody tr").length'), 0);
  await evaluate(`document.querySelector('[data-fixture="mouse"]').click()`);
  // Initialize -> choose an element -> edit -> export through the actual form.
  const editField = value => evaluate(`(() => {
    const input = document.getElementById('field-value');
    input.value = ${JSON.stringify(value)};
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('apply-field').click();
  })()`);
  const chooseElement = value => evaluate(`(() => {
    const input = document.getElementById('field-element');
    input.value = ${JSON.stringify(String(value))};
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const wireText = () => evaluate('document.getElementById("report").value');
  const download = id => evaluate(`(async () => {
    let blob, filename;
    const create = URL.createObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = value => { blob = value; return create(value); };
    HTMLAnchorElement.prototype.click = function () { filename = this.download; };
    try { document.getElementById(${JSON.stringify(id)}).click(); }
    finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
    return blob ? { filename, text: await blob.text() } : null;
  })()`);
  await evaluate(`document.querySelector('[data-fixture="keyboard"]').click(); document.getElementById('initialize-report').click(); document.querySelector('#values tr[data-field="2"][data-element="2"] .field-ref').click()`);
  assert.equal(await evaluate('document.getElementById("field-element").value'), '2');
  await editField('4');
  assert.equal(await wireText(), '00 00 00 00 04 00 00 00');
  assert.match(await text('values'), /Key A/);
  await evaluate(`[...document.querySelectorAll('#reports button')].find(button => button.querySelector('strong').textContent === 'Output').click()`);
  await setText('report', 'e0');
  await chooseElement(1);
  await editField('1');
  assert.equal(await wireText(), 'e2', 'LED edit must preserve Constant bits');
  assert.match(await text('field-edit-status'), /已写入/);
  await editField('2');
  assert.equal(await wireText(), 'e2');
  assert.match(await text('field-edit-status'), /value_range/);
  assert.equal(await evaluate('document.getElementById("field-value").value'), '2', 'Rejected text must remain available for correction');
  assert.equal(await evaluate('document.getElementById("field-value").getAttribute("aria-invalid")'), 'true');
  await editField('1.5');
  assert.equal(await wireText(), 'e2');
  assert.match(await text('field-edit-status'), /value_type/);
  await chooseElement(999);
  assert.equal(await evaluate('document.getElementById("apply-field").disabled'), true);
  await chooseElement(1);
  assert.equal(await evaluate('document.getElementById("apply-field").disabled'), false);
  await editField('1');
  assert.deepEqual(await download('export-hex'), { filename: 'moonhid-output-0.hex', text: 'e2\n' });
  const encodedJson = JSON.parse((await download('export')).text);
  assert.deepEqual(encodedJson.selected_report, { kind: 'output', report_id: 0 });
  assert.equal(encodedJson.wire_hex, 'e2');
  assert.deepEqual(encodedJson.decoded.values.map(value => value.value), [0, 1, 0, 0, 0]);
  await evaluate(`[...document.querySelectorAll('#reports button')].find(button => button.querySelector('strong').textContent === 'Input').click()`);
  assert.equal(await wireText(), '00 00 00 00 04 00 00 00', 'Input and Output drafts must stay separate');
  await evaluate(`[...document.querySelectorAll('#reports button')].find(button => button.querySelector('strong').textContent === 'Output').click()`);
  assert.equal(await wireText(), 'e2');
  assert.equal(await evaluate(`(() => { const node = document.getElementById('report'); node.value = 'zz'; node.dispatchEvent(new Event('input', { bubbles: true })); return document.getElementById('export-hex').disabled && document.getElementById('field-edit-controls').disabled; })()`), true);
  assert.equal(await download('export-hex'), null, 'An invalid pending report must never export the old wire');
  await evaluate(`document.getElementById('initialize-report').click()`);
  assert.equal(await wireText(), '00', 'Initialization must cancel a pending report decode');
  await new Promise(resolve => setTimeout(resolve, 160));
  assert.match(await text('report-status'), /已解码/);
  // Element selection reveals a distant page without creating thousands of inputs.
  await setText('descriptor', '15 00 25 01 75 01 96 c9 00 81 02');
  assert.equal(await evaluate('document.getElementById("field-edit-controls").disabled'), true);
  await evaluate(`document.getElementById('initialize-report').click()`);
  await chooseElement(200);
  assert.equal(await evaluate(`document.querySelector('#values tr[data-element="200"]') !== null`), true);
  await editField('1');
  assert.equal(await wireText(), '00 '.repeat(25) + '01');
  await setText('descriptor', '85 07 15 00 26 ff 0f 75 03 95 01 81 01 75 0c 81 02 75 01 81 01');
  await setText('report', '07 ff ff');
  await editField('291');
  assert.equal(await wireText(), '07 1f 89', 'Cross-byte editing must preserve both pads and the ID');
  assert.deepEqual(await download('export-hex'), { filename: 'moonhid-input-7.hex', text: '07 1f 89\n' });
  await field(0);
  assert.equal(await evaluate('document.getElementById("field-edit-controls").disabled'), true);
  await setText('descriptor', '05 01 09 39 15 00 25 07 75 04 95 01 81 42');
  await evaluate(`document.getElementById('initialize-report').click()`);
  assert.equal(await wireText(), '0f');
  assert.match(await text('values'), /Null State/);
  await setText('report', 'af');
  await editField('2');
  assert.equal(await wireText(), 'a2', 'Unused tail bits must be preserved');
  await editField('15');
  assert.equal(await wireText(), 'af');
  assert.match(await text('values'), /Null State/);
  await editField('16');
  assert.equal(await wireText(), 'af');
  await setText('descriptor', '85 07 75 03 95 01 81 01 75 21 81 02');
  await setText('report', '07 ff ff ff ff ff');
  await editField('00 00 00 00 00');
  assert.equal(await wireText(), '07 07 00 00 00 f0');
  await editField('ff ff ff ff ff');
  assert.equal(await wireText(), '07 07 00 00 00 f0');
  assert.match(await text('field-edit-status'), /value_range/);
  await setText('descriptor', '06 00 ff 09 01 a1 01 85 05 15 00 25 01 75 08 95 04 09 02 82 02 01 09 03 92 02 01 09 04 b2 02 01 c0');
  for (const kind of ['Input', 'Output', 'Feature']) {
    await evaluate(`[...document.querySelectorAll('#reports button')].find(button => button.querySelector('strong').textContent === ${JSON.stringify(kind)}).click(); document.getElementById('initialize-report').click()`);
    assert.equal(await wireText(), '05 00 00 00 00');
    assert.equal(await evaluate('document.getElementById("field-element-row").hidden'), true);
    await editField('00 ff 01 80');
    assert.equal(await wireText(), '05 00 ff 01 80');
    await editField('00 ff');
    assert.equal(await wireText(), '05 00 ff 01 80');
    await editField('00 zz 01 80');
    assert.equal(await wireText(), '05 00 ff 01 80');
    assert.match(await text('field-edit-status'), /invalid_hex/);
  }
  await evaluate(`document.querySelector('[data-fixture="keyboard"]').click(); [...document.querySelectorAll('#reports button')].find(button => button.querySelector('strong').textContent === 'Output').click()`);
  await chooseElement(1);
  await editField('1');
  for (const width of [1440, 1100, 390]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const scheme of ['light', 'dark']) {
      await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, `Field editor overflow at ${width}/${scheme}`);
      if (process.env.MOONHID_SCREENSHOTS) {
        await mkdir(process.env.MOONHID_SCREENSHOTS, { recursive: true });
        await evaluate(`window.scrollTo(0, 0); document.querySelector('.pane-detail').scrollTop = 0`);
        const { data } = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: width === 390 });
        await writeFile(join(process.env.MOONHID_SCREENSHOTS, `field-editor-${width}-${scheme}.png`), Buffer.from(data, 'base64'));
      }
    }
  }
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await evaluate(`document.querySelector('[data-fixture="mouse"]').click()`);
  await evaluate(`document.getElementById('keyboard-panel').open = true; document.getElementById('keyboard-demo').click()`);
  const trace = await evaluate(`[...document.querySelectorAll('#keyboard-results li')].map(el => el.textContent)`);
  assert.equal(trace.length, 6);
  assert.match(trace[2], /按下 Key C.*保持 Key A/);
  assert.match(trace[3], /无法判断按键.*按键溢出.*共 6 处/);
  assert.match(trace[4], /重新建立基线/);
  assert.match(trace[5], /释放 Key C/);
  for (const width of [390, 1440]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 960, deviceScaleFactor: 1, mobile: false });
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
    if (process.env.MOONHID_SCREENSHOTS) {
      await evaluate("document.getElementById('keyboard-panel').scrollIntoView({block:'start'})");
      const { data } = await call('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(process.env.MOONHID_SCREENSHOTS, 'keyboard-' + width + '.png'), Buffer.from(data, 'base64'));
    }
  }
  await evaluate(`document.querySelector('#keyboard-results .trace-error button').click()`);
  assert.equal(await evaluate("document.getElementById('report').value"), '00 00 01 01 01 01 01 01');
  assert.equal(await evaluate("document.getElementById('field-element').value"), '0');
  await evaluate(`document.getElementById('keyboard-frames').value = '00 00 ff 00 00 00 00 00'; document.getElementById('keyboard-run').click()`);
  assert.equal(await evaluate("document.querySelectorAll('#keyboard-results .trace-warn').length"), 1);
  await evaluate(`document.getElementById('keyboard-strict').click()`);
  assert.equal(await evaluate("document.querySelectorAll('#keyboard-results .trace-error').length"), 1);
  await evaluate(`document.getElementById('keyboard-panel').open = false; document.querySelector('[data-fixture="mouse"]').click()`);
  assert.equal(await evaluate("document.querySelectorAll('#keyboard-results li').length"), 0);
  // A known ID can be selected even if its report still has the wrong length.
  const multipleIds = '15 00 26 ff 00 75 08 95 01 85 01 81 02 85 02 95 02 81 02';
  await setText('descriptor', multipleIds);
  await setText('report', '02');
  assert.match(await text('report-status'), /report_id_selection/);
  assert.match(await text('report-status'), /切换到 ID 2/);
  await evaluate(`document.querySelector('#report-status button').click()`);
  assert.match(await text('report-status'), /report_length/);
  assert.equal(await evaluate('document.querySelector("#reports [aria-pressed=true]").textContent.includes("ID 2")'), true);
  await setText('report', '02 7f 80');
  assert.match(await text('report-status'), /已解码/);
  await evaluate(`[...document.querySelectorAll('#reports button')].find(button => button.textContent.includes('ID 1')).click()`);
  assert.equal(await evaluate('document.getElementById("report").value'), '');
  await setText('report', '03');
  assert.match(await text('report-status'), /unknown_report/);
  assert.doesNotMatch(await text('report-status'), /切换到/);
  await setText('report', '02 zz');
  assert.match(await text('report-status'), /invalid_hex/);
  assert.doesNotMatch(await text('report-status'), /切换到/);
  const otherDirections = '15 00 26 ff 00 75 08 95 01 85 01 91 02 b1 02 85 02 95 02 91 02 b1 02';
  await setText('descriptor', otherDirections);
  for (const kind of ['Output', 'Feature']) {
    await evaluate(`[...document.querySelectorAll('#reports button')].find(button => button.querySelector('strong').textContent === ${JSON.stringify(kind)} && button.textContent.includes('ID 1')).click()`);
    await setText('report', '02');
    assert.match(await text('report-status'), /切换到 ID 2/);
    await evaluate(`document.querySelector('#report-status button').click()`);
    assert.match(await text('report-status'), /report_length/);
    await setText('report', '02 7f 80');
    assert.match(await text('report-status'), /已解码/);
  }
  await evaluate(`document.querySelector('[data-fixture="mouse"]').click()`);
  for (const width of [1440, 1100, 390]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: width === 390 ? 844 : 900, deviceScaleFactor: 1, mobile: false });
    await setText('descriptor', '06 00 ff 09 01 a1 01 85 05 15 00 25 01 75 08 96 01 02 09 02 82 42 01 c0');
    await setText('report', '05 ' + 'a5 '.repeat(513).trim());
    assert.match(await text('report-status'), /1 段 Buffered Bytes/);
    assert.doesNotMatch(await text('report-status'), /越界|Null State/);
    assert.match(await text('values'), /Buffered Bytes/);
    assert.match(await text('values'), /共 513 字节/);
    assert.match(await text('field-detail'), /固定长度字节流/);
    assert.equal(await evaluate('document.querySelectorAll("#values tbody tr").length'), 1);
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, `Buffered Bytes overflow at ${width}`);
    const bufferedExport = await evaluate(`(async () => {
      let blob;
      const create = URL.createObjectURL;
      const click = HTMLAnchorElement.prototype.click;
      URL.createObjectURL = value => { blob = value; return create(value); };
      HTMLAnchorElement.prototype.click = () => {};
      try { document.getElementById('export').click(); }
      finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
      return JSON.parse(await blob.text());
    })()`);
    assert.equal(bufferedExport.decoded.buffered_values[0].hex.split(' ').length, 513);
    assert.deepEqual(bufferedExport.decoded.values, []);
    if (process.env.MOONHID_SCREENSHOTS) {
      await mkdir(process.env.MOONHID_SCREENSHOTS, { recursive: true });
      await evaluate(`document.getElementById('values').scrollIntoView({ block: 'center' })`);
      const { data } = await call('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(process.env.MOONHID_SCREENSHOTS, `buffered-${width}.png`), Buffer.from(data, 'base64'));
    }
    await setText('descriptor', '75 01 95 01 82 02 01');
    assert.match(await text('descriptor-status'), /buffered_alignment/);
    assert.doesNotMatch(await text('values'), /a5 a5/);
    for (const [, label, descriptor] of fixtures) {
      await setText('descriptor', descriptor);
      assert.equal(await evaluate('document.getElementById("export").disabled'), false, `${label} descriptor`);
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, `${label} overflow at ${width}`);
    }
    const f = fixtures.find(([, label]) => label === 'f')[2];
    await setText('descriptor', f);
    await evaluate(`[...document.querySelectorAll('#reports button')].find(b => b.querySelector('strong').textContent === 'Input' && b.textContent.includes('ID 2')).click()`);
    await setText('report', '02 ' + 'a5 '.repeat(2003).trim());
    assert.match(await text('values'), /共 2003 字节/);
    assert.match(await text('report-status'), /1 个原始字节值/);
    assert.match(await text('field-detail'), /原始字节字段，不解码为整数/);
    assert.equal(await evaluate('document.querySelectorAll("#bitmap .bm-row:not(.bm-head)").length'), 256);
    const exported = await evaluate(`(async () => {
      let blob;
      const create = URL.createObjectURL;
      const click = HTMLAnchorElement.prototype.click;
      URL.createObjectURL = value => { blob = value; return create(value); };
      HTMLAnchorElement.prototype.click = () => {};
      try { document.getElementById('export').click(); }
      finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
      return JSON.parse(await blob.text());
    })()`);
    assert.equal(exported.schema_version, 2);
    assert.equal(exported.decoded.opaque_values[0].hex.split(' ').length, 2003);
    const b = fixtures.find(([, label]) => label === 'b')[2];
    await setText('descriptor', b);
    await evaluate(`[...document.querySelectorAll('#reports button')].find(b => b.querySelector('strong').textContent === 'Input' && b.textContent.includes('ID 68')).click()`);
    assert.equal(await evaluate('document.querySelectorAll("#values tbody tr").length'), 200);
    for (let page = 0; page < 8; page++) await evaluate(`document.querySelector('#values .pager button:last-child').click()`);
    assert.equal(await evaluate('document.querySelectorAll("#values tbody tr").length'), 151);
    const g = fixtures.find(([, label]) => label === 'g')[2];
    await setText('descriptor', g);
    await evaluate(`[...document.querySelectorAll('#reports button')].find(b => b.querySelector('strong').textContent === 'Input' && b.textContent.includes('ID 3')).click()`);
    await field(6);
    assert.match(await text('field-detail'), /0x00 … 0x7FFF（32768 个）/);
    await setText('report', '03 ff 7f');
    assert.match(await text('values'), /32767/);
    for (const theme of ['light', 'dark']) {
      await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, `theme overflow at ${width}`);
      if (process.env.MOONHID_SCREENSHOTS) {
        await mkdir(process.env.MOONHID_SCREENSHOTS, { recursive: true });
        const { data } = await call('Page.captureScreenshot', { format: 'png' });
        await writeFile(join(process.env.MOONHID_SCREENSHOTS, `inspector-${width}-${theme}.png`), Buffer.from(data, 'base64'));
      }
    }
  }
  // Item and lint navigation must reveal fields beyond the current values page.
  const pagedFields = '05 01 09 05 a1 01 15 00 25 01 75 01 96 c9 00 09 30 81 02 95 01 81 02 c0';
  await setText('descriptor', pagedFields);
  await evaluate(`[...document.querySelectorAll('#items .item')].find(item => item.querySelector('.item-ref')?.textContent === '#1').click()`);
  assert.match(await text('field-detail'), /#1/);
  assert.equal(await evaluate(`document.querySelector('#values tr[data-field="1"].on') !== null`), true, 'Selected item must reveal its values page');
  assert.match(await text('values'), /201–202 \/ 202/);
  await field(0);
  assert.match(await text('values'), /201–202 \/ 202/, 'Keep the current page when it already contains the selected field');
  await evaluate(`document.querySelector('#values .pager button:first-child').click(); document.querySelector('[data-lint-code="missing_usage"] .lint-location button').click()`);
  assert.equal(await evaluate(`document.querySelector('#values tr[data-field="1"].on') !== null`), true, 'Lint navigation must reveal its values page');
  const crossReportFields = '15 00 25 01 75 01 95 01 81 02 96 c9 00 91 02 95 01 91 02';
  await setText('descriptor', crossReportFields);
  await evaluate(`[...document.querySelectorAll('#items .item')].find(item => item.querySelector('.item-ref')?.textContent === 'Output #2').click()`);
  assert.equal(await evaluate(`document.querySelector('#values tr[data-field="2"].on') !== null`), true, 'Cross-report item navigation must reveal its values page');
  for (const count of [199, 200, 201]) {
    await setText('descriptor', `15 00 25 01 75 01 96 ${count.toString(16)} 00 81 02 95 01 81 02`);
    await evaluate(`[...document.querySelectorAll('#items .item')].find(item => item.querySelector('.item-ref')?.textContent === '#1').click()`);
    assert.equal(await evaluate(`document.querySelector('#values tr[data-field="1"].on') !== null`), true, `Values page boundary ${count}`);
  }
  // A dimensionless unit can still declare a decimal scale.
  for (const [unit, label] of [['55 0d 65 01', '10⁻³ 无量纲'], ['55 03 65 00', '10³ 无量纲'], ['55 00 65 01', '无量纲'], ['55 0c 65 13', '10⁻⁴ in']]) {
    await setText('descriptor', `05 01 09 30 15 00 25 01 75 01 95 01 ${unit} 81 02`);
    assert.equal((await text('field-detail')).includes(label), true, label);
  }
  // Item annotations match late Usage Page and Logical Maximum declared before negative Logical Minimum.
  await setText('descriptor', '09 06 05 01 a1 01 19 e0 29 e7 05 07 15 00 25 01 75 01 95 08 81 02 95 01 75 08 81 01 95 05 75 01 19 01 29 05 05 08 91 02 95 01 75 03 91 01 95 06 75 08 15 00 25 65 19 00 29 65 05 07 81 00 c0');
  assert.match(await text('items'), /Keyboard/);
  assert.match(await text('items'), /Left Ctrl/);
  assert.match(await text('items'), /No Event/);
  await setText('descriptor', '05 01 09 30 25 ff 15 80 75 08 95 01 81 02');
  assert.equal(await evaluate(`[...document.querySelectorAll('#items .item')].find(item => item.querySelector('.item-name')?.textContent === 'Logical Maximum')?.querySelector('.item-value')?.textContent`), '-1');
  // Clicking an element segment in the bitmap selects that exact element in the field editor.
  await evaluate(`document.querySelector('[data-fixture="keyboard"]').click(); [...document.querySelectorAll('#reports button')].find(button => button.querySelector('strong').textContent === 'Output').click(); document.getElementById('initialize-report').click()`);
  await evaluate(`document.querySelector('#bitmap button[data-field="3"][data-element="1"]').click()`);
  assert.equal(await evaluate('document.getElementById("field-element").value'), '1');
  // Successful compilation with a Warning remains usable and can be located.
  await evaluate(`document.querySelector('.lesson-panel').open = true; document.getElementById('lesson-before').click()`);
  assert.match(await text('descriptor-status'), /已解析.*1 条需核对/);
  assert.match(await text('lints'), /没有为 Null 状态留出取值/);
  if (process.env.MOONHID_SCREENSHOTS) {
    for (const width of [1440, 390]) {
      await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
      const { data } = await call('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(process.env.MOONHID_SCREENSHOTS, `lint-lesson-${width}.png`), Buffer.from(data, 'base64'));
    }
  }
  await evaluate(`document.querySelector('[data-lint-code="null_without_room"] .lint-location button').click()`);
  assert.match(await text('field-detail'), /Null State/);
  await evaluate(`document.getElementById('lesson-after').click()`);
  assert.match(await text('lints'), /当前规则未产生提示/);
  assert.match(await text('values'), /Null/);
  const repeated = '05 01 09 05 a1 01 15 00 25 01 75 08 95 01 ' + '81 02 '.repeat(80) + 'c0';
  await setText('descriptor', repeated);
  assert.equal(await evaluate('document.querySelectorAll(".lint-entry").length'), 50);
  await evaluate(`document.querySelector('#lints .pager button:last-child').click()`);
  assert.equal(await evaluate('document.querySelectorAll(".lint-entry").length'), 30);
  await evaluate(`document.querySelector('#lints .lint-entry:last-child .lint-location button').click()`);
  assert.match(await text('field-detail'), /#79/);
  await evaluate(`document.querySelector('[data-lint-filter="info"]').click()`);
  assert.match(await text('lints'), /当前筛选没有提示/);
  await setText('descriptor', '05 01 a1 01 15 00 25 01 75 08 95 01 09 30 81 02 c0');
  await evaluate(`document.querySelector('[data-lint-filter="all"]').click(); document.querySelector('[data-lint-code="collection_without_usage"] .lint-location button').click()`);
  assert.equal(await evaluate('document.querySelector("#items .focus").dataset.item'), '1');
  const lateMetadata = '05 01 09 05 a1 01 15 00 25 01 75 08 95 01 ' + '81 01 '.repeat(501) + '25 ff 09 30 81 02 c0 a1 01 81 01 c0';
  await setText('descriptor', lateMetadata);
  await evaluate(`document.querySelector('[data-lint-code="logical_max_sign"] .lint-location button').click()`);
  assert.equal(await evaluate('document.querySelector("#items .focus .item-name")?.textContent'), 'Logical Maximum', 'Global lint location must reveal its Items page');
  await evaluate(`document.querySelector('#items .pager button:first-child').click(); document.querySelector('[data-lint-code="collection_without_usage"] .lint-location button').click()`);
  assert.equal(await evaluate('document.querySelector("#items .focus .item-name")?.textContent'), 'Collection', 'Collection lint location must reveal its Items page');
  await setText('descriptor', '05 q1');
  assert.match(await text('descriptor-status'), /invalid_hex/);
  assert.equal(await evaluate('document.getElementById("export").disabled'), true);
  assert.match(await text('lints'), /修正编译错误/);
  // A separate page uses a simulated device. This never requests real HID access.
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `
    const item = { reportSize: 8, reportCount: 1, isConstant: false, isArray: false,
      isAbsolute: false, isLinear: true, hasPreferredState: true, hasNull: false,
      isVolatile: false, isBufferedBytes: false, wrap: false, isRange: false,
      usages: [0x10030], logicalMinimum: -127, logicalMaximum: 127 };
    const device = new EventTarget();
    Object.assign(device, { opened: false, productName: '模拟 HID',
      vendorId: 123, productId: 456,
      collections: [{ usagePage: 1, usage: 5, type: 1, inputReports: [{ reportId: 3, items: [item] }], children: [] }],
      open: async () => { device.opened = true; }, close: async () => { device.opened = false; },
      emit: () => device.dispatchEvent(Object.assign(new Event('inputreport'), {
        device, reportId: 3, data: new DataView(new Uint8Array([99, 255, 88]).buffer, 1, 1)
      })) });
    const hid = new EventTarget();
    hid.requestDevice = async () => [device];
    window.__mockDevice = device; window.__mockHID = hid;
    Object.defineProperty(navigator, 'hid', { configurable: true, value: hid });
  ` });
  await call('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  await evaluate(`new Promise((resolve, reject) => { const start = Date.now(); const check = () => { if (window.__mockDevice && document.querySelector('[data-fixture="mouse"]')) resolve(true); else if (Date.now() - start > 10000) reject(new Error('Mock page loading timed out')); else setTimeout(check, 20); }; check(); })`);
  await setText('descriptor', '05 01 09 30 15 81 25 7f 75 08 95 01 85 03 81 06');
  assert.equal(await evaluate('document.getElementById("hid-connect").disabled'), false);
  await evaluate(`document.getElementById('hid-connect').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.match(await text('hid-status'), /模拟 HID/);
  assert.match(await text('hid-diff'), /0 项差异/);
  await evaluate(`window.__mockDevice.emit(); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  assert.equal(await evaluate('document.getElementById("report").value'), '03 ff');
  assert.match(await text('values'), /-1/);
  assert.equal(await evaluate('document.getElementById("field-edit-controls").disabled'), true, 'Live input must not race a field edit');
  assert.equal(await evaluate('document.getElementById("initialize-report").disabled'), true);
  // Deliver an actual pointer press/release with a report frame in between.
  await evaluate(`window.__originalEmit = window.__mockDevice.emit; window.__originalItems = window.__mockDevice.collections[0].inputReports[0].items;
    window.__mockDevice.collections[0].inputReports[0].items = [window.__originalItems[0], { ...window.__originalItems[0], usages: [0x10031] }];
    window.__livePayload = [255, 0];
    window.__mockDevice.emit = () => window.__mockDevice.dispatchEvent(Object.assign(new Event('inputreport'), { device: window.__mockDevice, reportId: 3, data: new DataView(new Uint8Array(window.__livePayload).buffer) }));`);
  await setText('descriptor', '05 01 15 81 25 7f 75 08 95 01 85 03 09 30 81 06 09 31 81 06');
  await evaluate(`window.__mockDevice.emit(); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  const clickDuringReport = async selector => {
    const { x, y } = await evaluate(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); node.scrollIntoView({ block: 'center' }); const rect = node.getBoundingClientRect(); return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }; })()`);
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, x, y });
    await evaluate(`window.__mockDevice.emit(); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x, y });
  };
  await clickDuringReport('#bitmap button[data-field="1"]');
  assert.match(await text('field-detail'), /字段 #1/, 'Incoming reports must not cancel bitmap clicks');
  await field(0);
  await clickDuringReport('#values tr[data-field="1"] .field-ref');
  assert.match(await text('field-detail'), /字段 #1/, 'Incoming reports must not cancel values clicks');
  assert.equal(await evaluate(`(async () => { const button = document.querySelector('#field-detail .facts button'); button.focus(); window.__livePayload = [1, 2]; window.__mockDevice.emit(); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); return document.activeElement === button; })()`), true, 'Live reports must preserve detail keyboard focus');
  assert.equal(await evaluate('document.getElementById("report").value'), '03 01 02');
  await evaluate(`window.__livePayload = [128, 3]; window.__mockDevice.emit(); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  assert.match(await text('report-status'), /1 个越界/);
  assert.equal(await evaluate(`document.querySelector('#values tr[data-field="0"] .tag.bad') !== null`), true);
  assert.equal(await evaluate('document.querySelectorAll("#bitmap .bm-hex")[2].textContent'), '80');
  await evaluate(`window.__livePayload = []; window.__mockDevice.emit(); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  assert.match(await text('report-status'), /report_length/);
  await evaluate('window.__livePayload = [0]');
  await clickDuringReport('#report-status button');
  assert.equal(await evaluate(`(() => { const node = document.getElementById('report'); return node.value.slice(node.selectionStart, node.selectionEnd); })()`), '00', 'Report locator must survive a frame and use the latest diagnostic');
  await setText('descriptor', '05 09 19 01 29 03 15 00 25 02 75 08 95 01 85 03 81 40');
  for (const [payload, usage] of [[0, '0009:0001'], [1, '0009:0002'], [3, '未映射']]) {
    await evaluate(`window.__livePayload = [${payload}]; window.__mockDevice.emit(); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
    assert.equal((await text('values')).includes(usage), true, 'Live Array usage must update');
    assert.equal((await text('values')).includes('Null State'), payload === 3, 'Live Null State must update');
  }
  await evaluate(`window.__mockDevice.emit = window.__originalEmit; window.__mockDevice.collections[0].inputReports[0].items = window.__originalItems;`);
  await setText('descriptor', '05 01 09 30 15 81 25 7f 75 08 95 01 85 03 81 06');
  await evaluate(`window.__mockDevice.emit(); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  assert.equal(await evaluate('document.getElementById("report").value'), '03 ff');
  await evaluate(`document.getElementById('hid-disconnect').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.equal(await evaluate('document.getElementById("field-edit-controls").disabled'), false);
  await setText('report', '03 00');
  await evaluate(`window.__mockDevice.emit(); new Promise(resolve => requestAnimationFrame(resolve))`);
  assert.equal(await evaluate('document.getElementById("report").value'), '03 00');
  await evaluate(`document.getElementById('hid-connect').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  await evaluate(`window.__mockDevice.close = async () => { await new Promise(resolve => { window.__finishClose = resolve; }); window.__mockDevice.opened = false; }; document.getElementById('hid-disconnect').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.match(await text('hid-status'), /正在断开/);
  assert.equal(await evaluate('document.getElementById("hid-connect").disabled'), true);
  assert.equal(await evaluate('document.getElementById("hid-disconnect").disabled'), true);
  await evaluate(`document.getElementById('hid-connect').click(); window.__mockDevice.emit(); new Promise(resolve => requestAnimationFrame(resolve))`);
  assert.equal(await evaluate('document.getElementById("report").value'), '03 00');
  await evaluate(`window.__finishClose(); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.match(await text('hid-status'), /已断开/);
  assert.equal(await evaluate('document.getElementById("hid-connect").disabled'), false);
  assert.equal(await evaluate('window.__mockDevice.opened'), false);
  await evaluate(`window.__mockDevice.close = async () => { window.__mockDevice.opened = false; }; document.getElementById('hid-connect').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  await evaluate(`window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.equal(await evaluate('window.__mockDevice.opened'), false);
  await evaluate(`window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); document.getElementById('hid-connect').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  await evaluate(`window.__mockDevice.opened = false; window.__mockHID.dispatchEvent(Object.assign(new Event('disconnect'), { device: window.__mockDevice }));`);
  assert.match(await text('hid-status'), /设备已拔出/);
  await call('Page.navigate', { url: `http://127.0.0.1:${port}/capture.html` });
  await evaluate(`new Promise((resolve, reject) => { const start = Date.now(); const check = () => { if (document.querySelector('#capture-status')?.textContent.includes('请选择手柄') && window.__mockDevice) resolve(true); else if (Date.now() - start > 10000) reject(new Error('Capture page loading timed out')); else setTimeout(check, 20); }; check(); })`);
  await evaluate(`window.__mockDevice.collections[0].inputReports[0].items[0].logicalMaximum = -128; document.getElementById('capture-connect').click(); new Promise(resolve => setTimeout(resolve, 100))`);
  assert.match(await text('capture-status'), /逻辑范围不完整/);
  await evaluate(`document.getElementById('capture-raw').checked = true; document.getElementById('capture-model').value = '模拟回归设备'; document.getElementById('capture-connect').click(); new Promise(resolve => setTimeout(resolve, 100))`);
  assert.match(await text('capture-status'), /原始数值/);
  assert.equal(await evaluate('document.getElementById("capture-raw").disabled'), true);
  await evaluate(`for (let i = 0; i < 105; i++) window.__mockDevice.emit(); document.getElementById('capture-stop').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  const capture = JSON.parse(await evaluate('document.getElementById("capture-record").value'));
  assert.equal(capture.raw_values_mode, true);
  assert.equal(capture.device.declared_model, '模拟回归设备');
  assert.equal(capture.total_received, 105);
  assert.equal(capture.reports.length, 100);
  assert.equal(capture.reports[0].sequence, 6);
  assert.equal(capture.reports.at(-1).wire_hex, '03 ff');
  assert.equal(capture.reports.at(-1).result.decoded.values[0].value, -1);
  assert.equal(capture.browser_collections[0].inputReports[0].items[0].logicalMaximum, -128);
  assert.equal(await evaluate('document.getElementById("capture-raw").disabled'), false);
  await evaluate(`window.__mockDevice.close = async () => { throw new Error('simulated close failure'); }; document.getElementById('capture-connect').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  await evaluate(`window.__mockDevice.emit(); document.getElementById('capture-stop').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.match(await text('capture-status'), /关闭失败.*simulated close failure/);
  for (const id of ['capture-connect', 'capture-raw', 'capture-model', 'capture-export']) {
    assert.equal(await evaluate(`document.getElementById(${JSON.stringify(id)}).disabled`), false, id);
  }
  assert.equal(await evaluate('document.getElementById("capture-stop").disabled'), true);
  const savedCapture = JSON.parse(await evaluate('document.getElementById("capture-record").value'));
  assert.equal(savedCapture.total_received, 1);
  assert.equal(savedCapture.reports[0].wire_hex, '03 ff');
  const exportedCapture = await evaluate(`(async () => {
    let blob;
    const create = URL.createObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = value => { blob = value; return create(value); };
    HTMLAnchorElement.prototype.click = () => {};
    try { document.getElementById('capture-export').click(); }
    finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
    return JSON.parse(await blob.text());
  })()`);
  assert.deepEqual(exportedCapture, savedCapture);
  await evaluate(`window.__mockDevice.emit(); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.equal(await evaluate('document.getElementById("capture-record").value'), JSON.stringify(savedCapture, null, 2));
  await evaluate(`window.__mockDevice.close = async () => { window.__mockDevice.opened = false; }; document.getElementById('capture-connect').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.match(await text('capture-status'), /已连接/);
  await evaluate(`window.__mockDevice.emit(); document.getElementById('capture-stop').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.match(await text('capture-status'), /已停止接收/);
  assert.equal(JSON.parse(await evaluate('document.getElementById("capture-record").value')).total_received, 1);
  const retainedCapture = await evaluate('document.getElementById("capture-record").value');
  // Leaving while open() is pending must close the late result and keep the record.
  await evaluate(`window.__mockDevice.open = async () => { window.__openingStarted = true; await new Promise(resolve => { window.__finishOpen = resolve; }); window.__mockDevice.opened = true; }; document.getElementById('capture-connect').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.equal(await evaluate('window.__openingStarted'), true);
  await evaluate(`window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.equal(await evaluate('document.getElementById("capture-connect").disabled'), true);
  await evaluate(`window.__finishOpen(); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.equal(await evaluate('window.__mockDevice.opened'), false);
  assert.equal(await evaluate('document.getElementById("capture-stop").disabled'), true);
  assert.equal(await evaluate('document.getElementById("capture-record").value'), retainedCapture);
  await evaluate(`window.__mockDevice.emit(); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.equal(await evaluate('document.getElementById("capture-record").value'), retainedCapture);
  // A pending device chooser must not open its result after leaving either.
  await evaluate(`window.__openCalls = 0; window.__mockDevice.open = async () => { window.__openCalls++; window.__mockDevice.opened = true; }; window.__mockHID.requestDevice = () => new Promise(resolve => { window.__finishChoice = resolve; }); window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); document.getElementById('capture-connect').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  await evaluate(`window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); window.__finishChoice([window.__mockDevice]); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.equal(await evaluate('window.__openCalls'), 0);
  assert.equal(await evaluate('window.__mockDevice.opened'), false);
  assert.equal(await evaluate('document.getElementById("capture-record").value'), retainedCapture);
  await evaluate(`window.__mockHID.requestDevice = async () => [window.__mockDevice]; window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); document.getElementById('capture-connect').click(); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.match(await text('capture-status'), /已连接/);
  await evaluate(`window.__mockDevice.emit(); window.__mockDevice.opened = false; window.__mockHID.dispatchEvent(Object.assign(new Event('disconnect'), { device: window.__mockDevice })); new Promise(resolve => setTimeout(resolve, 0))`);
  assert.match(await text('capture-status'), /已断开/);
  assert.equal(JSON.parse(await evaluate('document.getElementById("capture-record").value')).total_received, 1);
  if (process.env.MOONHID_SCREENSHOTS) {
    const { data } = await call('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(process.env.MOONHID_SCREENSHOTS, 'capture.png'), Buffer.from(data, 'base64'));
  }
  assert.deepEqual(errors, []);
  console.log('Inspector DOM: keyboard diagnostics, field editing/HEX exports, initialization, ID/padding/Array/Null/Raw/Buffered Bytes, startup inputs, pagination, A–G, widths/themes and HID lifecycle passed.');
} finally {
  socket?.close();
  // The isolated Chrome process group includes its profile-writing children.
  // A bounded retry also covers the final filesystem writes during shutdown.
  await stopProcess(chrome, process.platform !== 'win32');
  await stopProcess(server);
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
