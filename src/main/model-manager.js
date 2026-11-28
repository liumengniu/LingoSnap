const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

/**
 * 模型目录管理。
 *
 * 模型查找优先级：
 * 1. 打包内置目录  resources/models      —— 随安装包分发（首选）
 * 2. 用户数据目录  userData/models       —— 用户自行放入 / 应用内下载
 * 3. 开发模式项目目录 <repo>/models       —— 开发调试用
 */

/** 打包后的内置模型目录。 */
function bundledModelsDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'models')
    : path.join(__dirname, '..', '..', 'models');
}

/** 用户模型目录（可写，用于下载与用户自备模型）。 */
function userModelsDir() {
  return path.join(app.getPath('userData'), 'models');
}

/** 开发模式下的项目模型目录。 */
function devModelsDir() {
  return path.join(__dirname, '..', '..', 'models');
}

/** 全部候选模型目录，按优先级排列。 */
function modelDirs() {
  const dirs = [bundledModelsDir(), userModelsDir()];
  if (!app.isPackaged) dirs.push(devModelsDir());
  // 去重
  return [...new Set(dirs)];
}

/**
 * 列出所有可用模型。
 * @returns {Array<{name:string,path:string,size:number,modified:number,source:'bundled'|'user'}>}
 */
function listModels() {
  const out = [];
  for (const dir of modelDirs()) {
    if (!fs.existsSync(dir)) continue;
    let files;
    try {
      files = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const file of files) {
      if (!file.toLowerCase().endsWith('.gguf')) continue;
      const full = path.join(dir, file);
      try {
        const st = fs.statSync(full);
        if (!st.isFile()) continue;
        out.push({
          name: file,
          path: full,
          size: st.size,
          modified: st.mtimeMs,
          source: dir === bundledModelsDir() ? 'bundled' : 'user',
          // 只有下载到用户目录的模型才能删除，内置模型不可动
          deletable: isDeletable(full),
        });
      } catch {
        /* 忽略无法访问的文件 */
      }
    }
  }
  // 内置模型优先，其次按修改时间倒序
  out.sort((a, b) => {
    if (a.source !== b.source) return a.source === 'bundled' ? -1 : 1;
    return b.modified - a.modified;
  });
  return out;
}

/**
 * 解析模型文件路径。
 * 接受绝对路径，或在候选目录中按文件名查找。
 */
function resolveModelPath(modelPathOrName) {
  if (!modelPathOrName) return null;

  // 绝对路径且存在
  if (path.isAbsolute(modelPathOrName) && fs.existsSync(modelPathOrName)) {
    return modelPathOrName;
  }

  // 在候选目录中按名称查找
  for (const dir of modelDirs()) {
    const candidate = path.join(dir, path.basename(modelPathOrName));
    if (fs.existsSync(candidate)) return candidate;
  }

  return null;
}

/** 确保用户模型目录存在并返回路径。 */
function ensureUserModelsDir() {
  const dir = userModelsDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * 判断模型文件是否可删除。
 *
 * 只有「用户模型目录」下的文件可以删除：
 * - 内置模型属于安装包内容，删除后无法恢复
 * - 项目目录（开发模式）里的模型是开发者自己的文件，不应被应用删掉
 *
 * 同时要求是 .gguf 文件，避免误删同目录下的其它文件。
 *
 * @param {string} modelPath
 * @returns {boolean}
 */
function isDeletable(modelPath) {
  if (!modelPath) return false;
  const resolved = resolveModelPath(modelPath);
  if (!resolved) return false;
  if (!resolved.toLowerCase().endsWith('.gguf')) return false;

  const dir = userModelsDir();
  const rel = path.relative(dir, resolved);
  // 必须真的位于用户模型目录内部（防止 ../ 越界）
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return false;
  return true;
}

/**
 * 删除本地模型文件（仅限用户模型目录下的 .gguf）。
 *
 * 同时清理下载过程中的 .part 临时文件。
 *
 * @param {string} modelPath
 * @returns {{ok:boolean, error?:string, freed?:number}}
 */
function deleteModel(modelPath) {
  const resolved = resolveModelPath(modelPath);
  if (!resolved) return { ok: false, error: '模型文件不存在' };
  if (!isDeletable(resolved)) {
    return { ok: false, error: '内置模型不可删除，只能删除下载到用户目录的模型' };
  }

  let freed = 0;
  try {
    freed = fs.statSync(resolved).size;
    fs.unlinkSync(resolved);
  } catch (err) {
    return { ok: false, error: String(err?.message ?? err) };
  }

  // 清理残留的下载临时文件
  const part = `${resolved}.part`;
  try {
    if (fs.existsSync(part)) {
      freed += fs.statSync(part).size;
      fs.unlinkSync(part);
    }
  } catch {
    /* ignore */
  }

  return { ok: true, freed, path: resolved };
}

/** 人类可读的体积。 */
function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

module.exports = {
  bundledModelsDir,
  userModelsDir,
  devModelsDir,
  modelDirs,
  listModels,
  resolveModelPath,
  ensureUserModelsDir,
  isDeletable,
  deleteModel,
  formatBytes,
};
