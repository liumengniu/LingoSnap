/**
 * 全局唯一的 IPC 频道白名单。
 * 主进程与预加载进程共用，避免拼写错误与越权调用。
 */

const IPC = {
  /** 渲染 → 主：发起翻译 */
  translateStart: 'translate:start',
  /** 渲染 → 主：取消翻译 */
  translateCancel: 'translate:cancel',
  /** 主 → 渲染：流式增量 */
  translateChunk: 'translate:chunk',
  /** 主 → 渲染：翻译完成 */
  translateDone: 'translate:done',
  /** 主 → 渲染：翻译失败 */
  translateError: 'translate:error',

  /** 渲染 → 主：读取设置 */
  settingsGet: 'settings:get',
  /** 渲染 → 主：写入设置（局部更新） */
  settingsSet: 'settings:set',
  /** 主 → 渲染：设置已变更 */
  settingsChanged: 'settings:changed',

  /** 渲染 → 主：历史列表 */
  historyList: 'history:list',
  /** 渲染 → 主：清空历史 */
  historyClear: 'history:clear',
  /** 渲染 → 主：删除单条 */
  historyRemove: 'history:remove',

  /** 渲染 → 主：写剪贴板 */
  clipboardWrite: 'clipboard:write',
  /** 渲染 → 主：测试模型可用性 */
  providerTest: 'provider:test',
  /** 渲染 → 主：取词 */
  pickText: 'pick:text',
  /** 渲染 → 主：隐藏译卡 */
  popupHide: 'popup:hide',
  /** 主 → 渲染：译卡新内容 */
  popupContent: 'popup:content',
  /** 渲染 → 主：上报译卡内容高度 */
  popupResize: 'popup:resize',
  /** 渲染 → 主：打开设置窗口 */
  settingsOpen: 'settings:open',
  /** 渲染 → 主：应用信息 */
  appInfo: 'app:info',

  // —— 本地模型 ——
  /** 渲染 → 主：列出本地模型 */
  modelList: 'model:list',
  /** 渲染 → 主：获取可下载模型目录 */
  modelCatalog: 'model:catalog',
  /** 渲染 → 主：下载模型 */
  modelDownload: 'model:download',
  /** 渲染 → 主：取消下载 */
  modelDownloadCancel: 'model:download-cancel',
  /** 主 → 渲染：下载进度 */
  modelDownloadProgress: 'model:download-progress',
  /** 渲染 → 主：加载模型到内存 */
  modelLoad: 'model:load',
  /** 渲染 → 主：打开模型文件夹 */
  modelOpenFolder: 'model:open-folder',
  /** 渲染 → 主：选择本地模型文件 */
  modelPickFile: 'model:pick-file',
  /** 渲染 → 主：查询引擎状态 */
  engineStatus: 'engine:status',
};

module.exports = { IPC };
