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
// 也接受整段分享文字（LINE 常見「賽事名 ＋ 換行 ＋ 碼／連結」），自行從中撈出碼或連結。
// 一律回「可放進 editors draft 的欄位」；失敗回 null
function challengeTextToEventDef(text){
  const raw = String(text || '').trim();
  if(!raw) return null;
  // 整段分享文字（LINE 常見「賽事名 ＋ 換行 ＋ 碼／連結」）：先把 EV1-/CHx- 碼或帶參數的連結撈出來再解析。
  // 判斷「純碼」或「純連結」：整段就是碼（EV1-/CHx-）、或是沒有空白的單一網址，才不撈。
  // 含空白（換行、全形空白也算）或中文標題→ 當整段文字撈。
  const pureCode = /^(EV1-|CH[1-5]-)\S*$/.test(raw);
  const pureUrl = /^https?:\/\/\S+$/.test(raw);
  if(!pureCode && !pureUrl){
    const m = raw.match(/(?:https?:\/\/\S*[?&](?:ev|ch)=\S+|(?:^|[\s「」『』（）()【】,:])((?:EV1-|CH[1-5]-)\S+))/);
    const hit = m ? (m[1] || m[0]) : '';
    if(hit){
      const out = challengeTextToEventDef(hit);
      if(out) return out;
    }
    return null;
  }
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
  // 連結參數可能被 URL 編碼（%2D 等），解一次再試
  try {
    const dec = decodeURIComponent(raw);
    if(dec !== raw){
      const out = challengeTextToEventDef(dec);
      if(out) return out;
    }
  } catch(e){}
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
// 貼上就自動解析：從 LINE/訊息貼過來常常就是「賽事名＋換行＋碼」，少按一次「解析」
// （直接從剪貼簿或 textarea 的值跑；解析失敗不吵，使用者還是能按「解析」）
function eventImportPaste(e){
  // 等瀏覽器貼完再讀 textarea 的值（Paste 事件的 clipboardData 不一定有值）
  setTimeout(() => {
    const ta = document.getElementById('evImportInput');
    const v = ta ? ta.value : '';
    const ed = challengeEditorDraft();
    ed.importText = v;
    const def = challengeTextToEventDef(v);
    if(def){ ed.importPreview = def; ed.importText = ''; renderEventEditor(); }
    else if(v){ renderEventEditor(); }
  }, 0);
}
// 「匯入」捷徑：從清單上方點進來 → 滾到匯入框並聚焦（手機不用滑很久才找到）
function eventImportFocus(){
  // 等下一轍再繪/布局完才卷
  setTimeout(() => {
    try {
      const box = document.getElementById('evImport');
      if(box && box.scrollIntoView) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const ta = document.getElementById('evImportInput');
      if(ta){ ta.focus(); }
    } catch(e){}
  }, 40);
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
  const res = challengeCollectDef(def);
  if(res === 'exists'){ eventLog(t('challenge.importExists')); ed.importPreview = null; renderEventEditor(); return; }
  if(res !== 'ok'){ eventLog(t('challenge.importInvalid')); return; }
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
  // 手機系統分享面板只有「分享到 App」，沒有「複製」選項；桌面則沒有原生分享。
  // 兩邊都先寫進剪貼簿，這樣不管關掉面板還是直接貼都有東西能粘。
  eventShareCopyText(code, url);
  if(navigator.share){
    navigator.share({ title: `${c.ico || '🎯'} ${c.name || ''}`, text: `${c.name || ''}\n${code}`, url: url || undefined }).then(() => {}, () => {});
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
    <div class="ev-list-title ev-list-title-row">${escapeHtml(t('challenge.myEvents', { n: customs.length }))}
      <button type="button" class="btn btn-secondary ev-btn ev-import-jump" onclick="eventImportFocus()">${escapeHtml(t('challenge.importTitle'))}</button>
    </div>
    <div class="ev-import" id="evImport">
      <div class="ev-list-title">${escapeHtml(t('challenge.importTitle'))}</div>
      <div class="ev-note">${escapeHtml(t('challenge.importNote'))}</div>
      <textarea id="evImportInput" class="ev-import-input" rows="2" placeholder="${escapeHtml(t('challenge.importPh'))}" oninput="eventImportInput(this.value)" onpaste="eventImportPaste(event)">${escapeHtml(ed.importText || '')}</textarea>
      ${importPreviewHtml}
    </div>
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
