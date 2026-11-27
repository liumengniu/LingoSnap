const { LANGUAGES } = require('../../shared/settings');

const $ = (id) => document.getElementById(id);

const el = {
  card: $('card'),
  sourceText: $('sourceText'),
  targetText: $('targetText'),
  status: $('status'),
  errorBox: $('errorBox'),
  errorMsg: $('errorMsg'),
  errorHint: $('errorHint'),
  retryBtn: $('retryBtn'),
  gotoSettingsBtn: $('gotoSettingsBtn'),
  copyBtn: $('copyBtn'),
  speakBtn: $('speakBtn'),
  closeBtn: $('closeBtn'),
  langSwitch: $('langSwitch'),
  skeleton: $('skeleton'),
};

const state = {
  sourceText: '',
  translated: '',
  targetLang: 'zh-CN',
  jobId: null,
  settings: null,
  speaking: false,
};

/**
 * 上报译卡实际高度，让主进程调整窗口尺寸。
 * 否则固定高度的窗口会裁掉底部操作栏（复制/朗读/关闭按钮）。
 */
let resizeRaf = null;
function reportHeight() {
  if (resizeRaf) cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = null;
    // 直接测量卡片元素：body 有 overflow:hidden，用 scrollHeight 不可靠
    const rect = el.card.getBoundingClientRect();
    const h = Math.ceil(rect.height);
    if (h > 0) window.lingo.reportHeight(h);
  });
}

async function init() {
  state.settings = await window.lingo.getSettings();
  state.targetLang = state.settings.targetLang;
  renderLangSwitch();

  window.lingo.onPopupContent(({ text }) => onNewContent(text));

  window.lingo.onChunk(({ id, delta }) => {
    if (id !== state.jobId) return;
    state.translated += delta;
    el.targetText.textContent = state.translated;
    el.targetText.scrollTop = el.targetText.scrollHeight;
    reportHeight();
  });

  window.lingo.onDone(({ id, text, elapsedMs }) => {
    if (id !== state.jobId) return;
    state.translated = text;
    el.targetText.textContent = text;
    el.targetText.classList.remove('streaming');
    el.status.textContent = `${(elapsedMs / 1000).toFixed(1)}s`;
    el.skeleton.hidden = true;
    el.copyBtn.disabled = false;
    el.speakBtn.disabled = false;
    reportHeight();
  });

  window.lingo.onError(({ id, message, hint }) => {
    if (id !== state.jobId) return;
    el.targetText.classList.remove('streaming');
    el.status.textContent = '';
    el.skeleton.hidden = true;
    el.errorBox.hidden = false;
    el.errorMsg.textContent = message;
    el.errorHint.textContent = hint || '';
    el.errorHint.hidden = !hint;
    reportHeight();
  });

  el.copyBtn.addEventListener('click', copyTranslation);
  el.speakBtn.addEventListener('click', toggleSpeak);
  el.closeBtn.addEventListener('click', close);
  el.retryBtn.addEventListener('click', () => startTranslate());
  el.gotoSettingsBtn.addEventListener('click', () => window.lingo.openSettings());
  window.addEventListener('keydown', onKeyDown);
  el.card.addEventListener('mousedown', (e) => e.stopPropagation());

  // 首次上报高度
  reportHeight();
}

async function onNewContent(text) {
  state.sourceText = text || '';
  state.translated = '';

  el.card.classList.toggle('has-content', Boolean(state.sourceText));
  el.sourceText.textContent = state.sourceText;
  el.targetText.textContent = '';
  el.errorBox.hidden = true;
  el.copyBtn.disabled = true;
  el.speakBtn.disabled = true;
  el.status.textContent = '';

  if (!state.sourceText) {
    el.card.classList.add('visible');
    reportHeight();
    return;
  }

  if (state.settings.autoTranslate) startTranslate();
  else {
    el.card.classList.add('visible');
    reportHeight();
  }
}

async function startTranslate() {
  if (!state.sourceText) return;
  if (state.jobId) await window.lingo.cancelTranslate(state.jobId);

  el.errorBox.hidden = true;
  el.targetText.textContent = '';
  el.targetText.classList.add('streaming');
  el.skeleton.hidden = false;
  el.status.textContent = '翻译中…';
  el.copyBtn.disabled = true;
  el.speakBtn.disabled = true;
  el.card.classList.add('visible');
  reportHeight();

  try {
    const { id } = await window.lingo.translate({
      text: state.sourceText,
      targetLang: state.targetLang,
    });
    state.jobId = id;
  } catch (err) {
    el.targetText.classList.remove('streaming');
    el.skeleton.hidden = true;
    el.status.textContent = '';
    el.errorBox.hidden = false;
    el.errorMsg.textContent = String((err && err.message) || err);
    el.errorHint.hidden = true;
    reportHeight();
  }
}

async function copyTranslation() {
  if (!state.translated) return;
  await window.lingo.copyText(state.translated);
  const label = el.copyBtn.querySelector('span');
  label.textContent = '已复制';
  setTimeout(() => {
    label.textContent = '复制';
  }, 1400);
}

function toggleSpeak() {
  if (!('speechSynthesis' in window)) return;

  if (state.speaking) {
    window.speechSynthesis.cancel();
    state.speaking = false;
    el.speakBtn.classList.remove('playing');
    return;
  }

  const utterance = new SpeechSynthesisUtterance(state.translated);
  const voice = state.settings && state.settings.ttsVoice;
  if (voice) {
    const v = window.speechSynthesis.getVoices().find((x) => x.name === voice);
    if (v) utterance.voice = v;
  }
  utterance.lang = state.targetLang;
  utterance.onend = () => {
    state.speaking = false;
    el.speakBtn.classList.remove('playing');
  };
  utterance.onerror = () => {
    state.speaking = false;
    el.speakBtn.classList.remove('playing');
  };

  window.speechSynthesis.speak(utterance);
  state.speaking = true;
  el.speakBtn.classList.add('playing');
}

function close() {
  window.lingo.hidePopup();
}

function onKeyDown(e) {
  const mod = e.ctrlKey || e.metaKey;

  if (e.key === 'Escape') {
    e.preventDefault();
    close();
    return;
  }
  if (mod && e.key.toLowerCase() === 'c') {
    e.preventDefault();
    copyTranslation();
    return;
  }
  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault();
    toggleSpeak();
  }
}

function renderLangSwitch() {
  el.langSwitch.innerHTML = '';
  const quick = ['zh-CN', 'en', 'ja', 'ko', 'fr', 'de'];
  const list = quick.filter((c) => LANGUAGES.some((l) => l.code === c));

  for (const code of list) {
    const lang = LANGUAGES.find((l) => l.code === code);
    const chip = document.createElement('button');
    chip.className = 'lang-chip' + (code === state.targetLang ? ' active' : '');
    chip.textContent = lang.short;
    chip.title = lang.label;
    chip.addEventListener('click', () => switchLang(code));
    el.langSwitch.appendChild(chip);
  }
}

async function switchLang(code) {
  if (code === state.targetLang) return;
  state.targetLang = code;
  renderLangSwitch();
  state.settings = await window.lingo.setSettings({ targetLang: code });
  if (state.sourceText) startTranslate();
}

init();
