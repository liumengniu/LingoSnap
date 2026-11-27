# LingoSnap

> 开源划词翻译桌面客户端 · 基于开源 AI 模型 · MIT License

选中任意文本，一键弹出译卡。基于 **Electron 45** 构建，支持 Windows / macOS / Linux，
通过 GitHub Actions 自动编译多平台安装包。

![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=9FE8BF)
![License](https://img.shields.io/badge/license-MIT-green)
![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)

---

## 功能

- **划词取词** — 全局快捷键取词，译卡跟随鼠标弹出
- **流式翻译** — SSE 逐字输出，实时看到译文
- **模型自由** — 兼容所有 OpenAI 协议后端（Ollama / LM Studio / llama.cpp / vLLM / 云端 API）
- **多语言** — 一键切换目标语言并即时重译
- **朗读** — 基于 Web Speech API 的语音播报
- **历史记录** — 最近 50 条翻译，随时回看与删除
- **深浅主题** — 跟随系统，或手动指定
- **常驻托盘** — 开机自启，跨平台

## 快速开始

### 1. 准备模型服务

LingoSnap **不捆绑任何模型文件**，请自备一个推理后端。推荐 [Ollama](https://ollama.com)：

```bash
# 安装 Ollama 后，拉取一个开源翻译模型
ollama pull qwen2.5:7b
```

其他可选后端：

| 后端 | Base URL |
| --- | --- |
| Ollama | `http://127.0.0.1:11434/v1` |
| LM Studio | `http://127.0.0.1:1234/v1` |
| llama.cpp server | `http://127.0.0.1:8080/v1` |
| vLLM | `http://127.0.0.1:8000/v1` |

### 2. 从源码运行

```bash
npm install
npm run build     # esbuild 打包到 dist/
npm start         # 启动 Electron
```

开发模式（自动重建）：

```bash
npm run dev       # 监听文件变化并重建
```

### 3. 配置

首次启动会自动打开设置页：

1. 填写 **Base URL**（如 `http://127.0.0.1:11434/v1`）
2. 填写 **模型名称**（如 `qwen2.5:7b`）
3. 点击 **测试连接** 确认连通（会列出可用模型，点击即可选用）
4. 选择 **目标语言**，保存

### 4. 使用

在任意应用中选中文字，按下 <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd>
（macOS 为 <kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd>），译卡即在鼠标位置弹出。

| 快捷键 | 作用 |
| --- | --- |
| <kbd>Ctrl/⌘</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> | 取词并翻译 |
| <kbd>Esc</kbd> | 关闭译卡 |
| <kbd>Ctrl/⌘</kbd>+<kbd>C</kbd> | 复制译文 |
| <kbd>⌘</kbd>+<kbd>S</kbd> | 朗读译文 |

> 快捷键可在设置页点击输入框后直接录制。

## 构建安装包

```bash
npm run dist:win     # Windows NSIS (x64 + arm64)
npm run dist:mac     # macOS DMG + ZIP (x64 + arm64)
npm run dist:linux   # Linux AppImage
npm run dist:all     # 当前平台全目标
```

产物输出到 `release/`。

### macOS 未签名说明

macOS 产物**不进行代码签名与公证**。首次打开时：

1. 右键点击 `.app` / `.dmg` → 选择「打开」
2. 在弹出的对话框中点击「打开」
3. 或前往「系统设置 → 隐私与安全性」点击「仍要打开」

## GitHub Actions 自动编译

仓库内置两个工作流，无需任何配置：

| 工作流 | 触发条件 | 产物 |
| --- | --- | --- |
| `build.yml` | push 到 `main` / PR / 手动触发 | 各平台安装包，作为 workflow artifact |
| `release.yml` | 推送 `v*` tag | 各平台安装包 + 自动创建 GitHub Release |

支持的构建矩阵：

- Windows x64 / ARM64
- macOS x64 / ARM64（Apple Silicon）
- Linux x64

发布只需：

```bash
git tag v0.1.0
git push origin v0.1.0
```

## 项目结构

```
src/
├── main/        主进程：窗口、托盘、快捷键、翻译服务、IPC
├── preload/     受限 API 桥接（contextIsolation + sandbox）
├── renderer/
│   ├── popup/   译卡悬浮窗
│   └── settings/设置页
└── shared/      主/渲染共用的常量与默认值
```

安全基线：`contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`、
CSP 限制、所有 IPC 频道白名单化。

## 开发

```bash
npm test          # 翻译服务集成测试（无需模型服务，内置 mock）
npm run mock      # 启动本地 mock 模型服务（:11434）
npm run icons     # 重新生成应用图标
```

## 路线图

- [x] v1：划词取词 + 流式译卡 + 设置页 + 历史记录
- [ ] v2：原生取词钩子（选中即弹，无需快捷键）
- [ ] v2：PDF 划词、OCR 图片取词
- [ ] v2：历史云同步、插件系统

详细设计见 [docs/PLAN.md](docs/PLAN.md)。

## License

[MIT](LICENSE) © LingoSnap Contributors
