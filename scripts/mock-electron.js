// 最小 electron 桩，让主进程模块可在纯 Node 环境下加载
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

const tmp = path.join(os.tmpdir(), 'lingosnap-test');
fs.mkdirSync(tmp, { recursive: true });

module.exports = {
  app: {
    getPath: () => tmp,
    getVersion: () => '0.1.0',
    getName: () => 'LingoSnap',
  },
  clipboard: { readText: () => '', writeText: () => {} },
  screen: {
    getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }),
  },
  ipcMain: { handle: () => {} },
  nativeTheme: { themeSource: 'system' },
};
