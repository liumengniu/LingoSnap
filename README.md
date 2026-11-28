# LingoSnap

> 开源划词翻译桌面客户端 · **完全本地推理** · MIT License
>
> [English](./README_EN.md) · [官方站点 / Promo Site](https://liumengniu.github.io/LingoSnap/)

选中任意文本，一键弹出译卡。**翻译全部在你的电脑上完成** —— 不联网、不需要 API Key、
不按量计费，选中的文字永远不会离开本机。

![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=9FE8BF)
![License](https://img.shields.io/badge/license-MIT-green)
![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)

[![Release](https://img.shields.io/github/v/release/liumengniu/LingoSnap?label=下载)](https://github.com/liumengniu/LingoSnap/releases/latest)

---

## 下载安装包

前往 **[Releases 页面](https://github.com/liumengniu/LingoSnap/releases/latest)** 下载：

| 平台 | 文件 | 说明 |
| --- | --- | --- |
| Windows x64 | `LingoSnap-*-x64-setup.exe` | NSIS 安装程序，支持自定义安装目录 |
| macOS Apple Silicon | `LingoSnap-*-arm64.dmg` | M 系列芯片 |
| macOS Intel | `LingoSnap-*-x64.dmg` | Intel Mac |
| Linux x64 | `LingoSnap-*.AppImage` | 免安装 |

> **为什么安装包有 1.4GB？** 因为内置了 **1.1GB 的翻译模型**（腾讯混元 Hy-MT2 1.8B，
> Q4_K_M 量化）。装完即用 —— 无需下载模型、无需配置 API Key、断网也能翻译。
>
> **Windows 首次运行**会弹出「Windows 已保护你的电脑」—— 未签名安装包的正常提示，
> 点「更多信息 → 仍要运行」即可。
>
> macOS 版本未签名，首次打开请在「系统设置 → 隐私与安全性」点击「仍要打开」。

---

## 界面预览

**划词译卡** — 在任意应用中选中文字，译卡在鼠标处弹出，译文逐字流式输出：

![译卡](./docs/images/popup-card.png)

**设置页 · 翻译模型** — 内置模型列表、在线下载、磁盘占用一目了然：

![设置页 - 翻译模型](./docs/images/settings-model.png)

**设置页 · 常规** — 目标语言、主题、推理参数（线程数 / GPU 卸载层数）：

![设置页 - 常规](./docs/images/settings-general.png)

**设置页 · 快捷键** — 点击输入框直接录制组合键：

![设置页 - 快捷键](./docs/images/settings-shortcut.png)

---

## 为什么是本地模型

市面上划词翻译工具几乎清一色走云端 API —— 这意味着你要么付费，要么忍受上传隐私。

LingoSnap 走另一条路：

| | 云端 API 划词 | LingoSnap |
| --- | --- | --- |
| 费用 | 按量计费 / 订阅 | **完全免费** |
| 隐私 | 选中文本上传服务器 | **文本不出本机** |
| 网络 | 必须联网 | **完全离线可用** |
| 速度 | 取决于网速与排队 | **本地推理，秒级响应** |
| API Key | 需要申请与配置 | **不需要** |

模型基于 [腾讯混元 Hy-MT2 1.8B](https://huggingface.co/tencent/Hy-MT2-1.8B-GGUF)（开源权重），
通过 [node-llama-cpp](https://github.com/withcatai/node-llama-cpp) 在 CPU 上运行。
翻译模型**随安装包一起分发**，装完即用，无需任何配置。

---

## 功能

- **划词取词** — 全局快捷键取词，译卡跟随鼠标弹出，不抢焦点
- **流式翻译** — 逐字输出，实时看到译文
- **完全离线** — 内置 Hy-MT2 翻译模型，零 API、零成本、零隐私泄露
- **模型可换** — 设置页可下载 Hy-MT2 / TranslateGemma 量化版本，或手动放入任意 GGUF 模型
- **多语言** — 一键切换目标语言并即时重译
- **朗读** — 基于 Web Speech API 的语音播报
- **零存储** — 不保存任何翻译记录，即开即用、不留痕
- **GPU 可选** — 默认纯 CPU 保证兼容，也可切到 GPU 加速
- **深浅主题** — 跟随系统，或手动指定
- **常驻托盘** — 开机自启，跨平台

## 快速开始

### 1. 从源码运行

```bash
npm install
npm run model:pull   # 下载翻译模型到 models/（约 1GB，CI 构建时会自动执行）
npm run build        # esbuild 打包到 dist/
npm start            # 启动 Electron
```

开发模式（自动重建）：

```bash
npm run dev          # 监听文件变化并重建
```

> 模型文件不在 Git 仓库中（体积过大）。`npm run model:pull` 会从
> Hugging Face 下载 `Hy-MT2-1.8B-Q4_K_M.gguf`；也可手动放入任意 `.gguf` 文件。

### 2. 使用

在任意应用中选中文字，按下 <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd>
（macOS 为 <kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd>），译卡即在鼠标位置弹出。

| 快捷键 | 作用 |
| --- | --- |
| <kbd>Ctrl/⌘</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> | 取词并翻译 |
| <kbd>Esc</kbd> | 关闭译卡 |
| <kbd>Ctrl/⌘</kbd>+<kbd>C</kbd> | 复制译文 |
| <kbd>⌘</kbd>+<kbd>S</kbd> | 朗读译文 |

> 快捷键可在设置页点击输入框后直接录制。

### 3. 更换模型

设置页 → **翻译模型**：

- **已安装模型** — 列出内置与用户目录下的所有 GGUF 模型，点击「使用」即切换
- **下载模型** — 提供 Hy-MT2 的 Q4_K_M / Q6_K / Q8_0 三个量化版本，以及
  [TranslateGemma 4B](https://huggingface.co/google/translategemma-4b-it)（谷歌最小的翻译模型，
  IQ4_XS / Q4_K_M 两种量化，支持 55 种语言），全部支持断点续传
- **选择本地文件 / 打开模型目录** — 可放入任意 GGUF 翻译模型

模型查找优先级：**内置目录 → 用户数据目录 → 项目目录**。

> **关于 TranslateGemma**：该系列模型使用官方 Jinja 模板，要求 user 消息必须是
> 「只含一个元素」的结构化列表，且元素内需要 `source_lang_code` / `target_lang_code`
> （ISO 639-1 码）。LingoSnap 已在 `src/main/model-adapter.js` 中内置该适配，
> 切换模型即可直接使用，无需手工改提示词。

### 4. 推理参数

设置页 → **通用**：

- **CPU 线程数** — `0` 为自动
- **GPU 加速** — `纯 CPU`（默认，任何机器都能跑）/ `全部交给 GPU`（需要独立显卡）

修改后应用会自动重新加载模型以生效。

## 硬件要求

| | 要求 |
| --- | --- |
| 最低 | 4GB 内存 · 2 核 CPU |
| 推荐 | 8GB 内存 · 4 核 CPU |
| 磁盘 | 约 2GB 可用空间（安装包 + 模型） |

首次加载模型约需数秒（从磁盘读入内存），之后常驻内存，即时响应。
TranslateGemma 4B 建议 8GB 以上内存。

## 构建安装包

```bash
npm run dist:win     # Windows NSIS（x64 或 arm64，按命令行 --x64 / --arm64 决定）
npm run dist:mac     # macOS DMG + ZIP
npm run dist:linux   # Linux AppImage
npm run dist:all     # 当前平台全目标
```

产物输出到 `release/`。模型通过 `extraResources` 打包进 `resources/models/`。

> ⚠️ **Windows 必须按架构单独出包。** NSIS 编译器会把整个 payload mmap 进 32 位文件偏移
> （约 2GB 上限），1.1GB 的模型 + 应用合并成双架构包会直接触发
> `Internal compiler error #12345: error mmapping file ... is out of range`。
> 因此 `electron-builder.yml` 中不写死 `arch`，由命令行 `--win --x64` / `--win --arm64` 决定。

### macOS 未签名说明

macOS 产物**不进行代码签名与公证**。首次打开时：

1. 右键点击 `.app` / `.dmg` → 选择「打开」
2. 在弹出的对话框中点击「打开」
3. 或前往「系统设置 → 隐私与安全性」点击「仍要打开」

## GitHub Actions 自动编译

仓库内置三个工作流，无需任何配置：

| 工作流 | 触发条件 | 产物 |
| --- | --- | --- |
| `build.yml` | push 到 `main` / PR / 手动触发 | 各平台安装包，作为 workflow artifact |
| `release.yml` | 推送 `v*` tag | 各平台安装包 + 自动创建 GitHub Release |
| `pages.yml` | push 到 `main`（`site/` 变更时） | 部署官方宣发站点到 GitHub Pages |

支持的构建矩阵：

- Windows x64 / ARM64
- macOS x64 / ARM64（Apple Silicon）
- Linux x64

CI 会在打包前自动执行 `npm run model:pull`，因此**发布出去的安装包已内置模型**。

发布只需：

```bash
git tag v0.1.1
git push origin v0.1.1
```

## 项目结构

```
src/
├── main/
│   ├── index.js          主进程入口（托盘、快捷键、模型预加载）
│   ├── local-engine.js   本地推理引擎（node-llama-cpp 封装）
│   ├── model-adapter.js  模型适配层（Hy-MT2 / TranslateGemma 提示词分派）
│   ├── model-manager.js  模型查找（内置/用户/项目目录）
│   ├── model-downloader.js 模型下载（断点续传）
│   ├── translator.js     翻译编排（长文本分段、错误处理）
│   └── ...
├── preload/     受限 API 桥接（contextIsolation + sandbox）
├── renderer/
│   ├── popup/   译卡悬浮窗
│   └── settings/设置页
└── shared/      主/渲染共用的常量与默认值

site/           GitHub Pages 宣发站点（中英双语）
```

安全基线：`contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`、
CSP 限制、所有 IPC 频道白名单化。

## 开发

```bash
npm test          # 本地推理集成测试（需 models/ 下有模型文件）
npm run test:ui   # 译卡 UI 测试（验证关闭按钮等交互）
npm run icons     # 重新生成应用图标
npm run model:pull  # 下载翻译模型
```

## 路线图

- [x] v1：划词取词 + 流式译卡 + 本地模型 + 设置页
- [x] v1：移除历史记录，零存储轻量化
- [x] v1：TranslateGemma 4B 适配与下载
- [ ] v2：原生取词钩子（选中即弹，无需快捷键）
- [ ] v2：PDF 划词、OCR 图片取词
- [ ] v2：更多 GGUF 翻译模型适配与自动量化

## License

MIT
