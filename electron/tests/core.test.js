const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { CommandStore, normalizeCommand } = require('../config');
const { normalizeLogSource, validateLogName, LOG_SOURCES, AdbRunner, rootDevice, parseDevices, shellArgs } = require('../adb');
const { calculateMipiClock } = require('../renderer/mipi-clock');

test('imports valid commands from the existing YAML and persists edits', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adb-dashboard-'));
  try {
    const store = new CommandStore(dir, path.join(__dirname, '..', 'config', 'commands.yaml'));
    const original = store.read();
    assert.ok(original.length >= 10);
    assert.ok(original.every((command) => command.id && command.shell_command));
    const added = { id: 'test_command', label: '测试', shell_command: 'echo test', category: 'read' };
    store.save(added);
    assert.equal(store.read().at(-1).label, '测试');
    store.reorder(['test_command', ...original.map((command) => command.id)]);
    assert.equal(store.read()[0].id, 'test_command');
    store.delete('test_command');
    assert.equal(store.read().length, original.length);
    assert.throws(() => store.save({ ...added, id: 'bad id' }), /ID/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('migrates old streaming commands to one-shot commands', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adb-dashboard-old-'));
  try {
    fs.writeFileSync(path.join(dir, 'commands.yaml'), `commands:
  - { id: dmesg, label: Kernel, shell_command: 'dmesg -w', category: streaming }
  - { id: events, label: Events, shell_command: 'getevent -l', category: streaming, auto_refresh_capable: true }
  - { id: logcat, label: Logcat, shell_command: logcat, category: streaming }
  - { id: mtk_engineer_mode, label: MTK, shell_command: 'am start example', category: streaming }
`);
    const commands = new CommandStore(dir, path.join(__dirname, '..', 'config', 'commands.yaml')).read();
    assert.equal(commands.length, 3);
    assert.equal(commands.find((item) => item.id === 'events').shell_command, 'getevent -lp');
    assert.equal(commands.find((item) => item.id === 'logcat').shell_command, 'logcat -d');
    assert.equal(commands.find((item) => item.id === 'mtk_engineer_mode').category, 'action');
    assert.ok(commands.every((item) => !('auto_refresh_capable' in item) && item.category !== 'streaming'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('parses ADB states and keeps shell commands out of the host shell', () => {
  assert.deepEqual(parseDevices('List of devices attached\nABC\tdevice\nDEF\tunauthorized\n'), [
    { serial: 'ABC', state: 'device' }, { serial: 'DEF', state: 'unauthorized' }
  ]);
  const command = normalizeCommand({ id: 'one', label: 'One', shell_command: 'echo a && echo b', category: 'read' });
  assert.deepEqual(shellArgs('ABC', command), ['-s', 'ABC', 'shell', 'echo a && echo b']);
  assert.match(shellArgs('ABC', { ...command, requires_root: true })[3], /^su 0 sh -c /);
});

test('targets the selected device with adb root', async () => {
  let received;
  await rootDevice('ABC', async (args, timeout) => { received = { args, timeout }; });
  assert.deepEqual(received, { args: ['-s', 'ABC', 'root'], timeout: 10000 });
});

const installStandard = ['-r', '-g'];
const installArm64 = ['--abi', 'arm64-v8a', '-r'];
const bypassSdk = '--bypass-low-target-sdk-block';
const deprecatedSdk = 'Failure [INSTALL_FAILED_DEPRECATED_SDK_VERSION: found 20]';
const noMatchingAbi = 'Failure [INSTALL_FAILED_NO_MATCHING_ABIS]';
const installCases = [
  { name: 'finishes a successful standard install in one attempt', attempts: [[installStandard]], result: /^Success$/ },
  { name: 'automatically falls back to arm64-v8a after standard install fails',
    attempts: [[installStandard, noMatchingAbi], [installArm64]], result: /arm64-v8a.*Success/s },
  { name: 'keeps the low-target SDK retry for ordinary installs',
    attempts: [[installStandard, deprecatedSdk], [[bypassSdk, ...installStandard]]], result: /低目标 SDK.*Success/s },
  { name: 'tries arm64-v8a if the standard low-target SDK retry fails',
    attempts: [[installStandard, deprecatedSdk], [[bypassSdk, ...installStandard], noMatchingAbi], [[bypassSdk, ...installArm64]]],
    result: /arm64-v8a.*低目标 SDK.*Success/s },
  { name: 'retries arm64-v8a with the low-target SDK flag when needed',
    attempts: [[installStandard, noMatchingAbi], [installArm64, deprecatedSdk], [[bypassSdk, ...installArm64]]],
    result: /arm64-v8a.*低目标 SDK.*Success/s },
  { name: 'reports the error when the arm64-v8a fallback fails',
    attempts: [[installStandard, noMatchingAbi], [installArm64, 'Failure [INSTALL_FAILED_INVALID_APK]']],
    error: 'Failure [INSTALL_FAILED_INVALID_APK]' }
];

for (const { name, attempts, result, error } of installCases) {
  test(name, async () => {
    const apkPath = 'C:\\apps\\old target.apk';
    const calls = [];
    const terminal = new Promise((resolve) => {
      const runner = new AdbRunner((event) => {
        if (event.type === 'complete' || event.type === 'error') resolve(event);
      }, (file, args) => {
        assert.equal(file, 'adb');
        const [, failure] = attempts[calls.length];
        calls.push(args);
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.stderr = new EventEmitter();
        setImmediate(() => {
          if (failure) child.stderr.emit('data', failure);
          else child.stdout.emit('data', 'Success');
          child.emit('close', failure ? 1 : 0);
        });
        return child;
      });
      runner.install(apkPath, 'DEVICE');
    });
    const event = await terminal;
    assert.deepEqual(calls, attempts.map(([args]) => ['-s', 'DEVICE', 'install', ...args, apkPath]));
    if (error) {
      assert.deepEqual(event, { type: 'error', message: error });
    } else {
      assert.equal(event.type, 'complete');
      assert.match(event.output, result);
    }
  });
}

test('pushes a file with spaces and Chinese characters to /sdcard/ using its original name', () => {
  const filePath = path.resolve('media', '旅行 & 片段.mp4');
  const destination = '/sdcard/旅行 & 片段.mp4';
  const events = [];
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  const runner = new AdbRunner((event) => events.push(event), (file, args, options) => {
    assert.equal(file, 'adb');
    assert.deepEqual(args, ['-s', 'DEVICE', 'push', filePath, destination]);
    assert.equal(options.shell, false);
    return child;
  });

  runner.push(filePath, 'DEVICE');
  child.stdout.emit('data', '1 file pushed\n');
  child.emit('close', 0);
  assert.match(events.find((event) => event.type === 'start').commandLine, /adb push .*"\/sdcard\/旅行 & 片段.mp4"/);
  assert.equal(events.at(-1).type, 'complete');
  assert.equal(events.at(-1).output, '1 file pushed');

  runner.push(filePath, 'DEVICE');
  child.stderr.emit('data', 'Permission denied\n');
  child.emit('close', 1);
  assert.deepEqual(events.at(-1), { type: 'error', message: 'Permission denied' });
});

test('matches the MIPI CLK workbook sample and divider rounding', () => {
  const sample = {
    width: 1080, height: 2400, fps: 60, lanes: 4, sourceMHz: 192,
    hfp: 72, hbp: 72, hsync: 72, vfp: 8, vbp: 48, vsync: 4
  };
  assert.deepEqual(calculateMipiClock(sample), {
    horizontalTotal: 1296, verticalTotal: 2460, neededDpiHz: 191289600,
    divider: 1, actualFps: 192000000 / 1296 / 2460,
    actualFpsInteger: 60, mipiClockHz: 1280000000, mipiClockMHzInteger: 1280
  });
  const simple = { width: 1000, height: 1000, fps: 1, lanes: 1, sourceMHz: 1.4,
    hfp: 0, hbp: 0, hsync: 0, vfp: 0, vbp: 0, vsync: 0 };
  assert.equal(calculateMipiClock(simple).divider, 1);
  assert.equal(calculateMipiClock({ ...simple, sourceMHz: 1.5 }).divider, 2);
  assert.throws(() => calculateMipiClock({ ...simple, sourceMHz: 0.4 }), /时钟源过低/);
});

test('pulls log directories with argument arrays and reports results', () => {
  assert.deepEqual(LOG_SOURCES, ['/data/debuglogger', '/storage/emulated/0/debuglogger', '/data/ylog', '/storage/emulated/0/ylog']);
  const directory = path.join(os.tmpdir(), '日志 & files');
  for (const source of LOG_SOURCES) {
    const events = [];
    let child;
    const runner = new AdbRunner((event) => events.push(event), (file, args, options) => {
      child = new EventEmitter();
      child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
      child.kill = () => { child.killed = true; };
      assert.equal(file, 'adb');
      assert.deepEqual(args, ['-s', 'DEVICE', 'pull', source, directory]);
      assert.equal(options.shell, false);
      return child;
    });
    runner.pullLog(source, directory, 'DEVICE');
    assert.equal(events.at(-1).id, '__pull_log__');
    assert.match(events.at(-1).commandLine, /adb pull/);
    child.stdout.emit('data', 'pulled'); child.emit('close', 0);
    assert.equal(events.at(-1).savedPath, path.join(directory, path.posix.basename(source)));
    runner.pullLog(source, directory, 'DEVICE');
    child.stderr.emit('data', 'Permission denied'); child.emit('close', 1);
    assert.deepEqual(events.at(-1), { type: 'error', message: 'Permission denied' });
    runner.pullLog(source, directory, 'DEVICE');
    runner.stop(); child.emit('close', 1);
    assert.equal(events.at(-1).type, 'stopped');
  }
});

test('validates custom log folder names and rejects existing destinations', () => {
  for (const name of ['.', '..', 'a/b', 'a\\b', 'bad:', 'name.', 'name ', 'CON', 'lpt1.txt', 42, null]) assert.throws(() => validateLogName(name), /无效/);
  assert.equal(validateLogName(''), '');
  assert.equal(validateLogName('中文 日志'), '中文 日志');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pull-test-'));
  try {
    const events = [];
    let child;
    const runner = new AdbRunner(event => events.push(event), (file, args, options) => {
      assert.deepEqual(args, ['-s', 'DEVICE', 'pull', '/data/ylog/.', '.']);
      assert.equal(options.cwd, path.join(directory, '中文 日志'));
      assert.equal(options.shell, false);
      child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
      return child;
    });
    runner.pullLog('/data/ylog', directory, 'DEVICE', '中文 日志');
    child.emit('close', 0);
    assert.equal(events.at(-1).savedPath, path.join(directory, '中文 日志'));
    assert.throws(() => runner.pullLog('/data/ylog', directory, 'DEVICE', '中文 日志'), /已存在/);
    fs.rmdirSync(path.join(directory, '中文 日志'));
    runner.pullLog('/data/ylog', directory, 'DEVICE', '中文 日志');
    child.emit('close', 1);
    assert.equal(fs.existsSync(path.join(directory, '中文 日志')), false);
    runner.pullLog('/data/ylog', directory, 'DEVICE', '中文 日志');
    fs.writeFileSync(path.join(directory, '中文 日志', 'partial'), 'data');
    child.emit('close', 1);
    assert.equal(fs.existsSync(path.join(directory, '中文 日志', 'partial')), true);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('normalizes device paths and defaults custom destinations to their basename', () => {
  for (const source of [null, 12, '', '/', 'relative', '/a/../b', '/a/./b', '/a\\b', '/a\n']) {
    assert.throws(() => normalizeLogSource(source), /无效/);
  }
  assert.equal(normalizeLogSource('//data///中文 日志/'), '/data/中文 日志');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'custom-log-'));
  try {
    let child;
    const runner = new AdbRunner(() => {}, (file, args, options) => {
      assert.deepEqual(args, ['-s', 'DEVICE', 'pull', '/data/中文 日志/.', '.']);
      assert.equal(options.cwd, path.join(directory, '中文 日志'));
      child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
      return child;
    });
    runner.pullLog('//data//中文 日志/', directory, 'DEVICE');
    child.emit('close', 0);
    assert.throws(() => runner.pullLog('/data/中文 日志', directory, 'DEVICE'), /已存在/);
    assert.throws(() => runner.pullLog('/data/CON', directory, 'DEVICE'), /无效/);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
