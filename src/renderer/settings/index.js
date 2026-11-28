const { LANGUAGES } = require('../../shared/settings');

const $ = (id) => document.getElementById(id);

const el = {
  modelList: $('modelList'),
  modelEmpty: $('modelEmpty'),
  catalog: $('catalog'),
  pickFileBtn: $('pickFileBtn'),
  openFolderBtn: $('openFolderBtn'),
  reloadModelsBtn: $('reloadModelsBtn'),
  deleteModelBtn: $('deleteModelBtn'),
  deleteModal: $('deleteModal'),
  deleteModalBackdrop: $('deleteModalBackdrop'),
  deleteModelList: $('deleteModelList'),
  deleteModelEmpty: $('deleteModelEmpty'),
  deleteCancelBtn: $('deleteCancelBtn'),
  deleteConfirmBtn: $('deleteConfirmBtn'),
  engineStatus: $('engineStatus'),
  engineText: $('engineText'),
  targetLang: $('targetLang'),
  sourceLang: $('sourceLang'),
  theme: $('theme'),
  autoTranslate: $('autoTranslate'),
  floatOnTop: $('floatOnTop'),
  launchAtLogin: $('launchAtLogin'),
  threads: $('threads'),
  gpuLayers: $('gpuLayers'),
  hotkey: $('hotkey'),
  appVer: $('appVer'),
  toast: $('toast'),
};

let settings = null;
let recording = false;
const downloads = new Map();

/** 可删除的模型（来自用户目录），供删除对话框使用。 */
let deletableModels = [];
/** 删除对话框中当前选中的模型路径。 */
let deleteTarget = null;

/** 保存设置（防抖）。 */
let saveTimer = null;
function save(patch) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    settings = await window.lingo.setSettings(patch);
  }, 250);
}

async function init() {
  settings = await window.lingo.getSettings();

  const info = await window.lingo.getAppInfo();
  el.appVer.textContent = `v${info.version} · Electron ${info.electron}`;

  fillLangs();
  fillForm();

  bindTabs();
  bindForm();
  bindHotkeyRecorder();

  await loadModels();
  await loadCatalog();
  await refreshEngineStatus();

  // 引擎状态变化时实时刷新（如模型加载完成）
  window.lingo.onEngineStatus((st) => {
    applyEngineStatus(st);
  });

  window.lingo.onDownloadProgress(({ id, received, total, progress }) => {
    const item = downloads.get(id);
    if (!item) return;
    item.bar.style.background =
      `linear-gradient(90deg, var(--accent) ${progress}%, var(--bg-hover) ${progress}%)`;
    item.text.textContent = `${progress}% · ${formatBytes(received)} / ${formatBytes(total)}`;
  });
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/** 填充语言下拉。 */
function fillLangs() {
  const target = el.targetLang;
  const source = el.sourceLang;
  target.innerHTML = '';
  source.innerHTML = '';

  for (const lang of LANGUAGES) {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = lang.label;
    target.appendChild(opt);

    const opt2 = document.createElement('option');
    opt2.value = lang.code;
    opt2.textContent = lang.label;
    source.appendChild(opt2);
  }

  const auto = document.createElement('option');
  auto.value = 'auto';
  auto.textContent = '自动检测';
  source.insertBefore(auto, source.firstChild);
}

/** 用当前设置填充表单。 */
function fillForm() {
  el.targetLang.value = settings.targetLang;
  el.sourceLang.value = settings.sourceLang;
  el.theme.value = settings.theme;
  el.autoTranslate.checked = settings.autoTranslate;
  el.floatOnTop.checked = settings.floatOnTop;
  el.launchAtLogin.checked = settings.launchAtLogin;
  el.threads.value = settings.threads;
  el.gpuLayers.value = String(settings.gpuLayers);
  el.hotkey.value = settings.hotkey;
}

/** 加载本地模型列表。 */
async function loadModels() {
  const models = await window.lingo.listModels();
  el.modelList.innerHTML = '';
  el.modelEmpty.hidden = models.length > 0;

  const current = settings.modelPath;

  // 记住可删除的模型，供删除对话框使用
  deletableModels = models.filter((m) => m.deletable);

  for (const m of models) {
    const row = document.createElement('div');
    row.className = 'model-row';
    if (m.path === current) row.classList.add('active');

    const info = document.createElement('div');
    info.className = 'model-info';

    const name = document.createElement('div');
    name.className = 'model-name';
    name.textContent = m.name;

    const meta = document.createElement('div');
    meta.className = 'model-meta';
    meta.textContent = `${m.sizeText} · ${m.source === 'bundled' ? '内置' : '用户目录'}`;

    info.appendChild(name);
    info.appendChild(meta);

    const tag = document.createElement('span');
    tag.className = 'model-tag' + (m.source === 'bundled' ? ' bundled' : '');
    tag.textContent = m.source === 'bundled' ? '内置' : '本地';

    const use = document.createElement('button');
    use.className = 'btn btn-sm' + (m.path === current ? ' btn-primary' : '');
    use.textContent = m.path === current ? '使用中' : '使用';
    use.addEventListener('click', async () => {
      use.disabled = true;
      use.textContent = '加载中…';
      const res = await window.lingo.loadModel(m.path);
      if (res.ok) {
        toast('模型已加载');
        settings.modelPath = res.path;
        await loadModels();
        await refreshEngineStatus();
      } else {
        toast('加载失败：' + res.error);
        use.disabled = false;
        use.textContent = '使用';
      }
    });

    row.appendChild(info);
    row.appendChild(tag);
    row.appendChild(use);
    el.modelList.appendChild(row);
  }
}

/** 加载可下载模型目录。 */
async function loadCatalog() {
  const catalog = await window.lingo.getModelCatalog();
  el.catalog.innerHTML = '';

  for (const item of catalog) {
    const card = document.createElement('div');
    card.className = 'catalog-item';

    const head = document.createElement('div');
    head.className = 'catalog-head';

    const name = document.createElement('div');
    name.className = 'catalog-name';
    name.textContent = item.name;

    if (item.optional) {
      const tag = document.createElement('span');
      tag.className = 'catalog-tag';
      tag.textContent = '可选';
      name.appendChild(tag);
    }

    const size = document.createElement('span');
    size.className = 'catalog-size';
    size.textContent = item.sizeText;

    head.appendChild(name);
    head.appendChild(size);

    const desc = document.createElement('div');
    desc.className = 'catalog-desc';
    desc.textContent = item.description;

    const actions = document.createElement('div');
    actions.className = 'catalog-actions';

    const btn = document.createElement('button');
    btn.className = 'btn btn-sm';
    btn.textContent = '下载';

    const bar = document.createElement('div');
    bar.className = 'dl-bar';
    bar.style.background = 'var(--bg-hover)';

    const text = document.createElement('div');
    text.className = 'dl-text';

    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = '下载中…';
      downloads.set(item.id, { bar, text });

      const res = await window.lingo.downloadModel(item.id);
      downloads.delete(item.id);

      if (res.ok) {
        toast('模型下载完成，已自动启用');
        settings.modelPath = res.path;
        await loadModels();
        await refreshEngineStatus();
      } else {
        toast('下载失败：' + (res.error || '未知错误'));
      }
      btn.disabled = false;
      btn.textContent = '下载';
      bar.style.background = 'var(--bg-hover)';
      text.textContent = '';
    });

    actions.appendChild(btn);
    actions.appendChild(bar);
    actions.appendChild(text);

    card.appendChild(head);
    card.appendChild(desc);
    card.appendChild(actions);
    el.catalog.appendChild(card);
  }
}

/** 刷新引擎状态。 */
async function refreshEngineStatus() {
  const st = await window.lingo.getEngineStatus();
  applyEngineStatus(st);
}

/**
 * 应用引擎状态到界面。
 * @param {{state:string,message:string,modelPath?:string}} st
 */
function applyEngineStatus(st) {
  el.engineStatus.className = 'engine-status ' + st.state;
  let text = st.message;
  if (st.modelPath) {
    const name = st.modelPath.split(/[\\/]/).pop();
    text += ` · ${name}`;
  }
  el.engineText.textContent = text;
}

/** 标签页切换。 */
function bindTabs() {
  const items = document.querySelectorAll('.nav-item');
  const panels = document.querySelectorAll('.tab-panel');
  items.forEach((item) => {
    item.addEventListener('click', () => {
      items.forEach((i) => i.classList.remove('active'));
      panels.forEach((p) => p.classList.remove('active'));
      item.classList.add('active');
      const panel = document.querySelector(`[data-panel="${item.dataset.tab}"]`);
      if (panel) panel.classList.add('active');
    });
  });
}

/** 表单事件绑定。 */
function bindForm() {
  el.targetLang.addEventListener('change', () => save({ targetLang: el.targetLang.value }));
  el.sourceLang.addEventListener('change', () => save({ sourceLang: el.sourceLang.value }));
  el.theme.addEventListener('change', () => save({ theme: el.theme.value }));
  el.autoTranslate.addEventListener('change', () => save({ autoTranslate: el.autoTranslate.checked }));
  el.floatOnTop.addEventListener('change', () => save({ floatOnTop: el.floatOnTop.checked }));
  el.launchAtLogin.addEventListener('change', () => save({ launchAtLogin: el.launchAtLogin.checked }));
  el.threads.addEventListener('change', () =>
    save({ threads: Math.max(0, Number(el.threads.value) || 0) })
  );
  el.gpuLayers.addEventListener('change', () =>
    save({ gpuLayers: Number(el.gpuLayers.value) })
  );

  el.pickFileBtn.addEventListener('click', async () => {
    const res = await window.lingo.pickModelFile();
    if (res.ok) {
      settings.modelPath = res.path;
      toast('已选择模型：' + res.name);
      await loadModels();
      await refreshEngineStatus();
    }
  });

  el.openFolderBtn.addEventListener('click', () => window.lingo.openModelFolder());
  el.reloadModelsBtn.addEventListener('click', async () => {
    await loadModels();
    await loadCatalog();
    await refreshEngineStatus();
    toast('已刷新');
  });

  el.deleteModelBtn.addEventListener('click', openDeleteModal);
  el.deleteCancelBtn.addEventListener('click', closeDeleteModal);
  el.deleteModalBackdrop.addEventListener('click', closeDeleteModal);
  el.deleteConfirmBtn.addEventListener('click', confirmDelete);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !el.deleteModal.hidden) closeDeleteModal();
  });
}

/**
 * 打开「删除模型」对话框。
 * 大模型 GGUF 动辄数 GB，用户需要能主动回收磁盘空间。
 */
function openDeleteModal() {
  deleteTarget = null;
  el.deleteModelList.innerHTML = '';
  el.deleteConfirmBtn.disabled = true;

  if (!deletableModels.length) {
    el.deleteModelEmpty.hidden = false;
    el.deleteModelList.hidden = true;
    el.deleteModal.hidden = false;
    return;
  }

  el.deleteModelEmpty.hidden = true;
  el.deleteModelList.hidden = false;

  for (const m of deletableModels) {
    const item = document.createElement('div');
    item.className = 'modal-item';

    const info = document.createElement('div');
    info.className = 'modal-item-info';

    const name = document.createElement('div');
    name.className = 'modal-item-name';
    name.textContent = m.name;

    const meta = document.createElement('div');
    meta.className = 'modal-item-meta';
    meta.textContent = `${m.sizeText} · 可释放 ${m.sizeText}`;

    info.appendChild(name);
    info.appendChild(meta);
    item.appendChild(info);

    item.addEventListener('click', () => {
      deleteTarget = m.path;
      el.deleteModelList.querySelectorAll('.modal-item').forEach((n) => {
        n.classList.remove('selected');
      });
      item.classList.add('selected');
      el.deleteConfirmBtn.disabled = false;
    });

    el.deleteModelList.appendChild(item);
  }

  el.deleteModal.hidden = false;
}

function closeDeleteModal() {
  el.deleteModal.hidden = true;
  deleteTarget = null;
}

/** 执行删除。 */
async function confirmDelete() {
  if (!deleteTarget) return;
  const target = deleteTarget;
  el.deleteConfirmBtn.disabled = true;
  el.deleteConfirmBtn.textContent = '删除中…';

  const res = await window.lingo.deleteModel(target);
  el.deleteConfirmBtn.textContent = '删除';

  if (!res.ok) {
    toast('删除失败：' + (res.error || '未知错误'));
    closeDeleteModal();
    return;
  }

  closeDeleteModal();
  toast(`已删除模型，释放 ${res.freedText || '部分'} 空间`);
  await loadModels();
  await refreshEngineStatus();
}

/** 快捷键录制。 */
function bindHotkeyRecorder() {
  el.hotkey.addEventListener('keydown', (e) => {
    e.preventDefault();
    e.stopPropagation();

    if (!recording) {
      recording = true;
      el.hotkey.value = '按下组合键…';
      el.hotkey.focus();
      return;
    }

    recording = false;

    const parts = [];
    const mod = e.ctrlKey || e.metaKey ? 'CommandOrControl' : null;
    if (mod) parts.push(mod);
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');

    let key = e.key;
    if (['Control', 'Meta', 'Alt', 'Shift'].includes(key)) {
      recording = true;
      el.hotkey.value = '按下组合键…';
      return;
    }
    if (key === ' ') key = 'Space';
    else if (key.length === 1) key = key.toUpperCase();

    parts.push(key);
    const accel = parts.join('+');

    if (!mod && !e.altKey && !e.shiftKey) {
      toast('快捷键需要包含 Ctrl / ⌘ / Alt / Shift');
      el.hotkey.value = settings.hotkey;
      return;
    }

    el.hotkey.value = accel;
    save({ hotkey: accel });
    toast(`快捷键已设为 ${accel}`);
  });

  el.hotkey.addEventListener('blur', () => {
    if (recording) {
      recording = false;
      el.hotkey.value = settings.hotkey;
    }
  });

  el.hotkey.addEventListener('click', () => {
    if (!recording) {
      recording = true;
      el.hotkey.value = '按下组合键…';
    }
  });
}

/** 轻提示。 */
let toastTimer = null;
function toast(msg) {
  el.toast.textContent = msg;
  el.toast.hidden = false;
  requestAnimationFrame(() => el.toast.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.remove('show');
    setTimeout(() => (el.toast.hidden = true), 200);
  }, 2600);
}

init();


