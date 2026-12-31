const $ = (id) => document.getElementById(id);
const api = window.dashboard;
const categoryNames = { read: '读取信息', action: '快捷操作' };
const commandIcons = {
  mtk_engineer_mode: 'chip', mtk_debuglogger: 'bug', unisoc_engineer_mode: 'tools', unisoc_factory: 'box',
  get_events: 'clock', serial_port_info: 'port', memory_info_1: 'memory', interrupt_info: 'bolt',
  gpio_status: 'chip', brightness_1: 'sun', audio_pcm: 'audio', tinymix: 'sliders',
  audio_register: 'audio', pkill_audioserver: 'audio', touch: 'touch', tp: 'touch'
};
let commands = [];
let device = { state: 'disconnected' };
let workspace = 'commands';
let editingId = null;
let reorder = false;
let activeId = null;
let running = false;
let output = '';
let previous = new Map();
let toastTimer;
let displayInfo = null;
let displayLoading = false;
let displayError = '';
let displayRequest = 0;

function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2900);
}

function setOutput(text, append = false) {
  output = append ? output + text : text;
  $('output-text').textContent = output;
  $('output-text').scrollTop = $('output-text').scrollHeight;
}

function setOutputState(label, kind = '') {
  $('output-state').textContent = label;
  $('output-state').className = `output-pill ${kind}`;
  $('stop').disabled = !running;
  const empty = !running && !output;
  $('output-empty').hidden = !empty;
  $('output-text').hidden = empty;
  document.querySelector('.output-command').hidden = empty;
  $('copy').disabled = $('save').disabled = !output;
}

function renderDevice() {
  const connected = device.state === 'connected';
  const names = { connected: '已连接', disconnected: '未连接', unauthorized: '等待授权', multiple: '多台设备', missing: '未找到 ADB', error: '连接异常' };
  $('device-title').textContent = names[device.state] || '检测中';
  $('device-subtitle').textContent = connected ? (device.root ? '已获得 Root 权限' : '未获得 Root 权限') : device.message || '正在检测…';
  $('overview-device').title = device.serial || '';
  document.querySelector('.connection').title = [$('device-title').textContent, $('device-subtitle').textContent].join(' · ');
  document.querySelector('.device-summary').hidden = !connected;
  document.querySelector('.connect-help').hidden = connected;
  document.querySelector('.display-heading').hidden = !connected;
  document.querySelector('.display-fields').hidden = !connected;
  $('connection-heading').textContent = device.state === 'disconnected' ? '等待连接设备' : $('device-title').textContent;
  $('connection-help').textContent = device.message || '正在检测设备…';
  $('output-hint').textContent = connected
    ? (workspace === 'commands' ? '选择一条指令，在这里查看结果' : '抓取日志后，在这里查看结果')
    : '连接设备后即可查看执行结果';
  $('device-dot').className = `status-dot ${connected ? 'connected' : device.state === 'disconnected' ? '' : 'error'}`;
  $('overview-device').textContent = connected ? device.serial : (names[device.state] || '检测中');
  for (const id of ['install-apk', 'push-file', 'pull-log']) {
    $(id).disabled = !connected;
  }
  for (const button of document.querySelectorAll('.capture-log')) button.disabled = !connected;
  renderDisplayInfo();
  renderCards();
}

function renderDisplayInfo() {
  const connected = device.state === 'connected';
  for (const [field, id] of Object.entries({ resolution: 'display-resolution', ddi: 'display-ddi', panel: 'display-panel', panelId: 'display-panel-id' })) {
    const info = connected && displayInfo?.[field];
    $(id).textContent = info?.value || (connected && displayInfo ? '未识别' : '—');
    $(id).title = info?.source || (connected && displayInfo ? '设备未提供可识别的信息，或当前权限不足' : '');
    $(id).classList.toggle('unidentified', !info);
  }
  const override = connected && displayInfo?.overrideResolution;
  $('display-resolution-detail').hidden = !override;
  $('display-resolution-detail').textContent = override ? `覆盖分辨率 ${override.value}` : '';
  $('refresh-display').disabled = !connected || displayLoading;
  $('refresh-display').querySelector('span').textContent = displayLoading ? '读取中…' : '重新读取';
  $('display-status').textContent = displayError;
  $('display-status').hidden = !displayError;
  $('display-heading').title = displayInfo ? `读取于 ${new Date(displayInfo.readAt).toLocaleTimeString('zh-CN')}，悬停字段可查看来源` : '';
}

async function refreshDisplayInfo() {
  if (device.state !== 'connected') return;
  const serial = device.serial;
  const request = ++displayRequest;
  displayLoading = true;
  displayError = '';
  renderDisplayInfo();
  try {
    const result = await api.readDisplayInfo();
    if (request !== displayRequest || device.state !== 'connected' || device.serial !== serial || result.serial !== serial) return;
    displayInfo = result;
  } catch (error) {
    if (request === displayRequest) displayError = `读取失败：${error.message}`;
  } finally {
    if (request === displayRequest) { displayLoading = false; renderDisplayInfo(); }
  }
}

function updateDevice(next) {
  if (next.state === device.state && next.serial === device.serial && next.root === device.root && next.message === device.message) return;
  const newConnection = next.state === 'connected' && (device.state !== 'connected' || device.serial !== next.serial);
  if (next.state !== 'connected' || device.serial !== next.serial) {
    displayRequest++;
    displayInfo = null;
    displayLoading = false;
    displayError = '';
  }
  device = next;
  renderDevice();
  if (newConnection) refreshDisplayInfo();
}

function renderCards() {
  const query = $('search').value.trim().toLowerCase();
  const grid = $('command-grid');
  const focused = document.activeElement;
  const focusedId = focused.closest('.command-card')?.dataset.id;
  const editing = focused.classList.contains('card-menu');
  grid.replaceChildren();
  for (const [index, item] of commands.entries()) {
    if (query && !`${item.label} ${item.shell_command}`.toLowerCase().includes(query)) continue;
    const card = document.createElement('article');
    card.className = 'command-card';
    card.classList.toggle('selected', activeId === item.id);
    card.classList.toggle('running', activeId === item.id && running);
    card.draggable = reorder;
    card.dataset.id = item.id;
    const icon = Object.hasOwn(commandIcons, item.id) ? commandIcons[item.id] : (item.category === 'action' ? 'bolt' : 'terminal');
    card.innerHTML = `
      <span class="card-icon"><svg aria-hidden="true"><use></use></svg></span>
      <div class="command-title"><h3></h3></div>
      <button class="icon-button card-menu" title="编辑指令">···</button>`;
    card.querySelector('use').setAttribute('href', '#i-' + icon);
    card.querySelector('.card-icon').classList.add(item.category);
    card.querySelector('.card-menu').setAttribute('aria-label', '编辑指令 ' + item.label);
    card.querySelector('h3').textContent = item.label;
    card.querySelector('.card-menu').addEventListener('click', (event) => { event.stopPropagation(); openCommandDialog(item); });
    card.querySelector('.card-icon').title = categoryNames[item.category];
    if (item.requires_root) {
      const root = document.createElement('span');
      root.className = 'root-tag';
      root.textContent = 'Root';
      card.querySelector('.command-title').append(root);
    }
    if (index < 10) {
      const key = document.createElement('kbd');
      key.textContent = 'Ctrl ' + ((index + 1) % 10);
      card.querySelector('.card-menu').before(key);
    }
    const clickable = device.state === 'connected' && !reorder;
    card.classList.toggle('clickable', clickable);
    card.tabIndex = clickable ? 0 : -1;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `执行指令：${item.label}，${categoryNames[item.category]}${item.requires_root ? '，需要 Root 权限' : ''}`);
    card.title = `${item.label}\n${item.shell_command}`;
    card.setAttribute('aria-disabled', String(!clickable));
    card.addEventListener('click', () => { if (clickable) runCommand(item); });
    card.addEventListener('keydown', (event) => {
      if (event.target !== card || !clickable || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      runCommand(item);
    });
    card.addEventListener('dragstart', (event) => { if (!reorder) return; event.dataTransfer.setData('text/plain', item.id); card.classList.add('dragging'); });
    card.addEventListener('dragend', () => card.classList.remove('dragging'));
    card.addEventListener('dragover', (event) => { if (reorder) event.preventDefault(); });
    card.addEventListener('drop', async (event) => {
      if (!reorder) return;
      event.preventDefault();
      const source = event.dataTransfer.getData('text/plain');
      const from = commands.findIndex((command) => command.id === source);
      const to = commands.findIndex((command) => command.id === item.id);
      if (from < 0 || to < 0 || from === to) return;
      const ids = commands.map((command) => command.id);
      ids.splice(to, 0, ids.splice(from, 1)[0]);
      try { commands = await api.reorderCommands(ids); renderCards(); toast('指令顺序已保存'); }
      catch (error) { toast(error.message); }
    });
    grid.append(card);
    if (item.id === focusedId) (editing ? card.querySelector('.card-menu') : card).focus({ preventScroll: true });
  }
  $('visible-count').textContent = grid.childElementCount;
  $('empty-state').hidden = grid.childElementCount !== 0;
}

async function runCommand(item) {
  if (running) await api.stop();
  activeId = item.id;
  running = true;
  $('output-label').textContent = item.label;
  $('output-shell').textContent = `adb shell ${item.shell_command}`;
  $('saved-path').hidden = true;
  $('compare-note').hidden = true;
  setOutput('');
  setOutputState('执行中', 'running');
  renderCards();
  try { await api.runCommand(item.id); }
  catch (error) {
    running = false;
    setOutput(`错误：${error.message}`);
    setOutputState('出错', 'error');
    renderCards();
  }
}

async function captureLog(kind) {
  if (running) await api.stop();
  const filePath = $(`${kind}-path`).value.trim();
  const label = kind === 'kernel' ? '内核日志' : 'Logcat 日志';
  activeId = `__${kind}_log__`;
  running = true;
  $('output-label').textContent = label;
  $('output-shell').textContent = `adb shell ${kind === 'kernel' ? 'dmesg' : 'logcat -d'}`;
  $('saved-path').hidden = true;
  $('compare-note').hidden = true;
  setOutput('');
  setOutputState('抓取中', 'running');
  renderCards();
  try { await api.captureLog(kind, filePath); }
  catch (error) {
    running = false;
    setOutput(`错误：${error.message}`);
    setOutputState('出错', 'error');
    renderCards();
  }
}

function showComparison(before, after) {
  const oldLines = before.split('\n');
  const newLines = after.split('\n');
  const view = $('output-text');
  view.replaceChildren();
  const max = Math.max(oldLines.length, newLines.length);
  let changes = 0;
  for (let i = 0; i < max; i++) {
    if (oldLines[i] === newLines[i]) {
      view.append(document.createTextNode((newLines[i] || '') + '\n'));
    } else {
      changes++;
      if (oldLines[i] !== undefined) {
        const removed = document.createElement('span'); removed.className = 'removed'; removed.textContent = `− ${oldLines[i]}\n`; view.append(removed);
      }
      if (newLines[i] !== undefined) {
        const added = document.createElement('span'); added.className = 'added'; added.textContent = `+ ${newLines[i]}\n`; view.append(added);
      }
    }
  }
  $('compare-note').textContent = changes ? `与上次相比有 ${changes} 行变化` : '与上次结果相同';
  $('compare-note').hidden = false;
}

function onAdbEvent(event) {
  if (event.type === 'stopped') { running = false; setOutputState('已停止'); renderCards(); return; }
  if (event.type === 'start') {
    running = true;
    activeId = event.id;
    $('output-label').textContent = event.label;
    $('output-shell').textContent = event.commandLine || (event.id === '__install__' ? event.shell : `adb shell ${event.shell}`);
    $('saved-path').hidden = true;
    $('compare-note').hidden = true;
    setOutput('');
    setOutputState(event.id.endsWith('_log__') ? '抓取中' : '执行中', 'running');
    renderCards();
    return;
  }
  if (event.type === 'chunk') {
    setOutput(event.text, true);
    $('copy').disabled = $('save').disabled = !output;
    return;
  }
  if (event.type === 'error') {
    running = false;
    setOutput(`${output ? output + '\n' : ''}错误：${event.message}`);
    setOutputState('出错', 'error');
    renderCards();
    return;
  }
  if (event.type === 'complete') {
    running = false;
    output = event.output || '操作已完成，没有返回内容。';
    const compare = event.id !== '__push__' && !event.savedPath && workspace === 'commands' && $('compare-toggle').checked;
    if (compare && previous.has(event.id)) showComparison(previous.get(event.id), output);
    else setOutput(output);
    if (compare) previous.set(event.id, output);
    if (event.savedPath) {
      $('saved-path').textContent = `已保存至 ${event.savedPath}`;
      $('saved-path').hidden = false;
    }
    setOutputState('已完成', 'complete');
    renderCards();
  }
}

function openCommandDialog(item = null) {
  if ($('manager-dialog').open) $('manager-dialog').close();
  editingId = item?.id || null;
  const form = $('command-form');
  form.reset();
  for (const field of ['id', 'label', 'shell_command', 'category']) form.elements[field].value = item?.[field] || (field === 'category' ? 'read' : '');
  form.elements.requires_root.checked = Boolean(item?.requires_root);
  $('command-dialog-title').textContent = item ? '编辑指令' : '新建指令';
  $('delete-command').hidden = !item;
  $('form-error').hidden = true;
  $('command-dialog').showModal();
  form.elements.label.focus();
}

function openManager() {
  const list = $('manager-list');
  list.replaceChildren();
  for (const item of commands) {
    const row = document.createElement('button');
    row.className = 'manager-item';
    const info = document.createElement('span');
    const name = document.createElement('strong'); name.textContent = item.label;
    const shell = document.createElement('small'); shell.textContent = item.shell_command;
    info.append(name, shell);
    const edit = document.createElement('span'); edit.textContent = '编辑 ›';
    row.append(info, edit);
    row.addEventListener('click', () => openCommandDialog(item));
    list.append(row);
  }
  $('manager-dialog').showModal();
}

async function saveCommand(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const command = {
    id: form.elements.id.value.trim(), label: form.elements.label.value.trim(),
    shell_command: form.elements.shell_command.value.trim(), category: form.elements.category.value,
    requires_root: form.elements.requires_root.checked
  };
  try {
    commands = await api.saveCommand(command, editingId);
    $('command-dialog').close();
    renderCards();
    toast('指令已保存');
  } catch (error) { $('form-error').textContent = error.message; $('form-error').hidden = false; }
}

function convert(format) {
  const error = $('converter-error'); error.hidden = true;
  const prefix = [ $('short-prefix').value.trim(), $('long-prefix').value.trim() ];
  if (prefix.some((value) => !/^[\da-fA-F]{2}$/.test(value))) { error.textContent = '前缀必须是两位十六进制数'; error.hidden = false; return; }
  const lines = $('converter-input').value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) { error.textContent = '请先输入数据'; error.hidden = false; return; }
  const converted = [];
  for (let i = 0; i < lines.length; i++) {
    const bytes = lines[i].split(/\s+/);
    if (bytes.some((part) => !/^[\da-fA-F]{2}$/.test(part))) { error.textContent = `第 ${i + 1} 行有无效字节`; error.hidden = false; return; }
    if (bytes.length > 255) { error.textContent = `第 ${i + 1} 行超过 255 字节`; error.hidden = false; return; }
    const values = [bytes.length === 2 ? prefix[0] : prefix[1], '00', '00', bytes.length.toString(16).padStart(2, '0'), ...bytes].map((value) => value.toUpperCase());
    converted.push(format === 'cstyle' ? values.map((value) => `0x${value}`).join(', ') + ',' : values.join(' '));
  }
  $('converter-output').value = converted.join('\n');
}

function updateMipiClock(event) {
  event.preventDefault();
  const error = $('clock-error');
  error.hidden = true;
  try {
    const result = calculateMipiClock(Object.fromEntries(new FormData(event.currentTarget)));
    const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 4 });
    $('clock-mipi').textContent = format.format(result.mipiClockMHzInteger);
    $('clock-needed').textContent = format.format(result.neededDpiHz);
    $('clock-divider').textContent = format.format(result.divider);
    $('clock-fps').textContent = format.format(result.actualFpsInteger);
    $('clock-fps-detail').textContent = `未取整 ${format.format(result.actualFps)} FPS`;
  } catch (problem) {
    for (const id of ['clock-mipi', 'clock-needed', 'clock-divider', 'clock-fps']) $(id).textContent = '—';
    $('clock-fps-detail').textContent = '按原表取整';
    error.textContent = problem.message;
    error.hidden = false;
  }
}

async function refreshCommands() { commands = await api.listCommands(); renderCards(); }

document.querySelectorAll('#workspace-nav .nav-item').forEach((button) => button.addEventListener('click', () => {
  workspace = button.dataset.workspace;
  document.querySelectorAll('#workspace-nav .nav-item').forEach((item) => item.classList.toggle('active', item === button));
  document.querySelector('#workspace-nav [aria-current]')?.removeAttribute('aria-current');
  button.setAttribute('aria-current', 'page');
  $('breadcrumb-current').textContent = workspace === 'logs' ? '日志' : '指令';
  document.querySelector('.command-section').hidden = workspace !== 'commands';
  $('log-section').hidden = workspace !== 'logs';
  $('command-actions').hidden = workspace !== 'commands';
  $('compare-control').hidden = workspace !== 'commands';
  renderDevice();
}));
$('sidebar-toggle').addEventListener('click', () => {
  const collapsed = document.querySelector('.sidebar').classList.toggle('collapsed');
  $('sidebar-toggle').setAttribute('aria-expanded', String(!collapsed));
  $('sidebar-toggle').setAttribute('aria-label', collapsed ? '展开侧栏' : '折叠侧栏');
  $('sidebar-toggle').title = collapsed ? '展开侧栏' : '折叠侧栏';
});
$('search').addEventListener('input', renderCards);
$('add-command').addEventListener('click', () => openCommandDialog());
$('manage-command').addEventListener('click', openManager);
$('manager-add').addEventListener('click', () => openCommandDialog());
$('command-form').addEventListener('submit', saveCommand);
$('delete-command').addEventListener('click', async () => {
  if (!editingId || !confirm('确定删除这条指令吗？')) return;
  try { commands = await api.deleteCommand(editingId); $('command-dialog').close(); renderCards(); toast('指令已删除'); }
  catch (error) { $('form-error').textContent = error.message; $('form-error').hidden = false; }
});
document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => $(button.dataset.close).close()));
$('reorder').addEventListener('click', () => {
  reorder = !reorder;
  $('reorder').classList.toggle('active', reorder);
  $('reorder').setAttribute('aria-pressed', String(reorder));
  $('reorder').querySelector('span').textContent = reorder ? '完成排序' : '调整顺序';
  renderCards();
});
$('refresh-device').addEventListener('click', async () => { updateDevice(await api.checkDevice()); toast(device.state === 'connected' ? '设备已连接' : device.message); });
$('refresh-display').addEventListener('click', refreshDisplayInfo);
$('install-apk').addEventListener('click', async () => {
  try { await api.installApk(); }
  catch (error) { toast(error.message); }
});
function showLogDirectory(directory) {
  $('log-pull-error').hidden = true;
  $('log-directory').textContent = directory || '每次选择';
  $('reset-log-directory').hidden = !directory;
  $('choose-log-directory').textContent = directory ? '更改保存位置' : '固定保存位置';
  $('pull-log').textContent = directory ? '抓取日志' : '选择目录并抓取';
}
function logPullError(error) {
  $('log-pull-error').textContent = error.message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
  $('log-pull-error').hidden = false;
}
$('custom-log-source').value = localStorage.getItem('custom-log-source') || '';
$('log-source').addEventListener('change', () => { $('custom-log-fields').hidden = $('log-source').value !== 'custom'; });
api.getLogDirectory().then(showLogDirectory).catch(logPullError);
$('choose-log-directory').addEventListener('click', async () => {
  try { const directory = await api.chooseLogDirectory(); if (directory !== null) showLogDirectory(directory); }
  catch (error) { logPullError(error); }
});
$('reset-log-directory').addEventListener('click', async () => {
  try { showLogDirectory(await api.resetLogDirectory()); } catch (error) { logPullError(error); }
});
$('pull-log').addEventListener('click', async () => {
  $('log-pull-error').hidden = true;
  const custom = $('log-source').value === 'custom';
  const source = custom ? $('custom-log-source').value : $('log-source').value;
  try {
    const started = await api.pullLog(source, $('log-name').value);
    if (started && custom) localStorage.setItem('custom-log-source', source);
  } catch (error) { logPullError(error); }
});
$('push-file').addEventListener('click', async () => { try { await api.pushFile(); } catch (error) { toast(error.message); } });
document.querySelectorAll('.choose-log-path').forEach((button) => button.addEventListener('click', async () => {
  try {
    const selected = await api.chooseLogPath(button.dataset.kind);
    if (selected) $(`${button.dataset.kind}-path`).value = selected;
  } catch (error) { toast(error.message); }
}));
document.querySelectorAll('.capture-log').forEach((button) => button.addEventListener('click', () => captureLog(button.dataset.kind)));
for (const kind of ['kernel', 'logcat']) $(`${kind}-path`).addEventListener('change', async (event) => {
  try { event.target.value = await api.setLogPath(kind, event.target.value); }
  catch (error) { toast(error.message); }
});
$('open-converter').addEventListener('click', () => $('converter-dialog').showModal());
$('convert-plain').addEventListener('click', () => convert('plain'));
$('convert-cstyle').addEventListener('click', () => convert('cstyle'));
$('copy-converted').addEventListener('click', async () => { await navigator.clipboard.writeText($('converter-output').value); toast('已复制转换结果'); });
$('open-mipi-clock').addEventListener('click', () => { $('mipi-clock-dialog').showModal(); $('mipi-clock-form').requestSubmit(); });
$('mipi-clock-form').addEventListener('submit', updateMipiClock);
$('mipi-clock-form').addEventListener('input', () => {
  for (const id of ['clock-mipi', 'clock-needed', 'clock-divider', 'clock-fps']) $(id).textContent = '—';
  $('clock-fps-detail').textContent = '等待重新计算';
  $('clock-error').hidden = true;
});
$('stop').addEventListener('click', async () => { await api.stop(); running = false; setOutputState('已停止'); renderCards(); });
$('clear').addEventListener('click', async () => {
  await api.stop();
  running = false;
  activeId = null;
  setOutput('');
  $('saved-path').hidden = $('compare-note').hidden = true;
  setOutputState('就绪');
  renderCards();
});
$('copy').addEventListener('click', async () => { await navigator.clipboard.writeText(output); toast('已复制输出'); });
$('save').addEventListener('click', async () => { if (await api.saveOutput(output)) toast('输出已保存'); });
$('compare-toggle').addEventListener('change', () => { previous.clear(); $('compare-note').hidden = true; });
document.addEventListener('keydown', (event) => {
  if (document.querySelector('dialog[open]')) return;
  const modifier = event.ctrlKey || event.metaKey;
  const editing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
  if (modifier && event.key.toLowerCase() === 'f' && workspace === 'commands') {
    event.preventDefault();
    $('search').select();
    $('search').focus();
  }
  if (modifier && event.key.toLowerCase() === 'r') { event.preventDefault(); $('refresh-device').click(); }
  if (modifier && event.key.toLowerCase() === 's' && !editing) { event.preventDefault(); $('save').click(); }
  if (modifier && event.key.toLowerCase() === 'c' && !editing && !window.getSelection().toString()) { event.preventDefault(); $('copy').click(); }
  if (event.key === 'Escape' && running && !editing) { $('stop').click(); }
  if (modifier && /^[0-9]$/.test(event.key) && !editing) {
    const index = event.key === '0' ? 9 : Number(event.key) - 1;
    if (commands[index] && device.state === 'connected' && !reorder) { event.preventDefault(); runCommand(commands[index]); }
  }
});
renderDevice();
setOutputState('就绪');
api.onAdbEvent(onAdbEvent);
api.onDeviceChanged(updateDevice);
refreshCommands().catch((error) => toast(error.message));
api.getLogPaths().then((paths) => { for (const kind of ['kernel', 'logcat']) $(`${kind}-path`).value = paths[kind]; }).catch((error) => toast(error.message));
api.checkDevice().then(updateDevice);
