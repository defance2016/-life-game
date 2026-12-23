/* 12-event-editor — 自訂賽事編輯器（從 11-challenge.js 拆出）
 * 編輯器草稿狀態、草稿驗證轉換、獨立編輯器頁渲染、EV1 賽事碼分享與匯入。
 * 與其他 js/*.js 共用全域作用域，載入順序必須在 11-challenge.js 之後（依賴其挑戰定義、主題、判定常數）。
 * 兩頁都會載入本檔：life-game.html（主站）與 event-editor.html（獨立頁）。
 * 獨立頁不載 10-app.js，所以沒有 switchTab / log；本檔在兩處自行判斷。 */

// 獨立頁（event-editor.html）沒有 10-app.js 的訊息列；主站的 log() 也因 window.log 是內建
// 無法被 function 宣告覆蓋，所以 12 檔統一路走 eventLog（缺 #log 也不報錯）。
function eventLog(msg){
  const l = document.getElementById('log');
  if(!l || !msg) return;
  l.textContent = msg;
  clearTimeout(eventLog._t);
  eventLog._t = setTimeout(() => { l.textContent = ''; }, 2400);
}
// 11-challenge.js 的訊息（store 存檔、邀請、開戰…）也會在獨立頁觸發；它內部用 log()，
// 獨立頁沒有 10-app 的 log。把 eventLog 掛到 window.log 讓它兩頁都能寫進 #log（主站 #log 同一顆）。
// （typeof log 在主站是 'function'，獨立頁是 'object'（document.log）→ 用 Object 判定）
if(typeof log !== 'function'){
  try { window.log = eventLog; } catch(e){}
}
// isDark 定義在 05-charts.js（獨立頁不載圖表）→ 補一份同定義，讓 09b-share 的配色函式能用
if(typeof isDark !== 'function'){
  window.isDark = function(){ return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); };
}

// ---- 自訂賽事編輯器（獨立頁面）：狀態放記憶體，不寫進 challenges 儲存 ----
// mode：'new'（建立）/ 'edit'（編輯既有）/ 'copy'（複製一筆既有當新賽事）
let challengeEditor = null;
function challengeEditorDraft(){
  return challengeEditor || (challengeEditor = { mode:'new', key:null, draft: challengeCustomNewDraft() });
}
// 編輯器草稿：與自訂挑戰同一份欄位，多 moodMin / subKey
function challengeCustomNewDraft(){
  return { ico:'🎯', name:'', type:'countDays', target:'7', days:'14', quad:'body', habitId:'', subKey:'', moodMin:'3', theme:'', from:'', to:'', fromM:'', fromD:'', toM:'', toD:'' };
}
// 草稿 ↔ 儲存欄位：只在該類型有需要時寫入對應欄位（避免舊版欄位污染）
function challengeDraftToRaw(d, key){
  const type = String(d.type || 'countDays');
  const target = Math.round(Number(d.target));
  const days = Math.round(Number(d.days));
  const name = String(d.name || '').trim().slice(0, 20);
  const raw = { key, ico: String(d.ico || '🎯').trim().slice(0, 4) || '🎯', name, type, target, days };
  if(type === 'quadSubs') raw.quad = d.quad;
  if(type === 'habitDays') raw.habitId = d.habitId;
  if(CHALLENGE_SUB_TYPES.indexOf(type) >= 0){
    raw.subKey = String(d.subKey || '');
    if(SUB_INDEX[raw.subKey]) raw.quad = SUB_INDEX[raw.subKey].quad.key;
  }
  if(type === 'moodDays') raw.moodMin = Math.max(1, Math.min(5, Math.round(Number(d.moodMin) || CHALLENGE_MOOD_MIN_DEFAULT)));
  // 節慶主題（只存已知 key，避免髒資料）；期間限定 MM-DD 字串，空＝不限期
  if(d.theme && CHALLENGE_THEME_MAP[d.theme]) raw.theme = d.theme;
  if(String(d.from || '').match(/^\d{2}-\d{2}$/)) raw.from = String(d.from);
  if(String(d.to || '').match(/^\d{2}-\d{2}$/)) raw.to = String(d.to);
  // XP 依「目標 × 天數」給：打得多給得多，上限 60 避免自訂刷 XP
  const score = target * Math.max(1, days || 30);
  raw.xp = Math.max(10, Math.min(60, Math.round(score / 5)));
  raw.tier = challengeTierFromScore(score);
  return raw;
}
// 草稿驗證：回傳錯誤 key（i18n）或 ''（通過）
function challengeDraftError(d, forInvite){
  const type = String(d.type || 'countDays');
  const target = Math.round(Number(d.target));
  const days = Math.round(Number(d.days));
  if(!String(d.name || '').trim()) return 'challenge.customInvalid';
  if(!(target >= 1 && target <= 999)) return 'challenge.customInvalid';
  if(!(days >= 0 && days <= 365)) return 'challenge.customInvalid';
  if(CHALLENGE_CUSTOM_TYPES.indexOf(type) < 0) return 'challenge.customInvalid';
  if(type === 'quadSubs' && !QUAD_INDEX[d.quad]) return 'challenge.customInvalid';
  if(type === 'habitDays'){
    const hs = (typeof db.getHabits === 'function') ? db.getHabits() : [];
    if(!d.habitId || !hs.some(h => h && h.id === d.habitId)) return 'challenge.customNeedHabit';
  }
  if(CHALLENGE_SUB_TYPES.indexOf(type) >= 0 && !SUB_INDEX[d.subKey]) return 'challenge.customNeedSub';
  // 邀請帶定義時：子維度類子維度一定得存在（challengeSubUnpack 會擋），而且 habitDays 不帶定義
  if(forInvite && type === 'habitDays') return 'challenge.customNoInvite';
  // 期間限定：只填一頭就不合法；起訖要 MM-DD（編輯器草稿是拆欄位，從 fromM/fromD/toM/toD 判斷）
  const hasM = !!(String(d.fromM || '') || String(d.fromD || '')), hasD = !!(String(d.toM || '') || String(d.toD || ''));
  if(hasM || hasD){
    if(!(String(d.fromM || '') && String(d.fromD || '') && String(d.toM || '') && String(d.toD || ''))) return 'challenge.periodNeedBoth';
  }
  const f = String(d.from || ''), t2 = String(d.to || '');
  if((f && !/^\d{2}-\d{2}$/.test(f)) || (t2 && !/^\d{2}-\d{2}$/.test(t2))) return 'challenge.customInvalid';
  return '';
}
// 舊自訂挑戰表單（今日頁已移除：改由編輯器頁建立）；保留函式簽名給舊呼叫端 / 歡迎頁引用不報錯
function toggleCustomChallengeForm(){ openEventEditor(); }
function customDraftSet(field, value){
  const d = challengeEditorDraft().draft;
  d[field] = value;
  if(field === 'type' || field === 'quad' || field === 'habitId' || field === 'subKey') renderEventEditor();
}
function submitCustomChallenge(){
  const ed = challengeEditorDraft();
  const err = challengeDraftError(ed.draft);
  if(err){ eventLog(t(err)); return; }
  const st = challengeStore();
  const custom = challengeCustoms().slice();
  // key 用底線不用連字號：CH 邀請碼以 '-' 分段，自訂 key 含 '-' 會把碼拆壞
  const key = 'custom_' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  custom.push(challengeDraftToRaw(ed.draft, key));
  if(custom.length > 20) custom.splice(0, custom.length - 20);
  st.custom = custom;
  saveChallengeStore(st);
  challengeEditor = null;
  renderEventEditor();
  try { renderChallenge(); } catch(e){}
  eventLog(t('challenge.customSaved'));
}
// 編輯既有自訂賽事：key 不變，active 上的 defKey 仍然指得到（進行中時改條件會重算進度，這是預期行為）
function saveEventEditorEdit(){
  const ed = challengeEditorDraft();
  if(ed.mode !== 'edit' || !ed.key) return;
  const err = challengeDraftError(ed.draft);
  if(err){ eventLog(t(err)); return; }
  const st = challengeStore();
  const custom = challengeCustoms().slice();
  const i = custom.findIndex(x => x && x.key === ed.key);
  if(i < 0){ eventLog(t('challenge.customInvalid')); return; }
  // 保留原本 key；舊版對應欄位清掉，避免 type 改成 habitDays 後殘留 subKey 等
  custom[i] = challengeDraftToRaw(ed.draft, ed.key);
  st.custom = custom;
  saveChallengeStore(st);
  challengeEditor = null;
  renderEventEditor();
  try { renderChallenge(); } catch(e){}
  eventLog(t('challenge.customUpdated'));
}
function removeCustomChallenge(key){
  const st = challengeStore();
  const custom = challengeCustoms().slice();
  const i = custom.findIndex(x => x && x.key === key);
  if(i < 0) return;
  custom.splice(i, 1);
  st.custom = custom;
  // 正在打這個自訂挑戰就先放棄，不然 active 會指向不存在的 def
  if(st.active && st.active.defKey === key) st.active = null;
  saveChallengeStore(st);
  challengeEditor = null;
  renderEventEditor();
  try { renderChallenge(); } catch(e){}
  try { renderChallengeSwitch(); } catch(e){}
  eventLog(t('challenge.customDeleted'));
}

// ====================================================================
// 賽事編輯器（獨立頁面）：做自訂賽事、分享 EV1 賽事碼、匯入別人的賽事
// 入口在設定頁的挑戰賽卡片與今日頁挑戰區的連結，切過去時底部導覽整個收起，
// 按「← 返回」或底部任一頁籤就回一般分頁（switchTab 會把 events 從記憶體清掉）。
// A 階段：主站改為開 event-editor.html 獨立頁，openEventEditor 僅保留相容。
// ====================================================================

// 開啟編輯器頁：預設模式 new；from 是返回時要回的頁（沒傳就用上一個實體分頁，例如從今日頁進去就回今日頁）
function openEventEditor(from){
  const ed = challengeEditorDraft();
  ed.mode = 'new';
  ed.key = null;
  ed.draft = challengeCustomNewDraft();
  ed.importText = '';
  ed.importPreview = null;
  ed.from = from || (typeof lastRealTab !== 'undefined' && lastRealTab) || 'settings';
  // 主站（有 10-app 的分頁系統）才切瞬時分頁；獨立頁就只有自己的內容，直接重繪
  if(typeof switchTab === 'function') switchTab('events', true);
  renderEventEditor();
}
function closeEventEditor(){
  const back = (challengeEditorDraft().from) || 'settings';
  if(typeof switchTab !== 'function'){ location.href = 'life-game.html'; return; }
  switchTab(back === 'events' ? 'settings' : back);
}
// 編輯器內：點「編輯」把既有賽事倒進草稿（保留 key，儲存時覆寫）
function editEventChallenge(key){
  const c = challengeCustoms().find(x => x && x.key === key);
  if(!c) return;
  const ed = challengeEditorDraft();
  ed.mode = 'edit';
  ed.key = key;
  ed.draft = {
    ico: c.ico || '🎯', name: c.name || '', type: c.type || 'countDays',
    target: String(c.target || 1), days: String(c.days || 0),
    quad: c.quad || 'body', habitId: c.habitId || '', subKey: c.subKey || '',
    moodMin: String(c.moodMin || CHALLENGE_MOOD_MIN_DEFAULT),
    theme: c.theme || '', from: c.from || '', to: c.to || '',
    fromM: String(c.from || '').slice(0, 2), fromD: String(c.from || '').slice(3, 5),
    toM: String(c.to || '').slice(0, 2), toD: String(c.to || '').slice(3, 5),
  };
  ed.importPreview = null;
  renderEventEditor();
  scrollEventEditorForm();
}
// 編輯器內：複製一筆當新賽事（不帶 key；改完再儲存）
function copyEventChallenge(key){
  const c = challengeCustoms().find(x => x && x.key === key);
  if(!c) return;
  const ed = challengeEditorDraft();
  ed.mode = 'new';
  ed.key = null;
  ed.draft = {
    ico: c.ico || '🎯', name: (c.name || '') + ' ' + t('challenge.copySuffix'), type: c.type || 'countDays',
    target: String(c.target || 1), days: String(c.days || 0),
    quad: c.quad || 'body', habitId: c.habitId || '', subKey: c.subKey || '',
    moodMin: String(c.moodMin || CHALLENGE_MOOD_MIN_DEFAULT),
    theme: c.theme || '', from: c.from || '', to: c.to || '',
    fromM: String(c.from || '').slice(0, 2), fromD: String(c.from || '').slice(3, 5),
    toM: String(c.to || '').slice(0, 2), toD: String(c.to || '').slice(3, 5),
  };
  ed.importPreview = null;
  renderEventEditor();
  scrollEventEditorForm();
}
// 切到編輯器頁時：滾到表單區（列表在上面，表單在下面；手機看得到自己在編輯哪一筆）
function scrollEventEditorForm(){
  setTimeout(() => {
    try {
      const el = document.getElementById('evForm');
      if(el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch(e){}
  }, 40);
}

// ---- 即時試算：改表單任一欄位就更新「分級 / XP」那條（不重繪整個表單，輸入不跳焦點） ----
function eventDraftTrial(d){
  const target = Math.max(1, Math.round(Number(d.target) || 1));
  const days = Math.max(0, Math.round(Number(d.days) || 0));
  const score = target * Math.max(1, days || 30);
  const tier = challengeTierFromScore(score);
  const xp = Math.max(10, Math.min(60, Math.round(score / 5)));
  return { target, days, score, tier, xp };
}
function updateEventTrial(){
  const el = document.getElementById('evTrial');
  if(!el) return;
  const d = challengeEditorDraft().draft;
  const tr = eventDraftTrial(d);
  el.innerHTML = `<span class="chal-tier chal-tier-${tr.tier}">${challengeTierSvg(tr.tier, 12)} ${t('challenge.tier.' + tr.tier)}</span>
    <span class="ev-trial-xp">+${tr.xp} XP</span>
    <span class="ev-trial-days">${tr.days > 0 ? escapeHtml(t('challenge.customDescDays', { days: tr.days })) : escapeHtml(t('challenge.daysInfinite'))}</span>`;
}
// 草稿存檔並記住「誰被改了」（文字欄位即時寫草稿，切頁回來不丟輸入）
function eventDraftInput(field, value, showValue){
  const ed = challengeEditorDraft();
  ed.draft[field] = value;
  if(showValue){
    const el = document.getElementById('evTrial');
    if(el) updateEventTrial();
  }
  // 預覽草稿時，改名字/圖示/目標/天數/主題等也要順手重繪預覽圖（不然要手按重繪）
  if(eventPreview.pick === 'draft') eventPreviewDraw();
}
// 下拉欄位變了：更新草稿、要換顯示的欄位就重繪，但保留輸入值（草稿就是值）
function eventDraftSelect(field, value){
  const ed = challengeEditorDraft();
  ed.draft[field] = value;
  renderEventEditor();
}
// 期間限定（MM-DD）：月/日各一顆下拉；任一邊空就只存到草稿暫存（fromM/fromD），兩邊都有才組出 from/to
function eventPeriodSet(field, part, value){
  const ed = challengeEditorDraft();
  const d = ed.draft;
  if(part === 'm') d[field + 'M'] = value; else d[field + 'D'] = value;
  const m = d[field + 'M'] || '', day = d[field + 'D'] || '';
  d[field] = (m && day) ? (m + '-' + day) : '';
  renderEventEditor();
}

// ---- 匯入外部賽事 / 邀請碼（只收藏成自訂賽事，不開戰、不動 active） ----
// 支援三種來源：
//   - CH5-... 邀請碼（含自訂定義的第 5 段）→ 重用 challengeParseInvite 的 customDef
//   - ?ch=... 或 ?ev=... 的整段連結（URLSearchParams 自己拆參數）
//   - EV1-<b64(JSON)> 純賽事定義碼（編輯器「分享賽事」產生的）
const CHALLENGE_INVITE_PREFIX = /^CH[1-5]-/;
const CHALLENGE_EVENT_PREFIX = /^EV1-/;
function b64Enc(s){ return (typeof btoa === 'function') ? btoa(encodeURIComponent(s)) : ''; }
function b64Dec(s){
  if(!s) return '';
  try { return decodeURIComponent(atob(s)); } catch(e){ return ''; }
}
// EV1 純賽事定義碼：只帶定義、不帶 active 的 key/日期/邀請人；對方匯入只收藏
// 欄位跟 CH5 的 customPack 同一學：n/i/y/t/d/q/s/m
function challengeEventPack(def){
  const d = challengeCustomPack(def);
  return 'EV1-' + b64Enc(JSON.stringify(d));
}
// EV1 解包 → { ico, name, type, target, days, quad?, habitId?, subKey?, moodMin? } 或 null
// habitDays 不帶 habitId（綁本機習慣清單）；匯入者自己選
function challengeEventUnpack(code){
  const raw = String(code || '').trim();
  if(!CHALLENGE_EVENT_PREFIX.test(raw)) return null;
  const packed = JSON.parse(b64Dec(raw.slice(4)) || 'null');
  const def = challengeCustomUnpack(packed, 'ev_import');
  if(!def) return null;
  const out = { ico: def.ico, name: def.name, type: def.type, target: def.target, days: def.days };
  if(def.type === 'quadSubs') out.quad = def.quad;
  if(def.subKey) out.subKey = def.subKey;
  if(def.subKey && SUB_INDEX[def.subKey]) out.quad = SUB_INDEX[def.subKey].quad.key;
  if(def.type === 'moodDays') out.moodMin = def.moodMin;
  if(def.theme) out.theme = def.theme;
  if(def.from) out.from = def.from;
  if(def.to) out.to = def.to;
  return out;
}
// 從一段文字抽出賽事定義：
//   EV1-...                        → 直接解 EV1
//   ?ev=... / ?ch=...（整段連結）     → 拿參數再解
//   CH5-...（含定義的邀請碼）        → 用 challengeParseInvite 取 customDef
// 一律回「可放進 editors draft 的欄位」；失敗回 null
function challengeTextToEventDef(text){
  const raw = String(text || '').trim();
  if(!raw) return null;
  // 連結：先找參數，再遞迴處理（呼叫時參數已是 EV1/CH5）
  let param = '';
  try {
    const usp = new URLSearchParams(raw.replace(/^[^?]*\?/, ''));
    param = usp.get('ev') || usp.get('ch') || '';
  } catch(e){ param = ''; }
  if(param && /^(EV1-|CH[1-5]-)/.test(param)){
    const out = challengeTextToEventDef(param);
    if(out) return out;
  }
  if(CHALLENGE_EVENT_PREFIX.test(raw)) return challengeEventUnpack(raw);
  if(CHALLENGE_INVITE_PREFIX.test(raw)){
    const parsed = challengeParseInvite(raw);
    if(!parsed || !parsed.customDef) return null;
    const cd = parsed.customDef;
    const out = { ico: cd.ico, name: cd.name, type: cd.type, target: cd.target, days: cd.days };
    if(cd.type === 'quadSubs') out.quad = cd.quad;
    if(cd.subKey) out.subKey = cd.subKey;
    if(cd.type === 'moodDays') out.moodMin = cd.moodMin;
    if(cd.theme) out.theme = cd.theme;
    if(cd.from) out.from = cd.from;
    if(cd.to) out.to = cd.to;
    return out;
  }
  return null;
}
function eventImportInput(v){
  const ed = challengeEditorDraft();
  ed.importText = v;
  ed.importPreview = null;
  // 解析按鈕是「有文字才有」的（預覽 / 解析兩種狀態），輸入後要重繪一次才出現；
  // 但重繪會讓 textarea 失焦 → 重繪後把焦點放回去，游標移到末尾
  const hadPreview = !!document.querySelector('.ev-preview');
  const btn = document.querySelector('.ev-import .ev-btn');
  if(v && (!hadPreview || !btn)){
    renderEventEditor();
    const ta = document.getElementById('evImportInput');
    if(ta){ try { ta.focus(); ta.selectionStart = ta.selectionEnd = ta.value.length; } catch(e){} }
  } else if(!v && btn){
    // 清空：按鈕區塊大家一起收掉
    renderEventEditor();
  }
}
// 「解析預覽」→ 記下 preview（不寫任何資料）；使用者確認才收藏
function eventImportPreview(){
  const ed = challengeEditorDraft();
  const def = challengeTextToEventDef(ed.importText);
  if(!def){ ed.importPreview = null; eventLog(t('challenge.importInvalid')); renderEventEditor(); return; }
  ed.importPreview = def;
  renderEventEditor();
}
// 確認收藏：同類型＋同名＋同參數的賽事不重複（回傳「已存在」提示）；否則 push 進 challenges.custom
function eventImportCommit(){
  const ed = challengeEditorDraft();
  const def = ed.importPreview;
  if(!def){ eventLog(t('challenge.importInvalid')); return; }
  const custom = challengeCustoms().slice();
  const dup = custom.find(c => c && c.name === def.name && c.type === def.type && c.target === def.target && c.days === def.days);
  if(dup){ eventLog(t('challenge.importExists')); ed.importPreview = null; renderEventEditor(); return; }
  const key = 'custom_' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  // 用 challengeDraftToRaw 統一算 xp/tier（不信任碼上的；欄位與本地建立一致）
  const d = Object.assign(challengeCustomNewDraft(), {
    ico: def.ico, name: def.name, type: def.type, target: String(def.target), days: String(def.days),
    quad: def.quad || 'body', subKey: def.subKey || '', habitId: '',
    moodMin: String(def.moodMin || CHALLENGE_MOOD_MIN_DEFAULT),
    theme: def.theme || '', from: def.from || '', to: def.to || '',
  });
  custom.push(challengeDraftToRaw(d, key));
  if(custom.length > 20) custom.splice(0, custom.length - 20);
  const st = challengeStore();
  st.custom = custom;
  saveChallengeStore(st);
  ed.importPreview = null;
  ed.importText = '';
  renderEventEditor();
  try { renderChallenge(); } catch(e){}
  eventLog(t('challenge.imported'));
}
function eventImportantCancel(){
  const ed = challengeEditorDraft();
  ed.importPreview = null;
  renderEventEditor();
}

// ---- 分享賽事（編輯器）：EV1 碼 + 連結；不開戰也能把賽事丟給別人 ----
function eventShareChallenge(key){
  const c = challengeCustoms().find(x => x && x.key === key);
  if(!c) return;
  // habitDays 綁本機習慣 ID，別人解不回來 → 告知不給分享
  if(c.type === 'habitDays'){ eventLog(t('challenge.noShareHabit')); return; }
  const code = challengeEventPack(c);
  const base = shareBaseUrl();
  const url = base ? base + (base.indexOf('?') >= 0 ? '&' : '?') + 'ev=' + encodeURIComponent(code) : '';
  // 有原生分享（手機）就直接跳出系統分享面板；否則複製並在頁面下顯示碼
  if(navigator.share){
    navigator.share({ title: `${c.ico || '🎯'} ${c.name || ''}`, text: `${c.name || ''}\n${code}`, url: url || undefined }).then(() => {}, () => {});
  } else {
    eventShareCopyText(code, url);
  }
  eventSharePreview = { code, url, name: c.name || '', ico: c.ico || '🎯' };
  renderEventEditor();
}
// 把 EV1 碼（＋連結若有）寫進剪貼簿；沒剪貼簿也不報錯（碼就在畫面上可選取）
function eventShareCopyText(code, url){
  const text = url ? (url + '\n' + code) : code;
  try {
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(() => eventLog(t('challenge.eventCopied')), () => eventLog(t('challenge.eventCopied'))).catch(() => {});
      return;
    }
  } catch(e){}
  eventLog(t('challenge.eventCopied'));
}
function eventShareCopy(){
  if(!eventSharePreview) return;
  eventShareCopyText(eventSharePreview.code, eventSharePreview.url || '');
}
let eventSharePreview = null;
function eventShareClose(){ eventSharePreview = null; renderEventEditor(); }
// 用同一個解法：當前頁面為基底，file:// 退回 SHARE_SITE_URL
function shareBaseUrl(){
  let base = '';
  try { if(/^https?:$/.test(location.protocol)) base = location.href.split('#')[0].split('?')[0]; } catch(e){}
  if(!base) base = (typeof SHARE_SITE_URL === 'string' && SHARE_SITE_URL) ? SHARE_SITE_URL : '';
  return base;
}

// ---- 分享圖預覽（本頁用同一套 canvas 繪圖：challengeShareImage 傳 def + preview 選項）----
// 狀態放記憶體：選哪一場（"draft" 或既有 key）、可編輯文字、主題與版面（A）；
// 另有 B：直接拖曳圖上的文字方塊（pos 以 0–1 相對座標存）＋自訂貼圖文字（stickers）。
// 每次輸入只重繒預覽 canvas，不整頁重繪（不然表單會失焦）。
let eventPreview = {
  pick: 'draft', kicker: '', title: '', desc: '', periodText: '', progressText: '', footNote: '',
  theme: null, dark: null, align: null, qr: true, qrUrl: '',
  // B：文字方塊相對位（省略＝用預設位置）與貼圖
  pos: {}, stickers: [],
};
// 預覽圖上「可以拖的方塊」：key 對到 challengeShareImage 的 omit 名稱
const EVENT_PREVIEW_BLOCKS = ['kicker', 'title', 'desc', 'periodText', 'progressText', 'footNote'];
// 預覽用「這場」的 def：draft → 用目前草稿（未填名不給）；key → 用清單裡存的 def
function eventPreviewDef(){
  const key = eventPreview.pick;
  if(key === 'draft'){
    const d = challengeEditorDraft().draft;
    if(!String(d.name || '').trim()) return null;
    const raw = challengeDraftToRaw(d, 'ev_preview');
    return Object.assign({ badge:null, custom:true }, raw);
  }
  const c = challengeCustoms().find(x => x && x.key === key);
  if(!c) return null;
  return challengeDef(c.key) || Object.assign({ badge:null, custom:true }, c);
}
// 換場：全部還原預設
function eventPreviewPick(v){
  eventPreview.pick = v;
  eventPreview.kicker = ''; eventPreview.title = ''; eventPreview.desc = '';
  eventPreview.periodText = ''; eventPreview.progressText = ''; eventPreview.footNote = '';
  eventPreview.theme = null; eventPreview.dark = null; eventPreview.align = null;
  eventPreview.qr = true; eventPreview.qrUrl = '';
  eventPreview.pos = {}; eventPreview.stickers = [];
  renderEventEditor();
}
function eventPreviewEdit(field, v){
  eventPreview[field] = v;
  eventPreviewDraw();
}
function eventPreviewTheme(v){
  eventPreview.theme = v;
  eventPreviewDraw();
}
function eventPreviewToggleDark(v){
  // 三選一：null（跟系統）／true 暗／false 明
  eventPreview.dark = (v === 'dark') ? true : (v === 'light' ? false : null);
  eventPreviewDraw();
}
function eventPreviewAlign(v){
  eventPreview.align = (v === 'left' || v === 'center') ? v : null;
  eventPreviewDraw();
}
function eventPreviewQrToggle(v){
  eventPreview.qr = (v !== 'off');
  eventPreviewDraw();
}
// 預覽文字值：給 overlay 顯示用（空＝用預設）
function eventPreviewText(key, def){
  const v = eventPreview[key];
  if(v) return v;
  try {
    if(key === 'kicker') return t(shareThemeKickerKey('challenge.inviteKicker', def.theme));
    if(key === 'title') return shareThemeTitle(def, challengeDisplayName(def));
    if(key === 'desc') return challengeDesc(def);
    if(key === 'periodText') return t('challenge.invitePeriod', { from: today(), to: def.days > 0 ? challengeAddDays(today(), def.days) : '∞' });
    if(key === 'progressText') return t('challenge.inviteProgressLine', { cur: 0, goal: Math.max(1, Number(def.target) || 1) });
    if(key === 'footNote') return t('challenge.previewInviteNote');
  } catch(e){}
  return '';
}
// 預覽用常數：canvas 尺寸與底圖預設值（roster 只有主站場次才畫，預覽固定 1180 高）
const EVENT_PREVIEW_W = 1080, EVENT_PREVIEW_H = 1180;
// 套用預覽主題（未指定時用 def 本身的主題）
function eventPreviewThemeKey(def){
  return (eventPreview.theme === null || eventPreview.theme === undefined) ? ((def && def.theme) || '') : eventPreview.theme;
}
// 對齊：preview.align 有選就用；否則跟主題預設（center 版型置中，其餘靠左）
function eventPreviewAlignMode(def){
  if(eventPreview.align === 'left' || eventPreview.align === 'center') return eventPreview.align;
  const st = (typeof shareThemeStyle === 'function') ? shareThemeStyle(eventPreviewThemeKey(def)) : null;
  return (st && st.layout === 'center') ? 'center' : 'left';
}
// 預設座標：跟 challengeShareImage 的版型公式一致（W=1080, H=1180）→ 六個文字方塊一開始就有 handle 可拖
// y 存底圖的 baseline（底圖 textBaseline='alphabetic'）；canvas 繪製與 handle 定位時再換算
function eventPreviewDefaultPos(def){
  const st = (typeof shareThemeStyle === 'function') ? shareThemeStyle(eventPreviewThemeKey(def)) : null;
  let top = 64 + 86;
  if(st && st.layout === 'ribbon') top = 64 + 56 + 74;
  else if(st) top = 64 + 132;
  const innerX = 64 + 56, innerW = EVENT_PREVIEW_W - innerX * 2;
  const center = eventPreviewAlignMode(def) === 'center';
  const x = center ? innerX + innerW / 2 : innerX;
  const yKicker = top, yTitle = yKicker + 70, yDesc = yTitle + 64,
        yPeriod = yDesc + 96, yProgress = yPeriod + 56, yFoot = yProgress + 56 + 60 + 52 + 48;
  // kicker/title 跟隨對齊模式（底圖用 kPos.align），其餘內文固定靠左
  return {
    kicker: { x: x / EVENT_PREVIEW_W, y: yKicker / EVENT_PREVIEW_H, align: center ? 'center' : 'left' },
    title: { x: x / EVENT_PREVIEW_W, y: yTitle / EVENT_PREVIEW_H, align: center ? 'center' : 'left' },
    desc: { x: innerX / EVENT_PREVIEW_W, y: yDesc / EVENT_PREVIEW_H },
    periodText: { x: innerX / EVENT_PREVIEW_W, y: yPeriod / EVENT_PREVIEW_H },
    progressText: { x: innerX / EVENT_PREVIEW_W, y: yProgress / EVENT_PREVIEW_H },
    footNote: { x: innerX / EVENT_PREVIEW_W, y: yFoot / EVENT_PREVIEW_H },
  };
}
// 拿方塊位置的統一入口：拖過就用拖的，沒拖過用預設座標
function eventPreviewPosOf(key, def, defaults){
  return eventPreview.pos[key] || (defaults || eventPreviewDefaultPos(def))[key];
}
// 視窗尺寸變了 canvas 顯示尺寸也變 → overlay 要重算座標（只綁一次）
let _eventPreviewResizeBound = false;
function eventPreviewBindResize(){
  if(_eventPreviewResizeBound) return;
  _eventPreviewResizeBound = true;
  window.addEventListener('resize', () => {
    const canvas = document.getElementById('evPreviewCanvas');
    const def = eventPreviewDef();
    if(!canvas || !def || !canvas.classList.contains('ev-preview-show')) return;
    eventPreviewLayoutOverlay(canvas.width, canvas.height, def);
  });
}
// 重繒預覽：canvas 繪底圖（omit 掉被拖走的文字）→ 再把 overlay 文字與貼圖畫上去
function eventPreviewDraw(){
  const canvas = document.getElementById('evPreviewCanvas');
  const def = eventPreviewDef();
  // 預覽按鈕 disabled 狀態跟著 reb（草稿首次填名時不用整頁重繪就能點）
  document.querySelectorAll('.ev-preview-panel .ev-preview-draw-btn').forEach(b => { b.disabled = !def; });
  if(!canvas) return;
  if(!def || typeof challengeShareImage !== 'function'){
    canvas.classList.remove('ev-preview-show');
    return;
  }
  const startDate = today();
  const endDate = def.days > 0 ? challengeAddDays(startDate, def.days) : '';
  // 六個方塊一律由 overlay 負責繪製（底圖全部 omit）：「位置」只有一份來源，handle 在哪文字就在哪
  // 這樣沒拖過的方塊也不會跟底圖重疊成兩層
  const omit = EVENT_PREVIEW_BLOCKS.slice();
  const opts = {
    def: Object.assign({}, def, { key: def.key || 'ev_preview' }),
    startDate, endDate,
    progress: { cur: 0, goal: Math.max(1, Number(def.target) || 1), done: false },
    omit,
    preview: {
      kicker: eventPreview.kicker, title: eventPreview.title, desc: eventPreview.desc,
      periodText: eventPreview.periodText, progressText: eventPreview.progressText, footNote: eventPreview.footNote,
      qr: eventPreview.qr, qrUrl: eventPreview.qrUrl,
      dark: (eventPreview.dark === null) ? undefined : eventPreview.dark,
      align: (eventPreview.align === null) ? undefined : eventPreview.align,
    },
  };
  opts.preview.theme = (eventPreview.theme === null) ? (def.theme || '') : eventPreview.theme;
  let baseUrl = '';
  try { baseUrl = challengeShareImage(opts); } catch(e){ console.error('[event preview]', e); return; }
  if(!baseUrl) return;
  const base = new Image();
  base.onload = () => {
    try {
      canvas.width = base.width; canvas.height = base.height;
      const g = canvas.getContext('2d');
      g.drawImage(base, 0, 0);
      eventPreviewOverlayPaint(g, canvas.width, canvas.height, def);
      canvas.classList.add('ev-preview-show');
      eventPreviewLayoutOverlay(canvas.width, canvas.height, def);
    } catch(e){ console.error('[event preview paint]', e); }
  };
  base.src = baseUrl;
}
// 把被拖走的文字（＋貼圖）畫在 canvas 上；字型與底圖共用同一套（字級取原版型數值）
const EVENT_PREVIEW_FONT = '"Segoe UI", "Noto Sans TC", sans-serif';
const EVENT_PREVIEW_SIZE = { kicker:30, title:56, desc:30, periodText:34, progressText:34, footNote:24 };
function eventPreviewOverlayPaint(g, W, H, def){
  const dark = (eventPreview.dark === null) ? isDark() : eventPreview.dark;
  const defWithTheme = Object.assign({}, def, { theme: eventPreviewThemeKey(def) });
  const pal = sharePaletteFor(defWithTheme, dark);
  const colors = { kicker: pal.accent, title: pal.fg, desc: pal.muted, periodText: pal.fg, progressText: pal.accent, footNote: pal.muted };
  const weights = { kicker:700, title:800, desc:400, periodText:700, progressText:700, footNote:400 };
  const innerX = 64 + 56, innerW = W - innerX * 2;
  const defaults = eventPreviewDefaultPos(def);
  EVENT_PREVIEW_BLOCKS.forEach(k => {
    // 沒拖過就用預設座標；底圖全部 omit，所以六個都要畫
    const p = eventPreviewPosOf(k, def, defaults);
    if(!p) return;
    const txt = eventPreviewText(k, def);
    if(!txt) return;
    const size = EVENT_PREVIEW_SIZE[k];
    g.save();
    g.fillStyle = colors[k];
    g.font = `${weights[k]} ${size}px ${EVENT_PREVIEW_FONT}`;
    // y 以 baseline 存：alfabetic 與底圖一致，換行行距也照底圖
    g.textBaseline = 'alphabetic';
    const centered = (k === 'kicker' || k === 'title') && eventPreviewAlignMode(def) === 'center';
    g.textAlign = centered ? 'center' : 'left';
    if(k === 'desc' || k === 'footNote'){
      // 長文字用現有 wrapText；換行寬度與行距照底圖（desc innerW/42、footNote innerW-200/36）
      const w = (k === 'footNote') ? innerW - 200 : innerW;
      const lh = (k === 'footNote') ? 36 : 42;
      wrapText(g, txt, p.x * W, p.y * H, w, lh, 2, false);
    } else {
      g.fillText(txt, p.x * W, p.y * H);
    }
    g.restore();
  });
  // 自訂貼圖（可拖的 emoji／文字／自己的圖片）：置中對齊
  eventPreview.stickers.forEach(s => {
    const sz = s.size || 72;
    if(s.src){
      // 圖片貼圖：以「寬或高＝size」等比縮放，中心點 = (x,y)
      // 用全域圖片快取（下方 load 時建立）— 尚未載完就略過，載完會再重繪
      const im = eventPreviewStickerImage(s);
      if(!im) return;
      const k = sz / Math.max(im.width || 1, im.height || 1);
      const w = im.width * k, h = im.height * k;
      g.save();
      g.drawImage(im, s.x * W - w / 2, s.y * H - h / 2, w, h);
      g.restore();
      return;
    }
    const txt = String(s.text || '').trim();
    if(!txt) return;
    g.save();
    g.fillStyle = s.color || pal.fg;
    g.font = `800 ${sz}px ${EVENT_PREVIEW_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(txt, s.x * W, s.y * H);
    g.restore();
  });
}
// 貼圖圖片快取：src（dataUrl）→ Image；載入後觸發一次預覽重繪
const _eventPreviewImgs = {};
function eventPreviewStickerImage(s){
  const src = s && s.src;
  if(!src) return null;
  const c = _eventPreviewImgs[src];
  if(c && c.complete && c.naturalWidth) return c;
  if(!c){
    const im = new Image();
    im.onload = () => { try { eventPreviewDraw(); } catch(e){} };
    im.src = src;
    _eventPreviewImgs[src] = im;
  }
  return null;
}
// ---- 分享主題（自訂）：把編輯好的預覽圖排好（文字／位置／貼圖／色系／對齊）存下來重用 ----
// 存在 challenges.customThemes[]（不升 SCHEMA_VERSION，非破壞性新增）。
// 一筆 theme: { key, name, kicker, title, desc, periodText, progressText, footNote,
//   theme, dark, align, qr, pos, stickers, ico }
// pos / stickers 是 0–1 相對座標，跟 eventPreview 同形狀；套用時直接覆蓋 eventPreview。
function challengeThemeStore(){
  const st = challengeStore();
  return Array.isArray(st.customThemes) ? st.customThemes : [];
}
function saveChallengeThemeStore(list){
  const st = challengeStore();
  st.customThemes = list;
  saveChallengeStore(st);
}
// 目前預覽狀態 → 一筆可存的 theme；name 由使用者給（空就 fallback）
function eventThemeSnapshot(name){
  const nm = String(name || '').trim().slice(0, 20);
  if(!nm) return null;
  return {
    key: 'th_' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
    name: nm,
    kicker: eventPreview.kicker, title: eventPreview.title, desc: eventPreview.desc,
    periodText: eventPreview.periodText, progressText: eventPreview.progressText, footNote: eventPreview.footNote,
    theme: eventPreview.theme, dark: eventPreview.dark, align: eventPreview.align,
    qr: eventPreview.qr,
    // pos / stickers 深拷貝（不改到目前預覽的活物件）
    pos: JSON.parse(JSON.stringify(eventPreview.pos || {})),
    stickers: JSON.parse(JSON.stringify(eventPreview.stickers || [])),
  };
}
// 存目前樣式為主題（按鈕呼叫）
function eventPreviewSaveTheme(){
  const nm = (typeof prompt === 'function' ? prompt(t('challenge.previewThemeName')) : '') || '';
  if(!String(nm).trim()) return;
  const snap = eventThemeSnapshot(nm);
  if(!snap) return;
  const list = challengeThemeStore().slice();
  // 同名就覆蓋（避免一直堆重複）
  const i = list.findIndex(x => x && x.name === snap.name);
  if(i >= 0) list[i] = snap; else list.push(snap);
  if(list.length > 20) list.splice(0, list.length - 20);
  saveChallengeThemeStore(list);
  renderEventEditor();
  eventLog(t('challenge.previewThemeSaved'));
}
// 套用自訂主題到目前預覽（複製一份，之後改預覽不會動到主題）
function eventPreviewApplyTheme(key){
  const th = challengeThemeStore().find(x => x && x.key === key);
  if(!th) return;
  eventPreview.kicker = th.kicker || ''; eventPreview.title = th.title || ''; eventPreview.desc = th.desc || '';
  eventPreview.periodText = th.periodText || ''; eventPreview.progressText = th.progressText || ''; eventPreview.footNote = th.footNote || '';
  eventPreview.theme = (th.theme === undefined) ? null : th.theme;
  eventPreview.dark = (th.dark === undefined) ? null : th.dark;
  eventPreview.align = (th.align === undefined) ? null : th.align;
  eventPreview.qr = (th.qr !== false);
  eventPreview.pos = JSON.parse(JSON.stringify(th.pos || {}));
  eventPreview.stickers = JSON.parse(JSON.stringify(th.stickers || []));
  renderEventEditor();
  eventLog(t('challenge.previewThemeApplied'));
}
function eventPreviewDeleteTheme(key){
  const list = challengeThemeStore().filter(x => x && x.key !== key);
  saveChallengeThemeStore(list);
  renderEventEditor();
}
// 下拉選擇：有 key 就套用，選「管理」就把目前選到的再按一次選項？
// 這裡做兩段：選一台主題→套用；選「管理」→ prompt 要刪哪一顆（同名數少，直接列出編號）
function eventPreviewMyThemePick(v){
  if(!v) return;
  if(v === '__del__'){
    const list = challengeThemeStore();
    if(!list.length) return;
    const names = list.map((x, i) => (i + 1) + '. ' + x.name).join('\n');
    const ans = (typeof prompt === 'function' ? prompt(t('challenge.previewThemeDelHint') + '\n' + names) : '') || '';
    const i = Math.round(Number(ans)) - 1;
    if(i >= 0 && i < list.length) eventPreviewDeleteTheme(list[i].key);
    else renderEventEditor();
    return;
  }
  eventPreviewApplyTheme(v);
}
// overlay DOM（拖曳方塊）：canvas 上面疊可拖的絕對定位 div；座標用 0–1 相對
// 位置一律對齊 canvas 實際顯示框（stage 可能比 canvas 寬），handle 的中心對到文字 baseline 的視覺中心
function eventPreviewLayoutOverlay(W, H, def){
  const stage = document.getElementById('evPreviewStage');
  if(!stage) return;
  const canvas = document.getElementById('evPreviewCanvas');
  const old = stage.querySelector('.ev-preview-ov');
  if(old) old.remove();
  // stage 內邊距與 canvas 顯示位置：ov 要用 canvas 的實際位置，不然百分比會偏
  const stRect = stage.getBoundingClientRect();
  const cRect = canvas ? canvas.getBoundingClientRect() : stRect;
  const cw = cRect.width || 1, ch = cRect.height || 1;
  const sc = cw / W;
  const box = document.createElement('div');
  box.className = 'ev-preview-ov';
  box.style.left = (cRect.left - stRect.left) + 'px';
  box.style.top = (cRect.top - stRect.top) + 'px';
  box.style.width = cw + 'px';
  box.style.height = ch + 'px';
  const defaults = eventPreviewDefaultPos(def);
  const items = [];
  EVENT_PREVIEW_BLOCKS.forEach(k => {
    const txt = eventPreviewText(k, def);
    if(!txt) return;
    const p = eventPreviewPosOf(k, def, defaults);
    if(!p) return;
    // y 存 baseline；overlay 以文字中線放置，往上補半個字高（中文字視覺中心約 0.35em）
    items.push({ k, label: txt, x: p.x, y: p.y, size: EVENT_PREVIEW_SIZE[k], align: p.align });
  });
  (eventPreview.stickers || []).forEach((s) => {
    const label = s.src ? (t('challenge.previewStickerImage') || '🖼') : (s.text || '✳');
    items.push({ k: 'sticker:' + s.id, label: label, x: s.x, y: s.y, size: s.size || 72, sticker: s });
  });
  items.forEach(it => {
    const d = document.createElement('div');
    d.className = 'ev-preview-handle' + (it.sticker ? ' ev-preview-handle-sticker' : '');
    if(it.sticker && it.sticker.src){
      // 圖片貼圖：handle 用縮圖當背景，大小同 canvas 的繪製尺寸
      d.classList.add('ev-preview-handle-img');
      const pxSize = Math.max(16, Math.round(it.size * sc));
      d.style.width = pxSize + 'px';
      d.style.height = pxSize + 'px';
      d.style.backgroundImage = 'url(' + JSON.stringify(it.sticker.src) + ')';
      d.textContent = '';
    } else {
      d.textContent = it.label;
    }
    d.style.left = (it.x * 100) + '%';
    // baseline → middle：offset = -0.35em（em 用實際顯示字級）
    const px = Math.max(10, Math.round(it.size * sc));
    if(!(it.sticker && it.sticker.src)) d.style.fontSize = px + 'px';
    d.style.top = (it.y * 100) + '%';
    // 靠左對齊：handle 從字首往右長，transform 不置中 x，避免左邊被撐出 canvas
    d.style.transform = (it.sticker || it.align === 'center') ? 'translate(-50%, calc(-50% - 0.35em))' : 'translate(0, calc(-50% - 0.35em))';
    if(it.sticker) d.style.transform = 'translate(-50%, -50%)';
    d.dataset.key = it.k;
    d.dataset.align = it.align || 'left';
    box.appendChild(d);
    eventPreviewBindDrag(d, it, box);
  });
  stage.appendChild(box);
  eventPreviewBindResize();
}
// 拖曳：pointerdown 記開始位，move 更新（%），up 寫回 eventPreview → 重繒
// 位移量只算 move 期間的 delta，避免抓住字尾時跳到指標中心
function eventPreviewBindDrag(el, it, box){
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const rect = (box || el.parentElement).getBoundingClientRect();
    const startX = (el._nx !== undefined) ? el._nx : it.x;
    const startY = (el._ny !== undefined) ? el._ny : it.y;
    const px0 = e.clientX, py0 = e.clientY;
    const move = (ev) => {
      const x = Math.min(1, Math.max(0, startX + (ev.clientX - px0) / rect.width));
      const y = Math.min(1, Math.max(0, startY + (ev.clientY - py0) / rect.height));
      el.style.left = (x * 100) + '%';
      el.style.top = (y * 100) + '%';
      el._nx = x; el._ny = y;
    };
    const up = () => {
      const nx = (el._nx !== undefined) ? el._nx : startX;
      const ny = (el._ny !== undefined) ? el._ny : startY;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if(it.sticker){
        const s = eventPreview.stickers.find(z => z.id === it.sticker.id);
        if(s){ s.x = nx; s.y = ny; }
      } else if(it.k !== 'sticker'){
        eventPreview.pos[it.k] = { x: nx, y: ny };
      }
      eventPreviewDraw();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}
// 新增貼圖（下一個 id；預設放中央，大小 72，白/黑依主題）
function eventPreviewAddSticker(){
  const id = 'st' + Date.now().toString(36);
  eventPreview.stickers.push({ id, text: '✨ 加油', x: 0.5, y: 0.5, size: 72, color: '' });
  // 貼圖清單是 DOM，新增後要重繪面板才看得到輸入框
  renderEventEditor();
}
// 新增圖片貼圖：選圖 → 縮圖轉 dataUrl 存進 sticker（不存原檔，只存縮圖，避免 LocalStorage 撐爆）
const EVENT_PREVIEW_IMG_MAX = 512;
function eventPreviewAddImage(){
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = () => {
    const f = inp.files && inp.files[0];
    if(!f) return;
    if(f.size > 6 * 1024 * 1024){ log(t('challenge.previewImgTooBig')); return; }
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        try {
          const k = Math.min(1, EVENT_PREVIEW_IMG_MAX / Math.max(im.width || 1, im.height || 1));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(im.width * k));
          c.height = Math.max(1, Math.round(im.height * k));
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          const src = c.toDataURL('image/png');
          const id = 'st' + Date.now().toString(36);
          eventPreview.stickers.push({ id, src, x: 0.5, y: 0.5, size: 160 });
          _eventPreviewImgs[src] = im;
          renderEventEditor();
        } catch(e){ log(t('challenge.previewImgFail')); }
      };
      im.onerror = () => log(t('challenge.previewImgFail'));
      im.src = fr.result;
    };
    fr.onerror = () => log(t('challenge.previewImgFail'));
    fr.readAsDataURL(f);
  };
  inp.click();
}
// 貼圖編輯（改字／字級）：即時重繒
function eventPreviewStickerEdit(id, field, v){
  const s = eventPreview.stickers.find(z => z.id === id);
  if(!s) return;
  if(field === 'size'){
    const max = s.src ? 480 : 240;
    s.size = Math.max(24, Math.min(max, Math.round(Number(v) || 72)));
  } else {
    s[field] = v;
  }
  eventPreviewDraw();
}
function eventPreviewStickerRemove(id){
  eventPreview.stickers = eventPreview.stickers.filter(z => z.id !== id);
  renderEventEditor();
}
// 統一還原：文字、版面、位置、貼圖、主題全回預設
function eventPreviewResetAll(){
  eventPreview.kicker = ''; eventPreview.title = ''; eventPreview.desc = '';
  eventPreview.periodText = ''; eventPreview.progressText = ''; eventPreview.footNote = '';
  eventPreview.theme = null; eventPreview.dark = null; eventPreview.align = null;
  eventPreview.qr = true; eventPreview.qrUrl = '';
  eventPreview.pos = {}; eventPreview.stickers = [];
  renderEventEditor();
}
// 預覽區面板 html：選場（草稿＋清單）＋A 欄位＋B 拖曳舞台＋貼圖＋按鈕
function eventPreviewPanelHtml(){
  const def = eventPreviewDef();
  const customs = challengeCustoms();
  const draftName = String(challengeEditorDraft().draft.name || '').trim();
  const draftLabel = t('challenge.previewPickDraft') + (draftName ? '：' + draftName : '');
  const pickOpts = [`<option value="draft"${eventPreview.pick === 'draft' ? ' selected' : ''}>${escapeHtml(draftLabel)}</option>`]
    .concat(customs.map(c => `<option value="${escapeHtml(String(c.key))}"${eventPreview.pick === c.key ? ' selected' : ''}>${escapeHtml((c.ico || '🎯') + ' ' + (c.name || ''))}</option>`)).join('');
  const themeVal = (eventPreview.theme === null) ? ((def && def.theme) || '') : eventPreview.theme;
  const themeOpts = [`<option value=""${!themeVal ? ' selected' : ''}>${escapeHtml(t('challenge.themeNone'))}</option>`]
    .concat(CHALLENGE_THEMES.filter(th => th.key).map(th => `<option value="${th.key}"${themeVal === th.key ? ' selected' : ''}>${th.emoji} ${escapeHtml(t('challenge.theme.' + th.key))}</option>`)).join('');
  const darkVal = (eventPreview.dark === null) ? 'auto' : (eventPreview.dark ? 'dark' : 'light');
  const darkOpts = ['auto','light','dark'].map(v => `<option value="${v}"${darkVal === v ? ' selected' : ''}>${escapeHtml(t('challenge.previewDark.' + v))}</option>`).join('');
  const alignVal = eventPreview.align || 'auto';
  const alignOpts = ['auto','left','center'].map(v => `<option value="${v}"${alignVal === v ? ' selected' : ''}>${escapeHtml(t('challenge.previewAlign.' + v))}</option>`).join('');
  const qrVal = eventPreview.qr ? 'on' : 'off';
  // 自訂分享主題：存下來的樣式（下拉套用＋刪）
  const myThemes = challengeThemeStore();
  const myThemeOpts = `<option value="">${escapeHtml(t('challenge.previewThemePick'))}</option>` +
    myThemes.map(x => `<option value="${escapeHtml(x.key)}">${escapeHtml(x.name)}</option>`).join('') +
    (myThemes.length ? `<option value="__del__">${escapeHtml(t('challenge.previewThemeManage'))}</option>` : '');
  const myThemeHtml = `<div class="ev-preview-mytheme">
    <label class="ev-field"><span>${escapeHtml(t('challenge.previewMyThemes'))}</span>
      <select id="evPreviewMyThemeSel" onchange="eventPreviewMyThemePick(this.value)">${myThemeOpts}</select></label>
  </div>`;
  const stickerHtml = (eventPreview.stickers || []).map(s => `<div class="ev-preview-sticker">${s.src ? `
      <img class="ev-preview-sticker-thumb" src="${escapeHtml(s.src)}" alt="${escapeHtml(t('challenge.previewStickerImage'))}">
      <span class="ev-preview-sticker-img-label">${escapeHtml(t('challenge.previewStickerImage'))}</span>
    ` : `
      <input type="text" maxlength="20" value="${escapeHtml(s.text || '')}" oninput="eventPreviewStickerEdit('${escapeHtml(s.id)}','text',this.value)" aria-label="${escapeHtml(t('challenge.previewStickerText'))}">
    `}
      <input type="number" min="24" max="${s.src ? 480 : 240}" value="${escapeHtml(String(s.size || 72))}" oninput="eventPreviewStickerEdit('${escapeHtml(s.id)}','size',this.value)" aria-label="${escapeHtml(t('challenge.previewStickerSize'))}">
      <button type="button" class="chal-del" onclick="eventPreviewStickerRemove('${escapeHtml(s.id)}')" title="${escapeHtml(t('challenge.previewStickerRemove'))}" aria-label="${escapeHtml(t('challenge.previewStickerRemove'))}">🗑</button>
    </div>`).join('');
  const noDef = !def;
  return `<div class="ev-preview-panel">
    <label class="ev-field"><span>${escapeHtml(t('challenge.previewPickLabel'))}</span>
      <select id="evPreviewPick" onchange="eventPreviewPick(this.value)">${pickOpts}</select></label>
    <div class="ev-preview-fields">
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewKicker'))}</span>
        <input type="text" maxlength="40" value="${escapeHtml(eventPreview.kicker)}" placeholder="${escapeHtml(t('challenge.previewKickerPh'))}" oninput="eventPreviewEdit('kicker', this.value)"></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewTitleLabel'))}</span>
        <input type="text" maxlength="40" value="${escapeHtml(eventPreview.title)}" placeholder="${escapeHtml(t('challenge.previewTitlePh'))}" oninput="eventPreviewEdit('title', this.value)"></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewDesc'))}</span>
        <input type="text" maxlength="80" value="${escapeHtml(eventPreview.desc)}" placeholder="${escapeHtml(t('challenge.previewDescPh'))}" oninput="eventPreviewEdit('desc', this.value)"></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewPeriodText'))}</span>
        <input type="text" maxlength="40" value="${escapeHtml(eventPreview.periodText)}" placeholder="${escapeHtml(t('challenge.previewPeriodPh'))}" oninput="eventPreviewEdit('periodText', this.value)"></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewProgressText'))}</span>
        <input type="text" maxlength="30" value="${escapeHtml(eventPreview.progressText)}" placeholder="${escapeHtml(t('challenge.previewProgressPh'))}" oninput="eventPreviewEdit('progressText', this.value)"></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewFootNote'))}</span>
        <input type="text" maxlength="60" value="${escapeHtml(eventPreview.footNote)}" placeholder="${escapeHtml(t('challenge.previewFootNotePh'))}" oninput="eventPreviewEdit('footNote', this.value)"></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewThemeLabel'))}</span>
        <select id="evPreviewThemeSel" onchange="eventPreviewTheme(this.value)">${themeOpts}</select></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewDarkLabel'))}</span>
        <select id="evPreviewDarkSel" onchange="eventPreviewToggleDark(this.value)">${darkOpts}</select></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewAlignLabel'))}</span>
        <select id="evPreviewAlignSel" onchange="eventPreviewAlign(this.value)">${alignOpts}</select></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewQrLabel'))}</span>
        <select id="evPreviewQrSel" onchange="eventPreviewQrToggle(this.value)">
          <option value="on"${qrVal === 'on' ? ' selected' : ''}>${escapeHtml(t('challenge.previewQrOn'))}</option>
          <option value="off"${qrVal === 'off' ? ' selected' : ''}>${escapeHtml(t('challenge.previewQrOff'))}</option>
        </select></label>
    </div>
    <div class="ev-preview-hint">${escapeHtml(t('challenge.previewDragHint'))}</div>
    ${myThemeHtml}
    <div class="ev-preview-stage" id="evPreviewStage">
      <canvas id="evPreviewCanvas" class="ev-preview-canvas" aria-label="${escapeHtml(t('challenge.previewTitle'))}"></canvas>
    </div>
    ${noDef ? `<div class="chal-custom-hint">${escapeHtml(t('challenge.previewNeedDef'))}</div>` : ''}
    <div class="ev-item-actions">
      <button type="button" class="btn btn-secondary ev-btn ev-preview-draw-btn" onclick="eventPreviewAddSticker()"${noDef ? ' disabled' : ''}>${escapeHtml(t('challenge.previewAddSticker'))}</button>
      <button type="button" class="btn btn-secondary ev-btn ev-preview-draw-btn" onclick="eventPreviewAddImage()"${noDef ? ' disabled' : ''}>${escapeHtml(t('challenge.previewAddImage'))}</button>
      <button type="button" class="btn btn-secondary ev-btn ev-preview-draw-btn" onclick="eventPreviewDraw()"${noDef ? ' disabled' : ''}>${escapeHtml(t('challenge.previewRender'))}</button>
      <button type="button" class="btn btn-secondary ev-btn ev-preview-draw-btn" onclick="eventPreviewSaveTheme()"${noDef ? ' disabled' : ''}>${escapeHtml(t('challenge.previewSaveTheme'))}</button>
      <button type="button" class="btn btn-primary ev-btn ev-preview-draw-btn" onclick="eventPreviewDownload()"${noDef ? ' disabled' : ''}>${escapeHtml(t('challenge.previewDownload'))}</button>
      <button type="button" class="btn btn-secondary ev-btn ev-preview-draw-btn" onclick="eventPreviewResetAll()"${noDef ? ' disabled' : ''}>${escapeHtml(t('challenge.previewReset'))}</button>
    </div>
    ${stickerHtml ? `<div class="ev-preview-stickers">${stickerHtml}</div>` : ''}
  </div>`;
}
// 還原成預設文字（相容舊呼叫，轉給 eventPreviewResetAll）
function eventPreviewReset(){ eventPreviewResetAll(); }
// 下載預覽圖（canvas → dataUrl）
function eventPreviewDownload(){
  const canvas = document.getElementById('evPreviewCanvas');
  if(!canvas || !canvas.classList.contains('ev-preview-show')) return;
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = t('share.filename', { date: today() });
  a.click();
}

// ---- 編輯器頁渲染 ----
function renderEventEditor(){
  const el = document.getElementById('eventEditorBox');
  if(!el) return;
  // 關掉編輯器（例如按返回）再次進來：沒有草稿物件就先建一份
  const ed = challengeEditorDraft();
  const d = ed.draft;
  // 編輯中的賽事若已不存在（被刪），退回新模式，不然儲存時會找不到 key
  if(ed.mode === 'edit' && ed.key && !challengeCustoms().some(x => x && x.key === ed.key)){
    ed.mode = 'new'; ed.key = null; ed.draft = challengeCustomNewDraft();
  }
  // 與表單欄位相關的清單（下拉）
  const typeOpts = CHALLENGE_CUSTOM_TYPES.map(tp => `<option value="${tp}"${d.type === tp ? ' selected' : ''}>${escapeHtml(t('challenge.type.' + tp))}</option>`).join('');
  const quads = QUADRANTS.map(q => `<option value="${q.key}"${d.quad === q.key ? ' selected' : ''}>${q.icon} ${escapeHtml(t('challenge.quad.' + q.key))}</option>`).join('');
  const habits = ((typeof db.getHabits === 'function') ? db.getHabits() : []).filter(h => h && h.active !== false);
  if(d.type === 'habitDays' && !d.habitId && habits.length) d.habitId = habits[0].id;
  const habitOpts = habits.map(h => `<option value="${escapeHtml(String(h.id))}"${String(d.habitId) === String(h.id) ? ' selected' : ''}>${escapeHtml(h.text || '')}</option>`).join('');
  const subOpts = QUADRANTS.map(q => `<optgroup label="${q.icon} ${escapeHtml(t('challenge.quad.' + q.key))}">` +
    q.subs.map(s => `<option value="${s.key}"${d.subKey === s.key ? ' selected' : ''}>${escapeHtml(t('sub.' + s.key))}</option>`).join('') + '</optgroup>').join('');
  const moodOpts = [5,4,3,2,1].map(n => `<option value="${n}"${String(d.moodMin) === String(n) ? ' selected' : ''}>${n}${n >= 4 ? ' 😄' : n === 3 ? ' 😐' : ' 😢'} ${escapeHtml(t('challenge.moodStep.' + n))}</option>`).join('');
  const plans = [{ n:'7', label: t('challenge.planWeek') }, { n:'14', label: t('challenge.planTwoWeeks') }, { n:'30', label: t('challenge.planMonth') }];
  const trial = eventDraftTrial(d);
  const customs = challengeCustoms();
  const isEdit = ed.mode === 'edit';
  // 節慶主題下拉：第一項「一般（無主題）」＋各主題（emoji + 名稱）；已有 theme 的 pref 自動選中
  const themeOpts = [`<option value=""${!d.theme ? ' selected' : ''}>${escapeHtml(t('challenge.themeNone'))}</option>`]
    .concat(CHALLENGE_THEMES.filter(th => th.key).map(th => `<option value="${th.key}"${d.theme === th.key ? ' selected' : ''}>${th.emoji} ${escapeHtml(t('challenge.theme.' + th.key))}</option>`)).join('');
  // MM-DD 期間限定的月份/日下拉（空＝不限）；只有選了主題才顯示（沒主題就當一般賽事）
  // 月/日拆開放草稿（fromM/fromD/toM/toD）：選了月還沒選日時重繪不會把月弄丟
  const fromMonth = String(d.fromM || (d.from || '').slice(0, 2) || ''), fromDay = String(d.fromD || (d.from || '').slice(3, 5) || '');
  const toMonth = String(d.toM || (d.to || '').slice(0, 2) || ''), toDay = String(d.toD || (d.to || '').slice(3, 5) || '');
  const mmOpts = (sel) => ['', '01','02','03','04','05','06','07','08','09','10','11','12'].map(m => `<option value="${m}"${sel === m ? ' selected' : ''}>${m ? m + ' 月' : t('challenge.periodNone')}</option>`).join('');
  const ddOpts = (sel) => ['', '01','02','03','04','05','06','07','08','09','10','11','12','13','14','15','16','17','18','19','20','21','22','23','24','25','26','27','28','29','30','31'].map(x => `<option value="${x}"${sel === x ? ' selected' : ''}>${x ? Number(x) + ' 日' : '—'}</option>`).join('');

  // 賽事列表：每筆顯示 圖示 / 名稱 / 分級 / 條件 / 三個動作（開戰·編輯·複製）/ 分享 / 刪除
  let listHtml = '';
  if(customs.length){
    listHtml = '<div class="ev-list">' + customs.map(c => {
      const def = challengeDef(c.key) || Object.assign({ custom:true }, c);
      const tier = challengeTier(def);
      const active = challengeActive();
      const isActive = active && active.defKey === c.key;
      const canInv = challengeCanInvite(def);
      const th = challengeThemeOf(def);
      const offPeriod = !challengePeriodOk(def);
      return `<div class="ev-item${isEdit && ed.key === c.key ? ' ev-item-editing' : ''}${th ? ' ev-item-theme chal-theme-' + th.key : ''}">
        <div class="ev-item-head">
          <span class="chal-ico">${escapeHtml(c.ico || '🎯')}</span>
          <span class="chal-name">${th ? th.emoji + ' ' : ''}${escapeHtml(challengeName(def))}</span>
          <span class="chal-tier chal-tier-${tier}">${challengeTierSvg(tier, 12)} ${t('challenge.tier.' + tier)}</span>
          ${offPeriod ? `<span class="chal-period-off">${escapeHtml(t('challenge.periodOff'))}</span>` : ''}
          <span class="ev-item-xp">+${c.xp || 0} XP</span>
        </div>
        <div class="chal-item-desc">${escapeHtml(challengeDesc(def))}${(def.from || def.to) ? ` · ${escapeHtml(t('challenge.periodRange', { from: def.from || '01-01', to: def.to || '12-31' }))}` : ''}</div>
        <div class="ev-item-actions">
          ${isActive ? `<span class="chal-done">${t('challenge.inProgress')}</span>` : (offPeriod ? '' : `<button class="btn btn-primary ev-btn" onclick="startChallenge('${c.key}')">${t('challenge.start')}</button>`)}
          <button class="btn btn-secondary ev-btn" onclick="editEventChallenge('${c.key}')">${t('challenge.edit')}</button>
          <button class="btn btn-secondary ev-btn" onclick="copyEventChallenge('${c.key}')">${t('challenge.copy')}</button>
          ${canInv ? `<button class="btn btn-secondary ev-btn" onclick="eventShareChallenge('${c.key}')">${t('challenge.shareEvent')}</button>` : ''}
          <button class="chal-del" onclick="removeCustomChallenge('${c.key}')" title="${escapeHtml(t('challenge.customDelete'))}" aria-label="${escapeHtml(t('challenge.customDelete'))}">🗑</button>
        </div>
      </div>`;
    }).join('') + '</div>';
  } else {
    listHtml = `<div class="ev-empty">${escapeHtml(t('challenge.noEvents'))}</div>`;
  }

  // 匯入框：解析預覽 → 確認收藏
  let importPreviewHtml = '';
  if(ed.importPreview){
    const p = ed.importPreview;
    // preview 欄位是「定義形狀」（type/quad/subKey/moodMin 完整）→ 先組 def 再叫 challengeDesc
    const previewDef = Object.assign({ badge:null, custom:true, ico:p.ico, name:p.name, target:Number(p.target), days:Number(p.days), moodMin: Number(p.moodMin || CHALLENGE_MOOD_MIN_DEFAULT) }, p);
    const pt = challengeTierFromScore(p.target * Math.max(1, p.days || 30));
    const pth = p.theme ? challengeThemeOf(p) : null;
    importPreviewHtml = `<div class="ev-preview${pth ? ' chal-theme chal-theme-' + pth.key : ''}">
      <div class="ev-preview-title">${escapeHtml(t('challenge.importPreviewTitle'))}</div>
      <div class="ev-item-head"><span class="chal-ico">${escapeHtml(p.ico || '🎯')}</span><span class="chal-name">${pth ? pth.emoji + ' ' : ''}${escapeHtml(p.name)}</span><span class="chal-tier chal-tier-${pt}">${challengeTierSvg(pt, 12)} ${t('challenge.tier.' + pt)}</span></div>
      <div class="chal-item-desc">${escapeHtml(challengeDesc(previewDef))}${(p.from || p.to) ? ` · ${escapeHtml(t('challenge.periodRange', { from: p.from || '01-01', to: p.to || '12-31' }))}` : ''}</div>
      <div class="ev-item-actions">
        <button class="btn btn-primary ev-btn" onclick="eventImportCommit()">${escapeHtml(t('challenge.importConfirm'))}</button>
        <button class="btn btn-secondary ev-btn" onclick="eventImportCancel()">${escapeHtml(t('challenge.importCancel'))}</button>
      </div>
    </div>`;
  } else if(ed.importText){
    importPreviewHtml = `<div class="ev-item-actions">
      <button class="btn btn-secondary ev-btn" onclick="eventImportPreview()">${escapeHtml(t('challenge.importParse'))}</button>
      <button class="btn btn-secondary ev-btn" onclick="eventImportClear()">${escapeHtml(t('challenge.importClear'))}</button>
    </div>`;
  }

  // 分享賽事（EV1）預覽：複製碼 / 複製連結
  let shareHtml = '';
  if(eventSharePreview){
    const sp = eventSharePreview;
    shareHtml = `<div class="ev-share">
      <div class="ev-preview-title">${escapeHtml(t('challenge.shareEventTitle'))}</div>
      <div class="chal-item-desc">${escapeHtml(t('challenge.shareEventNote', { name: sp.name }))}</div>
      <textarea class="ev-share-code" readonly rows="2" onclick="this.select()">${escapeHtml(sp.code)}</textarea>
      ${sp.url ? `<div class="ev-share-url"><input class="chal-invite-input" type="text" readonly value="${escapeHtml(sp.url)}" onclick="this.select()"></div>` : ''}
      <div class="ev-item-actions">
        <button class="btn btn-secondary ev-btn" onclick="eventShareCopy()">${escapeHtml(t('challenge.shareEventCopy'))}</button>
        <button class="btn btn-secondary ev-btn" onclick="eventShareClose()">${escapeHtml(t('challenge.shareEventClose'))}</button>
      </div>
    </div>`;
  }

  // 草稿修改欄位：文字就 oninput 寫草稿＋更新試算，不重繪（不然輸入中會跳焦點）
  // select（type / quad / habitId / subKey / moodMin）要重繪以顯示對應欄位
  const draftType = d.type;
  let dynamicFields = '';
  if(draftType === 'quadSubs') dynamicFields += `<select onchange="eventDraftSelect('quad', this.value)">${quads}</select>`;
  if(draftType === 'habitDays'){
    dynamicFields += habits.length ? `<select onchange="eventDraftSelect('habitId', this.value)">${habitOpts}</select>`
      : `<div class="chal-custom-hint">${escapeHtml(t('challenge.customNeedHabit'))}</div>`;
  }
  if(CHALLENGE_SUB_TYPES.indexOf(draftType) >= 0){
    dynamicFields += `<label class="ev-field"><span>${escapeHtml(t('challenge.subLabel'))}</span><select onchange="eventDraftSelect('subKey', this.value)">${subOpts}</select></label>`;
  }
  if(draftType === 'moodDays'){
    dynamicFields += `<label class="ev-field"><span>${escapeHtml(t('challenge.moodMinLabelShort'))}</span><select onchange="eventDraftSelect('moodMin', this.value)">${moodOpts}</select></label>`;
  }

  el.innerHTML = `
    <div class="ev-top">
      <div class="ev-top-text">
        <div class="ev-title">${escapeHtml(t('challenge.editorTitle'))}</div>
        <div class="ev-note">${escapeHtml(t('challenge.editorNote'))}</div>
      </div>
    </div>
    <div class="ev-list-title">${escapeHtml(t('challenge.myEvents', { n: customs.length }))}</div>
    ${listHtml}
    <div class="ev-form" id="evForm">
      <div class="ev-form-title">${escapeHtml(isEdit ? t('challenge.editTitle') : t('challenge.newTitle'))}</div>
      <div class="chal-custom-row">
        <input class="chal-custom-ico" type="text" maxlength="4" value="${escapeHtml(d.ico || '🎯')}" oninput="eventDraftInput('ico', this.value)" aria-label="${escapeHtml(t('challenge.customIcon'))}">
        <input class="chal-custom-name" type="text" maxlength="20" value="${escapeHtml(d.name || '')}" placeholder="${escapeHtml(t('challenge.customNamePh'))}" oninput="eventDraftInput('name', this.value)">
      </div>
      <select aria-label="${escapeHtml(t('challenge.typeLabel'))}" onchange="eventDraftSelect('type', this.value)">${typeOpts}</select>
      ${dynamicFields}
      <div class="chal-custom-row">
        <label class="chal-custom-field"><span>${escapeHtml(t('challenge.customTarget'))}</span><input type="number" min="1" max="999" value="${escapeHtml(String(d.target))}" oninput="eventDraftInput('target', this.value, true)"></label>
        <label class="chal-custom-field"><span>${escapeHtml(t('challenge.customDays'))}</span><input type="number" min="0" max="365" value="${escapeHtml(String(d.days))}" oninput="eventDraftInput('days', this.value, true)"></label>
      </div>
      <div class="ev-plans">${plans.map(p => `<button type="button" class="ev-plan-btn" onclick="eventPlanDays('${p.n}')">${escapeHtml(p.label)}</button>`).join('')}</div>
      <label class="ev-field"><span>${escapeHtml(t('challenge.themeLabel'))}</span>
        <select id="evThemeSel" onchange="eventDraftSelect('theme', this.value)">${themeOpts}</select></label>
      ${d.theme ? `<div class="ev-field"><span>${escapeHtml(t('challenge.periodLabel'))}</span>
        <div class="ev-period-row">
          <select aria-label="${escapeHtml(t('challenge.periodFrom'))}" onchange="eventPeriodSet('from','m', this.value)">${mmOpts(fromMonth)}</select>
          <select aria-label="${escapeHtml(t('challenge.periodFromDay'))}" onchange="eventPeriodSet('from','d', this.value)">${ddOpts(fromDay)}</select>
          <span class="ev-period-sep">→</span>
          <select aria-label="${escapeHtml(t('challenge.periodTo'))}" onchange="eventPeriodSet('to','m', this.value)">${mmOpts(toMonth)}</select>
          <select aria-label="${escapeHtml(t('challenge.periodToDay'))}" onchange="eventPeriodSet('to','d', this.value)">${ddOpts(toDay)}</select>
        </div>
        <div class="chal-custom-hint">${escapeHtml(t('challenge.periodHint'))}</div></div>` : ''}
      <div class="ev-trial" id="evTrial"><span class="chal-tier chal-tier-${trial.tier}">${challengeTierSvg(trial.tier, 12)} ${t('challenge.tier.' + trial.tier)}</span>
        <span class="ev-trial-xp">+${trial.xp} XP</span>
        <span class="ev-trial-days">${trial.days > 0 ? escapeHtml(t('challenge.customDescDays', { days: trial.days })) : escapeHtml(t('challenge.daysInfinite'))}</span></div>
      <div class="chal-custom-actions">
        ${isEdit ? `<button class="btn btn-primary" onclick="saveEventEditorEdit()">${escapeHtml(t('challenge.saveEdit'))}</button>`
          : `<button class="btn btn-primary" onclick="submitCustomChallenge()">${escapeHtml(t('challenge.customCreate'))}</button>`}
        ${isEdit ? `<button class="btn btn-secondary" onclick="eventNewDraft()">${escapeHtml(t('challenge.newTitle'))}</button>` : ''}
      </div>
    </div>
    ${shareHtml}
    <div class="ev-preview-block">
      <div class="ev-list-title">${escapeHtml(t('challenge.previewTitle'))}</div>
      <div class="ev-note">${escapeHtml(t('challenge.previewNote'))}</div>
      ${eventPreviewPanelHtml()}
    </div>
    <div class="ev-import">
      <div class="ev-list-title">${escapeHtml(t('challenge.importTitle'))}</div>
      <div class="ev-note">${escapeHtml(t('challenge.importNote'))}</div>
      <textarea id="evImportInput" class="ev-import-input" rows="2" placeholder="${escapeHtml(t('challenge.importPh'))}" oninput="eventImportInput(this.value)">${escapeHtml(ed.importText || '')}</textarea>
      ${importPreviewHtml}
    </div>`;
  // 預覽圖要等 DOM 插進去才能塞 src（canvas 繪圖在 eventPreviewDraw）
  eventPreviewDraw();
}
// 編輯器：「新賽事」重置草稿（從編輯模式回來）
function eventNewDraft(){
  const ed = challengeEditorDraft();
  ed.mode = 'new';
  ed.key = null;
  ed.draft = challengeCustomNewDraft();
  ed.importPreview = null;
  renderEventEditor();
  scrollEventEditorForm();
}
// 編輯器：快速選期間（7 / 14 / 30 天）
function eventPlanDays(n){
  const ed = challengeEditorDraft();
  ed.draft.days = String(n);
  renderEventEditor();
  scrollEventEditorForm();
}
// 編輯器：匯入取消 / 清空
function eventImportCancel(){
  challengeEditorDraft().importPreview = null;
  renderEventEditor();
}
function eventImportClear(){
  const ed = challengeEditorDraft();
  ed.importText = '';
  ed.importPreview = null;
  renderEventEditor();
}

// 獨立頁（event-editor.html）：沒有 10-app.js 的 boot，自己套 i18n、渲染編輯器、接上鍵盤操作
// 判斷方式：沒有 switchTab（10-app 才定義）但有 #eventEditorBox。
if(typeof switchTab !== 'function' && document.getElementById('eventEditorBox')){
  applyI18n();
  // 分享連結 /event-editor.html?ev=…：先把碼填進匯入框並預覽（別人點連結就能直接收藏）
  try {
    const raw = (new URLSearchParams(location.search)).get('ev') || '';
    if(raw){
      const ed = challengeEditorDraft();
      ed.importText = raw;
      const def = challengeTextToEventDef(raw);
      if(def){
        ed.importPreview = def;
        // 解析完就把 ?ev= 拿掉，重整不會再覆蓋已編輯的匯入框
        try { history.replaceState(null, '', location.pathname); } catch(_){}
      }
    }
  } catch(e){}
  renderEventEditor();
  // 鍵盤 Enter/Space 觸發按鈕型 span：沿用主站的 a11y 做法，但獨立頁沒有 initA11y
  document.addEventListener('keydown', (e) => {
    if(e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    const el = e.target.closest && e.target.closest('[data-a11y]');
    if(!el) return;
    e.preventDefault();
    el.click();
  });
}
