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
// 瞬間分頁（transient tab）：不出現在底部導覽、不存進 localStorage/hash；
// 從設定頁或今日頁的入口切過去，底部導覽在該頁收起，按返回或任一實體分頁就離開。
const TAB_TRANSIENT = ['events'];
const TAB_LABELS = { today:'tab.today', review:'tab.review', log:'tab.log', growth:'tab.growth', settings:'tab.settings', events:'tab.events' };
// 分頁切換僅是客戶端內叻，用 history 記錄以便「上一頁」回到上一個分頁
let tabPushed = false;
// 最後一個「實體」分頁：瞬間分頁（events）返回時要回到這裡，不能寫進 localStorage/hash
let lastRealTab = 'today';
function tabFromLocation(){
  const m = (location.hash || '').match(/tab=([a-z]+)/);
  return m && TAB_TARGETS.includes(m[1]) ? m[1] : null;
}
function activateCardTab(card){
  if(!card || !card.dataset.tab) return;
  switchTab(card.dataset.tab, true);
}
function switchTab(tab, keepScroll){
  // 只有實體分頁進 TAB_TARGETS；瞬間分頁（events）要明確認得，才不會被退回 today
  const isTransient = TAB_TRANSIENT.includes(tab);
  if(!TAB_TARGETS.includes(tab) && !isTransient) tab = 'today';
  document.querySelectorAll('main.app-grid > .card[data-tab]').forEach(c => {
    c.classList.toggle('tab-active', c.dataset.tab === tab);
  });
  // 瞬間分頁：底部導覽整個收起（不標 active、不讓手機擠第 6 顆），並讓頁面底部留白跟一般分頁一致
  document.body.classList.toggle('tab-transient', isTransient);
  // 分頁用原生 tablist 語義：當前鍵高亮 + aria-selected
  document.querySelectorAll('.tabbar-btn').forEach(b => {
    const on = b.dataset.target === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.tabIndex = on ? 0 : -1;
  });
  const tabsEl = document.querySelector('main.app-grid');
  if(tabsEl) tabsEl.setAttribute('aria-label', t(TAB_LABELS[tab] || 'tab.today'));
  // 瞬間分頁不寫 localStorage（下次開頁不應該直接落在編輯器頁）；同時記住上一個實體分頁供返回用
  if(!isTransient){ lastRealTab = tab; try { localStorage.setItem(TAB_KEY, tab); } catch(_){} }
  // 網址 hash 同步（不堆疊歷史）；瞬間分頁不寫 hash，按上一頁不會回到編輯器
  if(!isTransient){
    try {
      const next = location.pathname + location.search + '#tab=' + tab;
      (history.replaceState || (()=>{}))(null, '', next);
    } catch(_){}
  }
  // 切換後雷達/趨勢圖若在隱藏 tab 曾建於 0 尺寸，重繪一次
  if(tab === 'today' || tab === 'review'){
    setTimeout(() => { try { renderRadar(); renderTrend(); } catch(_){}
      if(tab === 'review') applyI18n();
    }, 30);
  }
  // 設定頁開啟時重算儲存容量（匯入/刪除資料後可能已變）
  if(tab === 'settings'){ try { renderStorageUsage(); } catch(_){} try { renderFeedback(); } catch(_){} }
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

// ============ PWA：安裝提示 ============
// manifest.json 與 PNG 圖示已改為靜態檔案（見 life-game.html 的 <link rel="manifest">）。
// 不再動態生成：SVG 圖示不被 Chrome 接受為安裝圖示，且兩份 manifest 會讓瀏覽器無所適從。
const PWA_ICON = 'images/icons/icon-192.png';
let deferredInstall = null;

function setupPWA(){
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('life-sw.js').catch(() => {});
    // 新 SW 接管（新版本快取已就緒）→ 提示使用者重新整理，避免還停在舊 JS/HTML
    // 首次安裝時 controller 從 null 變成新 SW，也會觸發 controllerchange；
    // 用 hadController 區分，只在「已有舊控制者被取代」時提示。
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      showUpdateToast();
    });
  }

  // 捕獲安裝事件，出現安裝按鈕
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    const btn = document.getElementById('installBtn');
    if (btn) btn.style.display = 'block';
  });
}
// 新版本提示條（固定在底部、可點擊重新整理）
function showUpdateToast(){
  if (document.getElementById('updateToast')) return;
  const el = document.createElement('div');
  el.id = 'updateToast';
  el.className = 'update-toast';
  el.setAttribute('role', 'status');
  el.textContent = t('update.ready');
  el.onclick = () => { location.reload(); };
  document.body.appendChild(el);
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

// ============ 回報問題 ============
// 開 Issue / 寄信時自動附帶環境資訊，省得用戶弄不清版本、瀏覽器、螢幕寬
const FEEDBACK_REPO = 'defance2016/-life-game';
const FEEDBACK_EMAIL = '943999980@qq.com';

// 環境資訊：版本（取畫面上的 #appVersion，與 SW CACHE 一致）、語言、UA、螢幕、是否 standalone
function feedbackEnvText(){
  const verEl = document.getElementById('appVersion');
  const ver = verEl ? verEl.textContent.trim() : '';
  const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  const lines = [
    'Version: ' + ver,
    'Lang: ' + LANG,
    'UA: ' + navigator.userAgent,
    'Screen: ' + window.screen.width + 'x' + window.screen.height + ' @' + (window.devicePixelRatio || 1) + 'x',
    'Viewport: ' + window.innerWidth + 'x' + window.innerHeight,
    'Mode: ' + (standalone ? 'PWA standalone' : 'browser'),
    'Page: ' + location.href.split('?')[0].split('#')[0],
  ];
  return lines.join('\n');
}

function renderFeedback(){
  const el = document.getElementById('feedbackEnv');
  if(el) el.textContent = feedbackEnvText();
}

function copyFeedbackEnv(){
  const txt = feedbackEnvText();
  const done = () => log(t('feedback.copied'));
  const fail = () => log(t('feedback.copyFail'));
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(txt).then(done).catch(() => {
      try { fallbackCopy(txt); done(); } catch(_){ fail(); }
    });
  } else {
    try { fallbackCopy(txt); done(); } catch(_){ fail(); }
  }
}

function reportIssue(){
  const title = t('feedback.issueTitle');
  const body = t('feedback.issueBody') + '\n' + feedbackEnvText();
  const url = 'https://github.com/' + FEEDBACK_REPO + '/issues/new'
    + '?title=' + encodeURIComponent(title)
    + '&body=' + encodeURIComponent(body);
  window.open(url, '_blank', 'noopener');
}

function reportEmail(){
  const subject = t('feedback.mailSubject');
  const body = t('feedback.issueBody') + '\n' + feedbackEnvText();
  const url = 'mailto:' + FEEDBACK_EMAIL
    + '?subject=' + encodeURIComponent(subject)
    + '&body=' + encodeURIComponent(body);
  window.location.href = url;
}

// 底部導覽列的圖示：HTML 裡保留 emoji 作 fallback，啟動時換成內联 SVG（
// 臉臉跟 CSS 的 currentColor 走，active/深淺色自動跟著變）。
function renderTabIcons(){
  document.querySelectorAll('.tabbar-btn .tb-ico[data-icon]').forEach(el => {
    const svg = uiIcon(el.dataset.icon, 20);
    if(svg && svg.indexOf('<svg') === 0) el.innerHTML = svg;
  });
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
  safeRender('checkinDone', renderCheckinDoneState);
  safeRender('diary', renderDiary, 'diaryList');
  safeRender('trend', renderTrend);
  safeRender('review', renderReview, 'reviewBox');
  safeRender('pillarGoals', renderPillarGoals);
  safeRender('calendar', renderCalendar);
  safeRender('challenge', challengeOnDataChange);
});
db.on('assessments', () => {
  safeRender('trend', renderTrend);
  safeRender('review', renderReview, 'reviewBox');
  safeRender('snapshots', renderSnapshots);
  safeRender('pillarGoals', renderPillarGoals);
  safeRender('weekly', renderWeekly, 'weeklyBox');
  safeRender('quadHighlight', renderQuadHighlight);
  safeRender('rings', renderBalanceRings);
  safeRender('challenge', challengeOnDataChange);

  // V3-C：評分保存後，若子維度跨過門檻 → 彈成就時刻
  // 只在 saveScores 觸發（renderQuadHighlight 會非常多次更新，不能在這里彈）
  // 由 saveScores 包裝器直接呼叫，避免 db 事件在初始化／匯入時誤彈。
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
  renderShareQrSwitch();
  renderChallengeSwitch();
  updateStreak();
  safeRender('checkinDone', renderCheckinDoneState);
  document.getElementById('vision').value = db.getVision();
  initProfile();
  renderHeaderLevel();
  renderHabits();
  renderGuide();
  renderLegacyImport();
  renderBackupStatus();
  safeRender('storageUsage', renderStorageUsage);
  safeRender('feedback', renderFeedback);
  // V3：今日聚焦（A）、週報（B）、分數卡高亮（C）
  safeRender('focus', renderFocus);
  safeRender('weekly', renderWeekly, 'weeklyBox');
  safeRender('quadHighlight', renderQuadHighlight);
  // V3.1：打卡年曆、生命平衡環、專注計時器
  safeRender('calendar', renderCalendar);
  safeRender('rings', renderBalanceRings);
  safeRender('focusTimer', renderFocusTimer);
  // V3.2：打卡升級挑戰賽
  safeRender('challenge', renderChallenge);
  challengeOnDataChange();
  // 賽事連結（?ev=EV1-…）：先收藏到「我的賽事」，不必進編輯器（?ch= 邀請連結走下方流程）
  try {
    const collected = challengeCollectFromUrl();
    if(collected === 'ok'){ renderChallenge(); log(t('challenge.imported')); }
    else if(collected === 'exists'){ log(t('challenge.importExists')); }
    if(collected){ return; }
  } catch(e){}
  // 邀請連結（?ch=）：開頁時自動加入
  try { if(challengeJoinFromUrl()){ renderChallenge(); renderChallengeSwitch(); renderHeaderLevel(); } } catch(e){}
}
// 明確啟動遷移：首次開啟／舊版資料升級，完成後才建圖表
Object.assign(I18N['zh-Hant'], ZH);
Object.assign(I18N['en'], EN);
applyI18n();
renderTabIcons();
migrateStorage();
reloadAppState();
initProfile();
initVision();
initA11y();
initTabs();
renderSynergyPreview();
// 保存評分／打卡後，子維度目標進度須重算
const _saveScores = saveScores, _saveCheckin = saveCheckin;
saveScores = function(){ _saveScores.apply(this, arguments); renderPillarGoals(); renderFocus(); checkSkillMomentsAndToast(); renderBalanceRings(); };
saveCheckin = function(){ _saveCheckin.apply(this, arguments); renderPillarGoals(); renderFocus(); renderWeekly(); };
// 拖子維度的滑桿時不需要重新畫圓環（高頻），保存時再畫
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
