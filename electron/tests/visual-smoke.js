const { app } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'adb-dashboard-ui-'));
app.setPath('userData', temp);
app.on('browser-window-created', (_event, win) => {
  win.webContents.once('did-finish-load', async () => {
    try {
      await new Promise((resolve) => setTimeout(resolve, 1600));
      win.setContentSize(1280, 800);
      const info = await win.webContents.executeJavaScript(`({title: document.title, cards: document.querySelectorAll('.command-card').length, status: document.getElementById('device-title').textContent, errors: document.getElementById('toast').textContent})`);
      if (info.cards < 10) throw new Error(`Only ${info.cards} commands rendered`);
      const cardAction = await win.webContents.executeJavaScript(`(() => {
        const previousDevice = device;
        const originalRun = runCommand;
        let runs = 0;
        try {
          runCommand = () => { runs++; };
          device = { state: 'disconnected' };
          renderDevice();
          document.querySelector('.command-card').click();
          const disconnectedRuns = runs;
          device = { state: 'connected', serial: 'SMOKE', root: false };
          renderDevice();
          const card = document.querySelector('.command-card');
          card.click();
          card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
          card.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
          card.querySelector('.card-menu').click();
          const menuOpened = document.getElementById('command-dialog').open;
          document.getElementById('command-dialog').close();
          return { disconnectedRuns, runs, menuOpened, runButtons: document.querySelectorAll('.run-button').length };
        } finally {
          runCommand = originalRun;
          device = previousDevice;
          renderDevice();
        }
      })()`);
      if (cardAction.disconnectedRuns !== 0 || cardAction.runs !== 3 || !cardAction.menuOpened || cardAction.runButtons !== 0) throw new Error(`Card click failed: ${JSON.stringify(cardAction)}`);
      const display = await win.webContents.executeJavaScript(`(async () => {
        const originalRefresh = refreshDisplayInfo;
        const before = { device, displayInfo };
        let reads = 0;
        try {
          refreshDisplayInfo = () => { reads++; };
          updateDevice({ state: 'disconnected' });
          updateDevice({ state: 'connected', serial: 'SCREEN_TEST', root: true });
          updateDevice({ state: 'connected', serial: 'SCREEN_TEST', root: true });
          displayInfo = { serial: 'SCREEN_TEST', readAt: Date.now(), resolution: { value: '1600 × 2400', source: 'wm size' },
            panel: { value: 'lcd_jt122wqh009_mipi_wqxga2400', source: '/proc/cmdline · lcd_name' }, panelId: { value: 'ID122015', source: '/proc/cmdline · lcd_id' }, ddi: null };
          renderDisplayInfo();
          const result = { reads, values: ['display-resolution', 'display-panel', 'display-panel-id', 'display-ddi'].map(id => document.getElementById(id).textContent), source: document.getElementById('display-panel').title };
          updateDevice({ state: 'disconnected' });
          result.cleared = document.getElementById('display-panel').textContent === '—' && document.getElementById('refresh-display').disabled;
          return result;
        } finally {
          refreshDisplayInfo = originalRefresh;
          device = before.device;
          displayInfo = before.displayInfo;
          renderDevice();
          if (device.state === 'connected') await refreshDisplayInfo();
        }
      })()`);
      if (display.reads !== 1 || !display.cleared || display.source !== '/proc/cmdline · lcd_name' || JSON.stringify(display.values) !== JSON.stringify(['1600 × 2400', 'lcd_jt122wqh009_mipi_wqxga2400', 'ID122015', '未识别'])) throw new Error(`Display overview failed: ${JSON.stringify(display)}`);
      const identity = await win.webContents.executeJavaScript(`(() => {
        const before = document.getElementById('overview-device').textContent;
        document.getElementById('overview-device').textContent = 'Android';
        document.getElementById('command-grid').scrollTop = 0;
        return before;
      })()`);
      await win.webContents.executeJavaScript(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      const shot = await win.capturePage();
      fs.writeFileSync(path.join(__dirname, '..', 'preview.png'), shot.toPNG());
      await win.webContents.executeJavaScript(`(() => {
        document.getElementById('overview-device').textContent = ${JSON.stringify(identity)};
      })()`);
      const sidebar = await win.webContents.executeJavaScript(`(() => {
        document.getElementById('sidebar-toggle').click();
        const collapsed = document.querySelector('.sidebar').classList.contains('collapsed');
        document.querySelector('[data-workspace="logs"]').click();
        const workspaceChanged = document.getElementById('breadcrumb-current').textContent === '日志';
        document.querySelector('[data-workspace="commands"]').click();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true }));
        const searchFocused = document.activeElement === document.getElementById('search');
        document.getElementById('sidebar-toggle').click();
        const expanded = !document.querySelector('.sidebar').classList.contains('collapsed');
        const search = document.getElementById('search');
        search.value = 'MTK';
        search.dispatchEvent(new Event('input'));
        const filtered = document.querySelectorAll('.command-card').length;
        search.value = '';
        search.dispatchEvent(new Event('input'));
        return { collapsed, workspaceChanged, expanded, filtered, searchFocused };
      })()`);
      if (!sidebar.collapsed || !sidebar.workspaceChanged || !sidebar.searchFocused || !sidebar.expanded || sidebar.filtered < 1 || sidebar.filtered >= info.cards) throw new Error(`Sidebar interaction failed: ${JSON.stringify(sidebar)}`);
      win.setContentSize(1000, 700);
      const compact = await win.webContents.executeJavaScript(`(() => {
        const section = document.querySelector('.command-section');
        const command = section.getBoundingClientRect();
        const result = document.querySelector('.output-section').getBoundingClientRect();
        const list = document.getElementById('command-grid');
        const rows = document.querySelectorAll('.command-card');
        const singleColumn = rows[1].getBoundingClientRect().top >= rows[0].getBoundingClientRect().bottom;
        return { singleColumn, outputWider: result.width > command.width,
          commandHeight: command.height, resultTop: result.top, resultBottom: result.bottom, height: innerHeight,
          overflow: list.scrollWidth > list.clientWidth || section.scrollWidth > section.clientWidth || document.body.scrollWidth > innerWidth };
      })()`);
      if (!compact.singleColumn || !compact.outputWider || compact.overflow || compact.commandHeight < 200 || compact.resultTop >= compact.height || compact.resultBottom > compact.height) throw new Error(`Compact layout failed: ${JSON.stringify(compact)}`);
      win.setContentSize(1280, 800);
      const interactions = await win.webContents.executeJavaScript(`(async () => {
        document.getElementById('add-command').click();
        const form = document.getElementById('command-form');
        form.elements.label.value = 'Smoke test';
        form.elements.id.value = 'smoke_test';
        form.elements.shell_command.value = 'echo ok';
        form.requestSubmit();
        await new Promise(resolve => setTimeout(resolve, 300));
        const added = document.querySelectorAll('.command-card').length;
        document.getElementById('manage-command').click();
        const managed = document.querySelectorAll('.manager-item').length;
        document.getElementById('manager-dialog').close();
        document.getElementById('open-converter').click();
        document.getElementById('converter-input').value = '01 02';
        document.getElementById('convert-plain').click();
        const converted = document.getElementById('converter-output').value;
        document.getElementById('converter-dialog').close();
        return { added, managed, converted };
      })()`);
      if (interactions.added !== info.cards + 1 || interactions.managed !== info.cards + 1 || interactions.converted !== '15 00 00 02 01 02') throw new Error(`UI interaction failed: ${JSON.stringify(interactions)}`);
      const clock = await win.webContents.executeJavaScript(`(() => {
        document.getElementById('open-mipi-clock').click();
        return { open: document.getElementById('mipi-clock-dialog').open, unit: document.getElementById('clock-needed').nextElementSibling.textContent,
          values: ['clock-needed', 'clock-divider', 'clock-fps', 'clock-mipi'].map(id => document.getElementById(id).textContent) };
      })()`);
      if (!clock.open || clock.unit !== 'Hz' || JSON.stringify(clock.values) !== JSON.stringify(['191,289,600', '1', '60', '1,280'])) throw new Error(`MIPI clock UI failed: ${JSON.stringify(clock)}`);
      const changedClock = await win.webContents.executeJavaScript(`(() => {
        const form = document.getElementById('mipi-clock-form');
        form.elements.sourceMHz.value = '300';
        form.requestSubmit();
        return ['clock-divider', 'clock-fps', 'clock-mipi'].map(id => document.getElementById(id).textContent);
      })()`);
      if (JSON.stringify(changedClock) !== JSON.stringify(['2', '47', '1,000'])) throw new Error(`MIPI clock recalculation failed: ${JSON.stringify(changedClock)}`);
      await win.webContents.executeJavaScript(`document.getElementById('mipi-clock-dialog').close()`);
      const paths = { kernel: path.join(temp, 'kernel.txt'), logcat: path.join(temp, 'logcat.txt') };
      const logs = await win.webContents.executeJavaScript(`(async () => {
        document.querySelector('[data-workspace="logs"]').click();
        const current = { heading: document.getElementById('breadcrumb-current').textContent, cards: document.querySelectorAll('.log-card').length, commandHidden: document.querySelector('.command-section').hidden };
        for (const [kind, filePath] of Object.entries(${JSON.stringify(paths)})) {
          document.getElementById(kind + '-path').value = filePath;
          document.getElementById(kind + '-path').dispatchEvent(new Event('change'));
        }
        await new Promise(resolve => setTimeout(resolve, 200));
        current.paths = await window.dashboard.getLogPaths();
        return current;
      })()`);
      const pullLog = await win.webContents.executeJavaScript(`(() => {
        const options = Array.from(document.querySelectorAll('#log-source option')).map(option => ({ value: option.value, text: option.textContent }));
        const button = document.getElementById('pull-log');
        const source = document.getElementById('log-source');
        source.value = 'custom'; source.dispatchEvent(new Event('change'));
        const customVisible = !document.getElementById('custom-log-fields').hidden;
        source.value = '/data/debuglogger'; source.dispatchEvent(new Event('change'));
        const customHidden = document.getElementById('custom-log-fields').hidden;
        const directoryControls = !!document.getElementById('choose-log-directory') && !!document.getElementById('reset-log-directory') && !!document.getElementById('log-directory');
        const name = document.getElementById('log-name');
        return { options, customVisible, customHidden, directoryControls, buttonVisible: !!button && button.getClientRects().length > 0, nameVisible: !!name && name.getClientRects().length > 0, nameLabel: !!document.querySelector('label[for=log-name]'), nameDefault: name && name.value };
      })()`);
      const expectedSources = ['/data/debuglogger', '/storage/emulated/0/debuglogger', '/data/ylog', '/storage/emulated/0/ylog', 'custom'];
      if (!pullLog.buttonVisible || !pullLog.nameVisible || !pullLog.nameLabel || pullLog.nameDefault !== '' || (!pullLog.customVisible || !pullLog.customHidden || !pullLog.directoryControls) || pullLog.options.length !== 5 || pullLog.options.some((option, index) => option.value !== expectedSources[index] || (index < 4 && !option.text.includes(index < 2 ? 'MTK' : '展锐')))) throw new Error(`Pull log controls failed: ${JSON.stringify(pullLog)}`);
      if (logs.heading !== '日志' || logs.cards !== 2 || !logs.commandHidden || logs.paths.kernel !== paths.kernel || logs.paths.logcat !== paths.logcat) throw new Error(`Log workspace failed: ${JSON.stringify(logs)}`);
      await win.webContents.executeJavaScript(`(() => {
        document.getElementById('kernel-path').value = ${JSON.stringify('C:\\Logs\\kernel.log')};
        document.getElementById('logcat-path').value = ${JSON.stringify('C:\\Logs\\logcat.log')};
        document.getElementById('overview-device').textContent = 'Android';
        document.getElementById('toast').classList.remove('show');
      })()`);
      await new Promise((resolve) => setTimeout(resolve, 300));
      fs.writeFileSync(path.join(__dirname, '..', 'preview-logs.png'), (await win.capturePage()).toPNG());
      await win.webContents.executeJavaScript(`(() => {
        document.getElementById('kernel-path').value = ${JSON.stringify(paths.kernel)};
        document.getElementById('logcat-path').value = ${JSON.stringify(paths.logcat)};
      })()`);
      const captured = {};
      if (process.env.ADB_DASHBOARD_DEVICE_SMOKE === '1') {
        if (info.status !== '已连接') throw new Error('A connected device is required for log capture smoke');
        for (const kind of ['kernel', 'logcat']) {
          const result = await win.webContents.executeJavaScript(`(async () => {
            document.querySelector('.capture-log[data-kind="${kind}"]').click();
            for (let i = 0; i < 240; i++) {
              await new Promise(resolve => setTimeout(resolve, 500));
              const state = document.getElementById('output-state').textContent;
              if (state === '已完成' || state === '出错') return { state, saved: document.getElementById('saved-path').textContent };
            }
            return { state: '超时' };
          })()`);
          if (result.state !== '已完成' || !fs.existsSync(paths[kind])) throw new Error(`${kind} capture failed: ${JSON.stringify(result)}`);
          captured[kind] = fs.statSync(paths[kind]).size;
        }
      }
      console.log(JSON.stringify({ ...info, display, sidebar, compact, interactions, clock, logs, captured }));
      app.quit();
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
      app.quit();
    }
  });
});
app.on('will-quit', () => fs.rmSync(temp, { recursive: true, force: true }));
require('../main');
