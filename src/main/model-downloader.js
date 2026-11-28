const fs = require('node:fs');
const path = require('node:path');
const { net } = require('electron');
const modelManager = require('./model-manager');

/**
 * 模型下载器。
 *
 * 支持断点续传（HTTP Range）与进度上报，用户可在设置页点击下载。
 * 下载完成后写入用户模型目录，不覆盖内置模型。
 */

/** 内置推荐模型清单（HuggingFace 直链）。 */
const MODEL_CATALOG = [
  {
    id: 'hymt2-q4km',
    name: 'Hy-MT2 1.8B Q4_K_M',
    file: 'Hy-MT2-1.8B-Q4_K_M.gguf',
    url: 'https://huggingface.co/tencent/Hy-MT2-1.8B-GGUF/resolve/main/Hy-MT2-1.8B-Q4_K_M.gguf',
    size: 1080.6 * 1024 * 1024,
    description: '腾讯混元翻译模型 1.8B，4bit 量化。质量与体积平衡，推荐。',
  },
  {
    id: 'hymt2-q6k',
    name: 'Hy-MT2 1.8B Q6_K',
    file: 'Hy-MT2-1.8B-Q6_K.gguf',
    url: 'https://huggingface.co/tencent/Hy-MT2-1.8B-GGUF/resolve/main/Hy-MT2-1.8B-Q6_K.gguf',
    size: 1536 * 1024 * 1024,
    description: '6bit 量化，质量更高，体积与内存占用更大。',
  },
  {
    id: 'hymt2-q8',
    name: 'Hy-MT2 1.8B Q8_0',
    file: 'Hy-MT2-1.8B-Q8_0.gguf',
    url: 'https://huggingface.co/tencent/Hy-MT2-1.8B-GGUF/resolve/main/Hy-MT2-1.8B-Q8_0.gguf',
    size: 1792 * 1024 * 1024,
    description: '8bit 量化，最高质量，适合内存充足的机器。',
  },
  {
    id: 'translategemma-4b-iq4xs',
    name: 'TranslateGemma 4B IQ4_XS',
    file: 'translategemma-4b-it.IQ4_XS.gguf',
    url: 'https://huggingface.co/mradermacher/translategemma-4b-it-GGUF/resolve/main/translategemma-4b-it.IQ4_XS.gguf',
    size: 2174 * 1024 * 1024,
    description:
      '谷歌 TranslateGemma 4B（最小的翻译模型），IQ4_XS 量化，体积最小。需 8GB 以上内存，支持 55 种语言。',
    optional: true,
  },
  {
    id: 'translategemma-4b-q4km',
    name: 'TranslateGemma 4B Q4_K_M',
    file: 'translategemma-4b-it.Q4_K_M.gguf',
    url: 'https://huggingface.co/mradermacher/translategemma-4b-it-GGUF/resolve/main/translategemma-4b-it.Q4_K_M.gguf',
    size: 2374.6 * 1024 * 1024,
    description:
      '谷歌 TranslateGemma 4B，Q4_K_M 量化，质量与速度平衡。需 8GB 以上内存，支持 55 种语言。',
    optional: true,
  },
];

/** 进行中的下载任务（按模型 id 索引）。 */
const downloads = new Map();

/**
 * 下载模型（支持断点续传）。
 * @param {string} id 目录中的模型 id
 * @param {(p:{received:number,total:number,progress:number})=>void} onProgress
 */
function downloadModel(id, onProgress) {
  const entry = MODEL_CATALOG.find((m) => m.id === id);
  if (!entry) return Promise.reject(new Error(`未知模型：${id}`));

  if (downloads.has(id)) return downloads.get(id).promise;

  const dir = modelManager.ensureUserModelsDir();
  const dest = path.join(dir, entry.file);
  const temp = `${dest}.part`;

  const task = runDownload(entry, dest, temp, onProgress);
  downloads.set(id, task);

  task.promise.finally(() => downloads.delete(id));
  return task.promise;
}

function runDownload(entry, dest, temp, onProgress) {
  let request;
  const promise = new Promise((resolve, reject) => {
    // 断点续传：读取已下载的部分
    let startByte = 0;
    if (fs.existsSync(temp)) {
      try {
        startByte = fs.statSync(temp).size;
      } catch {
        startByte = 0;
      }
    }

    request = net.request({
      method: 'GET',
      url: entry.url,
      headers: { 'User-Agent': 'LingoSnap/0.1.0' },
    });

    if (startByte > 0) request.setHeader('Range', `bytes=${startByte}-`);

    let received = startByte;
    let total = entry.size || 0;
    let lastProgress = -1;
    let stream = null;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      try {
        stream?.destroy();
      } catch {
        /* ignore */
      }
      reject(err);
    };

    request.on('response', (res) => {
      const status = res.statusCode;

      // 服务器不支持续传 → 从头开始
      if (status === 416) {
        try {
          fs.unlinkSync(temp);
        } catch {
          /* ignore */
        }
        request.destroy();
        const retry = runDownload(entry, dest, temp, onProgress);
        resolve(retry.promise);
        return;
      }

      if (status !== 200 && status !== 206) {
        fail(new Error(`下载失败：HTTP ${status}`));
        return;
      }

      const len = res.headers['content-length'];
      if (len) {
        total = parseInt(len, 10) + (status === 206 ? startByte : 0);
      }

      stream = fs.createWriteStream(temp, { flags: 'a' });

      res.on('data', (chunk) => {
        received += chunk.length;
        const progress = total ? Math.min(100, Math.round((received / total) * 100)) : 0;
        if (progress - lastProgress >= 2 || progress === 100) {
          lastProgress = progress;
          onProgress?.({ received, total, progress });
        }
        if (stream && !stream.destroyed) {
          const canWrite = stream.write(chunk);
          if (!canWrite) {
            res.pause();
            stream.once('drain', () => res.resume());
          }
        }
      });

      res.on('end', () => {
        if (!stream) return;
        stream.end();
        stream.close(() => {
          if (settled) return;
          settled = true;
          try {
            fs.renameSync(temp, dest);
          } catch (err) {
            reject(new Error(`保存模型失败：${err.message}`));
            return;
          }
          onProgress?.({ received, total: received, progress: 100 });
          resolve({ ok: true, path: dest, name: entry.file, size: received });
        });
      });

      res.on('error', fail);
    });

    request.on('error', fail);
    request.end();
  });

  return { promise, abort: () => request?.abort() };
}

/** 取消下载。 */
function cancelDownload(id) {
  const task = downloads.get(id);
  if (!task) return false;
  task.abort();
  downloads.delete(id);
  return true;
}

module.exports = { downloadModel, cancelDownload, MODEL_CATALOG };
