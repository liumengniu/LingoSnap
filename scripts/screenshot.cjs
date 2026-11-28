/**
 * 客户端截图脚本。
 *
 * 直接用 Electron 打开真实渲染产物（译卡 / 设置页），注入演示数据后
 * 用 capturePage() 截图，输出到 docs/images/，供 README 与宣发站点使用。
 *
 * 用法：npm run screenshots
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'docs', 'images');
fs.mkdirSync(outDir, { recursive: true });

const PRELOAD = path.join(root, 'dist', 'preload', 'index.js');
const POPUP_HTML = path.join(root, 'dist', 'renderer', 'popup', 'index.html');
const SETTINGS_HTML = path.join(root, 'dist', 'renderer', 'settings', 'index.html');

app.disableHardwareAcceleration();

// 截图过程中会创建/销毁多个窗口，禁止 Electron 在最后一个窗口关闭时退出
app.on('window-all-closed', (e) => e?.preventDefault?.());

/**
 * 注册截图用的假 IPC。
 * 截图只需要界面渲染，不需要真实推理，因此所有数据都写死。
 */
function registerMocks() {
  const settings = {
    modelPath: '',
    sourceLang: 'auto',
    targetLang: 'zh-CN',
    autoTranslate: true,
    hotkey: 'CommandOrControl+Shift+D',
    theme: 'light',
    launchAtLogin: false,
    floatOnTop: true,
    ttsVoice: '',
    threads: 0,
    gpuLayers: 0,
  };

  ipcMain.handle('settings:get', () => settings);
  ipcMain.handle('settings:set', (_e, patch) => Object.assign(settings, patch || {}));
  ipcMain.handle('app:info', () => ({
    version: '0.1.0',
    platform: process.platform,
    electron: process.versions.electron,
    modelsDir: '',
    userModelsDir: '',
  }));
  ipcMain.handle('model:list', () => [
    {
      name: 'Hy-MT2-1.8B-Q4_K_M.gguf',
      path: '/models/Hy-MT2-1.8B-Q4_K_M.gguf',
      size: 1133080448,
      sizeText: '1.1 GB',
      source: 'bundled',
      deletable: false,
    },
    {
      name: 'translategemma-4b-it.Q4_K_M.gguf',
      path: '/models/translategemma-4b-it.Q4_K_M.gguf',
      size: 2489909760,
      sizeText: '2.3 GB',
      source: 'user',
      deletable: true,
    },
  ]);
  ipcMain.handle('model:catalog', () => [
    {
      id: 'hymt2-q4km',
      name: 'Hy-MT2 1.8B Q4_K_M',
      file: 'Hy-MT2-1.8B-Q4_K_M.gguf',
      size: 1080.6 * 1024 * 1024,
      sizeText: '1.0 GB',
      description: '腾讯混元翻译模型 1.8B，4bit 量化。质量与体积平衡，推荐。',
      optional: false,
    },
    {
      id: 'translategemma-4b-q4km',
      name: 'TranslateGemma 4B Q4_K_M',
      file: 'translategemma-4b-it.Q4_K_M.gguf',
      size: 2374.6 * 1024 * 1024,
      sizeText: '2.2 GB',
      description: '谷歌 TranslateGemma 4B，Q4_K_M 量化。需 8GB 以上内存，支持 55 种语言。',
      optional: true,
    },
  ]);
  ipcMain.handle('engine:status', () => ({ state: 'ready', message: '模型已就绪' }));
  ipcMain.handle('popup:resize', () => true);
  ipcMain.handle('popup:hide', () => true);
}

/** 等待渲染进程完成首屏绘制。 */
function settle(win, ms = 900) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function shot(win, file) {
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(outDir, file), img.toPNG());
  console.log('[shot]', file);
}

app.whenReady().then(async () => {
  try {
    await run();
  } catch (err) {
    console.error('[shot] FAILED:', err);
  }
  app.isQuitting = true;
  app.quit();
});

async function run() {
  registerMocks();

  // —— 译卡 ——
  const popup = new BrowserWindow({
    width: 400,
    height: 240,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    show: false,
    skipTaskbar: true,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  popup.loadFile(POPUP_HTML);
  await new Promise((r) => popup.webContents.once('did-finish-load', r));

  // 注入演示译文（不触发真实推理）
  await popup.webContents.executeJavaScript(`
    (() => {
      const src = document.getElementById('sourceText');
      const dst = document.getElementById('targetText');
      const card = document.getElementById('card');
      src.textContent = 'The best way to predict the future is to invent it.';
      dst.textContent = '预测未来的最好方式，就是发明它。';
      card.classList.add('visible', 'has-content');
      document.getElementById('skeleton').hidden = true;
      document.getElementById('status').textContent = '0.6s';
      document.getElementById('copyBtn').disabled = false;
      document.getElementById('speakBtn').disabled = false;
      return true;
    })()
  `);
  await settle(popup, 600);
  await shot(popup, 'popup-card.png');
  popup.destroy();

  // —— 设置页 ——
  const settings = new BrowserWindow({
    width: 860,
    height: 640,
    show: false,
    backgroundColor: '#f6f7f9',
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  settings.loadFile(SETTINGS_HTML);
  console.log('[shot] loading settings html…');
  await new Promise((r) => settings.webContents.once('did-finish-load', r));
  console.log('[shot] settings loaded');
  await settle(settings, 1200);

  await shot(settings, 'settings-model.png');

  await settings.webContents.executeJavaScript(
    `document.querySelector('.nav-item[data-tab="general"]').click()`
  );
  await settle(settings, 500);
  await shot(settings, 'settings-general.png');

  await settings.webContents.executeJavaScript(
    `document.querySelector('.nav-item[data-tab="shortcut"]').click()`
  );
  await settle(settings, 500);
  await shot(settings, 'settings-shortcut.png');

  settings.destroy();
}
