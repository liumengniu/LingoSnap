const { LANGUAGES } = require('../../shared/settings');

const $ = (id) => document.getElementById(id);

const el = {
  baseUrl: $('baseUrl'),
  model: $('model'),
  apiKey: $('apiKey'),
  testBtn: $('testBtn'),
  testResult: $('testResult'),
  modelList: $('modelList'),
  modelChips: $('modelChips'),
  targetLang: $('targetLang'),
  sourceLang: $('sourceLang'),
  theme: $('theme'),
  autoTranslate: $('autoTranslate'),
  floatOnTop: $('floatOnTop'),
  launchAtLogin: $('launchAtLogin'),
  requestTimeoutMs: $('requestTimeoutMs'),
  hotkey: $('hotkey'),
  historyList: $('historyList'),
  historyEmpty: $('historyEmpty'),
  historyCount: $('historyCount'),
  clearHistoryBtn: $('clearHistoryBtn'),
  appVer: $('appVer'),
  toast: $('toast'),
};

let settings = null;
let recording = false;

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

  await loadHistory();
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
  el.baseUrl.value = settings.baseUrl;
  el.model.value = settings.model;
  el.apiKey.value = settings.apiKey;
  el.targetLang.value = settings.targetLang;
  el.sourceLang.value = settings.sourceLang;
  el.theme.value = settings.theme;
  el.autoTranslate.checked = settings.autoTranslate;
  el.floatOnTop.checked = settings.floatOnTop;
  el.launchAtLogin.checked = settings.launchAtLogin;
  el.requestTimeoutMs.value = Math.round(settings.requestTimeoutMs / 1000);
  el.hotkey.value = settings.hotkey;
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
  el.baseUrl.addEventListener('input', () => save({ baseUrl: el.baseUrl.value.trim() }));
  el.model.addEventListener('input', () => save({ model: el.model.value.trim() }));
  el.apiKey.addEventListener('input', () => save({ apiKey: el.apiKey.value }));
  el.targetLang.addEventListener('change', () => save({ targetLang: el.targetLang.value }));
  el.sourceLang.addEventListener('change', () => save({ sourceLang: el.sourceLang.value }));
  el.theme.addEventListener('change', () => save({ theme: el.theme.value }));
  el.autoTranslate.addEventListener('change', () => save({ autoTranslate: el.autoTranslate.checked }));
  el.floatOnTop.addEventListener('change', () => save({ floatOnTop: el.floatOnTop.checked }));
  el.launchAtLogin.addEventListener('change', () => save({ launchAtLogin: el.launchAtLogin.checked }));
  el.requestTimeoutMs.addEventListener('change', () =>
    save({ requestTimeoutMs: Math.max(5, Number(el.requestTimeoutMs.value) || 30) * 1000 })
  );

  el.testBtn.addEventListener('click', testConnection);
  el.clearHistoryBtn.addEventListener('click', clearHistory);
}

/** 测试模型服务连接。 */
async function testConnection() {
  // 先同步保存当前输入
  await window.lingo.setSettings({
    baseUrl: el.baseUrl.value.trim(),
    model: el.model.value.trim(),
    apiKey: el.apiKey.value,
  });

  el.testBtn.disabled = true;
  el.testResult.className = 'test-result';
  el.testResult.textContent = '测试中…';

  const res = await window.lingo.testProvider();
  el.testBtn.disabled = false;

  el.testResult.className = 'test-result ' + (res.ok ? 'ok' : 'fail');
  el.testResult.textContent = res.ok ? '✓ ' + res.message : '✗ ' + res.message;

  if (res.models && res.models.length) {
    el.modelList.hidden = false;
    el.modelChips.innerHTML = '';
    for (const m of res.models) {
      const chip = document.createElement('button');
      chip.className = 'model-chip';
      chip.textContent = m;
      chip.title = '点击使用此模型';
      chip.addEventListener('click', () => {
        el.model.value = m;
        save({ model: m });
        toast(`已选择模型 ${m}`);
      });
      el.modelChips.appendChild(chip);
    }
  } else {
    el.modelList.hidden = true;
  }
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
    const mod = e.ctrlKey ? 'CommandOrControl' : e.metaKey ? 'CommandOrControl' : null;
    if (mod) parts.push(mod);
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');

    let key = e.key;
    if (['Control', 'Meta', 'Alt', 'Shift'].includes(key)) {
      // 只按下修饰键 → 继续录制
      recording = true;
      el.hotkey.value = '按下组合键…';
      return;
    }
    if (key === ' ') key = 'Space';
    else if (key.length === 1) key = key.toUpperCase();

    parts.push(key);
    const accel = parts.join('+');

    // 至少要有一个修饰键，避免与普通按键冲突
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

  // 点击即开始录制
  el.hotkey.addEventListener('click', () => {
    if (!recording) {
      recording = true;
      el.hotkey.value = '按下组合键…';
    }
  });
}

/** 加载历史记录。 */
async function loadHistory() {
  const items = await window.lingo.listHistory();
  el.historyCount.textContent = items.length;
  el.historyEmpty.hidden = items.length > 0;
  el.historyList.innerHTML = '';

  for (const item of items) {
    const div = document.createElement('div');
    div.className = 'history-item';

    const src = document.createElement('div');
    src.className = 'history-src';
    src.textContent = item.source;

    const tgt = document.createElement('div');
    tgt.className = 'history-tgt';
    tgt.textContent = item.target;

    const meta = document.createElement('div');
    meta.className = 'history-meta';

    const langTag = document.createElement('span');
    langTag.className = 'lang-tag';
    langTag.textContent = `${item.sourceLang === 'auto' ? '自动' : item.sourceLang} → ${item.targetLang}`;
    meta.appendChild(langTag);

    const time = document.createElement('span');
    time.textContent = new Date(item.createdAt).toLocaleString();
    meta.appendChild(time);

    const remove = document.createElement('button');
    remove.className = 'remove';
    remove.textContent = '删除';
    remove.addEventListener('click', async () => {
      await window.lingo.removeHistory(item.id);
      loadHistory();
    });
    meta.appendChild(remove);

    div.appendChild(src);
    div.appendChild(tgt);
    div.appendChild(meta);
    el.historyList.appendChild(div);
  }
}

/** 清空历史。 */
async function clearHistory() {
  if (!confirm('确定清空全部翻译历史？此操作不可撤销。')) return;
  await window.lingo.clearHistory();
  await loadHistory();
  toast('历史记录已清空');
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
  }, 2000);
}

init();
