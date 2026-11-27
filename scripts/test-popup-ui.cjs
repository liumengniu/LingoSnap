/**
 * 译卡 UI 测试：验证底部操作栏（含关闭按钮）始终可见、可点击。
 *
 * 使用真实的 PopupManager，确保 resize 逻辑真的被执行。
 * 用法：npx electron scripts/test-popup-ui.cjs
 */
const { app, ipcMain } = require('electron');
const path = require('node:path');

const POPUP_HTML = path.join(__dirname, '..', 'dist', 'renderer', 'popup', 'index.html');
const PRELOAD = path.join(__dirname, '..', 'src', 'preload', 'index.js');

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  let hideCalled = 0;

  ipcMain.handle('popup:hide', () => {
    hideCalled++;
    return true;
  });
  ipcMain.handle('popup:resize', () => true);
  ipcMain.handle('settings:get', () => ({
    targetLang: 'zh-CN',
    sourceLang: 'auto',
    autoTranslate: false,
    theme: 'light',
    floatOnTop: true,
    ttsVoice: '',
    historyLimit: 50,
  }));
  ipcMain.handle('translate:start', () => ({ id: 'test' }));
  ipcMain.handle('translate:cancel', () => true);

  // 直接复用真实实现
  const { popupManager } = require('../dist/main/popup-manager.js');

  // 拦截 show：把窗口显示出来，便于测量
  const win = popupManager.ensure();
  await new Promise((r) => win.webContents.once('did-finish-load', r));

  const cases = [
    { name: '短文本', text: 'Hello' },
    { name: '中等长度', text: '这是一段中等长度的文本，用于测试译卡高度自适应。'.repeat(2) },
    { name: '长文本', text: '这是一段很长的文本，用于测试译卡在内容变长时底部操作栏是否依然可见。'.repeat(6) },
    { name: '超长文本', text: 'A'.repeat(3000) },
  ];

  let allOk = true;

  for (const c of cases) {
    win.webContents.send('popup:content', { text: c.text });
    await new Promise((r) => setTimeout(r, 700));

    const m = await win.webContents.executeJavaScript(`
      (() => {
        const card = document.getElementById('card');
        const close = document.getElementById('closeBtn');
        const actions = document.getElementById('actions');
        const br = close.getBoundingClientRect();
        const cr = card.getBoundingClientRect();
        return {
          cardHeight: cr.height,
          cardBottom: cr.bottom,
          actionsDisplay: getComputedStyle(actions).display,
          closeTop: br.top,
          closeBottom: br.bottom,
          closeW: br.width,
          closeH: br.height,
        };
      })()
    `);

    // 手动触发 resize（模拟真实 IPC 路径）
    popupManager.resizeToContent(m.cardHeight);
    await new Promise((r) => setTimeout(r, 250));

    const b = win.getBounds();
    const needed = Math.ceil(m.cardHeight) + 8;
    const closeInside = m.closeBottom <= b.height && m.closeTop >= 0 && m.closeH > 0;
    const ok = closeInside && b.height >= needed - 1;

    allOk = allOk && ok;

    console.log(
      `${ok ? '✓' : '✗'} ${c.name.padEnd(10)} card=${m.cardHeight.toFixed(0)}px ` +
        `window=${b.height}px need=${needed}px closeBottom=${m.closeBottom.toFixed(0)} ` +
        `actions=${m.actionsDisplay}`
    );
  }

  // 点击关闭按钮 → 验证 hide 被调用
  hideCalled = 0;
  await win.webContents.executeJavaScript(`document.getElementById('closeBtn').click()`);
  await new Promise((r) => setTimeout(r, 300));

  console.log('');
  if (hideCalled > 0) {
    console.log(`✓ 点击关闭按钮触发了隐藏（hideCalled=${hideCalled}）`);
  } else {
    console.log('✗ 点击关闭按钮未触发隐藏');
    allOk = false;
  }

  console.log(allOk ? '\n全部 UI 测试通过 ✅' : '\nUI 测试失败 ❌');
  app.exit(allOk ? 0 : 1);
});


