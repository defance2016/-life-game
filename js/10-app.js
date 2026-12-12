/* 10-app — 區塊收合、分頁、引導、訊息、PWA、初始化、可訪問性
 * 由 life-game.html 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。
 * 拆分前位置：life-game.html 第 5238-5599 行。 */

// ============ 區塊收合 ============
function toggleSec(id){
  const el = document.getElementById(id);
  if(!el) return;
  el.classList.toggle('open');
  setToggleLabel(el.closest('.card')?.querySelector('.toggle'));
  syncA11yState();
  // 展開打卡時若有今天的記錄 → 回填以便編輯
  if(id === 'checkin' && el.classList.contains('open')) prefillTodayCheckin();
  // 展開的卡片可能在別的 tab（如引導跳轉）→ 確保它在可見 tab
  if(el.classList.contains('open')) activateCardTab(el.closest('.card'));
}

// ============ 底部導航：卡片分頁切換 ============
const TAB_KEY = 'life-game-v2:tab';
const TAB_TARGETS = ['today','review','log','growth','settings'];
const TAB_LABELS = { today:'tab.today', review:'tab.review', log:'tab.log', growth:'tab.growth', settings:'tab.settings' };
// 分頁切換僅是客戶端內叻，用 history 記錄以便「上一頁」回到上一個分頁
let tabPushed = false;
function tabFromLocation(){
  const m = (location.hash || '').match(/tab=([a-z]+)/);
  return m && TAB_TARGETS.includes(m[1]) ? m[1] : null;
}
function activateCardTab(card){
  if(!card || !card.dataset.tab) return;
  switchTab(card.dataset.tab, true);
}
function switchTab(tab, keepScroll){
  if(!TAB_TARGETS.includes(tab)) tab = 'today';
  document.querySelectorAll('main.app-grid > .card[data-tab]').forEach(c => {
    c.classList.toggle('tab-active', c.dataset.tab === tab);
  });
  // 分頁用原生 tablist 語義：當前鍵高亮 + aria-selected
  document.querySelectorAll('.tabbar-btn').forEach(b => {
    const on = b.dataset.target === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.tabIndex = on ? 0 : -1;
  });
  const tabsEl = document.querySelector('main.app-grid');
  if(tabsEl) tabsEl.setAttribute('aria-label', t(TAB_LABELS[tab] || 'tab.today'));
  try { localStorage.setItem(TAB_KEY, tab); } catch(_){}
  // 網址 hash 同步（不堆疊歷史）
  try {
    const next = location.pathname + location.search + '#tab=' + tab;
    (history.replaceState || (()=>{}))(null, '', next);
  } catch(_){}
  // 切換後雷達/趨勢圖若在隱藏 tab 曾建於 0 尺寸，重繪一次
  if(tab === 'today' || tab === 'review'){
    setTimeout(() => { try { renderRadar(); renderTrend(); } catch(_){}
      if(tab === 'review') applyI18n();
    }, 30);
  }
  if(!keepScroll) window.scrollTo({ top: 0, behavior: 'smooth' });
}
function initTabs(){
  let saved = null;
  try { saved = localStorage.getItem(TAB_KEY); } catch(_){}
  const initial = tabFromLocation() || (saved && TAB_TARGETS.includes(saved) ? saved : 'today');
  document.body.classList.add('tabs-ready');
  switchTab(initial, true);
  // 瀏覽器「上一頁/下一頁」回到其他分頁
  window.addEventListener('hashchange', () => {
    const tab = tabFromLocation();
    if(tab) switchTab(tab, true);
  });
}

// ============ 新手引導 ============
// 顯示條件：未手動關閉，且三步尚未全完成
function guideDismissed(){ return db.get('guideDismissed', false) === true; }
function renderGuide(){
  const card = document.getElementById('guideCard');
  if(!card) return;
  const visionDone = !!db.getVision().trim();
  const scoreDone = db.getAssessments().length > 0;
  const checkinDone = db.getCheckins().some(isMeaningfulCheckin);
  const allDone = visionDone && scoreDone && checkinDone;
  // 全部完成或已手動關閉 → 隱藏
  if(guideDismissed() || allDone){ card.style.display = 'none'; return; }
  card.style.display = '';
  document.getElementById('guide-step-vision').classList.toggle('done', visionDone);
  document.getElementById('guide-step-score').classList.toggle('done', scoreDone);
  document.getElementById('guide-step-checkin').classList.toggle('done', checkinDone);
}
function dismissGuide(){ db.set('guideDismissed', true); renderGuide(); }
function focusVision(){
  const i = document.getElementById('vision');
  i.scrollIntoView({ behavior:'smooth', block:'center' });
  i.focus();
}
// 引導點擊：切到對應分頁、展開該區塊、展開子象限，再滾動到「真正可操作的位置」
// 注意：不能只靠 setTimeout + scrollIntoView —— 切 tab 後卡片才顯示，節點重排會讓滾動落空
function gotoSec(id){
  const el = document.getElementById(id);
  if(!el) return;
  // 1) 先切到卡片所屬的分頁（不立即滾動）
  const card = el.closest('.card');
  if(card && card.dataset.tab) switchTab(card.dataset.tab, true);
  // 2) 展開區塊
  if(!el.classList.contains('open')) toggleSec(id);
  // 3) 洽評分區：預設全部展開子象限，使用者一點就能拖滑桿
  if(id === 'rate'){
    document.querySelectorAll('#quadrantList .quad').forEach(q => q.classList.add('open'));
  }
  // 4) 等分頁/ 展開的重排完成後，滾到實際目標
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const target = id === 'rate'
      ? (document.getElementById('quadrantList') || el)
      : el;
    const top = target.getBoundingClientRect().top + window.scrollY - 12;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }));
}

// ============ 訊息 ============
function log(msg){
  const l = document.getElementById('log');
  l.textContent = msg;
  setTimeout(()=>{ l.textContent=''; }, 2000);
}

// ============ PWA：動態 manifest + 圖標 + 安裝 ============
// 單一 HTML 檔無法放獨立 sw.js / icon，因此用 SVG data URI 生成圖標，
// 並用 Blob 動態建立 manifest（需 HTTP 環境）。
function pwaIconSvg(size){
  const r = Math.round(size * 0.22);
  const fs = Math.round(size * 0.5);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`
    + `<rect width="${size}" height="${size}" rx="${r}" fill="#0f766e"/>`
    + `<text x="50%" y="54%" font-size="${fs}" text-anchor="middle" dominant-baseline="middle">🌱</text></svg>`;
}
const PWA_ICON = 'data:image/svg+xml,' + encodeURIComponent(pwaIconSvg(192));
let deferredInstall = null;

function setupPWA(){
  // 加入圖標
  ['icon','apple-touch-icon'].forEach(rel => {
    const l = document.createElement('link');
    l.rel = rel; l.href = PWA_ICON; document.head.appendChild(l);
  });
  // 動態 manifest
  try {
    const manifest = {
      name: t('app.title'),
      short_name: t('app.shortName'),
      start_url: location.pathname,
      display: 'standalone',
      background_color: '#f4f6f8',
      theme_color: '#0f766e',
      icons: [
        { src: pwaIconSvg(192), sizes: '192x192', type: 'image/svg+xml', purpose: 'any maskable' },
        { src: pwaIconSvg(512), sizes: '512x512', type: 'image/svg+xml', purpose: 'any maskable' },
      ],
    };
    // 把內嵌 SVG 轉成 data URI，manifest 才能引用
    manifest.icons = manifest.icons.map(i => ({ ...i, src: 'data:image/svg+xml,' + encodeURIComponent(i.src) }));
    const blobUrl = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' }));
    const link = document.createElement('link');
    link.rel = 'manifest'; link.href = blobUrl;
    document.head.appendChild(link);
  } catch(e){}

  // 註冊 service worker（離線可開）；單檔模式下用 Blob 註冊會受限，所以只嘗試一般 SW
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('life-sw.js').catch(() => {});
  }

  // 捕獲安裝事件，出現安裝按鈕
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    const btn = document.getElementById('installBtn');
    if (btn) btn.style.display = 'block';
  });
}
async function installApp(){
  if (!deferredInstall) {
    log(t('log.installHint'));
    return;
  }
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  document.getElementById('installBtn').style.display = 'none';
}

// ============ 初始化 ============
// 圖表函式庫（Chart.js）延遲載入；若載入失敗（離線或 CDN 不可達），
// 雷達／趨勢區改顯示提示，其餘功能不受影響。
function chartReady(){
  return typeof Chart !== 'undefined';
}
// 圖表未就緒（例如 Chart.js 以 defer 載入）：隱藏畫布、顯示提示；就緒後再還原
function showChartUnavailable(){
  ['radar', 'line'].forEach(id => {
    const tip = document.getElementById('chartFail-' + id);
    // 佔位元素是靜態寫在 HTML 裡的，文字要在這裡補上（原本動態建立節點時順帶寫入）
    if (tip) { tip.textContent = t('chart.offline'); tip.hidden = false; }
    const canvas = document.getElementById(id);
    if (canvas) canvas.style.display = 'none';
  });
}
function hideChartUnavailable(){
  ['radar', 'line'].forEach(id => {
    const tip = document.getElementById('chartFail-' + id);
    if (tip) tip.hidden = true;
    const canvas = document.getElementById(id);
    if (canvas) canvas.style.display = '';
  });
}

// 資料變更 → 局部重繪（取代散落的手動 render 呼叫）
db.on('checkins', () => {
  safeRender('streak', updateStreak);
  safeRender('diary', renderDiary, 'diaryList');
  safeRender('trend', renderTrend);
  safeRender('review', renderReview, 'reviewBox');
  safeRender('pillarGoals', renderPillarGoals);
});
db.on('assessments', () => {
  safeRender('trend', renderTrend);
  safeRender('review', renderReview, 'reviewBox');
  safeRender('snapshots', renderSnapshots);
  safeRender('pillarGoals', renderPillarGoals);
});

// ============ 可訪問性（鍵盤 / ARIA）============
// 把 span 型控件補上 role=button / tabindex，並讓 Enter/Space 等同 click。
// 動態生成的元素用 MutationObserver 自動補属性。
function a11yDecorate(root){
  if(!root || root.nodeType !== 1 && root.nodeType !== 9) return;
  const scope = root.querySelectorAll ? root : document;
  const nodes = [];
  // .toggle：展開/收合，帶 aria-expanded
  scope.querySelectorAll('.toggle').forEach(el => {
    if(el.dataset.a11y) return; el.dataset.a11y = '1';
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    const card = el.closest('.card');
    const sec = card && card.querySelector('.collapse');
    el.setAttribute('aria-expanded', sec ? (sec.classList.contains('open') ? 'true' : 'false') : 'false');
    nodes.push(el);
  });
  // .mood / .tag.sub-tag：切換型按钮，帶 aria-pressed
  scope.querySelectorAll('.mood, .tag.sub-tag').forEach(el => {
    if(el.dataset.a11y) return; el.dataset.a11y = '1';
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.setAttribute('aria-pressed', el.classList.contains('selected') ? 'true' : 'false');
    nodes.push(el);
  });
  // .guide-step / .quad-pill / .df-chip：可点击
  scope.querySelectorAll('.guide-step, .quad-pill, .df-chip').forEach(el => {
    if(el.dataset.a11y) return; el.dataset.a11y = '1';
    if(el.tagName !== 'BUTTON'){ el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0'); }
    nodes.push(el);
  });
}
let _a11yPending = false;
function initA11y(){
  a11yDecorate(document);
  // 鍵盤：Enter / Space 觸發 click
  document.addEventListener('keydown', (e) => {
    if(e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    const el = e.target.closest && e.target.closest('[data-a11y]');
    if(!el) return;
    e.preventDefault();
    el.click();
  });
  // 動態內容：批次補繪（同一 tick 只做一次）
  const mo = new MutationObserver(() => {
    if(_a11yPending) return; _a11yPending = true;
    Promise.resolve().then(() => { _a11yPending = false; a11yDecorate(document); syncA11yState(); });
  });
  mo.observe(document.body, { childList: true, subtree: true });
}
// 選中狀態（selected）變動後同步 aria-pressed / aria-expanded
function syncA11yState(){
  document.querySelectorAll('.mood[aria-pressed]').forEach(el => el.setAttribute('aria-pressed', el.classList.contains('selected') ? 'true' : 'false'));
  document.querySelectorAll('.tag.sub-tag[aria-pressed]').forEach(el => el.setAttribute('aria-pressed', el.classList.contains('selected') ? 'true' : 'false'));
  document.querySelectorAll('.toggle[aria-expanded]').forEach(el => {
    const card = el.closest('.card');
    const sec = card && card.querySelector('.collapse');
    if(sec) el.setAttribute('aria-expanded', sec.classList.contains('open') ? 'true' : 'false');
  });
}

function reloadAppState(){
  migrateStorage();
  backfillBadges();
  currentSubs = db.getLatestSubs();
  currentScores = quadrantScores(currentSubs);
  renderQuadrants();
  renderRadar();
  renderTrend();
  renderReview();
  renderSnapshots();
  renderDiary();
  renderBadges();
  renderHeaderLevel();
  renderIssues();
  renderHabitList();
  renderStrategyList();
  renderReminder();
  updateStreak();
  document.getElementById('vision').value = db.getVision();
  initProfile();
  renderHeaderLevel();
  renderHabits();
  renderGuide();
  renderLegacyImport();
  renderBackupStatus();
}
// 明確啟動遷移：首次開啟／舊版資料升級，完成後才建圖表
Object.assign(I18N['zh-Hant'], ZH);
Object.assign(I18N['en'], EN);
applyI18n();
migrateStorage();
reloadAppState();
initProfile();
initVision();
initA11y();
initTabs();
renderSynergyPreview();
// 保存評分／打卡後，子維度目標進度須重算
const _saveScores = saveScores, _saveCheckin = saveCheckin;
saveScores = function(){ _saveScores.apply(this, arguments); renderPillarGoals(); };
saveCheckin = function(){ _saveCheckin.apply(this, arguments); renderPillarGoals(); };
renderTagGroups();
renderIssueQuads();
renderHabitList();
renderStrategyList();
renderHabits();
renderGuide();
renderLegacyImport();
// 自動備份：起步時讀回最後備份時間，並在前景停留時定期補備份
listAutoBackups().then(list => {
  if(list.length){ lastAutoBackupTs = list[0].ts; renderBackupStatus(); }
}).catch(() => {});
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden') scheduleAutoBackup(); });
setupPWA();
// 系統深/淺色切換時重繪圖表（文字/網格顏色需跟著換）
if(window.matchMedia){
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onScheme = () => { try { renderRadar(); renderTrend(); } catch(e){ console.error('[theme]', e); } };
  if(mq.addEventListener) mq.addEventListener('change', onScheme);
  else if(mq.addListener) mq.addListener(onScheme);
}
document.getElementById('snapFrom').onchange = drawSnapshot;
document.getElementById('snapTo').onchange = drawSnapshot;

// 兜底：若 Chart.js 在初始化時尚未就緒（例如以 defer 載入、或 CDN 回退異步載入），
// 等它載入完成後再重繪一次圖表，並移除降級提示，避免一直停在「圖表無法載入」。
if(!chartReady()){
  let tries = 0;
  const waitChart = setInterval(() => {
    tries++;
    if(chartReady()){ clearInterval(waitChart); try { hideChartUnavailable(); renderRadar(); renderTrend(); } catch(e){ console.error('[chart-late]', e); } }
    else if(tries > 100){ clearInterval(waitChart); }
  }, 100);
}
