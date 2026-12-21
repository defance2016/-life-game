/* 11-challenge — 打卡升級挑戰賽（V3.2）
 * 兩個模式並存：
 *   - 常駐賽季（season）：每週一個主題，目標取「本週」，到期結算
 *   - 自選挑戰（pick）  ：玩家從清單挑一個，開戰後限時完成
 * 判定全部複用既有資料（checkins / assessments / XP），獎勵 XP 存進 challenges.rewardXP，
 * computeProgress 會把它加進 totalXP；徽章沿用既有 badges key。
 * 與其他 js/*.js 共用全域作用域，載入順序不可調換（依賴 04 / 07 / 08a）。 */

// ---- 難度分級（青銅／白銀／黃金）----
// 固定挑戰直接標；自訂挑戰依「目標量 × 天數」換算分數落級
const CHALLENGE_TIERS = ['bronze', 'silver', 'gold'];
const CHALLENGE_TIER_ICONS = { bronze:'🥉', silver:'🥈', gold:'🥇' };
const CHALLENGE_TIER_COLORS = { bronze:'#b45309', silver:'#64748b', gold:'#b7791f' };

// ---- 挑戰定義 ----
// type：判定方式；days：期間（0 = 不限）；xp：完成獎勵；badge：完成給的徽章 code；tier：難度分級
const CHALLENGE_DEFS = [
  { key:'streak7',  ico:'🔥', type:'streakInRange', target:7,  days:7,  xp:30, badge:'ch_streak7', tier:'silver' },
  { key:'all4',     ico:'🌈', type:'all4InRange',   target:1,  days:7,  xp:25, badge:'ch_all4',    tier:'silver' },
  { key:'diary5',   ico:'✍',  type:'entryInRange',  target:5,  days:14, xp:20, badge:'ch_diary5',  tier:'bronze' },
  { key:'xp100',    ico:'⚡', type:'xpInRange',     target:100, days:14, xp:20, badge:'ch_xp100',   tier:'bronze' },
  { key:'levelup',  ico:'🚀', type:'levelUp',       target:1,  days:0,  xp:0,  badge:'ch_levelup', tier:'gold' },
  // ⑥ 更多挑戰類型：累積打卡天數 / 某象限子維度行動次數 / 執行某習慣天數
  { key:'days10',   ico:'📅', type:'countDays',     target:10, days:30, xp:25, badge:null, tier:'bronze' },
  { key:'body15',   ico:'💪', type:'quadSubs',      target:15, days:21, xp:30, badge:null, tier:'silver', quad:'body' },
  { key:'habit7',   ico:'🌾', type:'habitDays',     target:7,  days:14, xp:25, badge:null, tier:'bronze', habitId: null },
];
const CHALLENGE_MAP = {};
CHALLENGE_DEFS.forEach(d => { CHALLENGE_MAP[d.key] = d; });
// 常駐賽季：每 7 天輪替一個主題（以 1970-01-01 為錨點算週序）
const CHALLENGE_SEASON_POOL = ['streak7', 'all4', 'diary5'];
const CHALLENGE_SEASON_DAYS = 7;

// 自訂挑戰（challenges.custom[]）：{ key:'custom-<ts>', ico, name, type, target, days, quad, habitId, xp, tier }
function challengeCustoms(){
  const st = challengeStore();
  return Array.isArray(st.custom) ? st.custom : [];
}
// hasOwn：key 若叫 toString / constructor 之類會撞到 Object.prototype，查表要先確認是自己的
function challengeDef(key){
  const d = Object.prototype.hasOwnProperty.call(CHALLENGE_MAP, key) ? CHALLENGE_MAP[key] : null;
  if(!d) {
    // 自訂挑戰即時從 store 讀，存的是純資料、資料隨 key 走
    const c = challengeCustoms().find(x => x && x.key === key);
    if(!c) return null;
    // 旗標要放最後：舊資料若有 custom 欄位也不能蓋掉 true
    return Object.assign({ badge:null }, c, { custom:true });
  }
  // habit7 沒指定習慣：固定用第一個進行中的習慣
  if(d.type === 'habitDays' && !d.habitId){
    const h = challengeFirstHabit();
    if(!h) return d;
    return Object.assign({}, d, { habitId: h.id });
  }
  return d;
}
function challengeFirstHabit(){
  const hs = (typeof db.getHabits === 'function') ? db.getHabits() : [];
  return hs.find(h => h && h.active !== false) || null;
}
// 自訂挑戰可選的判定方式（與 challengeProgress 的 case 一一對應）
// 後三個（moodDays / subDays / quadDays）與 totalActions 是賽事編輯器新增的判定
const CHALLENGE_CUSTOM_TYPES = ['streakInRange','all4InRange','entryInRange','xpInRange','countDays','quadSubs','habitDays','moodDays','subDays','quadDays','totalActions'];
// 會用到「子維度」欄位的類型（跨裝置邀請碼帶子維度 key；本機沒有該子維度時該場不能開）
const CHALLENGE_SUB_TYPES = ['subDays','quadDays'];
// 心情下限：1–5，預設 3（普通以上就算好心情）
const CHALLENGE_MOOD_MIN_DEFAULT = 3;
// 心情門檻的驗證（自訂挑戰與賽事編輯器共用）
function challengeMoodMinOf(def){
  const n = Math.round(Number(def && def.moodMin));
  return (n >= 1 && n <= 5) ? n : CHALLENGE_MOOD_MIN_DEFAULT;
}
// 某類型是否指定了有效子維度（本機有這個子維度 key 才算）
function challengeSubValid(def){
  return !!(def && def.subKey && SUB_INDEX[def.subKey]);
}
// ---- 節慶主題（festival theme）：自訂賽事可以選一個節慶風格 ----
// 每個主題＝一組配色（淺色/深色卡片、強調色）+ 徽章字首 + 文案 key 字首。
// theme 只是視覺，不影響判定；期間限定用 fromMonth/fromDay/toMonth/toDay（MM-DD，含頭尾）。
// 之後要加新節日，只要在表裡加一筆（color 色相自動推出整組配色）。
const CHALLENGE_THEMES = [
  { key:'',        emoji:'',  color:'#0f766e', accentDark:'#5eead4' }, // 一般（不選）
  { key:'xmas',    emoji:'🎄', color:'#dc2626', accentDark:'#fca5a5' },
  { key:'newyear', emoji:'🎆', color:'#b45309', accentDark:'#fcd34d' },
  { key:'cny',     emoji:'🧧', color:'#b91c1c', accentDark:'#fca5a5' },
  { key:'valentine', emoji:'💝', color:'#db2777', accentDark:'#f9a8d4' },
  { key:'midautumn', emoji:'🌕', color:'#a16207', accentDark:'#fde68a' },
  { key:'halloween', emoji:'🎃', color:'#ea580c', accentDark:'#fdba74' },
  { key:'birthday', emoji:'🎂', color:'#7c3aed', accentDark:'#c4b5fd' },
  { key:'national', emoji:'🎌', color:'#1d4ed8', accentDark:'#93c5fd' },
];
const CHALLENGE_THEME_MAP = {};
CHALLENGE_THEMES.forEach(th => { if(th.key) CHALLENGE_THEME_MAP[th.key] = th; });
function challengeThemeOf(def){
  const k = def && def.theme;
  return (k && CHALLENGE_THEME_MAP[k]) ? CHALLENGE_THEME_MAP[k] : null;
}
// 期間限定：def.from/to 是 MM-DD（含頭尾）；沒填就永不過期。跨年（如 12-20 ~ 01-05）也支援。
function challengePeriodOk(def){
  const f = def && def.from, t2 = def && def.to;
  if(!f && !t2) return true;
  const md = String(today()).slice(5);
  const a = f || '01-01', b = t2 || '12-31';
  if(a <= b) return md >= a && md <= b;
  return md >= a || md <= b; // 跨年
}
// 這筆能不能出現在「可開戰」清單：期間外不給（但已進行中/歷史紀錄仍照常算）
function challengeVisibleNow(def){
  if(!def) return false;
  return challengePeriodOk(def);
}
// 依「目標量 × 天數」推難度分級（自訂挑戰用）
// 不用太精確：打得越久目標越高就越高級
function challengeTierFromScore(score){
  if(score >= 120) return 'gold';
  if(score >= 50) return 'silver';
  return 'bronze';
}
function challengeTier(def){
  if(def && def.tier) return def.tier;
  const days = def && def.days > 0 ? def.days : 30;
  return challengeTierFromScore((def && def.target || 1) * Math.max(1, days));
}
function challengeTierIcon(def, size){ return challengeTierSvg(challengeTier(def), size == null ? 14 : size); }
function challengeTierLabel(def){ return t('challenge.tier.' + challengeTier(def)); }
// 自訂比賽名：有存就用，沒存才退回內建名稱
function challengeDisplayName(def){
  const a = challengeActive();
  const custom = (a && a.defKey === def.key && String(a.name || '').trim()) ? String(a.name).trim() : '';
  return custom || challengeName(def);
}
function challengeName(def){
  if(!def) return '';
  if(def.custom) return def.name || t('challenge.customTitle');
  return t('challenge.' + def.key + '.name');
}
function challengeDesc(def){
  if(!def) return '';
  if(def.custom){
    // 自訂挑戰的條件描述只存 type/target/days/quad/habitId/subKey/moodMin，字組在渲染時組裝，換語言不會殘留舊語言
    const hs = (def.type === 'habitDays') ? ((typeof db.getHabits === 'function') ? db.getHabits() : []) : [];
    const habit = hs.find(h => h && h.id === def.habitId);
    // 象限來自 def.quad，或選了子維度時從子維度反推（兩者都存）
    const qi = def.subKey && SUB_INDEX[def.subKey];
    const q = QUAD_INDEX[def.quad] || (qi && qi.quad);
    const sub = qi ? t('sub.' + def.subKey) : '';
    const mood = (def.type === 'moodDays') ? t('challenge.moodMinLabel', { n: challengeMoodMinOf(def) }) + ' · ' : '';
    const subLine = (def.type === 'subDays') ? (sub ? sub + ' · ' : t('challenge.anySub') + ' · ') : '';
    // 模板：{type} · 目標 {target} · {scope}{mood}{sub}{habit}→ {days}
    // 每一個非空片段自己帶尾分隔，空片段不動，最後收斂多重分隔符（無效佔位符不留「 ·  ·」）
    let desc = t('challenge.customDesc', {
      type: t('challenge.type.' + def.type),
      target: def.target,
      scope: q ? t('challenge.quad.' + q.key) + ' · ' : '',
      sub: subLine,
      mood: mood,
      habit: habit ? (habit.text || '') + ' · ' : '',
      days: def.days > 0 ? t('challenge.customDescDays', { days: def.days }) : t('challenge.daysInfinite'),
    });
    // 連續的多重分隔符（空佔位符造成）壓成一個；「 · →」→「 →」
    return desc.replace(/(\s*·\s*){2,}/g, ' · ').replace(/\s*·\s*→/g, ' →');
  }
  return t('challenge.' + def.key + '.desc');
}
// 清單上顯示的期間（自訂挑戰可能不限時：days 0）
function challengePeriodLabel(def){
  return (def && def.days > 0) ? t('challenge.daysLeft', { n: def.days }) : t('challenge.daysInfinite');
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
  if(err){ log(t(err)); return; }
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
  log(t('challenge.customSaved'));
}
// 編輯既有自訂賽事：key 不變，active 上的 defKey 仍然指得到（進行中時改條件會重算進度，這是預期行為）
function saveEventEditorEdit(){
  const ed = challengeEditorDraft();
  if(ed.mode !== 'edit' || !ed.key) return;
  const err = challengeDraftError(ed.draft);
  if(err){ log(t(err)); return; }
  const st = challengeStore();
  const custom = challengeCustoms().slice();
  const i = custom.findIndex(x => x && x.key === ed.key);
  if(i < 0){ log(t('challenge.customInvalid')); return; }
  // 保留原本 key；舊版對應欄位清掉，避免 type 改成 habitDays 後殘留 subKey 等
  custom[i] = challengeDraftToRaw(ed.draft, ed.key);
  st.custom = custom;
  saveChallengeStore(st);
  challengeEditor = null;
  renderEventEditor();
  try { renderChallenge(); } catch(e){}
  log(t('challenge.customUpdated'));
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
  log(t('challenge.customDeleted'));
}

// ---- 設定：挑戰賽開關 + 自訂比賽名（存 profile，不新增 DATA_KEYS）----
function challengeEnabled(){
  const p = (typeof getProfile === 'function') ? getProfile() : {};
  return p.challengeOn !== false;
}
function toggleChallengeOn(){
  const p = (typeof getProfile === 'function') ? getProfile() : {};
  p.challengeOn = !challengeEnabled();
  db.set('profile', p);
  renderChallengeSwitch();
  try { renderChallenge(); } catch(e){}
}
function renderChallengeSwitch(){
  const el = document.getElementById('challengeSwitch');
  if(el) el.classList.toggle('on', challengeEnabled());
  const card = document.getElementById('challengeCard');
  if(card) card.style.display = challengeEnabled() ? '' : 'none';
  const nameRow = document.getElementById('challengeNameRow');
  if(nameRow) nameRow.style.display = challengeEnabled() ? '' : 'none';
  const nameInput = document.getElementById('challengeNameInput');
  if(nameInput){
    const a = challengeActive();
    nameInput.value = (a && a.name) ? a.name : '';
    nameInput.disabled = !challengeEnabled() || !a;
    nameInput.placeholder = a ? t('challenge.namePh') : t('challenge.namePhNoActive');
  }
}
// 設定頁改比賽名：寫入當前進行中的挑戰
function setChallengeName(v){
  const a = challengeActive();
  if(!a) { renderChallengeSwitch(); return; }
  const st = challengeStore();
  st.active.name = String(v || '').trim().slice(0, 30);
  saveChallengeStore(st);
  try { renderChallenge(); } catch(e){}
  try { log(t('challenge.nameSaved')); } catch(e){}
}

// ---- 期間工具（日期一律 YYYY-MM-DD）----
function challengeAddDays(dateStr, n){
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return dateStrOf(d);
}
function dateStrOf(d){
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function challengeDaysBetween(a, b){
  return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
}

// ---- 儲存（challenges key，非破壞性新增，不升 SCHEMA_VERSION）----
function challengeStore(){
  const raw = db.get('challenges', null);
  const st = (raw && typeof raw === 'object') ? raw : {};
  if(!st.active) st.active = null;
  if(!Array.isArray(st.history)) st.history = [];
  if(typeof st.rewardXP !== 'number') st.rewardXP = 0;
  return st;
}
function saveChallengeStore(st){ db.set('challenges', st); }

// ---- 判定 ----
// 期間內的日期過濾（含頭尾）
function challengeDatesInRange(data, startDate, endDate){
  const all = Array.isArray(data.checkins) ? data.checkins : [];
  return all
    .filter(c => c && c.date && c.date >= startDate && c.date <= endDate)
    .filter(c => (c.mood || String(c.entry || '').trim() || (c.subs || []).length || (c.habits || []).length))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
}
function challengeXpInRange(data, startDate, endDate){
  return challengeDatesInRange(data, startDate, endDate)
    .reduce((a, c) => a + quadsOfCheckin(c).length + synergiesOf(c).reduce((x, sy) => x + sy.xp, 0), 0);
}
// 計算單一挑戰在期間內的進度 → { cur, goal, done }
function challengeProgress(def, startDate, endDate, data){
  data = data || db.exportAll();
  const inRange = challengeDatesInRange(data, startDate, endDate);
  const dates = [...new Set(inRange.map(c => c.date))].sort();
  switch(def.type){
    case 'streakInRange': {
      // 與 buildStats 同源：連續天數（只算期間內日期）
      const { longest } = longestStreakRun(dates);
      return { cur: longest, goal: def.target, done: longest >= def.target };
    }
    case 'all4InRange': {
      const n = inRange.filter(c => quadsOfCheckin(c).length >= 4).length;
      return { cur: n, goal: def.target, done: n >= def.target };
    }
    case 'entryInRange': {
      const n = new Set(inRange.filter(c => String(c.entry || '').trim()).map(c => c.date)).size;
      return { cur: n, goal: def.target, done: n >= def.target };
    }
    case 'xpInRange': {
      // 開戰後（含當天）累積的 XP，扣掉開戰前已存的量
      const baseXp = (challengeStore().baseline && challengeStore().baseline[def.key] && challengeStore().baseline[def.key].xp) || 0;
      const xp = Math.max(0, challengeXpInRange(data, '0000-01-01', endDate) - baseXp);
      return { cur: xp, goal: def.target, done: xp >= def.target };
    }
    case 'levelUp': {
      // 期間內等級上升 1 級：現在等級 - 開戰時等級
      const p = computeProgress(data);
      const base = (challengeStore().baseline && challengeStore().baseline[def.key] && challengeStore().baseline[def.key].level)
        || challengeLevelBaseline(startDate, data);
      const cur = Math.max(0, p.level.lv - base);
      return { cur, goal: def.target, done: cur >= def.target };
    }
    case 'countDays': {
      // 期間內「有打卡的天數」（不用連續）
      const n = dates.length;
      return { cur: n, goal: def.target, done: n >= def.target };
    }
    case 'quadSubs': {
      // 期間內某象限的子維度行動次數（一筆打卡勾了幾個該象限子維度就算幾次）
      const q = QUAD_INDEX[def.quad];
      const subsOfQuad = q ? new Set(q.subs.map(s => s.key)) : null;
      const n = inRange.reduce((acc, c) => acc + (c.subs || []).filter(s => !subsOfQuad || subsOfQuad.has(s)).length, 0);
      return { cur: n, goal: def.target, done: n >= def.target };
    }
    case 'habitDays': {
      // 期間內執行指定習慣的天數（勾了該 habit id 就算一天，同一天多次只算一天）
      // active 上記的 habitId 優先（開戰後改習慣清單不影響），沒有才用 def 的
      const act = challengeActive();
      const hid = (act && act.defKey === def.key && act.habitId) || def.habitId;
      if(!hid) return { cur: 0, goal: def.target, done: false };
      const daySet = new Set(inRange.filter(c => (c.habits || []).includes(hid)).map(c => c.date));
      return { cur: daySet.size, goal: def.target, done: daySet.size >= def.target };
    }
    case 'moodDays': {
      // 期間內「心情 >= moodMin」的天數（心情只記 1–5 的整數，>= 門檻就算一天）
      const min = challengeMoodMinOf(def);
      const daySet = new Set(inRange.filter(c => Number(c.mood) >= min).map(c => c.date));
      return { cur: daySet.size, goal: def.target, done: daySet.size >= def.target };
    }
    case 'subDays': {
      // 期間內「勾了某子維度」的天數；沒指定子維度（舊資料）就退化成「任一子維度有勾」
      const sk = def.subKey;
      const daySet = new Set(inRange.filter(c => {
        const subs = c.subs || [];
        return sk ? subs.includes(sk) : subs.length > 0;
      }).map(c => c.date));
      return { cur: daySet.size, goal: def.target, done: daySet.size >= def.target };
    }
    case 'quadDays': {
      // 期間內「某象限任一子維度有行動」的天數（同一天勾多個只算一天）
      const q = (def.subKey && SUB_INDEX[def.subKey] && SUB_INDEX[def.subKey].quad) || QUAD_INDEX[def.quad];
      const keys = q ? new Set(q.subs.map(s => s.key)) : null;
      const daySet = new Set(inRange.filter(c => (c.subs || []).some(s => !keys || keys.has(s))).map(c => c.date));
      return { cur: daySet.size, goal: def.target, done: daySet.size >= def.target };
    }
    case 'totalActions': {
      // 期間內所有子維度勾選的總次數（一筆打卡勾了 N 個子維度就算 N 次）
      const n = inRange.reduce((acc, c) => acc + (c.subs || []).length, 0);
      return { cur: n, goal: def.target, done: n >= def.target };
    }
    default:
      return { cur:0, goal:def.target || 1, done:false };
  }
}
// 開戰時的等級：沒有快照時用「開始日之前最近一次 progress」近似 → 退化成現在等級
function challengeLevelBaseline(startDate, data){
  const p = computeProgress(data);
  return p.level.lv;
}

// ---- 開戰 / 放棄 / 結算 ----
function challengeActive(){ return challengeStore().active; }
// 某挑戰是否已在「本期間」完成過（自選挑戰一週只能完成一次；賽季以週為界）
function challengeDoneInPeriod(defKey, startDate){
  return challengeStore().history.some(h => h.defKey === defKey && h.result === 'done' && h.finishedAt >= startDate);
}
function challengeStart(key){
  const def = challengeDef(key);
  if(!def) return false;
  if(def.type === 'habitDays' && !def.habitId) return false;
  // 子維度類要有指定子維度（subDays 沒指定會退化成任一、quadDays 要靠子維度/象限）；自訂建立時已擋，這裡守舊碼/手動呼叫
  if(CHALLENGE_SUB_TYPES.indexOf(def.type) >= 0 && !(def.subKey ? SUB_INDEX[def.subKey] : (def.type === 'quadDays' && QUAD_INDEX[def.quad]))) return false;
  // 期間限定的自訂賽事：不在期間內不給開戰（舊連結/手動呼叫也擋）
  if(def.custom && !challengePeriodOk(def)) return false;
  const st = challengeStore();
  if(st.active) return false;
  if(challengeDoneInPeriod(key, today())) return false;
  const start = today();
  const prog = computeProgress();
  st.active = {
    defKey: key,
    startDate: start,
    endDate: def.days > 0 ? challengeAddDays(start, def.days - 1) : null,
    baselineLevel: prog.level.lv,
    baselineXP: prog.totalXP,
    createdAt: Date.now(),
  };
  // 習慣類挑戰：把開戰當下對應的習慣記在 active 上，之後改習慣清單不影響這場
  if(def.type === 'habitDays') st.active.habitId = def.habitId;
  // 開戰當下的資料快照：達標判定只算「開戰之後」的進度（見 challengeProgress）
  st.baseline = st.baseline || {};
  st.baseline[key] = {
    xp: challengeXpInRange(db.exportAll(), '0000-01-01', start),
    level: prog.level.lv,
  };
  saveChallengeStore(st);
  return true;
}

// ---- 邀請碼（零後端：把挑戰 key、期間、邀請人、比賽名、進度與同場人數編進短碼）----
// 格式：CH4-<defKey>-<yyyymmdd start>-<yyyymmdd end>-<b64 invitedBy>.<b64 比賽名>.<cur>/<goal>.p<人數>
// 第 5 段用「.」分隔四段：base64 本身可能含 + / =，但不會含「.」，所以不用額外跳脫。
// 舊的 CH1 / CH2 / CH3 仍可解析（CH3 沒有同場人數）。
// 「人數」= 分享者自己 + 他手上名單（peers）裡不重名的人數（主辦也算進去）
// 零後端所以無法即時：別人再收到更新的連結，數字才會變動。
// ---- 同場人數（零後端）：自己 + 主辦人（如果有）+ 名單裡不重名的人（peers）----
// a.party 存的是「這端算得到的同場總人數（含自己）」：加入時用碼上的 party + 1，主辦 merge 時也是 + 1
// 不算「真的幾人」：名單只能來自別人分享過的連結；但可以拿來散布「這場越來越多人」的氛圍
function challengePartySize(){
  const a = challengeActive();
  if(!a) return 1;
  const selfName = ((typeof getProfile === 'function' ? getProfile().name : '') || '').trim() || t('challenge.you');
  const names = new Set([selfName]);
  if(a.invitedBy) names.add(String(a.invitedBy).trim());
  (Array.isArray(challengeStore().peers) ? challengeStore().peers : []).forEach(p => { if(p && p.name) names.add(String(p.name).trim()); });
  return Math.max(names.size, Number(a.party) || 0, 1);
}
// 同場好友列表（APP 同場好友卡與分享圖共用）：自己 + 主辦 + peers 不重名，各帶 cur/goal/self/host
// cur/goal 可能為 null（只知名字、不知進度）→ 顯示「等你分享」
function challengePeerRows(){
  const a = challengeActive();
  const st = challengeStore();
  if(!a) return { rows: [], partyN: 1 };
  const selfName = ((typeof getProfile === 'function' ? getProfile().name : '') || '').trim() || t('challenge.you');
  const peers = (Array.isArray(st.peers) ? st.peers : []).filter(p => p && p.name);
  const rows = [];
  const seen = new Set();
  const push = (r) => {
    const key = String(r.name || '').trim();
    if(!key || seen.has(key)) return;
    seen.add(key);
    rows.push(r);
  };
  if(a.invitedBy) push({ name: a.invitedBy, cur: null, goal: null, self: false, host: true });
  peers.forEach(p => push({ name: p.name, cur: p.cur, goal: p.goal, self: false }));
  const aDef = challengeDef(a.defKey);
  const me = aDef ? challengeProgress(aDef, a.startDate, a.endDate || today(), db.exportAll()) : { cur: 0, goal: 1 };
  push({ name: selfName, cur: me.cur, goal: me.goal, self: true });
  return { rows, partyN: Math.max(1, a.party || 0, rows.length) };
}
// 分享圖用：名字首字（頭像圓點），中英文皆取首個 grapheme，避免拆到 surrogate pair
function challengeInitial(name){
  const s = String(name || '').trim();
  if(!s) return '?';
  return Array.from(s)[0].toUpperCase();
}
// 自訂挑戰邀請碼要不要帶定義：habitDays 綁本機 habitId，跨裝置對不到同一個習慣，不給邀請
function challengeCanInvite(def){
  if(!def) return false;
  if(!def.custom) return true;
  if(def.type === 'habitDays') return false;
  // 子維度類綁定「某個子維度」：子維度不存在就不給邀請（否則對方碼上還原會失敗）
  if(CHALLENGE_SUB_TYPES.indexOf(def.type) >= 0 && !def.subKey) return false;
  return true;
}
// 把自訂定義壓成碼上可帶走的純資料（只留判定需要的欄位，不帶 key/xp/tier——對方原本沒有這個 key，加入時重建）
// 欄位名故意縮短：碼本身已長，再塞完整欄位會讓 QR 難掃
function challengeCustomPack(def){
  const d = { n: String(def.name || '').slice(0, 20), i: String(def.ico || '🎯').slice(0, 4), y: def.type, t: Number(def.target) || 1, d: Number(def.days) || 0 };
  if(def.type === 'quadSubs') d.q = def.quad;
  if(CHALLENGE_SUB_TYPES.indexOf(def.type) >= 0 && def.subKey) d.s = def.subKey;
  if(def.type === 'moodDays') d.m = challengeMoodMinOf(def);
  // 節慶主題與期間限定一起帶走（跨裝置還原時才有相同風格）
  if(def.theme && CHALLENGE_THEME_MAP[def.theme]) d.th = def.theme;
  if(def.from) d.f = String(def.from);
  if(def.to) d.ti = String(def.to);
  return d;
}
// 碼上帶來的自訂定義 → 本機 custom def（xp/tier 依同一套公式推，不信任碼上的值）
function challengeCustomUnpack(p, key){
  if(!p || typeof p !== 'object') return null;
  const type = String(p.y || '');
  if(CHALLENGE_CUSTOM_TYPES.indexOf(type) < 0 || type === 'habitDays') return null;
  const target = Math.round(Number(p.t)), days = Math.round(Number(p.d));
  if(!(target >= 1 && target <= 999)) return null;
  if(!(days >= 0 && days <= 365)) return null;
  if(type === 'quadSubs' && !QUAD_INDEX[p.q]) return null;
  // 子維度類：子維度要存在（跨裝置同一份 QUADRANTS），quad 從子維度反推；不存在就不信任整筆
  let subKey = '';
  if(CHALLENGE_SUB_TYPES.indexOf(type) >= 0){
    subKey = String(p.s || '');
    if(!subKey || !SUB_INDEX[subKey]) return null;
  }
  const raw = { key, ico: String(p.i || '🎯').trim().slice(0, 4) || '🎯', name: String(p.n || '').trim().slice(0, 20) || t('challenge.customTitle'), type, target, days };
  if(type === 'quadSubs') raw.quad = p.q;
  if(subKey){
    raw.subKey = subKey;
    if(SUB_INDEX[subKey]) raw.quad = SUB_INDEX[subKey].quad.key;
  }
  if(type === 'moodDays') raw.moodMin = challengeMoodMinOf({ moodMin: p.m });
  if(p.th && CHALLENGE_THEME_MAP[p.th]) raw.theme = p.th;
  if(p.f && /^\d{2}-\d{2}$/.test(String(p.f))) raw.from = String(p.f);
  if(p.ti && /^\d{2}-\d{2}$/.test(String(p.ti))) raw.to = String(p.ti);
  const score = target * Math.max(1, days || 30);
  raw.xp = Math.max(10, Math.min(60, Math.round(score / 5)));
  raw.tier = challengeTierFromScore(score);
  return raw;
}
function challengeInviteCode(){
  const a = challengeActive();
  if(!a) return '';
  const def = challengeDef(a.defKey);
  if(!challengeCanInvite(def)) return '';
  const who = ((typeof getProfile === 'function' ? getProfile().name : '') || '').trim().slice(0, 20);
  const title = String(a.name || '').trim().slice(0, 30);
  const pr = challengeProgress(def, a.startDate, a.endDate || today(), db.exportAll());
  const enc = s => (typeof btoa === 'function') ? btoa(encodeURIComponent(s)) : '';
  const prog = `${Math.round(pr.cur)}/${Math.round(pr.goal)}`;
  // 自訂挑戰：多塞一段 base64 的定義（第 5 段，用 . 分隔；base64/encodeURIComponent 都不含 . 所以安全）
  const extra = def.custom ? `.${enc(JSON.stringify(challengeCustomPack(def)))}` : '';
  const ver = def.custom ? 'CH5' : 'CH4';
  return `${ver}-${a.defKey}-${String(a.startDate).replace(/-/g,'')}-${String(a.endDate || '').replace(/-/g,'')}-${enc(who)}.${enc(title)}.${prog}.p${challengePartySize()}${extra}`;
}
function challengeParseInvite(code){
  const raw = String(code || '').trim();
  // split('-')：defKey/日期不含「-」，但 base64 可能含；所以第 5 段之後再合併回來
  const parts = raw.split('-');
  if(parts.length < 4) return null;
  const ver = parts[0];
  if(ver !== 'CH1' && ver !== 'CH2' && ver !== 'CH3' && ver !== 'CH4' && ver !== 'CH5') return null;
  const fmt = s => (s && /^\d{8}$/.test(s)) ? `${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}` : null;
  const dec = b64 => {
    if(!b64) return '';
    try { return decodeURIComponent(atob(b64)); } catch(e){ return ''; }
  };
  const tail = parts.slice(4).join('-');
  // CH2： invitedBy.name；CH3： invitedBy.name.progress；CH4：再多一個 .p<N>；舊 CH1 整段都是 invitedBy
  const segs = (ver === 'CH1') ? [tail] : tail.split('.');
  let progress = null;
  if(ver === 'CH3' || ver === 'CH4' || ver === 'CH5'){
    const m = /^(\d+)\/(\d+)$/.exec(segs[2]);
    if(m) progress = { cur: Number(m[1]), goal: Number(m[2]) };
  }
  // 同場人數（含分享者本人）：只有 CH4 / CH5 才有
  let party = null;
  if((ver === 'CH4' || ver === 'CH5') && segs.length >= 4){
    const pm = /^p(\d+)$/.exec(segs[3]);
    if(pm) party = Number(pm[1]);
  }
  // 自訂挑戰（CH5）：定義跟著碼走，對方本機沒有這個 custom 也還原得出來
  let customDef = null;
  if(ver === 'CH5'){
    let packed = null;
    try { packed = JSON.parse(dec(segs[4] || '') || 'null'); } catch(e){ packed = null; }
    customDef = challengeCustomUnpack(packed, parts[1]);
    if(!customDef) return null;
  }
  const def = challengeDef(parts[1]);
  // 內建挑戰（或本機已有的自訂）照舊要靠本地 def；CH5 已經有碼上還原的定義就放行
  if(!customDef && !def) return null;
  // CH4 自訂（舊版分享的碼）沒有定義可帶，對方沒有同 key → 查不到就當無效
  return { defKey:parts[1], startDate:fmt(parts[2]), endDate:fmt(parts[3]), invitedBy:dec(segs[0] || ''), name:dec(segs[1] || ''), progress, party, version:ver, customDef };
}
// 同場更新：已有同一個 challenge（defKey + startDate）的 active 時，收到別人再分享的邀請碼
// → 把碼上帶的「人數」與「分享者」補進自己這場的記錄（零後端唯一能讓主辦看到「有人加入」的方式）
function challengeMergeInvite(parsed){
  const st = challengeStore();
  const a = st.active;
  if(!a || a.defKey !== parsed.defKey) return false;
  if(a.startDate && parsed.startDate && a.startDate !== parsed.startDate) return false;
  let touched = false;
  if(typeof parsed.party === 'number' && parsed.party > 0){
    // 這條碼是「同場的人」再分享的：碼上的 party 已含我（我是主辦／早已在名單裡）→ 直接拿來用
    const n = parsed.party;
    if(n > (Number(a.party) || 0)){ a.party = n; touched = true; }
  }
  if(parsed.invitedBy){
    const peers = Array.isArray(st.peers) ? st.peers : [];
    const i = peers.findIndex(p => p && p.name === parsed.invitedBy);
    const row = { name: parsed.invitedBy, cur: parsed.progress ? parsed.progress.cur : null, goal: parsed.progress ? parsed.progress.goal : null, at: today() };
    if(i >= 0) peers[i] = row; else peers.push(row);
    st.peers = peers.slice(-12);
    touched = true;
  }
  if(touched){ saveChallengeStore(st); }
  return touched;
}
function challengeInviteFromInput(){
  const el = document.getElementById('challengeInviteInput');
  const parsed = challengeParseInvite(el ? el.value : '');
  if(!parsed){ log(t('challenge.inviteInvalid')); return; }
  // 已經在同一場（例如主辦拿到隊友再分享的連結碼）→ 更新人數與名單，不重新加入
  if(challengeActive() && challengeActive().defKey === parsed.defKey && challengeMergeInvite(parsed)){
    log(t('challenge.partyUpdated', { n: challengePartySize() }));
    try { renderChallenge(); renderChallengeSwitch(); } catch(e){}
    return;
  }
  if(!challengeJoinInvite(parsed)){ log(t('challenge.inviteBusy')); return; }
  log(t('challenge.inviteJoined', { name: parsed.invitedBy || t('challenge.inviteFriend') }) + (parsed.party > 1 ? ' · ' + t('challenge.partySize', { n: challengePartySize() }) : ''));
  try { renderChallenge(); renderChallengeSwitch(); renderHeaderLevel(); } catch(e){}
}
// ---- 邀請連結（方案 2：URL 帶 ?ch= 參數 → 點開即加入）----
// 用「當前頁面網址」為基底（本機預覽／正式站／自架都能用）；
// 只有當網址不是 http(s)（如 file://）才退回 SHARE_SITE_URL。
function challengeInviteUrl(){
  const code = challengeInviteCode();
  if(!code) return '';
  let base = '';
  try { if(/^https?:$/.test(location.protocol)) base = location.href.split('#')[0].split('?')[0]; } catch(e){}
  if(!base) base = (typeof SHARE_SITE_URL === 'string' && SHARE_SITE_URL) ? SHARE_SITE_URL : '';
  if(!base) return '';
  const sep = base.indexOf('?') >= 0 ? '&' : '?';
  return `${base}${sep}ch=${encodeURIComponent(code)}`;
}
// 由 URL 參數加入（?ch=...）：開頁時呼叫一次，成功回傳 true
function challengeJoinFromUrl(){
  let raw = '';
  try { raw = (new URLSearchParams(location.search)).get('ch') || ''; } catch(e){ raw = ''; }
  if(!raw) return false;
  const parsed = challengeParseInvite(raw);
  if(!parsed) return false;
  // 已經有進行中的挑戰，或是同一個挑戰已加入過 → 不重覆加入
  if(challengeActive() && challengeActive().defKey === parsed.defKey) return true;
  if(!challengeJoinInvite(parsed)) return false;
  try { log(t('challenge.inviteJoined', { name: parsed.invitedBy || t('challenge.inviteFriend') }) + (parsed.party > 1 ? ' · ' + t('challenge.partySize', { n: challengePartySize() }) : '')); } catch(e){}
  // 加入後把 ?ch= 從網址移除（重新整理不會再重複加入）
  try {
    const clean = location.pathname + (location.search.replace(/([?&])ch=[^&]*/g, '').replace(/^&/, '?') || '') + location.hash;
    history.replaceState(null, '', clean);
  } catch(e){}
  return true;
}
function challengeJoinInvite(parsed){
  const st = challengeStore();
  if(st.active) return false;
  let def = challengeDef(parsed.defKey);
  // CH5 自訂挑戰：本機沒有這個 custom（別的裝置來的連結）→ 用碼上的定義補一筆，之後進度／歷程牆才查得到 def
  if(!def && parsed.customDef){
    const custom = challengeCustoms().slice();
    if(!custom.some(c => c && c.key === parsed.defKey)) custom.push(parsed.customDef);
    if(custom.length > 20) custom.splice(0, custom.length - 20);
    st.custom = custom;
    def = parsed.customDef;
  }
  if(!def) return false;
  if(challengeDoneInPeriod(parsed.defKey, today())) return false;
  const start = parsed.startDate || today();
  const end = parsed.endDate || (def.days > 0 ? challengeAddDays(start, def.days - 1) : null);
  const prog = computeProgress();
  st.active = {
    defKey: parsed.defKey,
    startDate: start,
    endDate: end,
    baselineLevel: prog.level.lv,
    baselineXP: prog.totalXP,
    createdAt: Date.now(),
    invitedBy: parsed.invitedBy || '',
    // 主辦人的比賽名：同場大家看到同一個名字，也能在設定頁自己改
    name: String(parsed.name || '').trim().slice(0, 30),
    // 邀請碼上帶的「同場人數」：顯示在卡片上，讓大家知道這場幾個人；加入者比分享者晚到，至少 +1 人
    party: (typeof parsed.party === 'number' && parsed.party > 0) ? parsed.party + 1 : null,
  };
  st.baseline = st.baseline || {};
  st.baseline[parsed.defKey] = { xp: challengeXpInRange(db.exportAll(), '0000-01-01', start), level: prog.level.lv };
  // 同場好友進度：零後端只能靠分享時把對方當下的進度帶過來
  // 同一人重覆加入（例如再收一次新連結）就更新他的數字，不重覆列
  if(parsed.invitedBy && parsed.progress && typeof parsed.progress.cur === 'number'){
    const peers = Array.isArray(st.peers) ? st.peers : [];
    const row = { name: parsed.invitedBy, cur: parsed.progress.cur, goal: parsed.progress.goal, at: today() };
    const i = peers.findIndex(p => p && p.name === row.name);
    if(i >= 0) peers[i] = row; else peers.push(row);
    st.peers = peers.slice(-12);
  }
  saveChallengeStore(st);
  return true;
}
function challengeAbort(){
  const st = challengeStore();
  if(!st.active) return false;
  st.active = null;
  saveChallengeStore(st);
  return true;
}
// 結算：回傳 { finished: bool, done: bool, rewardXP, badge }
function challengeSettle(){
  const st = challengeStore();
  const a = st.active;
  if(!a) return { finished:false, done:false, rewardXP:0, badge:null };
  const def = challengeDef(a.defKey);
  if(!def){ st.active = null; saveChallengeStore(st); return { finished:false, done:false, rewardXP:0, badge:null }; }
  const data = db.exportAll();
  // 快照時挑戰未完成，之後任何時候達標就算完成（不用等到期），否則到期就失敗
  const pr = challengeProgress(def, a.startDate, a.endDate || today(), data);
  const expired = a.endDate ? today() > a.endDate : false;
  if(!pr.done && !expired) return { finished:false, done:false, rewardXP:0, badge:null };
  const rewardXP = pr.done ? (def.xp || 0) : 0;
  const tier = challengeTier(def);
  st.active = null;
  st.history.unshift({
    defKey: a.defKey, name: a.name || '', startDate: a.startDate, endDate: a.endDate || today(),
    result: pr.done ? 'done' : 'failed', rewardXP, tier,
    finishedAt: today(),
  });
  if(st.history.length > 30) st.history.length = 30;
  if(rewardXP) st.rewardXP = (st.rewardXP || 0) + rewardXP;
  saveChallengeStore(st);
  if(pr.done && def.badge) db.unlockBadge(def.badge);
  return { finished:true, done:pr.done, rewardXP, badge: pr.done ? def.badge : null, defKey:a.defKey, name:a.name || '', startDate:a.startDate, endDate:a.endDate || today(), tier };
}

// ---- 賽季連續達成：看 history 裡「賽季 pool」的完成記錄，從本週往前每週都要有 done ----
// 斷一週就歸零（選跟常駐賽季同一 pool 的 key，不限當週主題，避免玩家換主題就打斷）
function challengeSeasonStreak(){
  const st = challengeStore();
  if(!Array.isArray(st.history) || !st.history.length) return 0;
  const pool = new Set(CHALLENGE_SEASON_POOL);
  let n = 0;
  // 從本週往回數；本週沒完成不算斷（可能還在進行中），從上週開始看
  const weekStart = d => challengeAddDays(d, -((new Date(d + 'T00:00:00').getDay() + 6) % 7));
  let cursor = challengeAddDays(weekStart(today()), -7);
  while(n < 52){
    const start = cursor, end = challengeAddDays(cursor, 6);
    const done = st.history.some(h => h && h.result === 'done' && pool.has(h.defKey) && h.finishedAt >= start && h.finishedAt <= end);
    if(!done) break;
    n++;
    cursor = challengeAddDays(cursor, -7);
  }
  // 本週已完成也計入
  const curStart = weekStart(today()), curEnd = challengeAddDays(curStart, 6);
  if(st.history.some(h => h && h.result === 'done' && pool.has(h.defKey) && h.finishedAt >= curStart && h.finishedAt <= curEnd)) n++;
  return n;
}

// ---- 常駐賽季：以週序輪替主題 ----
function challengeSeason(){
  const week = Math.floor(yoDaysSince1970() / CHALLENGE_SEASON_DAYS);
  const key = CHALLENGE_SEASON_POOL[week % CHALLENGE_SEASON_POOL.length];
  const def = challengeDef(key);
  const startDate = challengeAddDays(today(), -((new Date().getDay() + 6) % 7)); // 本週一
  const endDate = challengeAddDays(startDate, CHALLENGE_SEASON_DAYS - 1);
  return { def, key, startDate, endDate };
}
function yoDaysSince1970(){
  return Math.floor((new Date() - new Date(1970, 0, 1)) / 86400000);
}
// 賽季選手「加入」→ 當成 active（不影響已開啟的 self pick）
function challengeJoinSeason(){
  const s = challengeSeason();
  return challengeStart(s.key);
}

// ---- UI ----
function renderChallenge(){
  const el = document.getElementById('challengeBox');
  if(!el) return;
  if(!challengeEnabled()){ el.innerHTML = ''; return; }
  const st = challengeStore();
  const a = st.active;
  // 同場人數：零後端，被邀請的人拿得到邀請碼上的數字，主辦方靠別人再分享的連結看到；至少算自己
  const partyN = a ? Math.max(1, a.party || 0, challengePartySize()) : 1;
  let html = '';
  // 進行中
  if(a){
    const def = challengeDef(a.defKey);
    if(def){
      const pr = challengeProgress(def, a.startDate, a.endDate || today(), db.exportAll());
      const pct = Math.min(100, Math.round(pr.cur / Math.max(1, pr.goal) * 100));
      const left = a.endDate ? Math.max(0, challengeDaysBetween(today(), a.endDate)) : '∞';
      const lastChance = a.endDate && left <= 1 && !pr.done;
      const aTier = challengeTier(def);
      const leftLabel = a.endDate ? (lastChance ? t('challenge.lastChance') : t('challenge.daysLeft', { n:left })) : t('challenge.daysInfinite');
      // 自訂賽事有節慶主題就套上（限定 check：內建無 theme）
      const aTheme = def.custom ? challengeThemeOf(def) : null;
      html += `<div class="chal-card chal-active${lastChance ? ' chal-urgent' : ''}${aTheme ? ' chal-theme chal-theme-' + aTheme.key : ''}">
        <div class="chal-top"><span class="chal-ico">${challengeIcon(def, 18)}</span>
          <span class="chal-name">${aTheme ? aTheme.emoji + ' ' : ''}${escapeHtml(challengeDisplayName(def))}</span>
          <span class="chal-tier chal-tier-${aTier}">${challengeTierSvg(aTier, 12)} ${t('challenge.tier.' + aTier)}</span>
          <span class="chal-days">${lastChance ? '⏰ ' : ''}${leftLabel}</span></div>
        <div class="chal-desc">${escapeHtml(challengeDesc(def))}</div>
        <div class="chal-bar"><i style="width:${pct}%"></i></div>
        <div class="chal-prog">${t('challenge.progress', { cur:pr.cur, goal:pr.goal })} · ${t('challenge.reward', { xp:def.xp || 0 })}</div>
        ${a.invitedBy ? `<div class="chal-invited">👥 ${t('challenge.invitedBy', { name:escapeHtml(a.invitedBy) })}${partyN > 1 ? ' · ' + t('challenge.partySize', { n:partyN }) : ''}</div>` : (partyN > 1 ? `<div class="chal-invited">👥 ${t('challenge.partySize', { n:partyN })}</div>` : '')}
        <div class="chal-actions">
          <button class="btn btn-primary" onclick="shareChallengeProgress()">${t('challenge.shareProgress')}</button>
          ${challengeCanInvite(def) ? `<button class="btn btn-secondary" onclick="shareChallengeInvite()">${t('challenge.invite')}</button>` : ''}
          <button class="btn btn-secondary" onclick="abortChallenge()">${t('challenge.abort')}</button>
        </div>
        ${(def.custom && !challengeCanInvite(def)) ? `<div class="chal-custom-hint">${escapeHtml(t('challenge.customNoInvite'))}</div>` : ''}
      </div>`;
    }
  }
  // 常駐賽季（未進行中或進行中皆可看到，但按鈕只在沒 active 時亮）
  if(!a){
    const s = challengeSeason();
    const def = s.def;
    const sTier = challengeTier(def);
    const pr = challengeProgress(def, s.startDate, s.endDate, db.exportAll());
    const seasonDone = challengeDoneInPeriod(s.key, s.startDate);
    html += `<div class="chal-card chal-season">
      <div class="chal-top"><span class="chal-ico">${challengeIcon(def, 18)}</span>
        <span class="chal-name">${escapeHtml(challengeName(def))}</span>
        <span class="chal-tier chal-tier-${sTier}">${challengeTierSvg(sTier, 12)} ${t('challenge.tier.' + sTier)}</span>
        <span class="chal-tag">${t('challenge.seasonTag')}</span></div>
      <div class="chal-desc">${escapeHtml(challengeDesc(def))}</div>
      <div class="chal-prog">${t('challenge.thisWeek', { cur:pr.cur, goal:pr.goal })} · ${t('challenge.reward', { xp:def.xp || 0 })}</div>
      <div class="chal-actions">
        ${seasonDone ? `<span class="chal-done">${t('challenge.seasonDone')}</span>` : `<button class="btn btn-primary" onclick="joinSeasonChallenge()">${t('challenge.join')}</button>`}
      </div>
    </div>`;
    // 自選挑戰清單（內建 + 自訂挑戰）
    const customs = challengeCustoms();
    const rankOfTier = { bronze:0, silver:1, gold:2 };
    // 自選清單：難度高的排前面（同一級內建在前、自訂在後），讓玩家一眼看到目標
    // 內建清單改從 challengeDef(key) 取：habit7 要拿到動態補上的 habitId，不能直接用 CHALLENGE_DEFS 原物件
    const listDefs = CHALLENGE_DEFS.map(d => challengeDef(d.key) || d).concat(customs.map(c => challengeDef(c.key) || c));
    listDefs.sort((x, y) => {
      const tx = rankOfTier[challengeTier(x)] ?? 0, ty = rankOfTier[challengeTier(y)] ?? 0;
      if(tx !== ty) return ty - tx;
      return (x.custom ? 1 : 0) - (y.custom ? 1 : 0);
    });
    html += `<div class="chal-sub">${t('challenge.pickTitle')}</div>`;
    html += `<div class="chal-list">${listDefs.map(d => {
      const done = challengeDoneInPeriod(d.key, today());
      const tier = challengeTier(d);
      // 習慣類挑戰沒有對應的習慣（沒建立習慣，或自訂挑戰選的習慣已被刪）→ 不給開戰
      const hasHabit = (typeof db.getHabits === 'function') ? db.getHabits().some(h => h && h.id === d.habitId) : !!d.habitId;
      const blocked = (d.type === 'habitDays' && (!d.habitId || !hasHabit)) ? t('challenge.customNeedHabit') : '';
      // 節慶主題：自訂賽事選了 theme 就套主題外框；期間限定外只顯示不能開戰（已進行的照算）
      const th = d.custom ? challengeThemeOf(d) : null;
      const offPeriod = d.custom && !challengeVisibleNow(d);
      const periodTag = (offPeriod && !done) ? ` <span class="chal-period-off">${escapeHtml(t('challenge.periodOff'))}</span>` : '';
      return `
      <div class="chal-item${d.custom ? ' chal-item-custom' : ''}${th ? ' chal-theme chal-theme-' + th.key : ''}">
        <span class="chal-ico">${challengeIcon(d, 18)}</span>
        <div class="chal-item-main">
          <div class="chal-name">${escapeHtml(challengeName(d))}${th ? ' ' + th.emoji : ''} <span class="chal-tier chal-tier-${tier}">${challengeTierSvg(tier, 12)} ${t('challenge.tier.' + tier)}</span>${periodTag}</div>
          <div class="chal-item-desc">${escapeHtml(blocked || challengeDesc(d))}</div>
        </div>
        ${done ? `<span class="chal-done">${t('challenge.doneTag')}</span>` : ((blocked || offPeriod) ? '' : `<button class="btn chal-btn" onclick="startChallenge('${d.key}')">${t('challenge.start')}</button>`)}
        ${d.custom ? `<button class="chal-del" onclick="removeCustomChallenge('${d.key}')" title="${escapeHtml(t('challenge.customDelete'))}" aria-label="${escapeHtml(t('challenge.customDelete'))}">🗑</button>` : ''}
      </div>`;
    }).join('')}</div>`;
    html += renderCustomChallengeForm();
  }
  // 同場好友進度：零後端，數字來自加入時分享連結裡帶的當下進度（本月/本週更新需要對方再分享）
  // 以「同場好友的進度」呈現，不算真排行榜；自己那筆從底下 anchor 那行讀
  const partyInfo = challengePeerRows();
  const rows = partyInfo.rows;
  if(a && (a.invitedBy || rows.length > 1)){
    const aDef = challengeDef(a.defKey);
    const me = aDef ? challengeProgress(aDef, a.startDate, a.endDate || today(), db.exportAll()) : { cur: 0, goal: 1 };
    html += `<div class="chal-card chal-peers">
      <div class="chal-peers-title">👥 ${t('challenge.peersTitle')} · ${t('challenge.partySize', { n:partyN })}</div>
      ${rows.map(r => {
        const goal = Math.max(1, Number(r.goal) || Math.max(1, me.goal));
        const cur = (r.cur === null || r.cur === undefined) ? 0 : r.cur;
        const w = Math.min(100, Math.round(cur / goal * 100));
        return `<div class="chal-peer ${r.self ? 'chal-peer-self' : ''}">
          <span class="chal-peer-name">${r.self ? '🫵 ' : ''}${escapeHtml(r.name)}${r.host ? ' ' + t('challenge.hostTag') : ''}</span>
          <span class="chal-peer-num">${r.cur === null ? t('challenge.peerUnknown') : t('challenge.peerProg', { cur: cur, goal: goal })}</span>
          <div class="chal-peer-bar"><i style="width:${r.cur === null ? 0 : w}%"></i></div>
        </div>`;
      }).join('')}
      <div class="chal-peer-note">${t('challenge.peerNote')}</div>
    </div>`;
  }
  // 最近的歷史
  if(st.history.length){
    html += `<div class="chal-sub">${t('challenge.history')}</div><div class="chal-hist">` + st.history.slice(0, 5).map(h => {
      const d = challengeDef(h.defKey);
      if(!d) return '';
      const mark = h.result === 'done' ? uiIcon('status-done', 13) : uiIcon('status-hourglass', 13);
      const label = String(h.name || '').trim() || challengeName(d);
      const hTier = challengeHistoryTier(h);
      return `<div class="chal-hist-item">${mark} ${escapeHtml(label)} · ${h.endDate || h.finishedAt}${h.rewardXP ? ' · +' + h.rewardXP + ' XP' : ''} · ${challengeTierSvg(hTier, 12)}</div>`;
    }).join('') + '</div>';
    // ⑧ 挑戰歷程牆：把歷史畫成小方塊，一眼看得到累積；點任一個看詳情
    const wallRows = st.history.map((h, i) => ({ h, i })).filter(x => challengeDef(x.h.defKey));
    const doneCnt = wallRows.filter(x => x.h.result === 'done').length;
    const tierCnt = { bronze:0, silver:0, gold:0 };
    wallRows.forEach(x => { if(x.h.result === 'done') tierCnt[challengeHistoryTier(x.h)]++; });
    html += `<div class="chal-sub">${t('challenge.wallTitle')}</div>`;
    html += `<div class="chal-wall-summary">${t('challenge.wallSummary', { n: doneCnt, g: tierCnt.gold, s: tierCnt.silver, b: tierCnt.bronze })}</div>`;
    html += `<div class="chal-wall">` + wallRows.slice(0, 30).map(x => {
      const h = x.h, d = challengeDef(h.defKey);
      const done = h.result === 'done';
      const tier = challengeHistoryTier(h);
      const label = String(h.name || '').trim() || challengeName(d);
      const tip = `${label} · ${done ? t('challenge.wallDone') : t('challenge.wallFail')} · ${h.endDate || h.finishedAt}${h.rewardXP ? ' · +' + h.rewardXP + ' XP' : ''}`;
      return `<span class="chal-wall-tile chal-wall-${tier}${done ? '' : ' is-fail'}" role="button" tabindex="0" title="${escapeHtml(tip)}" onclick="showChallengeHistoryDetail(${x.i})" onkeydown="if(event.key==='Enter'||event.key===' ')showChallengeHistoryDetail(${x.i})">${done ? challengeTierSvg(tier, 16) : uiIcon('status-hourglass', 14)}</span>`;
    }).join('') + '</div>';
    html += `<div class="chal-wall-detail" id="chalWallDetail"></div>`;
  }
  // 賽季連續達成：連續幾週完成賽季挑戰（只算賽季 pool 裡的 key，重設在斷檔那週）
  const seasonStreak = challengeSeasonStreak();
  if(seasonStreak > 0){
    html += `<div class="chal-streak">${uiIcon('ch-streak', 14, UI_CH_COLOR['ch-streak'])} ${t('challenge.seasonStreak', { n: seasonStreak })}</div>`;
  }
  // 邀請碼輸入區（零後端：輸入對方分享的邀請碼 → 同一期間同場挑戰）
  if(!a){
    html += `<div class="chal-sub">${t('challenge.inviteTitle')}</div>
    <div class="chal-invite-row">
      <input id="challengeInviteInput" class="chal-invite-input" type="text" autocomplete="off" placeholder="${t('challenge.invitePh')}">
      <button class="btn chal-btn" onclick="challengeInviteFromInput()">${t('challenge.inviteJoin')}</button>
    </div>`;
  }
  el.innerHTML = html;
}
// 今日頁的自訂挑戰入口：表單已移到獨立編輯器頁，這裡只留一個連結（避免頁面越長越亂）
function renderCustomChallengeForm(){
  const n = challengeCustoms().length;
  return `<div class="chal-custom-toggle">
    <button class="btn btn-secondary chal-btn" onclick="openEventEditor()">${escapeHtml(t('challenge.eventEditorEntry', { n: n }))}</button>
  </div>`;
}
// 歷程牆用：舊 history 沒有 tier → 依 def 推回去（def 不在也給青銅）
function challengeHistoryTier(h){
  if(h && CHALLENGE_TIER_ICONS[h.tier]) return h.tier;
  const d = h && challengeDef(h.defKey);
  return d ? challengeTier(d) : 'bronze';
}
// 點歷程牆方塊：在方格下方顯示詳情（不另開得層，手機少一跳）
function showChallengeHistoryDetail(i){
  const st = challengeStore();
  const h = st.history && st.history[i];
  const box = document.getElementById('chalWallDetail');
  if(!h || !box) return;
  const d = challengeDef(h.defKey);
  if(!d) return;
  const done = h.result === 'done';
  const tier = challengeHistoryTier(h);
  const label = String(h.name || '').trim() || challengeName(d);
  const from = h.startDate || '', to = h.endDate || h.finishedAt || '';
  box.innerHTML = `<span class="chal-wall-detail-ico">${challengeIcon(d, 18)}</span> <b>${escapeHtml(label)}</b>${h.name ? ' · ' + escapeHtml(challengeName(d)) : ''}
    <span class="chal-tier chal-tier-${tier}">${challengeTierSvg(tier, 12)} ${t('challenge.tier.' + tier)}</span><br>
    ${from} ~ ${to} · ${done ? t('challenge.wallDone') : t('challenge.wallFail')}${h.rewardXP ? ' · +' + h.rewardXP + ' XP' : ''}`;
}
// 行內 onclick 用（全域）
function startChallenge(key){
  if(!challengeStart(key)){ log(t('challenge.busy')); return; }
  try { renderChallenge(); renderChallengeSwitch(); renderHeaderLevel(); } catch(e){}
  log(t('challenge.started'));
}
function joinSeasonChallenge(){
  if(!challengeJoinSeason()){ log(t('challenge.busy')); return; }
  try { renderChallenge(); renderChallengeSwitch(); renderHeaderLevel(); } catch(e){}
  log(t('challenge.started'));
}
function abortChallenge(){
  challengeAbort();
  try { renderChallenge(); renderChallengeSwitch(); } catch(e){}
  log(t('challenge.aborted'));
}
// 邀請好友：優先原生分享（方案 4：手機 LINE/WhatsApp 點連結即加入）；
// 不行就複製邀請連結並生成邀請分享圖。
function shareChallengeInvite(){
  const url = challengeInviteUrl();
  if(!url){
    // habitDays 綁本機 habitId，別台裝置對不到同一個習慣；其餘自訂都能邀請
    const a0 = challengeActive();
    const d0 = a0 && challengeDef(a0.defKey);
    log(t(d0 && d0.custom ? 'challenge.customNoInvite' : 'challenge.busy'));
    return;
  }
  const shareText = t('challenge.inviteShareText');
  // 方案 4：Web Share API（有就跳出系統分享面板）
  if(navigator.share){
    const a = challengeActive();
    const def = a && challengeDef(a.defKey);
    const title = def ? `${def.ico} ${challengeDisplayName(def)}` : t('challenge.title');
    navigator.share({ title, text: shareText, url }).then(() => {}, () => {});
    return;
  }
  // 退路：複製連結（不是複製那段長邀請碼）
  try {
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(url).then(() => log(t('challenge.inviteCopied')), () => {});
    }
  } catch(e){}
  try { challengeShareImage(); } catch(e){ console.error('[challenge share]', e); }
}
// 分享圖 QR 繪製（三張圖共用）：先試「帶邀請參數的網址」（掃碼直接加入）；
// 碼太長（自訂賽事 CH5 把定義編進去，超過 QR 上限會回 null）就退回首頁網址，不留白框。
// 回傳 true 表示有畫出 QR（呼叫端才寫「掃碼…」小字）。
function drawChallengeQr(g, url, x, y, size, fg, bg, muted, labelRightX, labelY, family){
  if(typeof window.qrDraw !== 'function') return false;
  let ok = !!(url && qrDraw(g, url, x, y, size, fg, bg));
  if(!ok && url !== SHARE_SITE_URL) ok = qrDraw(g, SHARE_SITE_URL, x, y, size, fg, bg);
  if(!ok) return false;
  g.fillStyle = muted; g.font = `600 22px ${family}`;
  g.textAlign = 'right'; g.textBaseline = 'bottom';
  g.fillText(t('challenge.inviteScan'), labelRightX, labelY);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  return true;
}
// 邀請分享圖：挑戰名 + 條件 + 期間 + 邀請碼 + QR（QR 帶 ?ch=，掃了直接加入）
function challengeShareImage(){
  const a = challengeActive();
  const def = a && challengeDef(a.defKey);
  if(!def) return;
  const inviteUrl = challengeInviteUrl();
  const pr = challengeProgress(def, a.startDate, a.endDate || today(), db.exportAll());
  // 已加入的玩家頭像列（自己 + 主辦 + 好友）：讓收圖的人看到「已經有誰在一起打」
  const roster = challengePeerRows();
  const rosterRows = roster.rows.slice(0, 8);
  const W = 1080;
  const dark = isDark();
  const pal = sharePaletteFor(def, dark);
  const { bg, cardBg, fg, muted, accent, accentFill, divider } = pal;
  const family = '"Segoe UI", "Noto Sans TC", sans-serif';
  const pad = 64, innerX = pad + 56, innerW = W - innerX * 2;
  const H = 1180 + (rosterRows.length > 1 ? 96 : 0);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const fr = shareThemeFrame(g, def.theme, W, H, pal, dark, family, 252);
  let y = fr.y;
  // kicker：有主題時用主題文案（例如「🎄 聖誕限定 · 邀請你一起挑戰」）；
  // center 版型（情人節）置中，其餘照舊左對齊（不影響一般版型）
  const kPos = shareThemeKickerPos(def.theme, innerX, innerW, W - innerX);
  g.textAlign = kPos.align;
  g.fillStyle = accent; g.font = `700 30px ${family}`;
  g.fillText(t(shareThemeKickerKey('challenge.inviteKicker', def.theme)), kPos.x, y);
  g.textAlign = 'left';
  // center 版型把 kicker 置中、標題置中；其餘內文（多行 desc / 期間 / 進度）保持左對齊，
  // 因為 wrapText 是多行靠左繪製，硬置中反而會錯位。
  y += 70;
  g.textAlign = kPos.align; g.fillStyle = fg; g.font = `800 56px ${family}`;
  g.fillText(shareThemeTitle(def, challengeDisplayName(def)), kPos.x, y);
  g.textAlign = 'left';
  y += 64;
  g.fillStyle = muted; g.font = `400 30px ${family}`;
  wrapText(g, challengeDesc(def), innerX, y, innerW, 42, 2, false);
  y += 96;
  g.fillStyle = fg; g.font = `700 34px ${family}`;
  g.fillText(t('challenge.invitePeriod', { from: a.startDate, to: a.endDate || '∞' }), innerX, y);
  y += 56;
  g.fillStyle = accent; g.font = `700 34px ${family}`;
  g.fillText(t('challenge.inviteProgressLine', { cur: pr.cur, goal: pr.goal }), innerX, y);
  y += 56;
  if(rosterRows.length > 1){
    // 圓點頭像列：最多 8 個，重疊 10px 像團體照；後面接人數文字
    const av = 46, overlap = 12, stepX = av - overlap;
    rosterRows.forEach((r, i) => {
      const ax = innerX + i * stepX;
      g.fillStyle = cardBg; g.beginPath(); g.arc(ax + av / 2, y + av / 2, av / 2 + 3, 0, Math.PI * 2); g.fill();
      g.fillStyle = r.self ? accent : accentFill;
      g.beginPath(); g.arc(ax + av / 2, y + av / 2, av / 2, 0, Math.PI * 2); g.fill();
      g.fillStyle = r.self ? (dark ? '#0f172a' : '#ffffff') : accent;
      g.font = `800 22px ${family}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(challengeInitial(r.name), ax + av / 2, y + av / 2 + 1);
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    });
    const label = t('challenge.partySize', { n: roster.partyN });
    g.fillStyle = muted; g.font = `600 26px ${family}`;
    g.fillText(label, innerX + rosterRows.length * stepX + 18, y + 32);
    y += 76;
  }
  g.strokeStyle = divider; g.lineWidth = 2; g.beginPath(); g.moveTo(innerX, y); g.lineTo(W - innerX, y); g.stroke();
  y += 60;
  g.fillStyle = fg; g.font = `700 30px ${family}`;
  g.fillText(t('challenge.inviteCodeLabel'), innerX, y);
  y += 52;
  // 邀請連結：條碼太長，圖上不放整段；改用短魚連結＋「掃碼加入」
  // 如果要手動輸入，下面那行仍然給短碼（下一行放「CH1-...」的網址參數）
  g.fillStyle = accent;
  g.font = `700 30px ${family}`;
  g.fillText(t('challenge.inviteScanHint'), innerX, y);
  y += 48;
  g.fillStyle = muted; g.font = `400 24px ${family}`;
  wrapText(g, inviteUrl || '', innerX, y, innerW - 200, 36, 2, false);
  y += 80;
  g.fillStyle = muted; g.font = `400 24px ${family}`;
  g.fillText(t('challenge.inviteHowTo'), innerX, y);
  // 底部 QR 連到「帶 ?ch= 的邀請連結」：掃碼即加入
  // （inviteUrl 在上面已算好）
  if(typeof window.qrDraw === 'function'){
    const size = 156, qrX = W - pad - 44 - size, qrY = H - pad - 40 - size;
    g.fillStyle = muted;
    drawChallengeQr(g, inviteUrl, qrX, qrY, size, fg, cardBg, muted, W - pad - 44, qrY - 10, family);
  }
  showSharePreview(c.toDataURL('image/png'));
}
// 賽程進度分享圖：比賽名、進度條、期間、每日打卡軌跡（像 GitHub 的方塊）、QR（帶邀請連結）
// 分享去哪都要是「同一場」：QR 用 challengeInviteUrl()，朋友掃了直接同場。
function shareChallengeProgress(){
  const a = challengeActive();
  const def = a && challengeDef(a.defKey);
  if(!def){ log(t('challenge.busy')); return; }
  const data = db.exportAll();
  const pr = challengeProgress(def, a.startDate, a.endDate || today(), data);
  // 同場玩家列：自己 + 主辦 + 好友（不重名）；只有 1 人時不畫這段，不占空間
  const roster = challengePeerRows();
  const rosterRows = roster.rows.length > 1 ? roster.rows.slice(0, 10) : [];
  const rosterMore = roster.rows.length > 10 ? roster.rows.length - 10 : 0;
  const rosterH = rosterRows.length ? (rosterRows.length * 62 + (rosterMore ? 34 : 0) + 44) : 0;
  const W = 1080, H = 1220 + rosterH;
  const dark = isDark();
  const pal = sharePaletteFor(def, dark);
  const { bg, cardBg, fg, muted, accent, accentFill, divider, track } = pal;
  const family = '"Segoe UI", "Noto Sans TC", sans-serif';
  const pad = 64, innerX = pad + 56, innerW = W - innerX * 2, innerRight = W - innerX;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const fr = shareThemeFrame(g, def.theme, W, H, pal, dark, family, 258);
  let y = fr.y;
  // kicker + 品牌：有主題時用主題文案；center 版型（情人節）置中
  const kPos = shareThemeKickerPos(def.theme, innerX, innerW, innerRight);
  g.textAlign = kPos.align;
  g.fillStyle = accent; g.font = `700 28px ${family}`;
  g.fillText(t(shareThemeKickerKey('challenge.progressKicker', def.theme)), kPos.x, y);
  g.textAlign = 'left';
  y += 74;
  // 比賽名（有自訂用自訂名，太長先縮字級，仍超寬就截掉加⋯）
  const title = shareThemeTitle(def, challengeDisplayName(def));
  let tSize = 58;
  g.font = `800 ${tSize}px ${family}`;
  while(tSize > 34 && g.measureText(title).width > innerW){ tSize -= 4; g.font = `800 ${tSize}px ${family}`; }
  let tDisp = title;
  if(g.measureText(tDisp).width > innerW){
    const chars = Array.from(tDisp);
    while(chars.length && g.measureText(chars.join('') + '…').width > innerW) chars.pop();
    tDisp = chars.join('').trimEnd() + '…';
  }
  g.fillStyle = fg;
  g.fillText(tDisp, innerX, y);
  y += 56;
  // 期間 + 剩餘天數
  const daysLeft = a.endDate ? Math.max(0, challengeDaysBetween(today(), a.endDate)) : null;
  g.fillStyle = muted; g.font = `500 28px ${family}`;
  const periodTxt = a.endDate ? t('challenge.invitePeriod', { from: a.startDate, to: a.endDate }) : t('challenge.daysInfinite');
  g.fillText(periodTxt, innerX, y);
  if(daysLeft !== null){
    g.textAlign = 'right';
    g.fillStyle = daysLeft <= 1 ? '#dc2626' : accent;
    g.font = `700 28px ${family}`;
    g.fillText(t('challenge.daysLeft', { n: daysLeft }), innerRight, y);
    g.textAlign = 'left';
  }
  y += 40;
  g.fillStyle = muted; g.font = `400 26px ${family}`;
  wrapText(g, challengeDesc(def), innerX, y + 14, innerW, 36, 2, false);
  y += 108;
  // 進度大字：cur / goal + 百分比
  const pct = Math.min(100, Math.round(pr.cur / Math.max(1, pr.goal) * 100));
  g.fillStyle = fg; g.font = `800 76px ${family}`;
  const curTxt = String(pr.cur), goalTxt = ' / ' + pr.goal;
  g.fillText(curTxt, innerX, y + 60);
  const curW = g.measureText(curTxt).width;
  g.fillStyle = muted; g.font = `600 38px ${family}`;
  g.fillText(goalTxt, innerX + curW, y + 60);
  g.textAlign = 'right'; g.fillStyle = accent; g.font = `800 56px ${family}`;
  g.fillText(pct + '%', innerRight, y + 56);
  g.textAlign = 'left';
  y += 92;
  // 進度條
  const barH = 26, barR = 13;
  g.fillStyle = track; roundRect(g, innerX, y, innerW, barH, barR); g.fill();
  if(pct > 0){
    const bw = Math.max(barR * 2, innerW * pct / 100);
    g.fillStyle = pr.done ? accent : accent;
    roundRect(g, innerX, y, Math.min(innerW, bw), barH, barR); g.fill();
  }
  y += barH + 22;
  // 進度文字（跟 App 卡片同一句）
  g.fillStyle = muted; g.font = `500 26px ${family}`;
  const progLine = t('challenge.progress', { cur: pr.cur, goal: pr.goal }) + ' · ' + t('challenge.reward', { xp: def.xp || 0 });
  g.fillText(progLine, innerX, y + 24);
  if(pr.done){
    g.textAlign = 'right'; g.fillStyle = accent; g.font = `700 26px ${family}`;
    g.fillText('✅ ' + t('challenge.doneTag'), innerRight, y + 24);
    g.textAlign = 'left';
  }
  y += 62;
  g.strokeStyle = divider; g.lineWidth = 2; g.beginPath(); g.moveTo(innerX, y); g.lineTo(innerRight, y); g.stroke();
  y += 44;
  // 每日軌跡：從開戰日到結束日（無限期取到今天），一天一格；未來日留灰框
  // 超過 31 天就改成每 step 天畫一格，避免格子小到看不見
  // 重要：格子位置用 i*step，而 i 只到 ceil(totalDays/step)，所以最多畫 ceil(totalDays/step) 格
  const lastDay = a.endDate || today();
  const totalDays = Math.max(1, challengeDaysBetween(a.startDate, lastDay) + 1);
  const step = totalDays > 31 ? Math.ceil(totalDays / 31) : 1;
  const cellGap = 10;
  const cols = Math.ceil(totalDays / step);
  const cell = Math.min(52, Math.floor((innerW - (cols - 1) * cellGap) / cols));
  const daySet = new Set(challengeDatesInRange(data, a.startDate, lastDay).map(x => x.date));
  g.fillStyle = fg; g.font = `700 28px ${family}`;
  g.fillText(t('challenge.trailTitle'), innerX, y + 22);
  y += 44;
  for(let i = 0; i < cols; i++){
    const dStr = challengeAddDays(a.startDate, i * step);
    const cx = innerX + i * (cell + cellGap);
    const isFuture = dStr > today();
    const isToday = dStr === today();
    // 多天一格時：整段區間（dStr ~ dStr+step-1）內任何一天有打卡就亮
    let checked = daySet.has(dStr);
    if(step > 1 && !checked){
      const segEnd = challengeAddDays(dStr, step - 1);
      for(const dd of daySet){ if(dd >= dStr && dd <= segEnd){ checked = true; break; } }
    }
    g.fillStyle = checked ? accent : (isFuture ? track : (dark ? '#1e293b' : '#f1f5f9'));
    roundRect(g, cx, y, cell, cell, Math.min(10, cell / 4)); g.fill();
    if(checked){
      // 打勾：用背景色畫勾，在 accent 上才看得清
      g.strokeStyle = dark ? '#0f172a' : '#ffffff'; g.lineWidth = Math.max(2, cell * 0.1);
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(cx + cell * 0.26, y + cell * 0.52);
      g.lineTo(cx + cell * 0.44, y + cell * 0.70);
      g.lineTo(cx + cell * 0.76, y + cell * 0.32);
      g.stroke();
    }
    if(isToday){
      // 今天：外框強調（有打卡也不蓋掉勾）
      g.strokeStyle = accent; g.lineWidth = 3;
      roundRect(g, cx + 2, y + 2, cell - 4, cell - 4, Math.min(8, cell / 6)); g.stroke();
    }
  }
  // 日期範圍標示（讓看圖的人知道這條軌跡從哪到哪）
  y += cell + 18;
  g.fillStyle = muted; g.font = `500 22px ${family}`;
  g.fillText(a.startDate, innerX, y + 18);
  g.textAlign = 'right';
  g.fillText(lastDay, innerRight, y + 18);
  g.textAlign = 'left';
  y += 44;
  g.fillStyle = muted; g.font = `400 24px ${family}`;
  const trailNote = step > 1 ? t('challenge.trailNoteStep', { n: step }) : t('challenge.trailNote');
  g.fillText(trailNote, innerX, y);
  y += 50;
  // 參與玩家：頭像圓點 + 名字 + 進度條（像同場榜單），讓圖片看得出「有幾個人一起打」
  if(rosterRows.length){
    g.fillStyle = fg; g.font = `700 28px ${family}`;
    g.fillText(`👥 ${t('challenge.rosterTitle')} · ${t('challenge.partySize', { n: roster.partyN })}`, innerX, y + 22);
    y += 52;
    const maxGoal = Math.max(1, ...rosterRows.map(r => Number(r.goal) || 0), Number(pr.goal) || 1);
    rosterRows.forEach(r => {
      const cy = y + 22;
      // 頭像圓點：自己用強調色填底白字，其他人用淡底
      const av = 44, avX = innerX;
      g.fillStyle = r.self ? accent : accentFill;
      g.beginPath(); g.arc(avX + av / 2, cy, av / 2, 0, Math.PI * 2); g.fill();
      g.fillStyle = r.self ? (dark ? '#0f172a' : '#ffffff') : accent;
      g.font = `800 22px ${family}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(challengeInitial(r.name), avX + av / 2, cy + 1);
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      // 名字 +（主辦）標籤（截到不超過半幅，避免長名撞到右邊數字）
      let nameTxt = r.name + (r.host ? ' ' + t('challenge.hostTag') : '');
      const nameMaxW = innerW - av - 26 - 190;
      while(nameTxt.length > 2 && g.measureText(nameTxt).width > nameMaxW) nameTxt = Array.from(nameTxt).slice(0, -2).join('').trimEnd() + '…';
      g.fillStyle = r.self ? accent : fg; g.font = `600 26px ${family}`; g.textAlign = 'left';
      g.fillText(nameTxt, innerX + av + 16, cy - 4);
      // 右邊：進度文字（未知進度寫「等你分享」）
      const goal = Math.max(1, Number(r.goal) || maxGoal);
      const cur = (r.cur === null || r.cur === undefined) ? null : Number(r.cur) || 0;
      g.textAlign = 'right'; g.fillStyle = muted; g.font = `600 24px ${family}`;
      g.fillText(cur === null ? t('challenge.peerUnknown') : t('challenge.peerProg', { cur: cur, goal: goal }), innerRight, cy - 4);
      g.textAlign = 'left';
      // 下方細進度條（滿寬，從頭像右側到右邊界）
      const barX = innerX + av + 16, barY = cy + 14, barW = innerRight - barX, barH2 = 8;
      g.fillStyle = track; roundRect(g, barX, barY, barW, barH2, 4); g.fill();
      if(cur !== null && cur > 0){
        const w = Math.max(4, Math.min(1, cur / goal) * barW);
        g.fillStyle = r.self ? accent : (dark ? '#2dd4bf' : '#5eead4');
        roundRect(g, barX, barY, w, barH2, 4); g.fill();
      }
      y += 62;
    });
    if(rosterMore){
      g.fillStyle = muted; g.font = `500 22px ${family}`;
      g.fillText(t('challenge.morePeers', { n: rosterMore }), innerX, y + 14);
      y += 34;
    }
    y += 10;
  }
  y += 50;
  g.strokeStyle = divider; g.lineWidth = 2; g.beginPath(); g.moveTo(innerX, y); g.lineTo(innerRight, y); g.stroke();
  y += 46;
  // 底部：邀請碼說明 + QR（與邀請分享圖同一條連結，掃了直接加入同場）
  const inviteUrl = challengeInviteUrl();
  g.fillStyle = accent; g.font = `700 28px ${family}`;
  g.fillText(t('challenge.inviteScanHint'), innerX, y + 30);
  const shareNote = challengeCanInvite(def) ? t('challenge.inviteShareText') : t('challenge.customNoInvite');
  g.fillStyle = muted; g.font = `400 24px ${family}`;
  wrapText(g, shareNote, innerX, y + 70, innerW - 200, 34, 2, false);
  if(typeof window.qrDraw === 'function'){
    const qrSize = 160, qrX = innerRight - qrSize, qrY = H - pad - 48 - qrSize;
    g.fillStyle = muted;
    drawChallengeQr(g, inviteUrl, qrX, qrY, qrSize, fg, cardBg, muted, innerRight, qrY - 10, family);
  }
  showSharePreview(c.toDataURL('image/png'));
}
// 每次資料變動後結算：完成 → 獎勵 XP + 徽章 + 慶祝
function challengeOnDataChange(){
  const res = challengeSettle();
  if(res.finished && res.done){
    try { renderBadges(); } catch(e){}
    try { renderHeaderLevel(); } catch(e){}
    try { log(t('challenge.done', { xp:res.rewardXP || 0 })); } catch(e){}
    // 達標先彈慶祝時刻（主主角）；徽章 toast 等關掉慶祝再彈，不然兩層遮罩疊在一起
    showChallengeDoneMoment(res);
  }
  try { renderChallenge(); renderChallengeSwitch(); } catch(e){}
  try { checkChallengeLastDayNotify(); } catch(e){}
}
// 達標慶祝時刻：全屏彈層（沿用 moment 的視覺語言）＋「分享這份成就」
let challengeDonePending = null;
function showChallengeDoneMoment(res){
  challengeDonePending = res;
  const def = challengeDef(res.defKey);
  if(!def){ if(res.badge) showBadgeToast([res.badge]); return; }
  let mask = document.getElementById('chalDoneMask');
  if(!mask){
    mask = document.createElement('div');
    mask.id = 'chalDoneMask';
    mask.className = 'modal-mask moment-mask';
    mask.style.zIndex = 122;
    mask.onclick = (e) => { if(e.target === mask) closeChallengeDoneMoment(); };
    document.body.appendChild(mask);
  }
  mask.innerHTML = `<div class="modal moment-modal chal-done-modal">
    <div class="moment-body">
      <div class="moment-kicker">${t('challenge.doneKicker')}</div>
      <div class="chal-done-tier"><span class="chal-tier chal-tier-lg chal-tier-${challengeHistoryTier(res)}">${challengeTierSvg(challengeHistoryTier(res), 14)} ${t('challenge.tier.' + challengeHistoryTier(res))}</span></div>
      <div class="moment-ico">${challengeIcon(def, 56)}</div>
      <div class="moment-name">${escapeHtml(String(res.name || '').trim() || challengeName(def))}</div>
      <div class="chal-done-xp">+${res.rewardXP || 0} XP</div>
      <div class="moment-desc">${escapeHtml(challengeDesc(def))}</div>
      <button class="btn btn-primary" onclick="shareChallengeDoneImage()">${t('challenge.shareDone')}</button>
      <button class="btn btn-secondary" onclick="closeChallengeDoneMoment()">${t('moment.continue')}</button>
    </div>
  </div>`;
  mask.classList.add('open');
}
function closeChallengeDoneMoment(keepPending){
  const mask = document.getElementById('chalDoneMask');
  if(mask) mask.classList.remove('open');
  const res = challengeDonePending;
  // 「分享這份成就」要保留 res 去畫圖，所以一般關閉才清 pending 與彈徽章
  if(keepPending) return;
  challengeDonePending = null;
  // 慶祝關掉後才彈徽章，避免兩層遮罩疊一起
  if(res && res.badge){
    try { showBadgeToast([res.badge]); } catch(e){}
  }
}
// 達標分享圖：用完成那一刻的 res（姓名、期間、獎勵）畫，欄位跟 history 同名
function shareChallengeDoneImage(){
  // 先關慶祝彈層（兩層 modal 會疊），但保留 pending 讓這次畫圖用
  closeChallengeDoneMoment(true);
  const res = challengeDonePending;
  const st = challengeStore();
  const last = (st.history && st.history[0]) || {};
  const row = res || last;
  const def = challengeDef(row.defKey);
  if(!def) return;
  const title = String(row.name || '').trim() || challengeName(def);
  const W = 1080, H = 820;
  const dark = isDark();
  const pal = sharePaletteFor(def, dark);
  const { bg, cardBg, fg, muted, accent, divider } = pal;
  const family = '"Segoe UI", "Noto Sans TC", sans-serif';
  const pad = 64, innerX = pad + 56, innerW = W - innerX * 2, innerRight = W - innerX;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const fr = shareThemeFrame(g, def.theme, W, H, pal, dark, family, 248);
  let y = fr.y;
  const kPos = shareThemeKickerPos(def.theme, innerX, innerW, innerRight);
  g.textAlign = kPos.align;
  g.fillStyle = accent; g.font = `700 28px ${family}`;
  g.fillText(t(shareThemeKickerKey('challenge.doneKicker', def.theme)), kPos.x, y);
  g.textAlign = 'left';
  // 難度分級徽章：右上角逐色標
  const dTier = challengeHistoryTier(row);
  g.textAlign = 'right'; g.fillStyle = CHALLENGE_TIER_COLORS[dTier] || accent; g.font = `700 30px ${family}`;
  g.fillText(`${CHALLENGE_TIER_ICONS[dTier]} ${t('challenge.tier.' + dTier)}`, innerRight, y);
  g.textAlign = 'left';
  y += 80;
  g.fillStyle = fg; g.font = `800 64px ${family}`;
  g.fillText(shareThemeTitle(def, title), innerX, y);
  y += 74;
  g.fillStyle = muted; g.font = `500 30px ${family}`;
  g.fillText(t('challenge.invitePeriod', { from: row.startDate || '', to: row.endDate || today() }), innerX, y);
  y += 50;
  g.fillStyle = accent; g.font = `800 64px ${family}`;
  g.fillText(t('challenge.doneReward', { xp: row.rewardXP || 0 }), innerX, y + 40);
  y += 100;
  g.strokeStyle = divider; g.lineWidth = 2; g.beginPath(); g.moveTo(innerX, y); g.lineTo(innerRight, y); g.stroke();
  y += 70;
  g.fillStyle = muted; g.font = `400 28px ${family}`;
  wrapText(g, challengeDesc(def), innerX, y, innerW, 40, 2, false);
  y += 80;
  g.fillStyle = muted; g.font = `500 26px ${family}`;
  g.fillText(t('challenge.doneSign', { date: row.finishedAt || today() }), innerX, y);
  // 角落 QR：掃了直接打開 app（沒帶 ?ch=，因為挑戰已結束）
  if(typeof window.qrDraw === 'function'){
    const qrSize = 150, qrX = innerRight - qrSize, qrY = H - pad - 48 - qrSize;
    g.fillStyle = muted;
    drawChallengeQr(g, SHARE_SITE_URL, qrX, qrY, qrSize, fg, cardBg, muted, innerRight, qrY - 10, family);
  }
  showSharePreview(c.toDataURL('image/png'));
}
// 最後一天提醒：每次打卡資料變動（含開頁）檢查一次，一天最多提醒一次；
// 沒開通知權限時不動 Notification，只看今日頁的紅色標籤
function checkChallengeLastDayNotify(){
  const a = challengeActive();
  if(!a || !a.endDate) return;
  const def = challengeDef(a.defKey);
  if(!def) return;
  const left = challengeDaysBetween(today(), a.endDate);
  if(left > 1) return;
  const pr = challengeProgress(def, a.startDate, a.endDate, db.exportAll());
  if(pr.done) return;
  const flag = 'chalLastDayNotified:' + a.startDate + ':' + a.endDate;
  if(db.rawGet(flag) === today()) return;
  db.rawSet(flag, today());
  const msg = t('challenge.lastDayBody', { name: challengeDisplayName(def), cur: pr.cur, goal: pr.goal });
  if('Notification' in window && Notification.permission === 'granted'){
    try { new Notification(t('challenge.lastDayTitle'), { body: msg, icon: PWA_ICON }); } catch(e){}
  }
  try { log(msg); } catch(e){}
}

// ====================================================================
// 賽事編輯器（獨立頁面）：做自訂賽事、分享 EV1 賽事碼、匯入別人的賽事
// 頁面是 transient tab（data-tab="events"），不進 TAB_TARGETS、不出現在底部導覽；
// 入口在設定頁的挑戰賽卡片與今日頁挑戰區的連結，切過去時底部導覽整個收起，
// 按「← 返回」或底部任一頁籤就回一般分頁（switchTab 會把 events 從記憶體清掉）。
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
  switchTab('events', true);
  renderEventEditor();
}
function closeEventEditor(){
  const back = (challengeEditorDraft().from) || 'settings';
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
  if(!def){ ed.importPreview = null; log(t('challenge.importInvalid')); renderEventEditor(); return; }
  ed.importPreview = def;
  renderEventEditor();
}
// 確認收藏：同類型＋同名＋同參數的賽事不重複（回傳「已存在」提示）；否則 push 進 challenges.custom
function eventImportCommit(){
  const ed = challengeEditorDraft();
  const def = ed.importPreview;
  if(!def){ log(t('challenge.importInvalid')); return; }
  const custom = challengeCustoms().slice();
  const dup = custom.find(c => c && c.name === def.name && c.type === def.type && c.target === def.target && c.days === def.days);
  if(dup){ log(t('challenge.importExists')); ed.importPreview = null; renderEventEditor(); return; }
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
  log(t('challenge.imported'));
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
  if(c.type === 'habitDays'){ log(t('challenge.noShareHabit')); return; }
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
      navigator.clipboard.writeText(text).then(() => log(t('challenge.eventCopied')), () => log(t('challenge.eventCopied'))).catch(() => {});
      return;
    }
  } catch(e){}
  log(t('challenge.eventCopied'));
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
    <div class="ev-import">
      <div class="ev-list-title">${escapeHtml(t('challenge.importTitle'))}</div>
      <div class="ev-note">${escapeHtml(t('challenge.importNote'))}</div>
      <textarea id="evImportInput" class="ev-import-input" rows="2" placeholder="${escapeHtml(t('challenge.importPh'))}" oninput="eventImportInput(this.value)">${escapeHtml(ed.importText || '')}</textarea>
      ${importPreviewHtml}
    </div>`;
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
