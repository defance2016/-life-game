/* 03-model — LocalStorage 存取 + 日期 + 四象限/子維度模型
 * 由 life-game.html 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。
 * 拆分前位置：life-game.html 第 1968-2281 行。 */
const db = {
  // 可存入 localStorage 的資料 key（版本號另存，不重複寫兩份）
  DATA_KEYS: ['vision','assessments','checkins','goals','subGoals','issues','reminder','habits','profile','guideDismissed','badges','customStrategies','challenges'],
  // ---- 低階存取（一律加上命名空間前綴）----
  rawGet(key){ return localStorage.getItem(nsKey(key)); },
  rawSet(key, str){ localStorage.setItem(nsKey(key), str); },
  rawRemove(key){ localStorage.removeItem(nsKey(key)); },
  get(key, def) {
    if (key === SCHEMA_KEY) {
const v = Number(this.rawGet(SCHEMA_KEY));
return Number.isFinite(v) ? v : def;
    }
    try {
const v = this.rawGet(key);
return v ? JSON.parse(v) : def;
    }
    catch(e){ console.warn(t('log.storageReadFailed'), key, e); return def; }
  },
  // 同一個渲染週期內的大陣列快取（checkins/assessments），避免 reload 時重複 JSON.parse。
  // set() 写入後清除，確保後續讀到最新值。
  _cacheObj(key, def, parse) {
    if (this._cache && this._cache[key] !== undefined) return this._cache[key];
    let val;
    try { const raw = this.rawGet(key); val = raw ? parse ? parse(JSON.parse(raw)) : JSON.parse(raw) : def; }
    catch(e){ console.warn(t('log.storageReadFailed'), key, e); val = def; }
    (this._cache = this._cache || {})[key] = val;
    return val;
  },
  invalidateCache(){ this._cache = {}; },
  set(key, val) {
    try {
if (key === SCHEMA_KEY) { this.rawSet(SCHEMA_KEY, String(val)); return; }
this.rawSet(key, JSON.stringify(val));
this.invalidateCache();
// 資料真的有變動 → 排程一次自動備份（不會備份版本號變更）
// 獨立編輯器頁（event-editor.html）不載 09c-backup.js，沒有自動備份；有才排程
if(typeof scheduleAutoBackup === 'function') scheduleAutoBackup();
this.emit(key);
// 容量提示隨資料寫入即時更新（函式宣告提升，09c-backup.js 已定義）
try { renderStorageUsage(); } catch(_){}
    }
    catch(e){
// 容量爆滿或私覽模式：提示使用者並保留記憶體中的結果不丟資料
console.warn(t('log.saveFailed'), key, e);
try { if(typeof log === 'function') log(t('log.saveFailed')); } catch(_){}
throw e;
    }
  },
  // ---- 迷你事件匯流排：渲染層可訂閱資料變更，避免散落的手動重繪 ----
  _subs: {},
  on(key, fn){
    (this._subs[key] = this._subs[key] || []).push(fn);
  },
  emit(key){
    (this._subs[key] || []).forEach(fn => {
try { fn(); } catch(e){ console.error('[db:change:' + key + ']', e); }
    });
  },
  // 產生唯一整數 id（避免同毫秒 Date.now() 撞號；單調遞增，跨刷新也安全）
  uid(){
    const now = Date.now();
    const prev = Number(db._lastId) || 0;
    const next = now > prev ? now : prev + 1;
    db._lastId = next;
    return next;
  },
  // 評分
  // 評分：scores 是四象限分（由子維度平均算出），subs 是各子維度原始分
  getLatestScores() {
    return quadrantScores(this.getLatestSubs());
  },
  getLatestSubs() {
    const all = this.get('assessments', []);
    return all.length ? { ...defaultSubs(), ...normalizedSubs(all[all.length-1]).subs } : defaultSubs();
  },
  saveAssessment(scores, subs) {
    const all = this.get('assessments', []);
    // 同日再存一次 → 合併成「當天最新一筆」，但保留同一天較早的評分，
    // 讓「大幅躍進 / 逆轉勝」這類需要「這次 vs 上次」的徽章能判定。
    // 同日筆數上限 20，避免一次滑動就爆量。
    const rec = { date: today(), scores, subs, ts: Date.now() };
    const sameDay = all.map((a, i) => ({ a, i })).filter(x => x.a.date === rec.date);
    if(!sameDay.length){ all.push(rec); }
    else {
const last = sameDay[sameDay.length - 1];
const sameScores = QUADRANTS.every(q => (last.a.scores || {})[q.key] === scores[q.key]);
if(sameScores){ all[last.i] = { ...last.a, subs, scores, ts: rec.ts }; }
else { all.push(rec); }
    }
    // 只對「連續同一天」的分頁做裁剪，不破壞跨日歷史
    if(all.length > 20){
let runStart = all.length - 1;
while(runStart > 0 && all[runStart - 1].date === all[all.length - 1].date) runStart--;
if(all.length - runStart > 20) all.splice(runStart, all.length - runStart - 20);
    }
    this.set('assessments', all);
    return all;
  },
  getAssessments() { return this._cacheObj('assessments', [], all => all.map(normalizedSubs)); },
  // 每日快照：同一天的多筆評分只取當天最後一筆（新版評分不再覆蓋同日，趨勢／快照要按日去重）
  getDailyAssessments() {
    const all = this.getAssessments();
    const byDate = new Map();
    all.forEach(a => { byDate.set(a.date, a); }); // 同日保留最後一筆
    return [...byDate.values()].sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0);
  },
  // 打卡
  getCheckins() { return this._cacheObj('checkins', []).slice(); },
  // ---- 徽章：只存「解鎖日期」{ code: 'YYYY-MM-DD' }，規則本身在 BADGE_DEFS ----
  getBadges(){ const b = this.get('badges', {}); return (b && typeof b === 'object' && !Array.isArray(b)) ? b : {}; },
  unlockBadge(code, date){
    const b = this.getBadges();
    if (b[code]) return false;
    b[code] = date || today();
    this.set('badges', b);
    return true;
  },
  saveCheckin(data) {
    const all = this.get('checkins', []);
    // 同一天只保留一筆（每日打卡語意）：已存在則覆蓋，否則新增
    const idx = all.findIndex(c => c.date === data.date);
    if(idx >= 0) all[idx] = data;
    else all.push(data);
    this.set('checkins', all);
    return all;
  },
  getVision(){ return this.get('vision',''); },
  setVision(v){ this.set('vision', v); },
  // 目標分（每象限理想值）
  getGoals(){ return this.get('goals', {}); },
  setGoal(key, v){ const g = this.getGoals(); g[key] = v; this.set('goals', g); return g; },
  // 習慣清單（由有效實驗轉成，打卡時勾選）
  // habit: { id, text, quad, sub, created, active }
  getHabits(){ return this.get('habits', []); },
  addHabit(h){
    const all = this.getHabits();
    all.unshift({ id: this.uid(), created: today(), active: true, ...h });
    this.set('habits', all); return all;
  },
  updateHabit(id, patch){
    const all = this.getHabits().map(h => h.id === id ? { ...h, ...patch } : h);
    this.set('habits', all); return all;
  },
  removeHabit(id){ const all = this.getHabits().filter(h => h.id !== id); this.set('habits', all); return all; },
  // 自訂策略：使用者自己在策略庫新增的項目 { id, text, quad, created }
  getCustomStrategies(){ return this.get('customStrategies', []); },
  addCustomStrategy(text, quad){
    const all = this.getCustomStrategies();
    all.unshift({ id: this.uid(), text, quad: quad || null, created: today() });
    this.set('customStrategies', all); return all;
  },
  removeCustomStrategy(id){ const all = this.getCustomStrategies().filter(s => s.id !== id); this.set('customStrategies', all); return all; },
  // 問題追蹤（HUMAN 3.0：以問題驅動實驗）
  // 每題可關聯到一個象限（quad），用於在複盤時給出針對性建議
  getIssues(){ return this.get('issues', []); },
  addIssue(text, quad){
    const all = this.getIssues();
    all.unshift({ id: this.uid(), text, done: false, created: today(), experiment: '', quad: quad || null, experiments: [] });
    this.set('issues', all); return all;
  },
  updateIssue(id, patch){
    const all = this.getIssues().map(it => it.id === id ? { ...it, ...patch } : it);
    this.set('issues', all); return all;
  },
  removeIssue(id){ const all = this.getIssues().filter(it => it.id !== id); this.set('issues', all); return all; },
  // 實驗紀錄：每支實驗記錄假設 → 步驟 → 結果 → 結論
  // 結論可標記 verdict：'effective' / 'ineffective' / 'pending'
  addExperiment(issueId, exp){
    const all = this.getIssues().map(it => it.id === issueId
? { ...it, experiments: [ { id: this.uid(), date: today(), verdict: '', ...exp }, ...(it.experiments || []) ] }
: it);
    this.set('issues', all); return all;
  },
  updateExperiment(issueId, expId, patch){
    const all = this.getIssues().map(it => it.id === issueId
? { ...it, experiments: (it.experiments || []).map(e => e.id === expId ? { ...e, ...patch } : e) }
: it);
    this.set('issues', all); return all;
  },
  removeExperiment(issueId, expId){
    const all = this.getIssues().map(it => it.id === issueId
? { ...it, experiments: (it.experiments || []).filter(e => e.id !== expId) }
: it);
    this.set('issues', all); return all;
  },
  // 每日提醒設定
  getReminder(){ return this.get('reminder', { on:false, time:'21:00' }); },
  setReminder(r){ this.set('reminder', r); },
  // 備份：整包資料匯出 / 匯入（匯出含版本號；匯入先遷移再寫入）
  exportAll(){
    const out = {};
    const def = { assessments:[], checkins:[], goals:{}, subGoals:{}, issues:[], reminder:{ on:false, time:'21:00' }, vision:'', habits:[], profile:{}, guideDismissed:false, badges:{}, customStrategies:[], challenges:null };
    this.DATA_KEYS.forEach(k => { out[k] = this.get(k, def[k]); });
    out[SCHEMA_KEY] = Number(this.get(SCHEMA_KEY, SCHEMA_VERSION)) || SCHEMA_VERSION;
    return out;
  },
  importAll(data){
    // 先升級到目前版本，再寫入（不論來源是舊版匯出檔或舊 LocalStorage）
    const next = migrateSchema({ ...data });
    next[SCHEMA_KEY] = SCHEMA_VERSION;
    this.DATA_KEYS.forEach(k => { if (next[k] !== undefined) this.set(k, next[k]); });
    this.set(SCHEMA_KEY, SCHEMA_VERSION);
    if(typeof scheduleAutoBackup === 'function') scheduleAutoBackup();
  },
  // ---- 從 v1 無前綴資料搬移 ----
  // 只「讀取」舊 key 並複製進本版命名空間；不改動舊 key，v1 可繼續使用。
  hasLegacyData(){
    return this.DATA_KEYS.some(k => localStorage.getItem(k) !== null);
  },
  hasOwnData(){
    return this.DATA_KEYS.some(k => this.rawGet(k) !== null);
  },
  importLegacy(){
    const out = {};
    let found = false;
    this.DATA_KEYS.forEach(k => {
const v = localStorage.getItem(k);
if(v !== null){ found = true; try { out[k] = JSON.parse(v); } catch(e){} }
    });
    const schema = Number(localStorage.getItem(SCHEMA_KEY));
    if(!found) return false;
    out[SCHEMA_KEY] = Number.isFinite(schema) ? schema : 0;
    this.importAll(out);
    return true;
  }
};

// 工具
// 依 Date → 'YYYY-MM-DD'
function dateStr(d){
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
// 今天往前 n 天的日期字串
function sinceDate(n){
  const d = new Date(); d.setDate(d.getDate() - n);
  return dateStr(d);
}
function today(){
  return dateStr(new Date());
}

// ============================================================
// 維度結構：4 象限 → 每象限 3 子維度
// 象限分 = 該象限子維度平均（四舍五入到整數，雷達圖/趨勢/舊資料兼容都用它）
// ============================================================
const QUADRANTS = [
  { key:'mind',   icon:'🧠', color:'#3b82f6', subs:[
    { key:'mindLearn' },
    { key:'mindFocus' },
    { key:'mindEmotion' },
  ]},
  { key:'body',   icon:'💪', color:'#22c55e', subs:[
    { key:'bodyFitness' },
    { key:'bodyDiet' },
    { key:'bodyRecover' },
  ]},
  { key:'spirit', icon:'🙏', color:'#a855f7', subs:[
    { key:'spiritMeaning' },
    { key:'spiritValues' },
    { key:'spiritCalm' },
  ]},
  { key:'voc',    icon:'💼', color:'#f97316', subs:[
    { key:'vocSkill' },
    { key:'vocOutput' },
    { key:'vocFinance' },
  ]},
];

// 為象限/子維度註冊 name / short：之後任何 q.name / sub.name 都會跟著語言變。
// name 例：'心 Mind' / 'Mind'；short 例：'心' / 'Mind'
QUADRANTS.forEach(q => {
  Object.defineProperty(q, 'name',  { get(){ return t('quad.' + q.key); } });
  Object.defineProperty(q, 'short', { get(){ return t('quad.short.' + q.key); } });
  q.subs.forEach(s => {
    Object.defineProperty(s, 'name',  { get(){ return t('sub.' + s.key); } });
    Object.defineProperty(s, 'short', { get(){ return t('sub.short.' + s.key); } });
  });
});

// 預建索引：子維度 key → { quad, sub }；象限 key → quad
const SUB_INDEX = {};
const QUAD_INDEX = {};
QUADRANTS.forEach(q => {
  QUAD_INDEX[q.key] = q;
  q.subs.forEach(sub => { SUB_INDEX[sub.key] = { quad: q, sub }; });
});

const DIM_ORDER = QUADRANTS.map(q => q.key);

function defaultSubs(){
  const s = {};
  QUADRANTS.forEach(q => q.subs.forEach(sub => { s[sub.key] = 5; }));
  return s;
}

// 由 4 象限分反推子維度（舊資料 migrate：每個子維度 = 該象限分）
function subsFromQuadrantScores(qs){
  const out = {};
  QUADRANTS.forEach(q => q.subs.forEach(sub => { out[sub.key] = qs && qs[q.key] != null ? qs[q.key] : 5; }));
  return out;
}

// 由舊打卡的 tags（象限 key）轉出對應的子維度 key（用於遷移）
function subsFromQuadrantKeys(tags){
  if (!Array.isArray(tags) || !tags.length) return [];
  const out = [];
  QUADRANTS.forEach(q => { if (tags.includes(q.key)) out.push(...q.subs.map(s => s.key)); });
  return out;
}

// 由子維度算回 4 象限分（= 子項平均，四舍五入）
function quadrantScores(subs){
  const out = {};
  QUADRANTS.forEach(q => {
    const vals = q.subs.map(sub => subs && subs[sub.key] != null ? Number(subs[sub.key]) : 5);
    out[q.key] = Math.round(vals.reduce((a,b)=>a+b,0) / vals.length);
  });
  return out;
}

// 標準化一筆 assessment：補齊 subs / scores（防禦性，主要遷移已在 migrateSchema 完成）
function normalizedSubs(entry){
  const subs = (entry.subs && Object.keys(entry.subs).length) ? { ...defaultSubs(), ...entry.subs } : subsFromQuadrantScores(entry.scores);
  return { ...entry, subs, scores: quadrantScores(subs) };
}
