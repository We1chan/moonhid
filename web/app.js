import { createHIDController, compareCollections } from './hid-live.js';
import { lintCounts, lintText } from './lint-ui.js';
import { nullLesson } from './lesson.js';

const $ = id => document.getElementById(id);
const MAX_TEXT = 393216;
const VALUE_PAGE = 200;
const ITEM_PAGE = 500;
const BITMAP_BYTES = 256;
const COLLECTION_LIMIT = 500;
const LINT_PAGE = 50;

const kindNames = { input: 'Input', output: 'Output', feature: 'Feature' };
const kindZh = { input: '输入', output: '输出', feature: '特性' };
const fixtureNames = { mouse: '鼠标', keyboard: '键盘', gamepad: '手柄' };
const stageLabels = { descriptor_hex: '描述符文本', descriptor: '描述符', report_hex: '报告文本', report: '报告', field: '字段声明', field_value: '字段值', field_value_hex: '字段字节文本' };
const collectionTypes = ['Physical', 'Application', 'Logical', 'Report', 'Named Array', 'Usage Switch', 'Usage Modifier'];
const unitSystems = ['None', 'SI Linear', 'SI Rotation', 'English Linear', 'English Rotation'];
const unitSymbols = [null, ['cm', 'g', 's', 'K', 'A', 'cd'], ['rad', 'g', 's', 'K', 'A', 'cd'], ['in', 'slug', 's', '°F', 'A', 'cd'], ['deg', 'slug', 's', '°F', 'A', 'cd']];
const unitDimensions = ['length', 'mass', 'time', 'temperature', 'current', 'luminous_intensity'];
const dimensionLetters = ['L', 'M', 'T', 'Θ', 'I', 'J'];
const mainTags = { 8: 'Input', 9: 'Output', 10: 'Collection', 11: 'Feature', 12: 'End Collection' };
const globalTags = ['Usage Page', 'Logical Minimum', 'Logical Maximum', 'Physical Minimum', 'Physical Maximum', 'Unit Exponent', 'Unit', 'Report Size', 'Report ID', 'Report Count', 'Push', 'Pop'];
const localTags = { 0: 'Usage', 1: 'Usage Minimum', 2: 'Usage Maximum', 3: 'Designator Index', 4: 'Designator Minimum', 5: 'Designator Maximum', 7: 'String Index', 8: 'String Minimum', 9: 'String Maximum', 10: 'Delimiter' };
const typeNames = ['main', 'global', 'local', 'reserved'];

// Common Usages only; everything else falls back to page + id.
const usagePages = { 0x01: 'Generic Desktop', 0x02: 'Simulation', 0x03: 'VR', 0x04: 'Sport', 0x05: 'Game', 0x06: 'Generic Device', 0x07: 'Keyboard', 0x08: 'LED', 0x09: 'Button', 0x0a: 'Ordinal', 0x0b: 'Telephony', 0x0c: 'Consumer', 0x0d: 'Digitizer', 0x0e: 'Haptics', 0x0f: 'PID', 0x10: 'Unicode', 0x14: 'Auxiliary Display', 0x20: 'Sensors', 0x40: 'Medical', 0x41: 'Braille', 0x59: 'Lighting', 0x80: 'Monitor', 0x84: 'Power', 0x85: 'Battery', 0x8c: 'Barcode Scanner', 0x8d: 'Scale', 0x90: 'Camera Control', 0x91: 'Arcade', 0xf1d0: 'FIDO' };
const genericUsages = { 0x01: 'Pointer', 0x02: 'Mouse', 0x04: 'Joystick', 0x05: 'Game Pad', 0x06: 'Keyboard', 0x07: 'Keypad', 0x08: 'Multi-axis Controller', 0x30: 'X', 0x31: 'Y', 0x32: 'Z', 0x33: 'Rx', 0x34: 'Ry', 0x35: 'Rz', 0x36: 'Slider', 0x37: 'Dial', 0x38: 'Wheel', 0x39: 'Hat Switch', 0x80: 'System Control', 0x81: 'System Power Down', 0x82: 'System Sleep', 0x83: 'System Wake Up' };
const consumerUsages = { 0x01: 'Consumer Control', 0x30: 'Power', 0xb5: 'Next Track', 0xb6: 'Previous Track', 0xb7: 'Stop', 0xcd: 'Play/Pause', 0xe2: 'Mute', 0xe9: 'Volume Up', 0xea: 'Volume Down', 0x238: 'AC Pan' };
const keyNames = { 0: 'No Event', 1: 'Error Roll Over', 40: 'Enter', 41: 'Escape', 42: 'Backspace', 43: 'Tab', 44: 'Space', 45: '-', 46: '=', 47: '[', 48: ']', 49: '\\', 51: ';', 52: "'", 53: '`', 54: ',', 55: '.', 56: '/', 57: 'Caps Lock', 79: 'Right Arrow', 80: 'Left Arrow', 81: 'Down Arrow', 82: 'Up Arrow' };
const modifierNames = ['Left Ctrl', 'Left Shift', 'Left Alt', 'Left GUI', 'Right Ctrl', 'Right Shift', 'Right Alt', 'Right GUI'];
const modifierShort = ['LCtrl', 'LShift', 'LAlt', 'LGUI', 'RCtrl', 'RShift', 'RAlt', 'RGUI'];
const ledNames = [null, 'Num Lock', 'Caps Lock', 'Scroll Lock', 'Compose', 'Kana'];
const ledShort = [null, 'Num', 'Caps', 'Scroll', 'Comp', 'Kana'];
const diagnosticText = {
  invalid_hex: '这里不是十六进制数字', odd_hex: '最后一个字节只有一位数字', split_byte: '空白把一个字节拆开了',
  text_limit: '十六进制文本过长', truncated_item: 'Item 数据被截断', value_size: 'Item 数据长度不受支持',
  unsupported_item: '不支持长 Item 或保留 Item', unsupported_main: '未知的 Main Item', unsupported_global: '不支持的 Global Item',
  unsupported_local: '不支持的 Local Item', local_range: 'String / Designator 范围无效', local_limit: '本地元数据区间超过 1024', delimiter: 'Delimiter 嵌套、未配对或集合过多', usage_page: 'Usage Page 超过 16 位', usage_range: 'Usage 范围无效', usage_limit: 'Usage 区间数量超过 1024',
  logical_range: 'Logical 范围无效或超出 Report Size', report_size: 'Report Size 无效（Data Array 限 1..32 位）', report_count: 'Report Count 超出 1..65536',
  report_id: 'Report ID 必须是 1..255', mixed_report_ids: '有的报告带 Report ID，有的没有', global_stack: 'Push / Pop 不配对',
  collection: 'Collection 不配对或嵌套过深', dangling_local: 'Local Item 之后缺少 Main Item', missing_dimensions: 'Main Item 之前缺少 Report Size 或 Report Count',
  main_flags: '不支持的 Main 标志', buffered_alignment: 'Buffered Bytes 的起始位与长度必须按字节对齐', unit_exponent: 'Unit Exponent 超出 -8..7', unit_range: 'Unit 超过 32 位', field_limit: '字段数量超出上限',
  report_limit: '报告超过 65536 位', descriptor_limit: '描述符超过 65536 字节', empty_layout: '描述符中没有报告字段', invalid_layout: '布局超出支持范围',
  report_length: '报告长度与布局不符', short_report: '报告缺少所需的位', unknown_report: '布局中没有这个报告', bit_range: '位范围无效',
  report_kind: '报告方向无效', report_id_selection: 'Report ID 与所选报告不一致',
  field_index: '字段索引无效', element_index: '元素索引超出字段范围', field_report: '字段不属于当前报告',
  constant_field: '填充字段不可编辑', value_type: '字段值的格式无效', value_range: '字段值超出位宽或逻辑范围',
};

let core = null;
let fixtures = [];
let compiledDescriptorText = null;
let pendingInput = null;
let inputFrame = 0;
let liveState = { status: 'idle', device: null, busy: false, received: 0, error: null };
let fieldEditKey = null;
let fieldEditDirty = false;
const hidAvailable = Boolean(navigator.hid && window.isSecureContext);
const hidController = createHIDController(hidAvailable ? navigator.hid : null, {
  onState: next => {
    liveState = next;
    if (!next.device) { pendingInput = null; cancelAnimationFrame(inputFrame); inputFrame = 0; }
    renderLiveState();
    renderLiveComparison();
  },
  onReport: entry => {
    pendingInput = { ...entry, version: state.version };
    if (inputFrame) return;
    inputFrame = requestAnimationFrame(() => {
      inputFrame = 0;
      const input = pendingInput;
      pendingInput = null;
      if (!input || input.device !== hidController.device) return;
      liveState = { ...liveState, status: 'connected', received: input.received, error: null };
      if (!state.descriptor || compiledDescriptorText !== descriptorEditor.value || input.version !== state.version) {
        renderLiveState('已收到报告，请先解析当前描述符。');
        return;
      }
      const key = `input:${input.reportId}`;
      if (!state.descriptor.layout.reports.some(r => reportKey(r) === key)) {
        renderLiveState(`unknown_report @0：描述符没有 Input ID ${input.reportId}`);
        return;
      }
      state.drafts.set(key, input.wireHex);
      if (state.reportKey !== key) switchReport(key);
      else { reportEditor.value = input.wireHex; decodeReport(); }
      renderLiveState();
    });
  },
});
const state = {
  fixture: null,
  descriptor: null,
  descriptorError: null,
  info: null,
  reportKey: null,
  drafts: new Map(),
  decoded: null,
  wireHex: null,
  reportError: null,
  reportIdSwitch: null,
  descriptorPending: false,
  selected: null,
  element: 0,
  focus: null,
  version: 0,
  itemPage: 0,
  valuePage: 0,
  lintPage: 0,
  lintFilter: 'all',
};

function renderLiveState(note = null) {
  const ready = core && state.descriptor && compiledDescriptorText === descriptorEditor.value;
  $('hid-connect').disabled = !hidAvailable || !ready || hidController.busy || Boolean(hidController.device);
  $('hid-disconnect').disabled = liveState.status === 'disconnecting' || (!hidController.device && !hidController.busy);
  document.querySelector('.offline').textContent = hidController.device ? '实时' : '离线';
  const labels = {
    idle: '可选模式：连接前请粘贴并解析描述符。', connecting: '等待设备选择与连接…',
    disconnecting: '正在断开，请稍候…',
    connected: `${liveState.device?.productName || 'HID 设备'} · 已收到 ${liveState.received} 个报告`,
    disconnected: '已断开，输入可继续离线编辑。', unplugged: '设备已拔出，已停止接收。',
    cancelled: '没有选择设备。', error: `连接或报告错误：${liveState.error}`,
  };
  const message = !hidAvailable ? 'WebHID 不可用：请使用 Chromium 与 HTTPS 或 127.0.0.1。' : note ?? labels[liveState.status];
  setStatus('hid-status', liveState.error || note ? 'warn' : hidController.device ? 'ok' : '', h('span', { class: 'status-text' }, message));
  renderReportActions();
  renderFieldEditor();
}

function renderLiveComparison() {
  const box = $('hid-diff');
  if (!hidController.device || !state.descriptor) return box.replaceChildren(empty('连接设备并解析描述符后，比较浏览器可见的报告字段。'));
  const result = compareCollections(state.descriptor.layout, hidController.device.collections);
  box.replaceChildren(h('p', null, `已比较 ${result.comparedFields} 个字段；${result.differences.length} 项差异。浏览器屏蔽的 Collection 无法用于验证。`),
    result.differences.length ? h('ul', null, result.differences.slice(0, 200).map(text => h('li', null, text))) : h('p', null, '可见报告的 size / count / flags / Logical / Usage 一致。'),
    result.differences.length > 200 ? h('p', null, '只展示前 200 项差异。') : null);
}

function h(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style') node.style.cssText = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child !== null && child !== undefined && child !== false) node.append(typeof child === 'object' ? child : String(child));
  }
  return node;
}
// Reuse report controls while their layout, report and page stay the same.
// Their handlers capture stable field indices; a changed key rebuilds them.
const viewKeys = new WeakMap();
function updateView(container, key, ...children) {
  const nodes = children.flat().filter(child => child !== null && child !== undefined && child !== false)
    .map(child => child instanceof Node ? child : document.createTextNode(String(child)));
  if (key === null || viewKeys.get(container) !== key) {
    viewKeys.set(container, key);
    container.replaceChildren(...nodes);
  } else patchChildren(container, nodes);
}
function patchChildren(container, nodes) {
  nodes.forEach((node, index) => {
    const current = container.childNodes[index];
    if (!current) container.append(node);
    else if (current.isEqualNode(node)) return;
    else if (current.nodeType !== node.nodeType || current.nodeName !== node.nodeName) current.replaceWith(node);
    else if (node.nodeType !== Node.ELEMENT_NODE) {
      if (current.nodeValue !== node.nodeValue) current.nodeValue = node.nodeValue;
    } else {
      for (const name of current.getAttributeNames()) if (!node.hasAttribute(name)) current.removeAttribute(name);
      for (const { name, value } of node.attributes) if (current.getAttribute(name) !== value) current.setAttribute(name, value);
      patchChildren(current, [...node.childNodes]);
    }
  });
  while (container.childNodes.length > nodes.length) container.lastChild.remove();
}
const empty = text => h('p', { class: 'empty' }, text);
const hex = (n, width = 2) => n.toString(16).padStart(width, '0');
const superscript = n => String(n).replace(/[-0-9]/g, c => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
const plural = (n, unit) => `${n.toLocaleString('zh-CN')} ${unit}`;
function debounce(fn, ms) {
  let timer = 0;
  const run = () => { clearTimeout(timer); fn(); };
  const call = () => { clearTimeout(timer); timer = setTimeout(fn, ms); };
  call.now = run;
  call.cancel = () => clearTimeout(timer);
  return call;
}

// ---------- Usage names ----------
function pageName(page) {
  if (page >= 0xff00) return `Vendor 0x${hex(page, 4)}`;
  return usagePages[page] ?? `Page 0x${hex(page, 2)}`;
}
function usageName(usage) {
  if (!usage) return null;
  const { page, id } = usage;
  if (page === 0x01 && genericUsages[id]) return genericUsages[id];
  if (page === 0x09) return id === 0 ? 'No Button' : `Button ${id}`;
  if (page === 0x08 && ledNames[id]) return ledNames[id];
  if (page === 0x0c && consumerUsages[id]) return consumerUsages[id];
  if (page === 0x07) {
    if (id >= 4 && id <= 29) return `Key ${String.fromCharCode(61 + id)}`;
    if (id >= 30 && id <= 38) return `Key ${id - 29}`;
    if (id === 39) return 'Key 0';
    if (id >= 58 && id <= 69) return `F${id - 57}`;
    if (id >= 0xe0 && id <= 0xe7) return modifierNames[id - 0xe0];
    if (keyNames[id]) return keyNames[id];
  }
  if (page === 0x0a) return `Instance ${id}`;
  return `${pageName(page)} 0x${hex(id, 2)}`;
}
function usageShort(usage) {
  if (!usage) return null;
  const { page, id } = usage;
  if (page === 0x09 && id > 0) return `B${id}`;
  if (page === 0x08 && ledShort[id]) return ledShort[id];
  if (page === 0x07 && id >= 0xe0 && id <= 0xe7) return modifierShort[id - 0xe0];
  return usageName(usage);
}
const usageCode = usage => usage ? `${hex(usage.page, 4)}:${hex(usage.id, 4)}` : '';
function usageAt(field, index, repeatLast = false) {
  if (index < 0) return null;
  for (const span of field.usage_spans) {
    const count = span.max - span.min + 1;
    if (index < count) return { page: span.page, id: span.min + index };
    index -= count;
  }
  const last = field.usage_spans.at(-1);
  return repeatLast && last ? { page: last.page, id: last.max } : null;
}
function spanName(span) {
  return span.min === span.max ? usageName({ page: span.page, id: span.min })
    : `${pageName(span.page)} 0x${hex(span.min).toUpperCase()} … 0x${hex(span.max).toUpperCase()}（${span.max - span.min + 1} 个）`;
}
function elementUsage(field, element) {
  if (!(field.flags & 1) && field.flags & 256) return element === 0 ? usageAt(field, 0, false) : null;
  if (field.flags & 1 || !(field.flags & 2)) return null;
  return usageAt(field, element, true);
}
function fieldSummary(field) {
  if (field.flags & 1) return `填充 · ${field.bit_size * field.count} bit`;
  if (field.flags & 256) return `Buffered Bytes · ${field.bit_size * field.count / 8} 字节固定流`;
  const names = field.usage_spans.map(spanName);
  const prefix = field.flags & 2 ? '' : '数组 · ';
  if (!names.length) return `${prefix}未声明 Usage`;
  return prefix + (names.length <= 4 ? names.join(' / ') : `${names.slice(0, 3).join(' / ')} … ${names.at(-1)}`);
}

// ---------- Units and flags ----------
function unitText(unit, exponent = null) {
  if (!unit) return null;
  const symbols = unitSymbols[unit.system];
  const parts = unitDimensions.map((key, n) => unit[key] ? `${symbols ? symbols[n] : dimensionLetters[n]}${unit[key] === 1 ? '' : superscript(unit[key])}` : null).filter(Boolean);
  const scale = exponent ? `10${superscript(exponent)} ` : '';
  return scale + (parts.length ? parts.join('·') : '无量纲');
}
function unitFromRaw(raw) {
  const nibble = shift => { const v = (raw >>> shift) & 0xf; return v >= 8 ? v - 16 : v; };
  return { raw, system: raw & 0xf, length: nibble(4), mass: nibble(8), time: nibble(12), temperature: nibble(16), current: nibble(20), luminous_intensity: nibble(24) };
}
const systemName = system => unitSystems[system] ?? `保留系统 ${system}`;
function mainFlagNames(tag, value) {
  const names = [value & 1 ? 'Cnst' : 'Data', value & 2 ? 'Var' : 'Arr', value & 4 ? 'Rel' : 'Abs'];
  for (const [bit, name] of [[8, 'Wrap'], [16, 'NLin'], [32, 'NPrf'], [64, 'Null'], [256, 'Buf']]) if (value & bit) names.push(name);
  if (tag !== 8 && value & 128) names.push('Vol');
  return names;
}
function fieldFlags(field) {
  const names = [field.flags & 1 ? 'Constant' : 'Data', field.flags & 2 ? 'Variable' : 'Array', field.flags & 4 ? 'Relative' : 'Absolute'];
  for (const [bit, name] of [[8, 'Wrap'], [16, 'Nonlinear'], [32, 'No Preferred'], [64, 'Null State'], [256, 'Buffered Bytes']]) if (field.flags & bit) names.push(name);
  if (field.kind !== 'input' && field.flags & 128) names.push('Volatile');
  return names;
}

// ---------- Descriptor items ----------
// Mirrors layout.mbt: maxima read unsigned unless the matching minimum is negative,
// and non-extended Local Usages inherit a later Usage Page before their Main item.
function annotate(descriptor) {
  const bytes = descriptor.descriptor_hex ? descriptor.descriptor_hex.split(' ') : [];
  const fieldByOffset = new Map(descriptor.layout.fields.map((field, index) => [field.descriptor_offset, index]));
  let global = { page: 0, logicalMin: 0, physicalMin: null, logicalMaxItem: null, physicalMaxItem: null };
  const stack = [];
  const pendingUsages = [];
  let rangeMin = null;
  let rangeMax = null;
  let depth = 0;
  const setUsageLabel = (row, page, id) => {
    const u = { page, id };
    row.value = usageName(u);
    row.title = usageCode(u);
  };
  const pushUsageRange = (minEntry, maxEntry) => {
    const rangeExtended = minEntry.extended && maxEntry.extended;
    const rangePage = rangeExtended ? maxEntry.page : global.page;
    if (!minEntry.extended && minEntry.page !== rangePage) setUsageLabel(minEntry.row, rangePage, minEntry.id);
    if (!maxEntry.extended && maxEntry.page !== rangePage) setUsageLabel(maxEntry.row, rangePage, maxEntry.id);
    pendingUsages.push({
      extended: rangeExtended,
      page: rangePage,
      targets: [
        { row: minEntry.row, id: minEntry.id, extended: minEntry.extended },
        { row: maxEntry.row, id: maxEntry.id, extended: maxEntry.extended },
      ],
    });
  };
  const items = descriptor.items.map((item, index) => {
    const end = index + 1 < descriptor.items.length ? descriptor.items[index + 1].offset : descriptor.byte_length;
    const data = item.data_hex ? item.data_hex.replace(/\s+/g, '').match(/../g).map(b => parseInt(b, 16)) : [];
    const unsigned = data.reduce((sum, byte, n) => sum + byte * 2 ** (8 * n), 0);
    const signed = data.length && data.at(-1) & 0x80 ? unsigned - 2 ** (8 * data.length) : unsigned;
    const extended = data.length === 4;
    const usage = () => extended ? { page: unsigned >>> 16, id: unsigned & 0xffff } : { page: global.page, id: unsigned };
    let name, value = null, title = null, rowDepth = depth;
    if (item.is_long) name = 'Long Item';
    else if (item.type_code === 0) {
      for (let i = pendingUsages.length - 1; i >= 0; i--) {
        const entry = pendingUsages[i];
        if (entry.extended) continue;
        if (entry.page === global.page) break;
        entry.page = global.page;
        for (const target of entry.targets) if (!target.extended) setUsageLabel(target.row, global.page, target.id);
      }
      pendingUsages.length = 0;
      rangeMin = null;
      rangeMax = null;
      name = mainTags[item.tag] ?? `Main ${item.tag}`;
      if (item.tag === 8 || item.tag === 9 || item.tag === 11) {
        value = mainFlagNames(item.tag, unsigned).join(', ');
        if (!(unsigned & 257)) {
          if (global.logicalMaxItem) global.logicalMaxItem.resolved = true;
          if (global.physicalMaxItem) global.physicalMaxItem.resolved = true;
        }
      } else if (item.tag === 10) { value = collectionTypes[unsigned] ?? (unsigned >= 0x80 ? `Vendor 0x${hex(unsigned)}` : `Reserved 0x${hex(unsigned)}`); depth++; }
      else if (item.tag === 12) rowDepth = depth = Math.max(0, depth - 1);
    } else if (item.type_code === 1) {
      name = globalTags[item.tag] ?? `Global ${item.tag}`;
      switch (item.tag) {
        case 0: global.page = unsigned; value = pageName(unsigned); title = `0x${hex(unsigned, 4)}`; break;
        case 1:
          global.logicalMin = signed; value = signed;
          if (global.logicalMaxItem && !global.logicalMaxItem.resolved) {
            global.logicalMaxItem.row.value = global.logicalMin < 0 ? global.logicalMaxItem.signed : global.logicalMaxItem.unsigned;
          }
          break;
        case 2: value = global.logicalMin < 0 ? signed : unsigned; break;
        case 3:
          global.physicalMin = signed; value = signed;
          if (global.physicalMaxItem && !global.physicalMaxItem.resolved) {
            global.physicalMaxItem.row.value = global.physicalMin < 0 ? global.physicalMaxItem.signed : global.physicalMaxItem.unsigned;
          }
          break;
        case 4: value = global.physicalMin !== null && global.physicalMin < 0 ? signed : unsigned; break;
        case 5: value = unsigned <= 15 ? (unsigned >= 8 ? unsigned - 16 : unsigned) : signed; break;
        case 6: { const unit = unitFromRaw(unsigned); value = `${systemName(unit.system)} · ${unitText(unit)}`; title = `0x${hex(unsigned)}`; break; }
        case 10: stack.push({ ...global }); break;
        case 11: global = stack.pop() ?? global; break;
        default: value = unsigned;
      }
    } else if (item.type_code === 2) {
      name = localTags[item.tag] ?? `Local ${item.tag}`;
      if (item.tag <= 2) { const u = usage(); value = usageName(u); title = usageCode(u); }
      else value = unsigned;
    } else name = `Reserved ${item.tag}`;
    const row = { ...item, index, end, bytes: bytes.slice(item.offset, end).join(' '), depth: rowDepth, type: item.is_long ? 'reserved' : typeNames[item.type_code], name, value, title, field: fieldByOffset.get(item.offset) };
    if (!item.is_long && item.type_code === 1) {
      if (item.tag === 2) global.logicalMaxItem = { row, unsigned, signed, resolved: false };
      else if (item.tag === 4) global.physicalMaxItem = { row, unsigned, signed, resolved: false };
    } else if (!item.is_long && item.type_code === 2) {
      if (item.tag === 0) {
        const u = usage();
        pendingUsages.push({ extended, page: u.page, targets: [{ row, id: u.id, extended }] });
      } else if (item.tag === 1) {
        const u = usage();
        const entry = { extended, page: u.page, id: u.id, row };
        if (rangeMax) { pushUsageRange(entry, rangeMax); rangeMax = null; }
        else rangeMin = entry;
      } else if (item.tag === 2) {
        const u = usage();
        const entry = { extended, page: u.page, id: u.id, row };
        if (rangeMin) { pushUsageRange(rangeMin, entry); rangeMin = null; }
        else rangeMax = entry;
      }
    }
    return row;
  });
  return { items, itemByOffset: new Map(items.map(item => [item.offset, item.index])) };
}

// ---------- Hex editors with painted marks ----------
class HexEditor {
  constructor(textarea) {
    this.input = textarea;
    this.backdrop = textarea.parentElement.querySelector('.editor-backdrop');
    this.marks = [];
    this.spanText = null;
    this.spans = [];
    textarea.addEventListener('scroll', () => this.sync());
    new ResizeObserver(() => this.sync()).observe(textarea);
  }
  get value() { return this.input.value; }
  set value(text) { this.input.value = text; this.input.scrollTop = 0; this.setMarks([]); }
  // Character range of bytes [start, end); hex pairs are always adjacent (see parse_hex).
  byteRange(start, end) {
    if (this.spanText !== this.input.value) {
      const text = this.input.value, spans = [];
      for (let i = 0, open = -1; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (c === 32 || c === 9 || c === 10 || c === 13) continue;
        if (open < 0) open = i; else { spans.push([open, i + 1]); open = -1; }
      }
      this.spanText = text;
      this.spans = spans;
    }
    if (start >= this.spans.length || end <= start) return null;
    return [this.spans[start][0], this.spans[Math.min(end, this.spans.length) - 1][1]];
  }
  errorRange(result) {
    const text = this.input.value;
    if (!text.length) return null;
    if (result.stage.endsWith('_hex')) {
      const start = Math.min(result.error.offset, text.length - 1);
      return [start, start + 1];
    }
    this.byteRange(0, 1);
    if (!this.spans.length) return null;
    const at = Math.min(result.error.offset, this.spans.length - 1);
    return this.byteRange(at, at + 1);
  }
  setMarks(marks, reveal = false) {
    this.marks = marks.filter(Boolean).sort((a, b) => a.start - b.start);
    const text = this.input.value;
    if (!this.marks.length) { this.backdrop.replaceChildren(); return; }
    const parts = [];
    let cursor = 0;
    for (const mark of this.marks) {
      if (mark.start < cursor) continue;
      parts.push(text.slice(cursor, mark.start), h('mark', { class: mark.tone }, text.slice(mark.start, mark.end)));
      cursor = mark.end;
    }
    parts.push(text.slice(cursor) + '\n');
    this.backdrop.replaceChildren(...parts);
    if (reveal) {
      const first = this.backdrop.querySelector('mark');
      const top = first.offsetTop, view = this.input.clientHeight;
      if (top < this.input.scrollTop || top + first.offsetHeight > this.input.scrollTop + view) this.input.scrollTop = Math.max(0, top - view / 3);
    }
    this.sync();
  }
  select([start, end]) {
    this.input.focus();
    this.input.setSelectionRange(start, end);
  }
  sync() {
    this.backdrop.scrollTop = this.input.scrollTop;
    this.backdrop.scrollLeft = this.input.scrollLeft;
  }
}
const descriptorEditor = new HexEditor($('descriptor'));
const reportEditor = new HexEditor($('report'));

// ---------- Derived state ----------
const reportKey = report => `${report.kind}:${report.report_id}`;
const reportViewKey = () => `${state.version}|${state.reportKey}`;
function currentReport() {
  return state.descriptor?.layout.reports.find(report => reportKey(report) === state.reportKey) ?? null;
}
function reportFields() {
  const report = currentReport();
  if (!report) return [];
  return state.descriptor.layout.fields.map((field, index) => ({ field, index })).filter(({ field }) => field.kind === report.kind && field.report_id === report.report_id);
}
let colorCache = { key: null, colors: new Map() };
function colorOf(index) {
  const key = `${state.version}|${state.reportKey}`;
  if (colorCache.key !== key) {
    const colors = new Map();
    let n = 0;
    for (const { field, index: i } of reportFields()) if (!(field.flags & 1)) colors.set(i, n++ % 8);
    colorCache = { key, colors };
  }
  return colorCache.colors.get(index);
}
const colorClass = index => { const c = colorOf(index); return c === undefined ? '' : `c${c}`; };
const prefixBytes = () => state.descriptor?.layout.has_report_ids ? 1 : 0;
function fieldBits(field) { return { start: field.bit_offset, end: field.bit_offset + field.bit_size * field.count - 1 }; }
function wireBytesOf(field) {
  const { start, end } = fieldBits(field);
  return { first: prefixBytes() + Math.floor(start / 8), last: prefixBytes() + Math.floor(Math.max(start, end) / 8) };
}
function firstField() {
  const fields = reportFields();
  return (fields.find(({ field }) => !(field.flags & 1)) ?? fields[0])?.index ?? null;
}
function sampleFor(report) {
  if (!state.fixture || !report) return null;
  if (report.kind === 'input') return state.fixture.input_hex;
  if (report.kind === 'output') return state.fixture.output_hex ?? null;
  return null;
}

// ---------- Parsing and decoding ----------
function guard(text, stage) {
  return text.length > MAX_TEXT ? { ok: false, stage, error: { offset: MAX_TEXT, code: 'text_limit', message: `Hex text exceeds ${MAX_TEXT} characters` } } : null;
}
function parseDescriptor() {
  clearTrace();
  if (!core) return;
  const text = descriptorEditor.value;
  const unassignedReport = state.reportKey === null ? reportEditor.value : '';
  const loadingFixture = Boolean(state.fixture?.pending);
  compiledDescriptorText = null;
  state.descriptorPending = false;
  if (!text.trim()) {
    Object.assign(state, { descriptor: null, info: null, descriptorError: null, decoded: null, wireHex: null, reportError: null, selected: null, focus: null });
    return renderAll();
  }
  const result = guard(text, 'descriptor_hex') ?? JSON.parse(core.inspect_descriptor(text));
  if (!result.ok) {
    Object.assign(state, { descriptor: null, info: null, descriptorError: result, decoded: null, wireHex: null, reportError: null, selected: null, focus: null });
    renderAll();
    paintDescriptor(true);
    return;
  }
  const previous = state.descriptor;
  state.descriptor = result.descriptor;
  compiledDescriptorText = text;
  state.descriptorError = null;
  state.version++;
  state.info = annotate(result.descriptor);
  state.focus = null;
  state.itemPage = 0;
  state.lintPage = 0;
  const reports = result.descriptor.layout.reports;
  if (state.fixture?.pending) {
    state.fixture.pending = false;
    state.drafts = new Map(reports.map(report => [reportKey(report), sampleFor(report)]).filter(([, sample]) => sample));
    state.reportKey = reportKey(reports.find(report => report.kind === 'input') ?? reports[0]);
  } else if (!reports.some(report => reportKey(report) === state.reportKey)) {
    state.reportKey = reportKey(reports[0]);
  }
  if (!loadingFixture && unassignedReport && !state.drafts.has(state.reportKey)) {
    state.drafts.set(state.reportKey, unassignedReport);
  }
  const keep = previous && state.selected !== null && reportFields().some(({ index }) => index === state.selected);
  if (!keep) { state.selected = firstField(); state.element = 0; }
  state.valuePage = valuesPageForField(state.selected, 0);
  reportEditor.value = state.drafts.get(state.reportKey) ?? '';
  decodeReport(false);
  renderAll();
}
function decodeReport(render = true) {
  Object.assign(state, { decoded: null, wireHex: null, reportError: null, reportIdSwitch: null });
  const report = currentReport();
  const text = reportEditor.value;
  if (report && text.trim()) {
    const result = guard(text, 'report_hex') ?? JSON.parse(core.decode_wire(state.descriptor.descriptor_hex, report.kind, text));
    // A report-stage error means the bridge already validated the hex input.
    const actualId = result.ok ? result.decoded.report_id
      : result.stage === 'report' && state.descriptor.layout.has_report_ids ? parseInt(text.trim().slice(0, 2), 16) : null;
    const target = actualId !== report.report_id
      ? state.descriptor.layout.reports.find(r => r.kind === report.kind && r.report_id === actualId) : null;
    if (target) {
      state.reportError = { ok: false, stage: 'report', error: { offset: 0, code: 'report_id_selection', message: `First byte is Report ID ${actualId}, selected ID ${report.report_id}` } };
      state.reportIdSwitch = reportKey(target);
    } else if (!result.ok) {
      state.reportError = result;
    } else {
      state.decoded = result.decoded;
      state.wireHex = result.wire_hex;
    }
  }
  if (render) { renderReportStatus(); renderBitmap(); renderValues(); paintReport(); renderExport(); renderFieldEditor(); }
}
const scheduleDescriptor = debounce(parseDescriptor, 180);
const scheduleReport = debounce(() => decodeReport(), 120);

// ---------- Selection ----------
function valuesPageForField(index, page) {
  const start = page * VALUE_PAGE;
  let row = 0;
  for (const { field, index: candidate } of reportFields()) {
    const count = field.flags & 257 ? 1 : field.count;
    if (candidate === index) return row < start + VALUE_PAGE && row + count > start ? page : Math.floor(row / VALUE_PAGE);
    row += count;
  }
  return page;
}
function selectField(index, { fromItems = false, element = null } = {}) {
  const field = state.descriptor.layout.fields[index];
  const key = `${field.kind}:${field.report_id}`;
  if (state.selected !== index) state.element = 0;
  if (element !== null) state.element = element;
  state.selected = index;
  state.focus = null;
  if (key !== state.reportKey) return switchReport(key, index, state.element);
  const page = valuesPageForField(index, state.valuePage);
  if (page !== state.valuePage) { state.valuePage = page; renderValues(); }
  applySelection({ list: !fromItems, hex: true });
}
function focusItem(index, reveal = false) {
  const item = state.info.items[index];
  if (item.field !== undefined) return selectField(item.field, { fromItems: !reveal });
  state.focus = { item: index, start: item.offset, end: item.end };
  applySelection({ list: reveal, hex: true });
}
function focusCollection(index) {
  const collection = state.descriptor.layout.collections[index];
  const open = state.info.itemByOffset.get(collection.descriptor_offset);
  const close = state.info.itemByOffset.get(collection.end_offset);
  state.focus = { item: open, collection: index, start: collection.descriptor_offset, end: state.info.items[close]?.end ?? collection.end_offset + 1 };
  applySelection({ list: true, hex: true });
}
function markFor(start, end, tone) {
  const range = descriptorEditor.byteRange(start, end);
  return range ? { start: range[0], end: range[1], tone } : null;
}
function applySelection({ list = false, hex: revealHex = false } = {}) {
  for (const node of document.querySelectorAll('#bitmap [data-field], #values [data-field]')) node.classList.toggle('on', Number(node.dataset.field) === state.selected);
  const focused = focusedItem();
  if (list && focused !== null && Math.floor(focused / ITEM_PAGE) !== state.itemPage) { state.itemPage = Math.floor(focused / ITEM_PAGE); renderItems(); }
  for (const node of $('items').querySelectorAll('[data-item]')) node.classList.toggle('focus', Number(node.dataset.item) === focused);
  for (const node of $('collections').querySelectorAll('[data-collection]')) node.classList.toggle('focus', Number(node.dataset.collection) === state.focus?.collection);
  if (list && focused !== null) {
    const row = $('items').querySelector(`[data-item="${focused}"]`);
    if (row) revealIn($('items'), row);
  }
  renderDetail();
  paintDescriptor(revealHex);
  paintReport();
}
function focusedItem() {
  if (!state.info) return null;
  if (state.focus) return state.focus.item ?? null;
  if (state.selected === null) return null;
  return state.info.itemByOffset.get(state.descriptor.layout.fields[state.selected].descriptor_offset) ?? null;
}
function revealIn(container, node) {
  const box = container.getBoundingClientRect(), rect = node.getBoundingClientRect();
  if (rect.top < box.top) container.scrollTop -= box.top - rect.top + 24;
  else if (rect.bottom > box.bottom) container.scrollTop += rect.bottom - box.bottom + 24;
}
function switchReport(key, select = null, element = 0) {
  clearReportAction();
  state.reportKey = key;
  state.selected = select ?? firstField();
  state.element = element;
  state.focus = null;
  state.valuePage = valuesPageForField(state.selected, 0);
  reportEditor.value = state.drafts.get(key) ?? '';
  decodeReport(false);
  renderReports();
  renderReportStatus();
  renderBitmap();
  renderValues();
  renderItems();
  applySelection({ list: true, hex: true });
  renderExport();
}

// ---------- Rendering ----------
function renderAll() {
  renderLiveState();
  renderLiveComparison();
  renderFixtures();
  renderDescriptorStatus();
  renderLints();
  renderItems();
  renderReports();
  renderReportStatus();
  renderBitmap();
  renderValues();
  renderCollections();
  renderExport();
  applySelection();
}
function renderFixtures() {
  for (const button of $('fixtures').querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.fixture === state.fixture?.name));
}
function renderExport() {
  $('export').disabled = !currentReport() || compiledDescriptorText !== descriptorEditor.value;
  renderReportActions();
}
function renderReportActions() {
  const ready = core && currentReport() && compiledDescriptorText === descriptorEditor.value;
  $('initialize-report').disabled = !ready || Boolean(hidController.device) || hidController.busy;
  $('export-hex').disabled = !ready || !state.decoded || !state.wireHex;
}
function clearReportAction() { setStatus('report-action-status', ''); }
function resetFieldEdit() { fieldEditKey = null; fieldEditDirty = false; }
function selectedElementValue() {
  const match = value => value.field_index === state.selected && value.element_index === state.element;
  const integer = state.decoded?.values.find(match);
  if (integer) return String(integer.value);
  const raw = state.decoded?.opaque_values.find(match);
  if (raw) return raw.hex;
  return state.decoded?.buffered_values?.find(value => value.field_index === state.selected)?.hex ?? '';
}
function renderFieldEditor() {
  const field = state.selected === null ? null : state.descriptor?.layout.fields[state.selected];
  const key = `${reportViewKey()}|${state.selected}|${state.element}`;
  if (key !== fieldEditKey) {
    fieldEditKey = key;
    fieldEditDirty = false;
    $('field-element').value = String(state.element);
    $('field-element').removeAttribute('aria-invalid');
    $('field-value').removeAttribute('aria-invalid');
    setStatus('field-edit-status', '');
  }
  if (!fieldEditDirty) $('field-value').value = selectedElementValue();
  const raw = field && (field.flags & 256 || field.bit_size > 32);
  const count = field ? field.flags & 256 ? 1 : field.count : 1;
  const element = $('field-element');
  element.max = String(count - 1);
  $('field-element-row').hidden = !field || count <= 1 || Boolean(field.flags & 1);
  $('field-value-label').textContent = raw ? '值（十六进制字节）' : '值（十进制整数）';
  $('field-value').placeholder = raw ? '例如 00 ff 01 80' : '例如 -1 或 255';
  $('field-value-help').textContent = !field || field.flags & 1 ? '' : raw
    ? `${Math.ceil(field.bit_size * (field.flags & 256 ? field.count : 1) / 8)} 字节${field.flags & 256 ? '，写入完整 Buffered Bytes 字节流。' : '，末字节未用高位必须为 0。'}`
    : `Logical ${field.logical_min} … ${field.logical_max}；${field.bit_size} 位${field.flags & 64 ? '，接受可表示的 Null 值' : ''}。${field.flags & 2 ? '' : '数组填写选择器整数，Usage 随解码更新。'}`;
  const live = Boolean(hidController.device) || hidController.busy;
  const ready = Boolean(core && currentReport() && compiledDescriptorText === descriptorEditor.value && state.decoded);
  $('field-edit-controls').disabled = !ready || !field || Boolean(field.flags & 1) || live;
  $('apply-field').disabled = !element.validity.valid;
  $('field-edit-hint').textContent = !field ? '选择数据字段并初始化或载入报告。'
    : field.flags & 1 ? '填充字段不可编辑；修改数据字段时保留这些位。'
    : live ? '正在接收实时输入。断开后可编辑报告。'
    : !ready ? '先初始化报告，或载入长度匹配的原始报告。'
    : `字段 #${state.selected}${count > 1 ? ` [${state.element}]` : ''}；写入后同步更新原始报告和解码值。`;
}
function diagnostic(result, locate) {
  const unit = result.stage.endsWith('_hex') || result.stage === 'field_value' ? '字符' : '字节';
  const text = h('span', { class: 'status-text' },
    `${result.stage === 'field' && result.error.code === 'logical_range' ? '字段值超出 Logical 范围' : diagnosticText[result.error.code] ?? '输入未通过检查'}`, ' ', h('code', null, result.error.code),
    h('span', { class: 'raw' }, `${stageLabels[result.stage] ?? result.stage}${unit}偏移 ${result.error.offset} · ${result.error.message}`));
  return [text, locate];
}
function setStatus(id, tone, ...children) {
  $(id).className = `status ${tone}`;
  const key = id === 'report-status' && currentReport()
    ? `${reportViewKey()}|${state.reportError?.error.code ?? ''}|${state.reportIdSwitch ?? ''}` : null;
  updateView($(id), key, ...children);
}
function renderDescriptorStatus() {
  const d = state.descriptor;
  $('descriptor-meta').textContent = d ? plural(d.byte_length, '字节') : '';
  $('item-meta').textContent = d ? plural(d.items.length, '项') : '';
  if (state.descriptorError) {
    const locate = h('button', { type: 'button', class: 'link', onclick: () => { const range = descriptorEditor.errorRange(state.descriptorError); if (range) descriptorEditor.select(range); } }, '定位');
    return setStatus('descriptor-status', 'error', diagnostic(state.descriptorError, locate));
  }
  if (core && state.descriptorPending) return setStatus('descriptor-status', '', h('span', { class: 'status-text' }, '正在解析当前描述符…'));
  if (!d) return setStatus('descriptor-status', '', h('span', { class: 'status-text' }, core ? '粘贴报告描述符的十六进制字节，或选择一个样例。' : '正在加载 MoonBit 解析器…'));
  const layout = d.layout;
  const counts = lintCounts(d.lints ?? []);
  setStatus('descriptor-status', counts.warning ? 'warn' : 'ok', h('span', { class: 'status-text' }, `已解析 · ${plural(layout.fields.length, '个字段')} · ${plural(layout.reports.length, '个报告')} · ${plural(layout.collections.length, '个 Collection')}${counts.warning ? ` · ${counts.warning} 条需核对` : ''}`));
}
function renderLints() {
  const box = $('lints');
  const lints = state.descriptor?.lints ?? [];
  $('lint-meta').textContent = state.descriptor ? `${lints.length} 条` : '';
  if (!state.descriptor) return box.replaceChildren(empty(state.descriptorError ? '修正编译错误后再进行静态检查。' : '解析描述符后显示静态检查提示。'));
  if (!lints.length) return box.replaceChildren(empty('当前规则未产生提示；仍需核对设备协议并验证实机行为。'));
  const counts = lintCounts(lints);
  const filters = h('div', { class: 'lint-filters', role: 'group', 'aria-label': '筛选检查提示' },
    [['all', '全部', lints.length], ['warning', '需核对', counts.warning], ['info', '建议', counts.info]].map(([key, name, count]) => h('button', {
      type: 'button', 'aria-pressed': key === state.lintFilter, dataset: { lintFilter: key },
      onclick: () => { state.lintFilter = key; state.lintPage = 0; renderLints(); },
    }, `${name} ${count}`)));
  const shown = lints.filter(l => state.lintFilter === 'all' || l.level === state.lintFilter);
  const list = h('ol', { class: 'lint-list' }, shown.slice(state.lintPage * LINT_PAGE, (state.lintPage + 1) * LINT_PAGE).map(lint => {
    const text = lintText(lint);
    const item = state.info.itemByOffset.get(lint.offset);
    return h('li', { class: `lint-entry ${lint.level === 'warning' ? 'warning' : 'info'}`, dataset: { lintCode: lint.code, offset: lint.offset } },
      h('div', { class: 'lint-head' }, h('span', { class: `tag ${lint.level === 'warning' ? 'warn' : ''}` }, text.level), h('strong', null, text.title)),
      h('p', null, text.advice),
      h('div', { class: 'lint-location' }, h('code', null, lint.code), h('button', { type: 'button', class: 'link', disabled: item === undefined, onclick: () => focusItem(item, true) }, `定位 @${lint.offset}`),
        lint.field_index === null ? null : h('button', { type: 'button', class: 'link', onclick: () => selectField(lint.field_index) }, `字段 #${lint.field_index}`)),
      h('details', null, h('summary', null, '原始消息'), h('p', { class: 'raw' }, lint.message)));
  }));
  box.replaceChildren(filters, shown.length ? list : empty('当前筛选没有提示。'), pager(state.lintPage, shown.length, LINT_PAGE, page => { state.lintPage = page; renderLints(); box.scrollTop = 0; }) ?? '');
}
function pager(page, total, size, onChange) {
  if (total <= size) return null;
  const pages = Math.ceil(total / size);
  return h('div', { class: 'pager' },
    h('button', { type: 'button', disabled: page === 0, onclick: () => onChange(page - 1) }, '上一页'),
    h('span', null, `${page * size + 1}–${Math.min(total, (page + 1) * size)} / ${total}`),
    h('button', { type: 'button', disabled: page + 1 >= pages, onclick: () => onChange(page + 1) }, '下一页'));
}
function renderItems() {
  const box = $('items');
  if (!state.info) return box.replaceChildren(empty(state.descriptorError ? '修正描述符后显示 Items。' : '解析后在这里逐项显示描述符。'));
  const items = state.info.items;
  const slice = items.slice(state.itemPage * ITEM_PAGE, (state.itemPage + 1) * ITEM_PAGE);
  const current = currentReport();
  const list = h('ol', null, slice.map(item => {
    let ref = null;
    if (item.field !== undefined) {
      const field = state.descriptor.layout.fields[item.field];
      const here = current && field.kind === current.kind && field.report_id === current.report_id;
      ref = h('span', { class: `item-ref ${here ? `here ${colorClass(item.field)}` : ''}`, title: here ? '当前报告中的字段' : `${kindNames[field.kind]} · ID ${field.report_id}` }, here ? `#${item.field}` : `${kindNames[field.kind]} #${item.field}`);
    }
    return h('li', null, h('button', { type: 'button', class: `item t-${item.type}`, dataset: { item: item.index }, onclick: () => focusItem(item.index) },
      h('span', { class: 'item-off' }, item.offset),
      h('span', { class: 'item-bytes' }, item.bytes),
      h('span', { class: 'item-body' },
        item.depth ? h('span', { class: 'indent', style: `--depth:${item.depth}` }) : null,
        h('span', { class: 'item-name' }, item.name),
        item.value !== null ? h('span', { class: 'item-value', title: item.title }, `${item.value}`) : null),
      ref));
  }));
  box.replaceChildren(list, pager(state.itemPage, items.length, ITEM_PAGE, page => { state.itemPage = page; renderItems(); box.scrollTop = 0; applySelection(); }) ?? '');
}
function renderReports() {
  const box = $('reports');
  if (!state.descriptor) {
    $('report-meta').textContent = '';
    $('report').disabled = true;
    return box.replaceChildren();
  }
  const reports = state.descriptor.layout.reports;
  $('report-meta').textContent = state.descriptor.layout.has_report_ids ? '使用 Report ID' : '无 Report ID 前缀';
  $('report').disabled = false;
  box.replaceChildren(...reports.map(report => h('button', {
    type: 'button', class: 'report-tab', 'aria-pressed': String(reportKey(report) === state.reportKey),
    title: `${kindZh[report.kind]}报告 · 载荷 ${report.payload_bits} 位 · 线上 ${report.wire_bytes} 字节`,
    onclick: () => { if (reportKey(report) !== state.reportKey) switchReport(reportKey(report)); },
  }, h('strong', null, kindNames[report.kind]), h('span', null, report.report_id ? `ID ${report.report_id}` : '无 ID'), h('span', null, `${report.wire_bytes} 字节`))));
}
function renderReportStatus() {
  const report = currentReport();
  const sample = sampleFor(report);
  $('sample-report').hidden = !sample || reportEditor.value.trim() === sample;
  if (!report) return setStatus('report-status', '', h('span', { class: 'status-text' }, state.descriptorError ? '描述符未通过检查。' : ''));
  if (state.reportError) {
    const action = state.reportIdSwitch
      ? h('button', { type: 'button', class: 'link', onclick: () => { const text = reportEditor.value; state.drafts.delete(state.reportKey); state.drafts.set(state.reportIdSwitch, text); switchReport(state.reportIdSwitch); } }, `切换到 ID ${state.reportIdSwitch.split(':')[1]}`)
      : h('button', { type: 'button', class: 'link', onclick: () => { const range = reportEditor.errorRange(state.reportError); if (range) reportEditor.select(range); } }, '定位');
    return setStatus('report-status', 'error', diagnostic(state.reportError, action));
  }
  if (!state.decoded) return setStatus('report-status', '', h('span', { class: 'status-text' }, `输入 ${report.wire_bytes} 个字节${state.descriptor.layout.has_report_ids ? `，首字节为 Report ID ${report.report_id}` : ''}。`));
  const values = state.decoded.values;
  const outside = values.filter(v => !v.in_logical_range && !v.is_null).length;
  const nulls = values.filter(v => v.is_null).length;
  const opaqueCount = state.decoded.opaque_values.length;
  const bufferedCount = (state.decoded.buffered_values ?? []).length;
  const extra = [outside ? `${outside} 个越界` : null, nulls ? `${nulls} 个 Null State` : null].filter(Boolean).join('，');
  setStatus('report-status', outside ? 'warn' : 'ok', h('span', { class: 'status-text' }, `已解码 ${plural(values.length, '个值')}${opaqueCount ? ` · ${opaqueCount} 个原始字节值` : ''}${bufferedCount ? ` · ${bufferedCount} 段 Buffered Bytes` : ''}${extra ? ` · ${extra}` : ''}`));
}
function renderBitmap() {
  const box = $('bitmap');
  const report = currentReport();
  if (!report) return updateView(box, null, empty('描述符通过检查后显示每个报告字节的位分配。'));
  const prefix = prefixBytes();
  const shown = Math.min(report.wire_bytes, BITMAP_BYTES);
  const limit = Math.max(0, (shown - prefix) * 8);
  const owner = new Array(limit).fill(null);
  for (const { field, index } of reportFields()) {
    const count = field.flags & 256 ? 1 : field.count;
    const width = field.flags & 256 ? field.bit_size * field.count : field.bit_size;
    for (let e = 0; e < count; e++) {
      const start = field.bit_offset + e * width;
      if (start >= limit) break;
      const slot = { index, element: e, start, field };
      for (let b = 0; b < width && start + b < limit; b++) owner[start + b] = slot;
    }
  }
  const wire = state.decoded && state.wireHex ? state.wireHex.split(' ').map(b => parseInt(b, 16)) : null;
  const decoded = new Map((state.decoded?.values ?? []).map(v => [`${v.field_index}:${v.element_index}`, v]));
  const rows = [h('div', { class: 'bm-row bm-head', 'aria-hidden': 'true' }, h('span', { class: 'bm-off' }, '字节'), h('div', { class: 'bm-bits' }, [7, 6, 5, 4, 3, 2, 1, 0].map(n => h('span', null, n))), h('span', { class: 'bm-hex' }, 'hex'))];
  const digits = (value, hi, lo) => {
    const out = [];
    for (let bit = hi; bit >= lo; bit--) {
      const v = value === null ? null : (value >> bit) & 1;
      out.push(h('span', { class: v === null ? 'zero' : v ? 'one' : 'zero' }, v === null ? '·' : v));
    }
    return h('span', { class: 'seg-bits' }, out);
  };
  for (let byte = 0; byte < shown; byte++) {
    const value = wire ? wire[byte] : null;
    let segments;
    if (prefix && byte === 0) {
      segments = [h('div', { class: 'seg rid', style: '--span:8', title: `Report ID 前缀 = ${report.report_id}` }, h('span', { class: 'seg-label' }, `Report ID ${report.report_id}`), digits(report.report_id, 7, 0))];
    } else {
      segments = [];
      const base = (byte - prefix) * 8;
      for (let hi = 7; hi >= 0;) {
        const slot = owner[base + hi];
        let lo = hi;
        while (lo > 0 && owner[base + lo - 1] === slot) lo--;
        const span = hi - lo + 1;
        const bits = `载荷位 ${base + lo}${span > 1 ? `–${base + hi}` : ''}`;
        if (!slot) {
          segments.push(h('div', { class: 'seg unused', style: `--span:${span}`, title: `${bits} · 未被字段使用` }, h('span', { class: 'seg-label' }, span > 2 ? '未用' : ''), digits(value, hi, lo)));
        } else {
          const { field, index, element, start } = slot;
          const pad = field.flags & 1;
          const usage = elementUsage(field, element);
          const full = pad ? '填充' : field.flags & 256 ? 'Buffered Bytes' : usage ? usageName(usage) : field.flags & 2 ? `#${index}[${element}]` : `数组[${element}]`;
          const label = span <= 2 && usage ? usageShort(usage) : full;
          const part = (field.flags & 256 ? field.bit_size * field.count : field.bit_size) > span ? h('small', null, `[${base + hi - start}:${base + lo - start}]`) : null;
          const picked = !pad && !(field.flags & 2) ? decoded.get(`${index}:${element}`)?.usage : null;
          segments.push(h('button', {
            type: 'button', class: `seg ${pad ? 'pad' : colorClass(index)}${index === state.selected ? ' on' : ''}`, style: `--span:${span}`,
            dataset: pad ? { field: index } : { field: index, element }, title: `字段 #${index}${field.count > 1 ? `[${element}]` : ''} · ${full} · ${bits}`,
            onclick: () => selectField(index, pad ? {} : { element }),
          }, h('span', { class: 'seg-label' }, label, part, picked ? h('small', null, `→ ${usageName(picked)}`) : null), digits(value, hi, lo)));
        }
        hi = lo - 1;
      }
    }
    rows.push(h('div', { class: 'bm-row' },
      h('span', { class: 'bm-off' }, prefix && byte === 0 ? 'ID' : byte),
      h('div', { class: 'bm-bits' }, segments),
      h('span', { class: `bm-hex${value === null && !(prefix && byte === 0) ? ' unknown' : ''}` }, value !== null ? hex(value) : prefix && byte === 0 ? hex(report.report_id) : '··')));
  }
  if (report.wire_bytes > shown) rows.push(h('p', { class: 'bm-more' }, `只显示前 ${shown} 个字节；完整 ${report.wire_bytes} 字节的解码值见下表与导出的 JSON。`));
  updateView(box, reportViewKey(), ...rows);
}
function renderValues() {
  const box = $('values');
  if (!currentReport()) { $('values-meta').textContent = ''; return updateView(box, null, empty('描述符通过检查后列出字段。')); }
  const rows = [];
  for (const { field, index } of reportFields()) {
    if (field.flags & 1) rows.push({ field, index, pad: true });
    else if (field.flags & 256) rows.push({ field, index, element: 0 });
    else for (let e = 0; e < field.count; e++) rows.push({ field, index, element: e });
  }
  const decoded = new Map((state.decoded?.values ?? []).map(v => [`${v.field_index}:${v.element_index}`, v]));
  const opaque = new Map((state.decoded?.opaque_values ?? []).map(v => [`${v.field_index}:${v.element_index}`, v]));
  for (const value of state.decoded?.buffered_values ?? []) opaque.set(`${value.field_index}:0`, { ...value, bit_size: value.hex.split(' ').length * 8 });
  const fields = reportFields();
  $('values-meta').textContent = `${plural(fields.length, '个字段')} · ${plural(rows.filter(r => !r.pad).length, '个元素')}`;
  const page = rows.slice(state.valuePage * VALUE_PAGE, (state.valuePage + 1) * VALUE_PAGE);
  const body = page.map(row => {
    const { field, index } = row;
    const ref = h('button', { type: 'button', class: 'field-ref', onclick: event => { event.stopPropagation(); selectField(index, { element: row.element ?? 0 }); } }, `#${index}`);
    if (row.pad) {
      const { start, end } = fieldBits(field);
      return h('tr', { class: `pad${index === state.selected ? ' on' : ''}`, dataset: { field: index }, onclick: () => selectField(index) },
        h('td', null, ref), h('td', { class: 'dim' }, `填充 · ${field.bit_size * field.count} bit`), h('td', { class: 'bits' }, `${start}–${end}`), h('td', { class: 'num dim' }, '—'), h('td', null, h('span', { class: 'tag' }, '不解码')));
    }
    const raw = opaque.get(`${index}:${row.element}`);
    const value = decoded.get(`${index}:${row.element}`);
    const usage = value ? value.usage : elementUsage(field, row.element);
    const start = field.bit_offset + row.element * field.bit_size;
    const buffered = Boolean(field.flags & 256);
    const width = buffered ? field.bit_size * field.count : field.bit_size;
    const isArray = !buffered && !(field.flags & 2);
    const usageCell = usage
      ? h('span', { class: 'usage' }, h('span', null, usageName(usage)), h('span', { class: 'usage-code' }, usageCode(usage)))
      : h('span', { class: 'dim' }, isArray ? (value ? '未映射' : '数组元素') : '未声明');
    let tag;
    if (buffered) tag = h('span', { class: 'tag' }, 'Buffered Bytes');
    else if (field.bit_size > 32) tag = h('span', { class: 'tag' }, '原始字节');
    else if (value?.is_null) tag = h('span', { class: 'tag warn' }, 'Null State');
    else if (value && !value.in_logical_range) tag = h('span', { class: 'tag bad' }, '越界');
    else tag = h('span', { class: 'dim' }, isArray ? '数组' : field.flags & 4 ? '相对' : '绝对');
    return h('tr', { class: `${colorClass(index)}${index === state.selected ? ' on' : ''}`, dataset: { field: index, element: row.element }, onclick: () => selectField(index, { element: row.element }) },
      h('td', null, ref, !buffered && field.count > 1 ? h('span', { class: 'elem' }, ` [${row.element}]`) : null),
      h('td', null, usageCell),
      h('td', { class: 'bits' }, width > 1 ? `${start}–${start + width - 1}` : start),
      h('td', { class: `num${value || raw ? '' : ' dim'}` }, raw ? `${raw.hex.split(' ').slice(0, 16).join(' ')}${raw.bit_size > 128 ? ` … 共 ${Math.ceil(raw.bit_size / 8)} 字节` : ''}` : value ? value.value : '—'),
      h('td', null, tag));
  });
  const table = h('table', null,
    h('thead', null, h('tr', null, h('th', null, '字段'), h('th', null, 'Usage'), h('th', null, '载荷位'), h('th', { class: 'num' }, '值'), h('th', null, '说明'))),
    h('tbody', null, body));
  updateView(box, `${reportViewKey()}|${state.valuePage}`, table, pager(state.valuePage, rows.length, VALUE_PAGE, p => { state.valuePage = p; renderValues(); }) ?? '');
}
function collectionPath(index) {
  const path = [];
  for (let depth = 0; index !== null && index !== undefined && depth < 64; depth++) {
    const collection = state.descriptor.layout.collections[index];
    path.unshift(`${usageName(collection.usage) ?? '未声明'}`);
    index = collection.parent_index;
  }
  return path;
}
function renderDetail() {
  renderFieldEditor();
  const box = $('field-detail');
  if (!state.descriptor) return box.replaceChildren(empty('解析描述符后，选择位布局、字段表或 Items 中的字段。'));
  if (state.selected === null) return box.replaceChildren(empty('当前报告没有字段。'));
  const index = state.selected;
  const field = state.descriptor.layout.fields[index];
  const pad = field.flags & 1;
  const { start, end } = fieldBits(field);
  const { first, last } = wireBytesOf(field);
  const item = state.info.items[state.info.itemByOffset.get(field.descriptor_offset)];
  const declared = field.physical_min === null && field.physical_max === null;
  const facts = [
    ['位置', [`载荷位 ${start}–${end}`, h('span', { class: 'sub' }, `${field.bit_size} bit × ${field.count} = ${field.bit_size * field.count} bit · 报告字节 ${first === last ? first : `${first}–${last}`}`)]],
    ['标志', [h('span', { class: 'flags' }, fieldFlags(field).map(name => h('span', { class: 'flag' }, name))), h('span', { class: 'sub mono' }, `0x${hex(field.flags)}`)]],
    ['Logical', `${field.logical_min} … ${field.logical_max}`],
    ['Physical', declared ? ['未声明', h('span', { class: 'sub' }, `沿用 Logical：${field.effective_physical_min} … ${field.effective_physical_max}`)]
      : [`${field.physical_min ?? '未声明'} … ${field.physical_max ?? '未声明'}`, h('span', { class: 'sub' }, `有效范围 ${field.effective_physical_min} … ${field.effective_physical_max}`)]],
    ['单位', field.unit ? [unitText(field.unit, field.unit_exponent ?? 0), h('span', { class: 'sub' }, `${systemName(field.unit.system)} · 0x${hex(field.unit.raw)}`)] : '未声明'],
    ['Unit Exp.', field.unit_exponent === null ? '未声明（按 0）' : `10${superscript(field.unit_exponent)}`],
    ['Collection', field.collection_index === null ? '不在 Collection 内' : h('span', { class: 'crumbs' }, collectionPath(field.collection_index).map(name => h('span', null, name)))],
    ['备选 Usage', field.alternate_usages.length ? field.alternate_usages.map((group, i) => `集合 ${i + 2}：${group.map(spanName).join(' / ') || '空'}`).join('；') : '未声明'],
    ['String', field.string_spans.map(s => s.min === s.max ? s.min : `${s.min} … ${s.max}`).join(' / ') || '未声明'],
    ['Designator', field.designator_spans.map(s => s.min === s.max ? s.min : `${s.min} … ${s.max}`).join(' / ') || '未声明'],
    ['来源', item ? h('button', { type: 'button', class: 'link mono', onclick: () => focusItem(item.index, true) }, `@${item.offset} ${item.name}`) : `@${field.descriptor_offset}`],
  ];
  const usages = field.usage_spans;
  box.replaceChildren(
    h('div', { class: `detail-title ${pad ? '' : colorClass(index)}` },
      h('span', { class: `swatch${pad ? ' pad' : ''}` }), h('strong', null, `字段 #${index}`),
      h('span', { class: 'tag' }, `${kindNames[field.kind]} · ${field.report_id ? `ID ${field.report_id}` : '无 ID'}`)),
    h('p', { class: 'detail-summary' }, fieldSummary(field)),
    h('dl', { class: 'facts' }, facts.flatMap(([label, value]) => [h('dt', null, label), h('dd', null, value)])),
    pad ? null : h('div', { class: 'usages-head' }, h('span', null, 'Usage'), h('span', null, `${field.usage_count} 个 / ${usages.length} 段`)),
    pad ? null : h('div', { class: 'usage-chips' }, usages.length
      ? [...usages.slice(0, 48).map(u => h('span', { class: 'usage-chip', title: `${hex(u.page, 4)}:${hex(u.min, 4)}–${hex(u.max, 4)}` }, spanName(u))), usages.length > 48 ? h('span', { class: 'usage-chip dim' }, `另有 ${usages.length - 48} 段`) : null]
      : h('span', { class: 'dim' }, '未声明')),
    h('p', { class: 'detail-note' }, field.flags & 256 ? '固定长度字节流，内容由应用解释；Logical、Physical、Array 与 Null State 不用于解释缓冲区。' : field.bit_size > 32 ? '原始字节字段，不解码为整数；最后一个字节的未用高位补 0。' : '解码值保留原始整数；Physical 与单位只作为元数据显示，不做换算。'));
}
function renderCollections() {
  const box = $('collections');
  if (!state.descriptor) { $('collection-meta').textContent = ''; return box.replaceChildren(empty('暂无 Collection。')); }
  const collections = state.descriptor.layout.collections;
  $('collection-meta').textContent = plural(collections.length, '个');
  if (!collections.length) return box.replaceChildren(empty('字段都在 Collection 之外。'));
  const depthOf = index => { let depth = 0; for (let p = collections[index].parent_index; p !== null && depth < 64; p = collections[p].parent_index) depth++; return depth; };
  box.replaceChildren(h('ol', null, collections.slice(0, COLLECTION_LIMIT).map((c, index) => h('li', null,
    h('button', { type: 'button', class: 'coll', dataset: { collection: index }, title: `#${index} · ${usageCode(c.usage)}`, onclick: () => focusCollection(index) },
      depthOf(index) ? h('span', { class: 'indent', style: `--depth:${Math.min(depthOf(index), 8)}` }) : null,
      h('span', { class: 'name' }, usageName(c.usage) ?? '未声明 Usage'),
      h('span', { class: 'type' }, collectionTypes[c.collection_type] ?? `类型 ${c.collection_type}`),
      h('span', { class: 'range' }, `@${c.descriptor_offset}–${c.end_offset}`))))),
  collections.length > COLLECTION_LIMIT ? empty(`只列出前 ${COLLECTION_LIMIT} 个；完整列表见导出的 JSON。`) : '');
}
function paintDescriptor(reveal = false) {
  if (state.descriptorError) {
    const range = descriptorEditor.errorRange(state.descriptorError);
    return descriptorEditor.setMarks(range ? [{ start: range[0], end: range[1], tone: 'error' }] : [], reveal);
  }
  if (!state.descriptor) return descriptorEditor.setMarks([]);
  if (state.focus) return descriptorEditor.setMarks([markFor(state.focus.start, state.focus.end, 'focus')], reveal);
  const index = focusedItem();
  const item = index === null ? null : state.info.items[index];
  descriptorEditor.setMarks(item ? [markFor(item.offset, item.end, 'focus')] : [], reveal);
}
function paintReport() {
  if (state.reportError) {
    const range = reportEditor.errorRange(state.reportError);
    return reportEditor.setMarks(range && state.reportError.error.code !== 'report_length' ? [{ start: range[0], end: range[1], tone: 'error' }] : []);
  }
  if (!state.decoded || state.selected === null) return reportEditor.setMarks([]);
  const field = state.descriptor.layout.fields[state.selected];
  if (field.bit_size * field.count === 0) return reportEditor.setMarks([]);
  const { first, last } = wireBytesOf(field);
  const range = reportEditor.byteRange(first, last + 1);
  reportEditor.setMarks(range ? [{ start: range[0], end: range[1], tone: 'focus' }] : []);
}

// ---------- Actions ----------
// Each run starts a new stream in MoonBit. Never carry results across edits.
const traceLabels = {
  baseline: '初始状态', tracked: '连续帧', unreliable: '无法判断按键', recovered: '恢复 · 重新建立基线',
  error_rollover: '按键溢出', post_fail: '上电自检失败', error_undefined: '未定义键盘错误',
  out_of_range: '超出逻辑范围', unmapped_selector: '选择器未映射', not_keyboard: '该报告没有键盘按键字段',
  replay_limit: '回放过大，请拆分帧或改用 CLI',
};
function clearTrace() {
  $('keyboard-status').textContent = '';
  $('keyboard-results').replaceChildren();
}
function traceKeys(keys) {
  const labels = keys.slice(0, 20).map(id => usageShort({ page: 7, id }));
  return labels.join(' + ') + (keys.length > 20 ? ' … 共 ' + keys.length + ' 键' : '');
}
function traceRow(row) {
  const k = row.keyboard;
  const position = h('span', { class: 'trace-position' }, 'L' + row.line, k ? ' · ' + k.report_id : '');
  if (!k) {
    const { code, offset } = row.diagnostic;
    return h('li', { class: 'trace-error' }, h('div', { class: 'broken' }, position,
      h('strong', null, (traceLabels[code] ?? diagnosticText[code] ?? code) + ' @' + offset)));
  }
  const issue = k.issues.find(i => i.blocking) ?? k.issues[0];
  const detail = [];
  for (const [field, title] of [['pressed', '按下'], ['held', '保持'], ['released', '释放']]) {
    if (k[field].length) detail.push(title + ' ' + traceKeys(k[field]));
  }
  if (issue) {
    detail.push((traceLabels[issue.code] ?? issue.code) + ' · 字段 ' + issue.field_index + ' / 槽 ' +
      issue.element_index + ' · 原值 ' + issue.value + (k.issues.length > 1 ? ' · 共 ' + k.issues.length + ' 处' : ''));
  }
  const button = h('button', { type: 'button', title: row.wire_hex, onclick: () => {
    for (const b of $('keyboard-results').querySelectorAll('[aria-current]')) b.removeAttribute('aria-current');
    button.setAttribute('aria-current', 'true');
    scheduleReport.cancel();
    const key = 'input:' + k.report_id;
    state.drafts.set(key, row.wire_hex);
    resetFieldEdit();
    switchReport(key, issue?.field_index ?? null, issue?.element_index ?? 0);
    $('report-status').scrollIntoView({ block: 'nearest' });
  } }, position, h('span', null, h('strong', null, traceLabels[k.state]),
    k.keys === null ? '' : '  ' + (traceKeys(k.keys) || '全部释放')),
  detail.length ? h('span', { class: 'trace-change' }, detail.join('  ·  ')) : null);
  return h('li', { class: k.keys === null ? 'trace-error' : issue ? 'trace-warn' : '' }, button);
}
function runTrace() {
  clearTrace();
  const status = $('keyboard-status');
  if (!core) return;
  if (state.descriptorPending) scheduleDescriptor.now();
  if (!state.descriptor || compiledDescriptorText !== descriptorEditor.value) {
    status.textContent = '请先载入有效的键盘描述符。';
    return;
  }
  const result = JSON.parse(core.keyboard_trace(state.descriptor.descriptor_hex,
    $('keyboard-frames').value, $('keyboard-strict').checked));
  if (!result.ok) {
    status.textContent = traceLabels[result.error.code] ?? result.error.message;
    return;
  }
  const rows = result.rows;
  const blocked = rows.filter(r => !r.keyboard || r.keyboard.keys === null).length;
  status.textContent = rows.length ? rows.length + ' 帧 · ' + blocked + ' 帧不可判断 · 行号 / ID' : '请粘贴报告或载入故障样例。';
  $('keyboard-results').replaceChildren(...rows.map(traceRow));
}
$('keyboard-run').addEventListener('click', runTrace);
$('keyboard-frames').addEventListener('input', clearTrace);
$('keyboard-strict').addEventListener('change', runTrace);
$('keyboard-demo').addEventListener('click', () => {
  loadFixture(fixtures.find(f => f.name === 'keyboard'));
  $('keyboard-frames').value = [
    '00 00 00 00 00 00 00 00', '00 00 04 00 00 00 00 00', '00 00 04 06 00 00 00 00',
    '00 00 01 01 01 01 01 01', '00 00 06 00 00 00 00 00', '00 00 00 00 00 00 00 00',
  ].join('\n');
  runTrace();
});

function loadFixture(fixture) {
  clearReportAction();
  resetFieldEdit();
  state.fixture = { ...fixture, pending: true };
  state.selected = null;
  descriptorEditor.value = fixture.descriptor_hex;
  scheduleDescriptor.now();
}
function downloadText(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  h('a', { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function acceptWire(result) {
  scheduleReport.cancel();
  fieldEditDirty = false;
  $('field-value').removeAttribute('aria-invalid');
  reportEditor.value = result.wire_hex;
  state.drafts.set(state.reportKey, result.wire_hex);
  Object.assign(state, { decoded: result.decoded, wireHex: result.wire_hex, reportError: null, reportIdSwitch: null });
  renderReportStatus();
  renderBitmap();
  renderValues();
  renderExport();
  applySelection();
}
function initializeReport() {
  const report = currentReport();
  if (!report || compiledDescriptorText !== descriptorEditor.value || hidController.device || hidController.busy) return;
  const result = JSON.parse(core.initialize_wire(state.descriptor.descriptor_hex, report.kind, report.report_id));
  if (!result.ok) return setStatus('report-action-status', 'error', ...diagnostic(result));
  resetFieldEdit();
  acceptWire(result);
  setStatus('report-action-status', 'ok', h('span', { class: 'status-text' }, '已初始化报告；自动写入 Report ID，并设置可用的 Null 和数组空闲值。'));
}
function applyField(event) {
  event.preventDefault();
  if (compiledDescriptorText !== descriptorEditor.value || hidController.device || hidController.busy) return;
  scheduleReport.now();
  if (!state.decoded || state.selected === null || !$('field-element').validity.valid) return;
  const report = currentReport();
  const valueText = $('field-value').value;
  const result = guard(valueText, 'field_value') ?? JSON.parse(core.write_wire_field(
    state.descriptor.descriptor_hex, report.kind, reportEditor.value, state.selected, state.element, valueText,
  ));
  if (!result.ok) {
    $('field-value').setAttribute('aria-invalid', 'true');
    return setStatus('field-edit-status', 'error', ...diagnostic(result));
  }
  clearReportAction();
  acceptWire(result);
  setStatus('field-edit-status', 'ok', h('span', { class: 'status-text' }, `已写入字段 #${state.selected} [${state.element}]，其余位保持不变。`));
}
function exportHex() {
  if (!currentReport() || compiledDescriptorText !== descriptorEditor.value) return;
  scheduleReport.now();
  if (!state.decoded || !state.wireHex) return;
  const report = currentReport();
  downloadText(`moonhid-${report.kind}-${report.report_id}.hex`, state.wireHex + '\n', 'text/plain');
}
function exportJson() {
  if (!state.descriptor || compiledDescriptorText !== descriptorEditor.value) return;
  scheduleReport.now();
  const report = currentReport();
  if (!report) return;
  const result = { schema_version: 2, descriptor: state.descriptor, selected_report: { kind: report.kind, report_id: report.report_id }, wire_hex: state.wireHex, decoded: state.decoded };
  downloadText('moonhid-inspection.json', JSON.stringify(result, null, 2) + '\n', 'application/json');
}

$('descriptor').addEventListener('input', () => {
  clearTrace();
  clearReportAction();
  resetFieldEdit();
  compiledDescriptorText = null;
  scheduleReport.cancel();
  state.version++;
  Object.assign(state, {
    descriptor: null, info: null, descriptorError: null, decoded: null, wireHex: null,
    reportError: null, reportIdSwitch: null, selected: null, focus: null,
    descriptorPending: Boolean(descriptorEditor.value.trim()),
  });
  state.fixture = null;
  renderAll();
  scheduleDescriptor();
});
$('report').addEventListener('input', () => {
  clearReportAction();
  resetFieldEdit();
  if (state.reportKey) state.drafts.set(state.reportKey, reportEditor.value);
  Object.assign(state, { decoded: null, wireHex: null, reportError: null, reportIdSwitch: null });
  renderReportStatus();
  renderBitmap();
  renderValues();
  renderExport();
  renderFieldEditor();
  paintReport();
  scheduleReport();
});
for (const [id, run] of [['descriptor', () => scheduleDescriptor.now()], ['report', () => scheduleReport.now()]]) {
  $(id).addEventListener('keydown', event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); run(); } });
}
$('sample-report').addEventListener('click', () => {
  clearReportAction();
  resetFieldEdit();
  const sample = sampleFor(currentReport());
  reportEditor.value = sample;
  state.drafts.set(state.reportKey, sample);
  decodeReport();
  applySelection();
});
$('export').addEventListener('click', exportJson);
$('initialize-report').addEventListener('click', initializeReport);
$('export-hex').addEventListener('click', exportHex);
$('field-edit-form').addEventListener('submit', applyField);
$('field-value').addEventListener('input', () => {
  fieldEditDirty = true;
  $('field-value').removeAttribute('aria-invalid');
  setStatus('field-edit-status', '');
});
$('field-value').addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    $('field-edit-form').requestSubmit();
  }
});
$('field-element').addEventListener('input', () => {
  const input = $('field-element');
  $('apply-field').disabled = !input.validity.valid;
  input.setAttribute('aria-invalid', String(!input.validity.valid));
  if (!input.validity.valid) return setStatus('field-edit-status', 'error', h('span', { class: 'status-text' }, `元素索引必须是 0 … ${input.max} 的整数。`));
  setStatus('field-edit-status', '');
  state.element = Number(input.value);
  let row = 0;
  for (const { field, index } of reportFields()) {
    if (index === state.selected) break;
    row += field.flags & 257 ? 1 : field.count;
  }
  state.valuePage = Math.floor((row + state.element) / VALUE_PAGE);
  renderValues();
  renderFieldEditor();
});
for (const phase of ['before', 'after']) $('lesson-' + phase).addEventListener('click', () => loadFixture(nullLesson[phase]));
$('hid-connect').addEventListener('click', () => hidController.connect());
$('hid-disconnect').addEventListener('click', () => hidController.disconnect());
// Keep the controller's disconnect listener when this page is restored from history.
window.addEventListener('pagehide', () => { void hidController.disconnect(); });

try {
  core = await import('./moonhid-core.js');
  fixtures = JSON.parse(core.examples_json());
  $('keyboard-run').disabled = false;
  $('keyboard-demo').disabled = false;
  $('fixtures').replaceChildren(...fixtures.map(fixture => h('button', {
    type: 'button', 'aria-pressed': 'false', dataset: { fixture: fixture.name }, onclick: () => loadFixture(fixture),
  }, fixtureNames[fixture.name] ?? fixture.name)));
  const initialReport = reportEditor.value;
  if (state.version > 0 || descriptorEditor.value.trim()) scheduleDescriptor.now();
  else if (location.hash === '#keyboard' && !initialReport.trim()) {
    $('keyboard-panel').open = true;
    $('keyboard-demo').click();
    $('keyboard-panel').scrollIntoView({ block: 'start' });
  } else loadFixture(fixtures[0]);
  if (initialReport.trim() && currentReport()) {
    reportEditor.value = initialReport;
    state.drafts.set(state.reportKey, initialReport);
    decodeReport();
    applySelection();
  }
} catch (error) {
  console.error(error);
  $('boot-error').hidden = false;
  $('descriptor').disabled = true;
  setStatus('descriptor-status', 'error', h('span', { class: 'status-text' }, '解析器加载失败，请检查构建步骤。'));
}
