# LingoSnap — 开发计划 (v1)

> 开源划词翻译桌面客户端 · Electron 45 · MIT License

---

## 1. 产品目标 (v1)

一句话：**选中任意文本 → 自动弹出译文字幕卡 → 一键复制/朗读/切换语言。**

v1 只做一件事，但把它做到**体验优秀**（对标 Pot / 沉浸式翻译 / Bob）。

### v1 功能范围（✅ 做 / ⛔ 不做）

| 功能 | v1 | 说明 |
|---|---|---|
| 划词取词（鼠标拖选任意应用文本） | ✅ | 全局快捷键 + 托盘菜单 + 快捷键选中 |
| 悬浮译卡（跟随光标/选区） | ✅ | 始终置顶、无边框、圆角、阴影 |
| 翻译引擎（进程内本地推理） | ✅ | node-llama-cpp + Hy-MT2，无网络依赖 |
| 自动检测源语言 → 目标语言 | ✅ | |
| 复制译文 / 朗读（Web Speech API） | ✅ | |
| 目标语言快捷切换（CN/EN/JP…） | ✅ | |
| 划词后自动翻译（可开关） | ✅ | |
| 记住上次目标语言 | ✅ | |
| 快捷键自定义 | ✅ | |
| 深色 / 浅色主题跟随系统 | ✅ | |
| 托盘常驻 + 开机自启 | ✅ | |
| **模型配置界面（设置页）** | ✅ | 本地模型路径 / 下载 / 推理参数 |
| 内置 Hy-MT2 模型（随安装包分发） | ✅ | 装完即用，零配置零成本 |
| ~~PDF 划词~~ | ⛔ | PDF 需额外实现，v2 |
| ~~取词历史云同步~~ | ⛔ | v2 |
| ~~OCR 图片取词~~ | ⛔ | v2 |
| ~~插件系统~~ | ⛔ | v2 |
| ~~自动播放朗读~~ | ⛔ | v2 |
| ~~多窗口/多文档~~ | ⛔ | v2 |

---

## 2. 技术选型

| 层 | 选型 | 理由 |
|---|---|---|
| 运行时 | **Electron 45.5.0** | 最新稳定版（V45+），满足要求 |
| 打包 | **electron-builder 26.x** | Windows NSIS + macOS DMG/ZIP，跳过签名与公证 |
| 语言 | **JavaScript (ES2022)** | 零编译步骤，贡献者无需配置构建链 |
| 打包工具 | **esbuild** | 比 webpack 快 20x，配置极简 |
| 状态/配置 | 自研 `JsonStore` | 原子写入 JSON，零依赖（electron-store v12 为纯 ESM，CommonJS 下不可用） |
| 窗口 | 原生 `BrowserWindow` + `BrowserView`/`WebContentsView` | 性能优于 Electron `remote` 模块 |
| 渲染进程 | 纯 DOM + 手写 CSS（无框架） | v1 极简，零运行时依赖，秒开 |
| 翻译 | 进程内 llama.cpp 推理 | 完全离线，文本不出本机，零 API 成本 |

**为什么不用 `uiohook-napi` 等原生取词模块？**
v1 采用 **全局快捷键 + 剪贴板** 组合取词：
- 用户按住快捷键 → 复制选区 → 松开 → 弹出译卡
- 零原生依赖，跨平台零编译，GitHub Actions 可直接构建
- v2 再考虑接入原生取词库（`uiohook-napi` / `text-selection-hook`）

> 该取舍已在下方「架构决策记录」中登记。

---

## 3. 架构设计

```
┌──────────────────────────────────────────────────────────────┐
│                        主进程 (main)                          │
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐  │
│  │ IPC 路由        │  │ 译卡窗口管理   │  │ 翻译服务       │  │
│  │ (typed channel)│  │ (PopupManager) │  │ (Translator)   │  │
│  └────────────────┘  └────────────────┘  └────────────────┘  │
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐  │
│  │ 设置存储        │  │ 托盘 & 自动启动 │  │ 全局快捷键     │  │
│  │ (JsonStore)  │  │ (TrayManager)  │  │ (GlobalShortcut)│ │
│  └────────────────┘  └────────────────┘  └────────────────┘  │
└──────────────────────────────────────────────────────────────┘
                    ▲ IPC invoke/send
┌──────────────────────────────────────────────────────────────┐
│                      渲染进程 (renderer)                      │
│  ┌────────────────────────┐  ┌──────────────────────────┐    │
│  │ popup/index.js          │  │ settings/index.js        │    │
│  │ 译卡：原文/译文/操作栏   │  │ 设置页：模型/通用/快捷键  │    │
│  └────────────────────────┘  └──────────────────────────┘    │
└──────────────────────────────────────────────────────────────┘
```

### 3.1 关键数据流：划词 → 翻译

```
用户拖选文本
   ↓
全局快捷键 (Ctrl+Shift+D / Cmd+Shift+D)  ──或── 托盘菜单「翻译选中内容」
   ↓
主进程: clipboard.readText()  →  归一化 + 去噪
   ↓
主进程: PopupManager.show(text, rect)   ← 定位到鼠标/选区附近
   ↓
渲染进程 popup: 显示骨架屏 → invoke('translate')
   ↓
主进程 LocalEngine: node-llama-cpp 进程内推理（onTextChunk 流式）
   ↓
主进程: 逐块 send('translate:chunk', delta) → 渲染进程实时追加
   ↓
渲染进程: 完成 → 渲染译文 + 启用「复制 / 朗读 / 换语言」按钮
   ↓
主进程: 不写入任何记录（零存储设计，译文只存在于内存中）
```

### 3.2 进程职责划分

**主进程**（`src/main/`）负责一切敏感/系统能力：
- 窗口生命周期、托盘、全局快捷键、剪贴板、磁盘读写、HTTP 请求
- 全局单例锁

**预加载**（`src/preload/`）暴露**最小可信 API**：
- `contextIsolation: true` + `sandbox: true` + `nodeIntegration: false`
- 仅暴露 `translate()`、`onChunk()`、`copy()`、`speak()` 等白名单方法
- 所有 IPC 频道名集中定义在 `src/shared/ipc.js`

**渲染进程**（`src/renderer/`）纯展示：
- 无 Node 访问、无远程代码加载
- `will-navigate` / `setWindowOpenHandler` 全部拦截阻止

---

## 4. 目录结构

```
LingoSnap/
├── .github/workflows/           # GitHub Actions 自动化编译
│   ├── build.yml                # 多平台矩阵构建 + 上传 Release
│   └── release.yml              # tag 触发 → 正式发布
├── build/                       # 图标与安装器资源（生成）
│   ├── icon.png / icon.ico
│   └── installerHeader.txt
├── scripts/
│   ├── build.mjs                # esbuild 打包（已存在，待扩展）
│   └── gen-icons.mjs            # 图标生成（已存在）
├── src/
│   ├── shared/                # 主/预加载/渲染 共用常量与默认值
│   │   ├── ipc.js              # IPC 频道白名单
│   │   ├── settings.js         # 默认设置 + 语言表 + 校验
│   │   └── settings.js          # 默认设置 + 校验
│   ├── main/
│   │   ├── index.js             # 应用入口、单例锁、生命周期
│   │   ├── window.js            # 译卡窗口（置顶/无边框/透明）
│   │   ├── popup-manager.js     # 译卡定位、显示/隐藏、复用
│   │   ├── translator.js        # 翻译编排（分段/错误处理）
│   │   ├── local-engine.js     # 本地推理引擎（node-llama-cpp）
│   │   ├── model-manager.js    # 模型查找（内置/用户/项目目录）
│   │   ├── model-downloader.js # 模型下载（断点续传）
│   │   ├── settings-store.js  # 设置读写
│   │   ├── tray.js              # 托盘菜单
│   │   ├── shortcuts.js         # 全局快捷键注册
│   │   ├── menu.js              # 应用菜单
│   │   └── ipc-handlers.js      # IPC 处理中枢
│   ├── preload/
│   │   └── index.js             # contextBridge 安全 API
│   ├── renderer/
│   │   ├── popup/               # 译卡 UI
│   │   │   ├── index.html
│   │   │   ├── index.js
│   │   │   └── popup.css
│   │   ├── settings/            # 设置页 UI
│   │   │   ├── index.html
│   │   │   ├── index.js
│   │   │   └── settings.css
│   │   └── shared.css           # 主题变量与基础样式
├── electron-builder.yml         # 打包配置（已存在，待校准）
├── package.json
├── ├── LICENSE                     # MIT（已存在）
└── README.md
```

---

## 5. IPC 契约（白名单）

所有 IPC 频道集中于 `src/shared/ipc.js`，主进程与预加载共用。

```
主进程 → 渲染进程 (send)
  translate:chunk      { id, delta }          流式增量
  translate:done       { id, fullText, elapsed }
  translate:error      { id, message }
  popup:hide           {}

渲染进程 → 主进程 (invoke)
  translate:start      { text, targetLang, sourceLang? } → { id }
  translate:cancel    { id }
  settings:get        → Settings
  settings:set        { patch } → Settings
  clipboard:write     { text } → void
  shell:openExternal  { url } → void
  app:getInfo         → { version, platform }
```

**安全红线**：`contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`、禁 `remote`、禁 `webSecurity: false`。

---

## 6. 译卡 UI 规格（对标 Pot / 沉浸式翻译）

### 布局
```
┌────────────────────────────────────────────┐
│ ▍原文（保留换行，选区高亮灰底）              │
│  The quick brown fox jumps over the lazy…    │
├────────────────────────────────────────────┤
│ ▍译文（流式追加，浅色/深色自适应）           │
│  敏捷的棕色狐狸跳过了懒狗。                  │
├────────────────────────────────────────────┤
│ [复制] [🔊朗读] [换语言▾] [✕关闭]      │  ← 底部操作栏
└────────────────────────────────────────────┘
```

### 交互细节
| 细节 | 规格 |
|---|---|
| 出现 | `opacity 0→1` + `translateY(6px)→0`，120ms `cubic-bezier(.2,.8,.2,1)` |
| 消失 | 90ms 淡出，直接 `hide()` 不留残影 |
| 尺寸 | 宽 380px，高自适应，最大 420px，文本超长内部滚动 |
| 圆角 | 12px；边框 1px `rgba(0,0,0,.08)`；阴影 `0 12px 40px rgba(0,0,0,.18)` |
| 置顶 | `alwaysOnTop: true` + `setAlwaysOnTop(true, 'screen-saver')` |
| 跟随 | 出现在选区/鼠标位置下方，越界自动翻转到上方 |
| 焦点 | `focusable: false`（不抢用户输入焦点），`show: false` 后再 `showInactive()` |
| 主题 | `nativeTheme.shouldUseDarkColors` → `prefers-color-scheme` |
| 字号 | 14px / 行高 1.65 —— 紧凑但不拥挤 |
| 快捷键 | `Esc` 关闭、`Cmd/Ctrl+C` 复制译文、`Cmd/Ctrl+S` 朗读 |
| 缺失模型 | 显示引导卡片：去设置页配置模型 |

### 译卡定位算法
```
1. 取鼠标当前屏幕坐标 (screen.getCursorScreenPoint())
2. 若取词来自快捷键，则用鼠标位置；否则用剪贴板原文长度估算
3. candidate = 鼠标位置下方 12px 偏移
4. 若 candidate 超出屏幕右/下边界 → 翻转到鼠标上方
5. 用 screen.getDisplayNearestPoint 修正多显示器 DPI
```

---

## 7. 翻译服务设计

### 推理后端：本地 node-llama-cpp

本项目**只支持本地推理**，不接入任何云端 API。

| 模型 | 大小 | 说明 |
| --- | --- | --- |
| Hy-MT2-1.8B-Q4_K_M | ~1.1GB | 默认，质量与体积平衡 |
| Hy-MT2-1.8B-Q6_K | ~1.5GB | 质量更高 |
| Hy-MT2-1.8B-Q8_0 | ~1.8GB | 最高质量 |

模型随安装包分发于 `resources/models/`，用户也可在设置页下载或放入其他 GGUF 模型。

推理在主进程内完成：`LlamaChatSession.prompt()` + `onTextChunk` 流式回调，
`AbortSignal` 支持即时取消。

### 提示词构造

Hy-MT2 是混元专用翻译模型，对中文指令的遵循度明显优于英文模板：

```
将以下文本翻译为{target}，注意只需要输出翻译后的结果，不要额外解释：

{原文}
```

要点：
- 目标语言用中文名（`简体中文` / `英语`），不用语言码
- 明确要求「只输出译文」，避免模型附加解释
- 输出后做清洗：去引号包裹、去「译文：」前缀、去结尾说明性文字
- 长文本（>1200 字符）自动切分：按段落 → 句子 → 硬切，每段独立翻译后拼接

### 健壮性
| 情况 | 处理 |
|---|---|
| 模型未加载 | 自动加载；失败给出「去设置页检查模型文件」提示 |
| 推理中断（取消） | 保留已生成部分，提示「翻译已取消」 |
| 模型输出为空 | 回退显示原文，不显示空白 |
| 模型加载失败 | 提示模型文件可能不完整，建议重新下载 |
| 取消 | `AbortController` 立即中断 |

---

## 8. 设置项清单

| 键 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `modelPath` | string | `''` | 选中的 GGUF 模型文件路径 |
| `sourceLang` | string | `'auto'` | `'auto'` 或具体语言码 |
| `targetLang` | string | `'zh-CN'` | 目标语言 |
| `autoTranslate` | boolean | `true` | 划词后是否自动翻译 |
| `autoTranslateOnSelect` | boolean | `false` | 选中即翻（全局钩子，v2） |
| `hotkey` | string | `Ctrl+Shift+D` / `Cmd+Shift+D` | 取词快捷键 |
| `theme` | string | `'system'` | `system` / `light` / `dark` |
| `launchAtLogin` | boolean | `false` | 开机自启 |
| `ttsVoice` | string | `''` | 朗读语音 |
| `floatOnTop` | boolean | `true` | 译卡置顶 |
| `threads` | number | `0` | 推理线程数（0 = 自动） |
| `gpuLayers` | number | `0` | GPU 卸载层数（-1 = 全量 GPU，0 = 纯 CPU） |
| `screenshotOCR` | boolean | `false` | 预留 |

---

## 9. GitHub Actions 自动化编译

### `.github/workflows/build.yml`
- **触发**：`push` 到 `main` / `PR` / `手动 dispatch`
- **矩阵**：`ubuntu-latest` (linux) / `macos-latest` (mac arm64) / `windows-latest` (win x64)
- **步骤**：
  1. checkout → setup-node 22 → npm ci
  2. 生成图标 `node scripts/gen-icons.mjs`
  3. `npm run build`（esbuild）
  4. `npm run dist:win` / `dist:mac` / `dist:linux`
  5. 上传产物到 workflow artifact
- **mac 签名**：完全跳过（`identity: null` + `notarize: false` + `CSC_IDENTITY_AUTO_DISCOVERY=false`）

### `.github/workflows/release.yml`
- **触发**：`push tags: v*`
- **步骤**：构建 → `electron-builder --publish always` → 自动创建 GitHub Release + 附件
- mac 仍不签名（发布未签名 dmg + zip）

### 需要的 Secrets
- `GH_TOKEN`（自动生成，仓库 Settings → Actions → General → 自动创建）
- 可选 `CSC_LINK` / `CSC_KEY_PASSWORD`（未来签名时用）

---

## 10. 开发阶段划分（里程碑）

### M1 — 骨架与基础设施 ✅（当前）
- [x] MIT License、`.gitignore`、`- [x] `package.json` + 依赖安装
- [x] `src/shared/` 公共常量与 IPC 白名单
- [x] 目录骨架 + 三个 HTML 入口

### M2 — 主进程核心
- [x] 应用入口 + 单例锁 + 生命周期
- [x] 设置存储（自研 JsonStore，原子写入）
- [x] 译卡窗口（置顶、无边框、聚焦策略）
- [x] 译卡定位算法（越界翻转）
- [x] 翻译服务（流式 SSE）
- [x] IPC 处理中枢

### M3 — 取词交互
- [x] 全局快捷键取词（剪贴板法）
- [x] 托盘菜单「翻译选中内容」
- [x] 译卡 UI（原文/译文/操作栏）
- [x] 流式渲染 + 骨架屏 + 错误态
- [x] 复制 / 朗读 / 换语言 / 关闭

### M4 — 设置页
- [x] 本地模型管理（路径 / 下载 / 切换）
- [x] 语言偏好 + 主题
- [x] 快捷键自定义
- [x] 推理参数（线程数 / GPU 卸载层数）
- [x] 开机自启 + 开机自启/退出
- [x] 移除历史记录面板（零存储轻量化）

### M5 — 打包与 CI
- [x] 校准 `electron-builder.yml`
- [x] 完整 GitHub Actions 工作流
- [x] README
- [x] 本地出包验证（win，x64 + arm64 已产出）
- [ ] GitHub Actions 出包验证（待推送后验证）

---

## 11. 架构决策记录 (ADR)

### ADR-001：v1 取词用「快捷键 + 剪贴板」而非原生钩子
- **决策**：v1 用全局快捷键触发 + `clipboard.readText()` 取词
- **理由**：避免 `uiohook-napi` 等原生模块的跨平台编译负担，CI 构建零摩擦；效果接近用户预期
- **代价**：需用户先在目标应用里选中文本
- **替代方案**：v2 接入 `text-selection-hook` / `uiohook-napi` 实现「选中即弹」

### ADR-002：渲染进程不用前端框架
- **决策**：纯 DOM + 手写 CSS，零运行时依赖
- **理由**：v1 UI 简单；减少依赖树与构建时间；包体积最小

### ADR-003：翻译完全本地化，不接入云端 API
- **决策**：用 `node-llama-cpp` 在主进程内直接跑 GGUF 模型，**不提供**任何云端 API 后端
- **理由**：本地模型是本项目的核心差异化优势 —— 免费、离线、隐私安全；接云端会模糊定位
- **代价**：用户需承担模型文件体积（约 1GB）与首次加载耗时（约数秒）
- **模型**：内置腾讯混元 Hy-MT2 1.8B（Q4_K_M 量化），随安装包分发
- **可替换**：设置页支持下载其他量化版本，或手动放入任意 GGUF 翻译模型

### ADR-005：译卡高度由渲染进程驱动自适应
- **决策**：渲染进程用 `getBoundingClientRect()` 测量卡片真实高度并上报，主进程据此 `setBounds`
- **理由**：固定高度窗口会裁掉底部操作栏，导致关闭按钮不可见、译卡无法关闭
- **代价**：多一次 IPC 往返（延迟 < 16ms，不影响体验）
- **兜底**：`body { overflow: hidden }` + 卡片 `max-height` 双重限制，防止超长文本撑破窗口

### ADR-004：译卡不抢焦点
- **决策**：`focusable: false` + `showInactive()`
- **理由**：划词翻译是「旁路操作」，不应打断用户当前输入
- **代价**：无法直接聚焦输入框翻

### ADR-005：自研 JsonStore 替代 electron-store
- **决策**：60 行自研 JSON 存储（原子写入 + 损坏回退），不用 electron-store
- **理由**：electron-store v12 为**纯 ESM**，在 CommonJS 主进程中 `require()` 拿到的是命名空间对象而非构造器，运行时直接抛 `Store is not a constructor`
- **收益**：零依赖，去掉 17 个包，打包产物体积从 228KB 降至 17.8KB

### ADR-006：快捷键使用 CommandOrControl + 兜底候选
- **决策**：默认 `CommandOrControl+Shift+D`；注册失败时依次尝试 `Shift+E/J/K/G`
- **理由**：
  1. Electron 单独写 `Ctrl` 在 macOS 上是非法 accelerator，会**静默注册失败**
  2. 用户快捷键可能被其他软件占用（如某些 IDE、录屏工具），若无兜底则应用完全无法取词
- **代价**：占用时实际生效的组合与用户设置不一致，需在托盘菜单中显示真实生效值

### ADR-007：完全移除历史记录，做零存储轻量化
- **决策**：删除 `src/main/history.js`、相关 IPC 频道、设置页历史面板与 `historyLimit` 设置项
- **理由**：项目定位是「即开即用、不存储」的轻量划词工具。翻译记录属于敏感内容，留在磁盘上与「文本不出本机」的隐私承诺相矛盾
- **附带**：升级时主动删除旧版本遗留的 `lingosnap-history.json` 文件
- **代价**：用户无法回看历史译文（如需回看可自行复制）

### ADR-008：TranslateGemma 用自有 Jinja 渲染 + Completion 续写
- **决策**：在 `src/main/model-adapter.js` 中按模型系列分派提示词；TranslateGemma 系列不走 `LlamaChatSession`，而是用 `@huggingface/jinja` 的 `Template` 自行渲染官方 chat template，再交给 `LlamaCompletion.generateCompletion()`
- **理由**：TranslateGemma 的模板要求 user 消息的 content 是「只含一个元素」的列表，且元素内必须携带 `source_lang_code` / `target_lang_code`（ISO 639-1 码）。node-llama-cpp 的 `LlamaChatSession` 会把 content 压成字符串，无法满足该约束
- **代价**：多一个直接依赖 `@huggingface/jinja`（约 100KB），且需自行做 EOG/停止词处理
- **收益**：TranslateGemma 4B（谷歌最小的翻译模型）开箱即用，用户在设置页点下载即可

---

## 12. 实现过程中发现的 Electron 45 破坏性变更

| 变更 | 影响 | 处理 |
|---|---|---|
| `clipboard.readText()` 改为返回 **Promise** | 直接使用会得到字符串 `"[object Promise]"`，取词完全失效 | `picker.js` 改为 async + `await` |
| `clipboard.writeText()` 改为返回 **Promise** | 复制译文可能未落盘即返回 | `ipc-handlers.js` 中 `await clipboard.writeText()` |
| `globalShortcut.register('Ctrl+…')` 在 macOS 上非法 | 注册静默失败，快捷键无响应 | 统一规范化为 `CommandOrControl` |
| `electron-store` v12 为纯 ESM | CommonJS 主进程无法 require | 见 ADR-005 |

> 以上均为 v1 实测发现并已修复的问题，回归测试见 `npm test` 与 `scripts/test-translator.cjs`。

---

## 13. 风险与应对

| 风险 | 影响 | 应对 |
|---|---|---|
| macOS 未签名 dmg 会被 Gatekeeper 拦 | 中 | dmg 内容含 README 说明；`gatekeeperAssess: false`；发布页写明手动放行步骤 |
| 模型文件缺失 | 高 | 设置页常驻「下载模型」入口，支持断点续传 |
| 原生取词精度不足 | 中 | ADR-001 已备案；v2 升级 |
| Electron 45 兼容性 | 低 | 用最新稳定版，CI 多平台矩阵验证 |
| 包体积（含 Chromium） | 中 | 常规 ~90MB，可接受 |

---

## 14. 验收标准 (v1 Definition of Done)

- [ ] Windows x64 / arm64 安装包可正常安装与运行
- [ ] macOS arm64 dmg 可挂载并运行（未签名）
- [x] 选中任意文本按快捷键 → 译卡在 200ms 内出现
- [x] 本地模型加载完成后，流式译文 3s 内出现首字
- [x] 可复制译文、可朗读、可一键切换目标语言并重译
- [x] 设置持久化，重启后保留模型配置与语言偏好
- [x] 错误态（后端未启动）有明确指引
- [x] `npm run dist:win` 本地出包成功
- [ ] GitHub Actions 推送后自动产出各平台安装包






