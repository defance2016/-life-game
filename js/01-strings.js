/* 01-strings — i18n 容器 + zh-Hant / en 字典
 * 由 life-game.html 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。
 * 拆分前位置：life-game.html 第 1138-1863 行。 */
// ============================================================
// 國際化（i18n）：只影響「顯示」，不影響任何儲存的資料
// 徽章以 code 存、象限/子維度以 key 存，切換語言不會動到歷史紀錄。
// ============================================================
const LANG_KEY = 'life-game-v2:lang';
const SUPPORTED_LANGS = ['zh-Hant', 'en'];
// 字典容器：條目定義在 01-strings-zh.js / 01-strings-en.js（ZH / EN），
// 這兩個檔在載入時自行 Object.assign 進來（本檔不負責掛載，也不依賴排程 API）。
// 用 var 並掛到 window：後續字典檔（01-strings-zh/en.js）是獨立經典 script，
// 依賴 window.I18N 這個既有全域，才不會被 check-forward 當成前向引用。
var I18N = window.I18N = { 'zh-Hant': {}, 'en': {} };
let LANG = (() => {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved && SUPPORTED_LANGS.includes(saved)) return saved;
  return String(navigator.language || '').toLowerCase().startsWith('zh') ? 'zh-Hant' : 'en';
})();

function t(key, params){
  const pack = I18N[LANG] || I18N['zh-Hant'] || {};
  let raw = pack[key];
  if (raw == null) raw = (I18N['zh-Hant'] || {})[key];
  if (raw == null) return key;
  return params ? String(raw).replace(/\{(\w+)\}/g, (m, k) => (k in params ? params[k] : m)) : raw;
}

function setLang(v){
  if (!SUPPORTED_LANGS.includes(v)) return;
  localStorage.setItem(LANG_KEY, v);
  location.reload();
}

// 靜態 markup 翻譯：啟動時套用一次
function applyI18n(root = document){
  root.querySelectorAll('[data-i18n]').forEach(el => { if (!el.classList.contains('toggle')) el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  root.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
  root.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  // 收合按鈕恢復「展開/收合」文案（依目前展開狀態決定，切換語言後也正確）
  root.querySelectorAll('.toggle[data-toggle]').forEach(el => setToggleLabel(el));
  document.title = t('app.title');
  document.documentElement.lang = LANG;
  const sel = document.getElementById('langSelect');
  if (sel) sel.value = LANG;
}

// 收合按鈕文案：依目標區塊是否展開決定，並同步 aria-expanded
function setToggleLabel(toggleEl){
  if (!toggleEl) return;
  const sec = document.getElementById(toggleEl.dataset.toggle);
  const open = !!(sec && sec.classList.contains('open'));
  toggleEl.textContent = open ? t('toggle.close') : t('toggle.open');
  toggleEl.setAttribute('aria-expanded', open ? 'true' : 'false');
}

// ============================================================
// 字典（i18n）：完整覆蓋全介面（P1~P5）；任何新文案請同時補上 ZH / EN。
// 文字順序用 {param} 插值，中文/英文可各自調整語序。
// ZH 見 01-strings-zh.js、EN 見 01-strings-en.js（必須緊接本檔載入）。
// ============================================================
