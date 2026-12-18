/* 11-challenge — 打卡升級挑戰賽（V3.2）
 * 兩個模式並存：
 *   - 常駐賽季（season）：每週一個主題，目標取「本週」，到期結算
 *   - 自選挑戰（pick）  ：玩家從清單挑一個，開戰後限時完成
 * 判定全部複用既有資料（checkins / assessments / XP），獎勵 XP 存進 challenges.rewardXP，
 * computeProgress 會把它加進 totalXP；徽章沿用既有 badges key。
 * 與其他 js/*.js 共用全域作用域，載入順序不可調換（依賴 04 / 07 / 08a）。 */

// ---- 挑戰定義 ----
// type：判定方式；days：期間（0 = 不限）；xp：完成獎勵；badge：完成給的徽章 code
const CHALLENGE_DEFS = [
  { key:'streak7',  ico:'🔥', type:'streakInRange', target:7, days:7,  xp:30, badge:'ch_streak7' },
  { key:'all4',     ico:'🌈', type:'all4InRange',   target:1, days:7,  xp:25, badge:'ch_all4' },
  { key:'diary5',   ico:'✍',  type:'entryInRange',  target:5, days:14, xp:20, badge:'ch_diary5' },
  { key:'xp100',    ico:'⚡', type:'xpInRange',     target:100, days:14, xp:20, badge:'ch_xp100' },
  { key:'levelup',  ico:'🚀', type:'levelUp',       target:1, days:0,  xp:0,  badge:'ch_levelup' },
];
const CHALLENGE_MAP = {};
CHALLENGE_DEFS.forEach(d => { CHALLENGE_MAP[d.key] = d; });
// 常駐賽季：每 7 天輪替一個主題（以 1970-01-01 為錨點算週序）
const CHALLENGE_SEASON_POOL = ['streak7', 'all4', 'diary5'];
const CHALLENGE_SEASON_DAYS = 7;

function challengeDef(key){ return CHALLENGE_MAP[key] || null; }
function challengeName(def){ return t('challenge.' + def.key + '.name'); }
function challengeDesc(def){ return t('challenge.' + def.key + '.desc'); }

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
  saveChallengeStore(st);
  // 開戰當下的資料快照：達標判定只算「開戰之後」的進度（見 challengeProgress）
  st.baseline = st.baseline || {};
  st.baseline[key] = {
    xp: challengeXpInRange(db.exportAll(), '0000-01-01', start),
    level: prog.level.lv,
  };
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
  st.active = null;
  st.history.unshift({
    defKey: a.defKey, startDate: a.startDate, endDate: a.endDate || today(),
    result: pr.done ? 'done' : 'failed', rewardXP,
    finishedAt: today(),
  });
  if(st.history.length > 30) st.history.length = 30;
  if(rewardXP) st.rewardXP = (st.rewardXP || 0) + rewardXP;
  saveChallengeStore(st);
  if(pr.done && def.badge) db.unlockBadge(def.badge);
  return { finished:true, done:pr.done, rewardXP, badge: pr.done ? def.badge : null };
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
  const st = challengeStore();
  const a = st.active;
  let html = '';
  // 進行中
  if(a){
    const def = challengeDef(a.defKey);
    if(def){
      const pr = challengeProgress(def, a.startDate, a.endDate || today(), db.exportAll());
      const pct = Math.min(100, Math.round(pr.cur / Math.max(1, pr.goal) * 100));
      const left = a.endDate ? Math.max(0, challengeDaysBetween(today(), a.endDate)) : '∞';
      html += `<div class="chal-card chal-active">
        <div class="chal-top"><span class="chal-ico">${def.ico}</span>
          <span class="chal-name">${escapeHtml(challengeName(def))}</span>
          <span class="chal-days">${t('challenge.daysLeft', { n:left })}</span></div>
        <div class="chal-desc">${escapeHtml(challengeDesc(def))}</div>
        <div class="chal-bar"><i style="width:${pct}%"></i></div>
        <div class="chal-prog">${t('challenge.progress', { cur:pr.cur, goal:pr.goal })} · ${t('challenge.reward', { xp:def.xp || 0 })}</div>
        <div class="chal-actions">
          <button class="btn btn-secondary" onclick="abortChallenge()">${t('challenge.abort')}</button>
        </div>
      </div>`;
    }
  }
  // 常駐賽季（未進行中或進行中皆可看到，但按鈕只在沒 active 時亮）
  if(!a){
    const s = challengeSeason();
    const def = s.def;
    const pr = challengeProgress(def, s.startDate, s.endDate, db.exportAll());
    const seasonDone = challengeDoneInPeriod(s.key, s.startDate);
    html += `<div class="chal-card chal-season">
      <div class="chal-top"><span class="chal-ico">${def.ico}</span>
        <span class="chal-name">${escapeHtml(challengeName(def))}</span>
        <span class="chal-tag">${t('challenge.seasonTag')}</span></div>
      <div class="chal-desc">${escapeHtml(challengeDesc(def))}</div>
      <div class="chal-prog">${t('challenge.thisWeek', { cur:pr.cur, goal:pr.goal })} · ${t('challenge.reward', { xp:def.xp || 0 })}</div>
      <div class="chal-actions">
        ${seasonDone ? `<span class="chal-done">${t('challenge.seasonDone')}</span>` : `<button class="btn btn-primary" onclick="joinSeasonChallenge()">${t('challenge.join')}</button>`}
      </div>
    </div>`;
    // 自選挑戰清單
    html += `<div class="chal-sub">${t('challenge.pickTitle')}</div>`;
    html += `<div class="chal-list">${CHALLENGE_DEFS.map(d => {
      const done = challengeDoneInPeriod(d.key, today());
      return `
      <div class="chal-item">
        <span class="chal-ico">${d.ico}</span>
        <div class="chal-item-main">
          <div class="chal-name">${escapeHtml(challengeName(d))}</div>
          <div class="chal-item-desc">${escapeHtml(challengeDesc(d))}</div>
        </div>
        ${done ? `<span class="chal-done">${t('challenge.doneTag')}</span>` : `<button class="btn chal-btn" onclick="startChallenge('${d.key}')">${t('challenge.start')}</button>`}
      </div>`;
    }).join('')}</div>`;
  }
  // 最近的歷史
  if(st.history.length){
    html += `<div class="chal-sub">${t('challenge.history')}</div><div class="chal-hist">` + st.history.slice(0, 5).map(h => {
      const d = challengeDef(h.defKey);
      if(!d) return '';
      const mark = h.result === 'done' ? '✅' : '⌛';
      return `<div class="chal-hist-item">${mark} ${escapeHtml(challengeName(d))} · ${h.endDate || h.finishedAt}${h.rewardXP ? ' · +' + h.rewardXP + ' XP' : ''}</div>`;
    }).join('') + '</div>';
  }
  el.innerHTML = html;
}
// 行內 onclick 用（全域）
function startChallenge(key){
  if(!challengeStart(key)){ log(t('challenge.busy')); return; }
  try { renderChallenge(); renderHeaderLevel(); } catch(e){}
  log(t('challenge.started'));
}
function joinSeasonChallenge(){
  if(!challengeJoinSeason()){ log(t('challenge.busy')); return; }
  try { renderChallenge(); renderHeaderLevel(); } catch(e){}
  log(t('challenge.started'));
}
function abortChallenge(){
  challengeAbort();
  try { renderChallenge(); } catch(e){}
  log(t('challenge.aborted'));
}
// 每次資料變動後結算：完成 → 獎勵 XP + 徽章 + 慶祝
function challengeOnDataChange(){
  const res = challengeSettle();
  if(res.finished && res.done){
    try { renderBadges(); } catch(e){}
    try { renderHeaderLevel(); } catch(e){}
    try { if(res.badge) showBadgeToast([res.badge]); } catch(e){}
    try { log(t('challenge.done', { xp:res.rewardXP || 0 })); } catch(e){}
  }
  try { renderChallenge(); } catch(e){}
}
