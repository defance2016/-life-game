/* 04-badges — 成就系統：等級、行動、徽章、XP、統計
 * 由 life-game.html 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。
 * 拆分前位置：life-game.html 第 2283-2658 行。 */
// ============================================================
// 成就系統：XP → 等級 → 徽章
// - 等級：看「累計 XP」與該象限累計行動次數，只升不降
// - 徽章：看瞬時成就（打卡里程碑／連續／象限分／行動累計／單日事件／時間彩蛋）
// 資料層只存 { code: 'YYYY-MM-DD' } 解鎖紀錄，規則全部在下面三張表。
// ============================================================

const TIERS = {
  copper:  { key:'copper',  color:'#b45309', bg:'#fef3c7' },
  silver:  { key:'silver',  color:'#475569', bg:'#f1f5f9' },
  gold:    { key:'gold',    color:'#a16207', bg:'#fef9c3' },
  diamond: { key:'diamond', color:'#0e7490', bg:'#cffafe' },
};
Object.values(TIERS).forEach(tier => Object.defineProperty(tier, 'name', { get(){ return t('tier.' + tier.key); } }));
const TIER_ORDER = ['copper','silver','gold','diamond'];
const TIER_RANK = { copper:0, silver:1, gold:2, diamond:3 };

// 行動達成類：文檔的「運動 / 早睡 / 冥想 / 閱讀 / 健康飲食 / 寫日記」映射到實際子維度
const ACTION_MAP = {
  sport:  { sub:'bodyFitness' },
  sleep:  { sub:'bodyDiet' },
  diet:   { sub:'bodyDiet' },
  read:   { sub:'mindLearn' },
  medit:  { sub:'spiritCalm' },
  diary:  { entry:true },
};
Object.entries(ACTION_MAP).forEach(([k, v]) => Object.defineProperty(v, 'name', { get(){ return t('action.' + k); } }));

// 徽章定義（50 枚）。name / desc 由 code 從字典動態取得（見下方註冊），
// 資料只存 code，切語言不會影響已解鎖紀錄。
const BADGE_DEFS = [
  // A · 打卡里程碑
  { code:'days1',   ico:'🌱', tier:'copper',  type:'checkinCount', target:1 },
  { code:'days7',   ico:'🌿', tier:'copper',  type:'checkinCount', target:7 },
  { code:'days30',  ico:'🏆', tier:'silver',  type:'checkinCount', target:30 },
  { code:'days100', ico:'👑', tier:'gold',    type:'checkinCount', target:100 },
  { code:'days365', ico:'💎', tier:'diamond', type:'checkinCount', target:365 },
  // B · 連續天數（歷史最長連續）
  { code:'streak3',   ico:'🕯', tier:'copper',  type:'streak', target:3 },
  { code:'streak7',   ico:'🔥', tier:'copper',  type:'streak', target:7 },
  { code:'streak14',  ico:'⚡', tier:'silver',  type:'streak', target:14 },
  { code:'streak30',  ico:'🌙', tier:'gold',    type:'streak', target:30 },
  { code:'streak60',  ico:'🌟', tier:'gold',    type:'streak', target:60 },
  { code:'streak100', ico:'🏅', tier:'diamond', type:'streak', target:100 },
  // C · 象限成長：各象限分數達 6 / 8 / 10 取最高一級（取歷史最高分）
  ...QUADRANTS.flatMap(q => [10, 8, 6].map((v,i) => ({
        code: `quad_${q.key}_${v}`, ico: q.icon, quadKey: q.key, tier: TIER_ORDER[3-i],
        type: 'quadScoreMax', quad: q.key, target: v,
}))),
  // D · 行動達成（累計行動天數）
  { code:'sport10',  ico:'🏃', tier:'copper', type:'subActionCount', action:'sport', target:10 },
  { code:'sport50',  ico:'🏃', tier:'silver', type:'subActionCount', action:'sport', target:50 },
  { code:'read10',   ico:'📖', tier:'copper', type:'subActionCount', action:'read',  target:10 },
  { code:'read50',   ico:'📚', tier:'silver', type:'subActionCount', action:'read',  target:50 },
  { code:'medit10',  ico:'🧘', tier:'copper', type:'subActionCount', action:'medit', target:10 },
  { code:'medit50',  ico:'🕉', tier:'silver', type:'subActionCount', action:'medit', target:50 },
  { code:'sleep10',  ico:'😴', tier:'copper', type:'subActionCount', action:'sleep', target:10 },
  { code:'diet10',   ico:'🥗', tier:'copper', type:'subActionCount', action:'diet',  target:10 },
  { code:'diary30',  ico:'✍', tier:'silver', type:'entryDays',  target:30 },
  // F 類「階段升級」併入「等級」，不重複做成徽章
  // E · 單日事件
  { code:'all4',      ico:'🌈', tier:'gold',    type:'singleDayQuads', target:4 },
  { code:'balance',   ico:'🎯', tier:'gold',    type:'scoreBalance',   target:1 },
  { code:'jump3',     ico:'🚀', tier:'silver',  type:'scoreJump',      target:3 },
  { code:'comeback',  ico:'💥', tier:'silver',  type:'scoreComeback',  target:1 },
  { code:'lucky7',    ico:'🍀', tier:'silver',  type:'luckySeven',     target:7 },
  { code:'fullWeek',  ico:'👣', tier:'copper',  type:'fullWeek',       target:1 },
  // I · 問題 → 實驗 → 學習
  { code:'firstExp',  ico:'🧪', tier:'copper',  type:'experiments',    target:1 },
  { code:'exp5',      ico:'🔬', tier:'silver',  type:'experiments',    target:5 },
  { code:'exp15',     ico:'🎓', tier:'gold',    type:'experiments',    target:15 },
  { code:'habit1',    ico:'🌾', tier:'copper',  type:'habitFromExp',   target:1 },
  { code:'habit5',    ico:'🌳', tier:'silver',  type:'habitFromExp',   target:5 },
  // E · 特殊彩蛋（需打卡時間 ts，舊資料不補）
  { code:'nightOwl',  ico:'🕯', tier:'copper',  type:'nightOwl',    target:1 },
  { code:'earlyBird', ico:'🌅', tier:'copper',  type:'earlyBird',   target:1 },
  { code:'weekend',   ico:'📅', tier:'copper',  type:'weekendStreak', target:2 },
  { code:'vision',    ico:'🌟', tier:'copper',  type:'hasVision',   target:1 },
  { code:'mission',   ico:'🧭', tier:'copper',  type:'hasMission',  target:1 },
  { code:'issue',     ico:'❓', tier:'copper',  type:'issues',      target:1 },
  { code:'combo10',   ico:'🔗', tier:'silver',  type:'comboDays',   target:10 },
  // J · 挑戰賽（由 challenges 模組直接解鎖，不走 evaluateBadges 條件判定）
  { code:'ch_streak7', ico:'🔥', tier:'silver',  type:'challenge' },
  { code:'ch_all4',    ico:'🌈', tier:'silver',  type:'challenge' },
  { code:'ch_diary5',  ico:'✍', tier:'copper',  type:'challenge' },
  { code:'ch_xp100',   ico:'⚡', tier:'copper',  type:'challenge' },
  { code:'ch_levelup', ico:'🚀', tier:'gold',    type:'challenge' },
];
// 徽章顯示名與描述：全部由 code 查字典，保留 name / desc 的 getter 給既有呼叫點使用
BADGE_DEFS.forEach(b => {
  if(b.quadKey){
    // 象限成長徽章：名稱/描述帶入象限短名與分數
    Object.defineProperty(b, 'name', { get(){ return t('badge.quad.name', { quad: t('quad.short.' + b.quadKey), v: b.target }); } });
    Object.defineProperty(b, 'desc', { get(){ return t('badge.quad.desc', { quad: t('quad.short.' + b.quadKey), v: b.target }); } });
  } else {
    Object.defineProperty(b, 'name', { get(){ return t('badge.' + b.code + '.name'); } });
    Object.defineProperty(b, 'desc', { get(){ return t('badge.' + b.code + '.desc'); } });
  }
});
const BADGE_GROUPS = [
  { key:'days' },
  { key:'streak' },
  { key:'quad' },
  { key:'action' },
  { key:'event' },
  { key:'learn' },
  { key:'challenge' },
  { key:'egg' },
];
BADGE_GROUPS.forEach(g => Object.defineProperty(g, 'title', { get(){ return t('bgroup.' + g.key); } }));
function badgeGroupOf(def){
  if(/^days/.test(def.code)) return 'days';
  if(/^streak/.test(def.code)) return 'streak';
  if(/^quad_/.test(def.code)) return 'quad';
  if(['subActionCount','entryDays'].includes(def.type)) return 'action';
  if(['singleDayQuads','scoreBalance','scoreJump','scoreComeback','luckySeven','fullWeek'].includes(def.type)) return 'event';
  if(['experiments','habitFromExp','issues','comboDays'].includes(def.type)) return 'learn';
  if(def.type === 'challenge') return 'challenge';
  return 'egg';
}
function badgeDef(code){ return BADGE_DEFS.find(b => b.code === code); }
const BADGE_MAP = {};
BADGE_DEFS.forEach(b => { BADGE_MAP[b.code] = b; });

// ---- 等級 ----
const LEVELS = [
  { lv:1, xp:0 },
  { lv:2, xp:50 },
  { lv:3, xp:150 },
  { lv:4, xp:350 },
  { lv:5, xp:700 },
  { lv:6, xp:1200 },
  { lv:7, xp:2000 },
  { lv:8, xp:3000 },
];
LEVELS.forEach(l => Object.defineProperty(l, 'name', { get(){ return t('level.' + l.lv); } }));
const QUAD_LEVEL_STEPS = [10, 25, 50, 100]; // 象限行動天數 → Lv2 / Lv3 / Lv4 / Lv5

// 歷史最長連續打卡天數 + 連續週末
// 日期字串一律是 YYYY-MM-DD；用 Date.UTC 算日數远比每次 new Date(字串) 便宜
// （buildStats 的連續判斷會呼叫數萬次，10 年資料下解析 Date 佔去一半以上耗時）。
// 非法或空字串回傳 NaN，讓呼叫端的 !== 1 / !== j 判斷自然失敗。
function dayDiff(a, b){
  const pa = ymdToUTC(a), pb = ymdToUTC(b);
  return Math.round((pb - pa) / 86400000);
}
function ymdToUTC(s){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
}
function dateDiff(a, b){
  return dayDiff(a, b);
}
function longestStreakRun(dates){
  if(!dates.length) return { longest:0, maxRun:[] };
  let best = [], cur = [dates[0]];
  for(let i = 1; i < dates.length; i++){
    if(dateDiff(dates[i-1], dates[i]) === 1) cur.push(dates[i]);
    else { if(cur.length > best.length) best = cur; cur = [dates[i]]; }
  }
  if(cur.length > best.length) best = cur;
  return { longest: best.length, maxRun: best };
}

// 一筆打卡是否有在指定子維度有行動
function checkinHitsSub(c, subKey){
  return (c.subs || []).includes(subKey);
}
// 座標累計：回傳各種可從歷史算出的統計
function buildStats(data){
  const all = Array.isArray(data.checkins) ? data.checkins : [];
  // 儲存順序是新到舊，統計「連續天數」前必須先依日期升冪排序
  const valid = all
    .filter(c => c && c.date && (c.mood || String(c.entry || '').trim() || (c.subs || []).length))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const dateSet = new Set(valid.map(c => c.date));
  const sortedDates = [...dateSet].sort();
  const { longest, maxRun } = longestStreakRun(sortedDates);
  // 各子維度行動天數
  const actionDays = {};
  valid.forEach(c => (c.subs || []).forEach(k => { actionDays[k] = (actionDays[k] || 0) + 1; }));
  // 各象限行動天數
  const quadActionDays = {};
  QUADRANTS.forEach(q => { quadActionDays[q.key] = 0; });
  // 象限行動天數：任一個子維度有行動就算一天
  valid.forEach(c => {
    QUADRANTS.forEach(q => {
if (q.subs.some(s => (c.subs || []).includes(s.key))) quadActionDays[q.key]++;
    });
  });
  // 寫日記的日期數
  const entryDays = new Set(valid.filter(c => String(c.entry || '').trim()).map(c => c.date)).size;
  // 單日達四象限
  const all4 = valid.some(c => quadsOfCheckin(c).length >= 4);
  // 組合天數
  const comboDays = valid.filter(c => synergiesOf(c).length > 0).length;
  // 問題 / 實驗 / 習慣
  const issues = Array.isArray(data.issues) ? data.issues : [];
  const experiments = issues.reduce((a, it) => a + ((it.experiments || []).length), 0);
  const habitsFromExp = (Array.isArray(data.habits) ? data.habits : []).filter(h => h.fromIssue).length;
  // 心情：連續 7 天 mood === 5
  // valid 已依日期升冪排序，只要測「與前一天相差 1 天」就能累積連續長度，
  // 不需每輪再回看 7 筆、更不需 slice。原本寫法在 10 年資料下呼叫 dateDiff 上萬次，
  // 而每次打卡保存都會重跑 buildStats，是實際操作中感受得到卡頓的地方。
  let lucky7 = false;
  let run5 = 0;
  for(let i = 0; i < valid.length; i++){
    const consecutive = i === 0 || dateDiff(valid[i - 1].date, valid[i].date) === 1;
    run5 = (consecutive && valid[i].mood === 5) ? run5 + 1 : (valid[i].mood === 5 ? 1 : 0);
    if(run5 >= 7){ lucky7 = true; break; }
  }
  // 彩蛋：夜 / 晨 / 連續週末
  const nightOwl = valid.some(c => c.ts > 0 && new Date(c.ts).getHours() >= 23);
  const earlyBird = valid.some(c => c.ts > 0 && new Date(c.ts).getHours() < 6);
  let weekendRun = 0, weekendOk = false;
  for(let i = 0; i < sortedDates.length; i++){
    const dow = new Date(sortedDates[i] + 'T00:00:00').getDay();
    if(dow === 6 || dow === 0) weekendRun++; else weekendRun = 0;
    if(weekendRun >= 2) { weekendOk = true; break; }
  }
  // 完整一週：包含星期一的連續 7 天
  let hasFullWeek = false;
  for(let i = 0; i < sortedDates.length; i++){
    const d = sortedDates[i];
    if(new Date(d + 'T00:00:00').getDay() !== 1) continue;
    let ok = true;
    for(let j = 1; j < 7; j++){ if(dateDiff(d, sortedDates[i + j] || '') !== j){ ok = false; break; } }
    if(ok) { hasFullWeek = true; break; }
  }
  return { valid, dateSet, sortedDates, longest, maxRun, actionDays, quadActionDays, entryDays, all4, comboDays, experiments, habitsFromExp, lucky7, nightOwl, earlyBird, weekendOk, hasFullWeek };
}

// 評估徽章：回傳「這次新解鎖」的 code 列表（純函式，不寫 localStorage）
function evaluateBadges(data){
  const s = buildStats(data);
  const unlocked = (data.badges && typeof data.badges === 'object') ? data.badges : {};
  const assessments = (Array.isArray(data.assessments) ? data.assessments : []).map(normalizedSubs);
  // 「大幅躍進 / 逆轉勝」需要跨日比較，只有一天的歷史不判定（避免首次保存誤觸發）
  const dailyCount = new Set(assessments.map(a => a.date)).size;
  // 歷史最高象限分
  const maxQuad = {};
  QUADRANTS.forEach(q => { maxQuad[q.key] = 0; });
  assessments.forEach(a => QUADRANTS.forEach(q => { maxQuad[q.key] = Math.max(maxQuad[q.key], a.scores[q.key] || 0); }));
  // 若有當前分（尚未保存到資料的視圖），也算
  const newCodes = [];
  const ok = (def) => {
    switch(def.type){
case 'checkinCount':   return s.dateSet.size >= def.target;
case 'streak':         return s.longest >= def.target;
case 'quadScoreMax':   return (maxQuad[def.quad] || 0) >= def.target;
case 'subActionCount': return (s.actionDays[ACTION_MAP[def.action].sub] || 0) >= def.target;
case 'entryDays':      return s.entryDays >= def.target;
case 'singleDayQuads': return s.all4;
case 'scoreBalance': {
        const last = assessments[assessments.length - 1];
        if(!last) return false;
        const vals = QUADRANTS.map(q => last.scores[q.key]);
        return (Math.max(...vals) - Math.min(...vals)) <= 1;
}
case 'scoreJump': {
        if(dailyCount < 2) return false;
        for(let i = 1; i < assessments.length; i++){
          const prev = assessments[i-1].scores, cur = assessments[i].scores;
          if(QUADRANTS.some(q => cur[q.key] - prev[q.key] >= def.target)) return true;
        }
        return false;
}
case 'scoreComeback': {
        if(dailyCount < 2) return false;
        for(let i = 1; i < assessments.length; i++){
          const prev = assessments[i-1].scores, cur = assessments[i].scores;
          if(QUADRANTS.some(q => prev[q.key] <= 3 && cur[q.key] >= 7)) return true;
        }
        return false;
}
case 'luckySeven':     return s.lucky7;
case 'fullWeek':       return s.hasFullWeek;
case 'experiments':    return s.experiments >= def.target;
case 'habitFromExp':   return s.habitsFromExp >= def.target;
case 'issues':         return issues_count(data) >= def.target;
case 'comboDays':      return s.comboDays >= def.target;
case 'nightOwl':       return s.nightOwl;
case 'earlyBird':      return s.earlyBird;
case 'weekendStreak':  return s.weekendOk;
case 'hasVision':      return !!(data.vision && String(data.vision).trim());
case 'hasMission':     return !!((data.profile || {}).mission && String(data.profile.mission).trim());
default: return false;
    }
  };
  BADGE_DEFS.forEach(def => { if(!unlocked[def.code] && ok(def)) newCodes.push(def.code); });
  return newCodes;
}
function issues_count(data){ return Array.isArray(data.issues) ? data.issues.length : 0; }

// 徽章進度（目前值 / 目標），供徽章牆顯示
function badgeProgress(def, stats){
  switch(def.type){
    case 'checkinCount':   return { cur: stats.dateSet.size, goal: def.target };
    case 'streak':         return { cur: stats.longest, goal: def.target };
    case 'subActionCount': return { cur: stats.actionDays[ACTION_MAP[def.action].sub] || 0, goal: def.target };
    case 'entryDays':      return { cur: stats.entryDays, goal: def.target };
    case 'experiments':    return { cur: stats.experiments, goal: def.target };
    case 'habitFromExp':   return { cur: stats.habitsFromExp, goal: def.target };
    case 'comboDays':      return { cur: stats.comboDays, goal: def.target };
    case 'quadScoreMax': {
const v = stats.maxQuad ? (stats.maxQuad[def.quad] || 0) : 0;
return { cur: v, goal: def.target };
    }
    default: return null;
  }
}

// 象限等級：以「該象限累計行動天數」對照 QUAD_LEVEL_STEPS 換算
// n=0~9 → Lv1（nextTh 10）；n>=10 → Lv2（nextTh 25）；滿級時 nextTh=null
function levelFromCount(n){
  let lv = 1;
  QUAD_LEVEL_STEPS.forEach(th => { if(n >= th) lv++; });
  const nextTh = QUAD_LEVEL_STEPS[lv - 1] != null ? QUAD_LEVEL_STEPS[lv - 1] : null;
  return { lv, count: n, nextTh, remain: nextTh != null ? Math.max(0, nextTh - n) : 0 };
}

// ---- 進度 / 等級快照 ----
// points = 基礎 XP（每象限 +1/天） + 組合 XP；與複盤區「累計 XP」同源
function computeProgress(data){
  data = data || db.exportAll();
  const st = buildStats(data);
  const assessments = (Array.isArray(data.assessments) ? data.assessments : []).map(normalizedSubs);
  st.maxQuad = {};
  QUADRANTS.forEach(q => { st.maxQuad[q.key] = 0; });
  assessments.forEach(a => QUADRANTS.forEach(q => { st.maxQuad[q.key] = Math.max(st.maxQuad[q.key], a.scores[q.key] || 0); }));

  const baseXp = st.valid.reduce((a, c) => a + quadsOfCheckin(c).length, 0);
  const comboXp = st.valid.reduce((a, c) => a + synergiesOf(c).reduce((x, sy) => x + sy.xp, 0), 0);
  // 挑戰賽獎勵 XP：存在 challenges.rewardXP，與打卡 XP 分開累計但計入等級
  const chal = data.challenges;
  const challengeXp = (chal && typeof chal.rewardXP === 'number') ? chal.rewardXP : 0;
  const totalXP = baseXp + comboXp + challengeXp;

  let level = LEVELS[0], next = null;
  for(let i = 0; i < LEVELS.length; i++){
    if(totalXP >= LEVELS[i].xp){ level = LEVELS[i]; next = LEVELS[i+1] || null; }
  }
  const spanStart = level.xp, spanEnd = next ? next.xp : level.xp + 1000;
  const levelProgress = next ? Math.min(100, (totalXP - spanStart) / (spanEnd - spanStart) * 100) : 100;

  const quadLevels = {};
  QUADRANTS.forEach(q => {
    quadLevels[q.key] = levelFromCount(st.quadActionDays[q.key] || 0);
  });

  const badges = (data.badges && typeof data.badges === 'object') ? data.badges : {};
  const unlockedCount = BADGE_DEFS.filter(d => badges[d.code]).length;
  return {
    totalXP, baseXp, comboXp, challengeXp, level, next, levelProgress, quadLevels, stats: st,
    unlockedCount, totalCount: BADGE_DEFS.length, badges,
  };
}

// 把可從歷史判定的徽章補掃一次（不觸發彈層）；回傳新解鎖數
function backfillBadges(){
  const data = db.exportAll();
  const codes = evaluateBadges(data);
  if(!codes.length) return 0;
  const b = db.getBadges();
  codes.forEach(code => { b[code] = today(); });
  db.set('badges', b);
  return codes.length;
}

// 安全渲染：render 出錯時不中斷其他區塊，記錄錯誤並在容器顯示降級提示
try {
  window.safeRender = window.safeRender || function(name, fn, containerId){
    try { fn(); }
    catch (err) {
console.error('[render:' + name + ']', err);
const el = containerId && document.getElementById(containerId);
if (el) {
        let msg = '此區塊暫時無法載入';
        try { msg = t('render.failed'); } catch(_) {}
        el.innerHTML = `<div class="review-empty">${msg}</div>`;
}
    }
  };
} catch(_) {}

// 保存資料後即時評估；新解鎖 → 彈層提示
function checkAndUnlockBadges(){
  const data = db.exportAll();
  const codes = evaluateBadges(data);
  if(!codes.length) return [];
  const b = db.getBadges();
  codes.forEach(code => { b[code] = today(); });
  db.set('badges', b);
  try { renderBadges(); } catch(e){}
  try { renderHeaderLevel(); } catch(e){}
  try { showBadgeToast(codes); } catch(e){}
  return codes;
}
