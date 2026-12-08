const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { CommandStore, normalizeCommand } = require('../config');
const { AdbRunner, rootDevice, parseDevices, shellArgs } = require('../adb');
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

for (const [mode, useArm64, installArgs] of [
  ['standard', false, ['-r', '-g']],
  ['arm64-v8a', true, ['--abi', 'arm64-v8a', '-r']]
]) {
  test(`retries a deprecated SDK install once and keeps ${mode} arguments`, async () => {
    const apkPath = 'C:\\apps\\old target.apk';
    const calls = [];
    const events = [];
    const responses = [
      { code: 1, stderr: 'Failure [INSTALL_FAILED_DEPRECATED_SDK_VERSION: found 20]' },
      { code: 0, stdout: 'Success' }
    ];
    const terminal = new Promise((resolve) => {
      const runner = new AdbRunner((event) => {
        events.push(event);
        if (event.type === 'complete' || event.type === 'error') resolve(event);
      }, (file, args) => {
        calls.push({ file, args });
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.stderr = new EventEmitter();
        child.kill = () => {};
        const response = responses.shift();
        setImmediate(() => {
          if (response.stdout) child.stdout.emit('data', Buffer.from(response.stdout));
          if (response.stderr) child.stderr.emit('data', Buffer.from(response.stderr));
          child.emit('close', response.code);
        });
        return child;
      });
      runner.install(apkPath, 'DEVICE', useArm64);
    });
    const result = await terminal;
    assert.equal(result.type, 'complete');
    assert.match(result.output, /兼容参数重试.*Success/s);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0].args, ['-s', 'DEVICE', 'install', ...installArgs, apkPath]);
    assert.deepEqual(calls[1].args, ['-s', 'DEVICE', 'install', '--bypass-low-target-sdk-block', ...installArgs, apkPath]);
    assert.ok(events.some((event) => event.type === 'chunk' && event.text.includes('兼容参数重试')));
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
