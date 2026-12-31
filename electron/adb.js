const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const LOG_SOURCES = ['/data/debuglogger', '/storage/emulated/0/debuglogger', '/data/ylog', '/storage/emulated/0/ylog'];

function normalizeLogSource(source) {
  if (typeof source !== 'string' || !source.startsWith('/') || /[\\\x00-\x1f\x7f]/.test(source)) throw new Error('手机目录无效，请输入以 / 开头的完整目录');
  const parts = source.split('/').filter(Boolean);
  if (!parts.length || parts.some(part => part === '.' || part === '..')) throw new Error('手机目录无效，请输入以 / 开头的完整目录');
  return '/' + parts.join('/');
}

function validateLogName(name = '') {
  if (typeof name !== 'string') throw new Error('日志文件夹名称无效');
  const invalid = /^[. ]+$|[<>:"/\\|?*\x00-\x1f]|[. ]$/;
  const reserved = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(\..*)?$/i;
  if (name && (invalid.test(name) || reserved.test(name))) throw new Error('日志文件夹名称无效');
  return name;
}

function collect(args, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const child = spawn('adb', args, { windowsHide: true, shell: false });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), timeout);
    child.stdout.on('data', (data) => { stdout += data.toString(); });
    child.stderr.on('data', (data) => { stderr += data.toString(); });
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut: child.killed });
    });
  });
}

function parseDevices(output) {
  return output.split(/\r?\n/).slice(1).map((line) => {
    const match = line.trim().match(/^(\S+)\s+(device|unauthorized|offline)\b/);
    return match && { serial: match[1], state: match[2] };
  }).filter(Boolean);
}

async function checkDevice() {
  let result;
  try { result = await collect(['devices'], 10000); }
  catch (error) {
    return { state: 'missing', message: error.code === 'ENOENT' ? '未找到 ADB，请安装 Android Platform Tools 并加入 PATH' : error.message };
  }
  if (result.code !== 0 || result.timedOut) return { state: 'error', message: result.stderr.trim() || 'ADB 响应超时' };
  const devices = parseDevices(result.stdout);
  const ready = devices.filter((item) => item.state === 'device');
  if (ready.length > 1) return { state: 'multiple', message: `检测到 ${ready.length} 台设备，请暂时只连接一台` };
  if (!ready.length) {
    if (devices.some((item) => item.state === 'unauthorized')) return { state: 'unauthorized', message: '请在设备上允许 USB 调试授权' };
    return { state: 'disconnected', message: '连接设备并开启 USB 调试' };
  }
  const serial = ready[0].serial;
  let root = false;
  try {
    const identity = await collect(['-s', serial, 'shell', 'id'], 5000);
    root = identity.stdout.includes('uid=0');
    if (!root) {
      const su = await collect(['-s', serial, 'shell', 'su 0 id'], 5000);
      root = su.stdout.includes('uid=0');
    }
  } catch { /* root status is optional */ }
  return { state: 'connected', serial, root, message: serial };
}

function rootDevice(serial, execute = collect) { return execute(['-s', serial, 'root'], 10000); }

function shellArgs(serial, command) {
  if (!command.requires_root) return ['-s', serial, 'shell', command.shell_command];
  const quoted = command.shell_command.replace(/'/g, `'\\''`);
  return ['-s', serial, 'shell', `su 0 sh -c '${quoted}'`];
}

class AdbRunner {
  constructor(send, spawnAdb = spawn) {
    this.send = send;
    this.spawnAdb = spawnAdb;
    this.child = null;
    this.sequence = 0;
  }

  stop() {
    this.sequence += 1;
    if (this.child) {
      this.child.kill();
      this.child = null;
    }
    this.send({ type: 'stopped' });
  }

  async run(command, serial, savePath = null) {
    this.runArgs(command, shellArgs(serial, command), savePath, savePath ? 120000 : 30000);
  }

  push(filePath, serial) {
    const destination = `/sdcard/${path.basename(filePath)}`;
    const command = {
      id: '__push__',
      label: '推送文件',
      commandLine: `adb push "${filePath}" "${destination}"`
    };
    this.runArgs(command, ['-s', serial, 'push', filePath, destination]);
  }

  pullLog(source, directory, serial, name = '') {
    source = normalizeLogSource(source);
    if (name === '' && !LOG_SOURCES.includes(source)) name = path.posix.basename(source);
    validateLogName(name);
    const destination = name ? path.join(directory, name) : directory;
    if (name) {
      try { fs.mkdirSync(destination); }
      catch (error) {
        if (error.code === 'EEXIST') throw new Error('日志文件夹已存在，请换名字');
        throw error;
      }
    }
    const command = {
      id: '__pull_log__',
      label: '抓取日志',
      commandLine: name ? `adb pull "${source}/." "." (目录: ${destination})` : `adb pull "${source}" "${destination}"`,
      savedPath: name ? destination : path.join(directory, path.posix.basename(source)),
      createdDirectory: name ? destination : null
    };
    try { this.runArgs(command, ['-s', serial, 'pull', name ? `${source}/.` : source, name ? '.' : destination]); }
    catch (error) {
      if (name) { try { fs.rmdirSync(destination); } catch {} }
      throw error;
    }
  }

  runArgs(command, args, savePath = null, timeout = null) {
    const cwd = command.createdDirectory;
    this.stop();
    const sequence = this.sequence;
    const child = this.spawnAdb('adb', args, { windowsHide: true, shell: false, ...(cwd ? { cwd } : {}) });
    this.child = child;
    this.send({ type: 'start', id: command.id, label: command.label, shell: command.shell_command, commandLine: command.commandLine });
    let stdout = '';
    let stderr = '';
    let failed = false;
    const timer = timeout === null ? null : setTimeout(() => child.kill(), timeout);
    child.stdout.on('data', (data) => {
      if (sequence !== this.sequence) return;
      stdout += data.toString();
    });
    child.stderr.on('data', (data) => {
      if (sequence !== this.sequence) return;
      stderr += data.toString();
    });
    child.on('error', (error) => {
      failed = true;
      if (sequence === this.sequence) this.send({ type: 'error', message: error.code === 'ENOENT' ? '未找到 ADB，请检查 PATH' : error.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (cwd && (failed || code !== 0 || sequence !== this.sequence)) {
        try { fs.rmdirSync(cwd); } catch { /* Preserve any files already pulled. */ }
      }
      if (sequence !== this.sequence) return;
      this.child = null;
      if (failed) return;
      if (code !== 0) { this.send({ type: 'error', message: child.killed ? '命令执行超时或已停止' : (stderr.trim() || stdout.trim() || `命令退出码 ${code}`) }); return; }
      try {
        if (savePath) fs.writeFileSync(savePath, stdout, 'utf8');
        this.send({ type: 'complete', output: stdout.trim(), label: command.label, id: command.id, shell: command.shell_command, savedPath: command.savedPath || savePath });
      } catch (error) { this.send({ type: 'error', message: `日志保存失败：${error.message}` }); }
    });
  }

  async install(apkPath, serial) {
    this.stop();
    const sequence = this.sequence;
    this.send({ type: 'start', id: '__install__', label: '安装 APK', shell: apkPath });
    const attempt = (useArm64 = false, bypass = false) => {
      const installArgs = useArm64 ? ['--abi', 'arm64-v8a', '-r'] : ['-r', '-g'];
      const args = ['-s', serial, 'install', ...(bypass ? ['--bypass-low-target-sdk-block'] : []), ...installArgs, apkPath];
      const child = this.spawnAdb('adb', args, { windowsHide: true, shell: false });
      this.child = child;
      let failed = false;
      let output = '';
      for (const stream of [child.stdout, child.stderr]) {
        stream.on('data', (data) => {
          if (sequence !== this.sequence) return;
          const text = data.toString();
          output += text;
          this.send({ type: 'chunk', text });
        });
      }
      child.on('error', (error) => {
        failed = true;
        if (sequence === this.sequence) this.send({ type: 'error', message: error.message });
      });
      child.on('close', (code) => {
        if (sequence !== this.sequence) return;
        this.child = null;
        if (failed) return;
        if (code === 0) {
          const result = [
            useArm64 ? '已使用 arm64-v8a 兼容安装。' : '',
            bypass ? '已使用低目标 SDK 兼容参数。' : '',
            output.trim()
          ].filter(Boolean).join('\n');
          this.send({ type: 'complete', output: result, id: '__install__' });
        } else if (!bypass && output.includes('INSTALL_FAILED_DEPRECATED_SDK_VERSION')) {
          this.send({ type: 'chunk', text: '\n检测到目标 SDK 版本过低，正在使用兼容参数重试...\n' });
          if (sequence === this.sequence) attempt(useArm64, true);
        } else if (!useArm64) {
          this.send({ type: 'chunk', text: '\n普通安装失败，正在使用 arm64-v8a 兼容方式重试...\n' });
          if (sequence === this.sequence) attempt(true, bypass);
        } else {
          this.send({ type: 'error', message: output.trim() || `安装失败，退出码 ${code}` });
        }
      });
    };
    attempt();
  }
}

module.exports = { normalizeLogSource, validateLogName, LOG_SOURCES, AdbRunner, checkDevice, rootDevice, parseDevices, shellArgs, collect };
