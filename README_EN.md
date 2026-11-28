# LingoSnap

> Open-source desktop client for selection-based translation · **Fully local inference** · MIT License
>
> [中文](./README.md) · [Promo site](https://liumengniu.github.io/LingoSnap/)

Select any text and a translation card pops up instantly. **Every translation runs on your own
machine** — no network calls, no API key, no per-token billing, and your selected text never
leaves the device.

![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=9FE8BF)
![License](https://img.shields.io/badge/license-MIT-green)
![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)

[![Release](https://img.shields.io/github/v/release/liumengniu/LingoSnap?label=Download)](https://github.com/liumengniu/LingoSnap/releases/latest)

---

## Download a prebuilt installer

Grab it from the **[Releases page](https://github.com/liumengniu/LingoSnap/releases/latest)**:

| Platform | File | Notes |
| --- | --- | --- |
| Windows x64 | `LingoSnap-*-x64-setup.exe` | NSIS installer, custom install directory supported |
| macOS Apple Silicon | `LingoSnap-*-arm64.dmg` | M-series chips |
| macOS Intel | `LingoSnap-*-x64.dmg` | Intel Macs |
| Linux x64 | `LingoSnap-*.AppImage` | No installation needed |

> **Why is the installer 1.4GB?** It bundles the **1.1GB translation model** (Tencent Hy-MT2 1.8B,
> Q4_K_M). Install it and it just works — no model download, no API key, works offline.
>
> **First run on Windows** shows a "Windows protected your PC" prompt — normal for unsigned
> installers. Click "More info" → "Run anyway".
>
> macOS builds are unsigned: allow them via System Settings → Privacy & Security → "Open Anyway".

---

## Screenshots

**Translation card** — select text anywhere and the card pops up at your cursor, streaming the translation word by word:

![Translation card](./docs/images/popup-card.png)

**Settings · Translation model** — installed models, one-click downloads and disk usage at a glance:

![Settings - Translation model](./docs/images/settings-model.png)

**Settings · General** — target language, theme and inference options (threads / GPU offloading):

![Settings - General](./docs/images/settings-general.png)

**Settings · Shortcut** — click the field and press your combination to record it:

![Settings - Shortcut](./docs/images/settings-shortcut.png)

---

## Why local models

Almost every selection-translation tool on the market goes through a cloud API — which means
you either pay for it or accept uploading your text.

LingoSnap takes the other route:

| | Cloud API tools | LingoSnap |
| --- | --- | --- |
| Cost | Pay-per-token / subscription | **Completely free** |
| Privacy | Selected text uploaded to a server | **Text never leaves the machine** |
| Network | Must be online | **Works fully offline** |
| Speed | Depends on network & queueing | **Local inference, sub-second feel** |
| API key | Sign up and configure | **Not needed** |

Models are based on the open weights of [Tencent Hy-MT2 1.8B](https://huggingface.co/tencent/Hy-MT2-1.8B-GGUF),
executed on CPU via [node-llama-cpp](https://github.com/withcatai/node-llama-cpp).
The translation model **ships inside the installer** — install it and it just works, no configuration.

---

## Features

- **Selection hotkey** — a global shortcut grabs the selection; the card pops up at your cursor without stealing focus
- **Streaming output** — the translation renders word by word as it is generated
- **Fully offline** — bundled Hy-MT2 model; zero API, zero cost, zero data leakage
- **Swap models** — download quantized Hy-MT2 / TranslateGemma builds from the settings page, or drop in any GGUF file
- **Many languages** — switch the target language and retranslate instantly
- **Speak it** — Web Speech API based read-aloud
- **Zero storage** — no translation history is kept; open it and use it, nothing is logged
- **Optional GPU** — CPU-only by default for maximum compatibility, switch to GPU acceleration when available
- **Light & dark themes** — follow the system, or pick manually
- **Tray resident** — launch at login, cross-platform

## Getting started

### 1. Run from source

```bash
npm install
npm run model:pull   # downloads the translation model into models/ (~1GB; CI does this automatically)
npm run build        # bundles to dist/ with esbuild
npm start            # launches Electron
```

Development mode (auto-rebuild):

```bash
npm run dev          # watches files and rebuilds
```

> Model files are not in the Git repository (too large). `npm run model:pull` fetches
> `Hy-MT2-1.8B-Q4_K_M.gguf` from Hugging Face; you can also drop in any `.gguf` file yourself.

### 2. Use it

Select text in any application and press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd>
(<kbd>⌘</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> on macOS). The card appears at your cursor.

| Shortcut | Action |
| --- | --- |
| <kbd>Ctrl/⌘</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> | Select & translate |
| <kbd>Esc</kbd> | Dismiss the card |
| <kbd>Ctrl/⌘</kbd>+<kbd>C</kbd> | Copy the translation |
| <kbd>⌘</kbd>+<kbd>S</kbd> | Read the translation aloud |

> The hotkey can be re-recorded directly in the settings page.

### 3. Swap the model

Settings → **Translation model**:

- **Installed models** — every GGUF in the bundled and user directories; click "Use" to switch
- **Download models** — Hy-MT2 Q4_K_M / Q6_K / Q8_0, plus
  [TranslateGemma 4B](https://huggingface.co/google/translategemma-4b-it) (Google's smallest
  translation model, in IQ4_XS / Q4_K_M, covering 55 languages) — all with resumable downloads
- **Pick local file / Open models folder** — bring your own GGUF translation model

Model lookup priority: **bundled directory → user data directory → project directory**.

> **About TranslateGemma**: this family uses Google's official Jinja chat template and requires
> the user message to be a structured list with exactly one element carrying `source_lang_code` /
> `target_lang_code` (ISO 639-1 codes). LingoSnap ships that adaptation in
> `src/main/model-adapter.js`, so switching models just works — no prompt tweaking required.

### 4. Inference settings

Settings → **General**:

- **CPU threads** — `0` means automatic
- **GPU acceleration** — `CPU only` (default, runs anywhere) / `Offload everything to GPU` (needs a dedicated GPU)

Changing these reloads the model automatically.

## Hardware requirements

| | Requirement |
| --- | --- |
| Minimum | 4GB RAM · 2 CPU cores |
| Recommended | 8GB RAM · 4 CPU cores |
| Disk | ~2GB free (installer + model) |

Loading the model takes a few seconds the first time (reading it from disk into memory); it then
stays resident for instant response. TranslateGemma 4B is best with 8GB+ RAM.

## Building installers

```bash
npm run dist:win     # Windows NSIS (x64 or arm64, decided by --x64 / --arm64)
npm run dist:mac     # macOS DMG + ZIP
npm run dist:linux   # Linux AppImage
npm run dist:all     # all targets for the current platform
```

Output goes to `release/`. The model is bundled into `resources/models/` via `extraResources`.

> ⚠️ **Windows must be packaged per architecture.** The NSIS compiler mmaps the entire payload
> into 32-bit file offsets (~2GB limit); combining a 1.1GB model with the app in a dual-arch
> build triggers `Internal compiler error #12345: error mmapping file ... is out of range`.
> That is why `electron-builder.yml` does not hardcode `arch` — the CLI flag decides.

### macOS unsigned builds

macOS artifacts are **not code-signed and not notarized**. On first launch:

1. Right-click the `.app` / `.dmg` → choose "Open"
2. Click "Open" in the dialog that appears
3. Or go to System Settings → Privacy & Security → click "Open Anyway"

## GitHub Actions

Three workflows are included, no configuration required:

| Workflow | Trigger | Artifact |
| --- | --- | --- |
| `build.yml` | push to `main` / PR / manual | installers per platform, as workflow artifacts |
| `release.yml` | pushing a `v*` tag | installers per platform + an automatic GitHub Release |
| `pages.yml` | push to `main` (when `site/` changes) | deploys the promo site to GitHub Pages |

Supported build matrix:

- Windows x64 / ARM64
- macOS x64 / ARM64 (Apple Silicon)
- Linux x64

CI runs `npm run model:pull` before packaging, so **the published installers already include the model**.

To publish:

```bash
git tag v0.1.1
git push origin v0.1.1
```

## Project layout

```
src/
├── main/
│   ├── index.js          main process entry (tray, hotkey, model preloading)
│   ├── local-engine.js   local inference engine (node-llama-cpp wrapper)
│   ├── model-adapter.js  model adapter (Hy-MT2 / TranslateGemma prompt dispatch)
│   ├── model-manager.js  model lookup (bundled / user / project dirs)
│   ├── model-downloader.js model download with resume support
│   ├── translator.js     translation orchestration (chunking, error handling)
│   └── ...
├── preload/     restricted API bridge (contextIsolation + sandbox)
├── renderer/
│   ├── popup/   floating translation card
│   └── settings/ settings page
└── shared/      constants and defaults shared by main/renderer

site/           GitHub Pages promo site (bilingual)
```

Security baseline: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`,
a restrictive CSP, and an allow-list for every IPC channel.

## Development

```bash
npm test          # local inference integration test (needs a model in models/)
npm run test:ui   # translation card UI test (verifies the close button etc.)
npm run icons     # regenerate the app icons
npm run model:pull  # download the translation model
```

## Roadmap

- [x] v1: selection hotkey + streaming card + local model + settings page
- [x] v1: removed history, zero-storage lightweight build
- [x] v1: TranslateGemma 4B support and download
- [ ] v2: native selection hooks (pop up on selection, no hotkey needed)
- [ ] v2: PDF selection and OCR image translation
- [ ] v2: broader GGUF translation model support and automatic quantization

## License

MIT
