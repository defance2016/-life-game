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
  // 開戰當下的資料快照：達標判定只算「開戰之後」的進度（見 challengeProgress）
  st.baseline = st.baseline || {};
  st.baseline[key] = {
    xp: challengeXpInRange(db.exportAll(), '0000-01-01', start),
    level: prog.level.lv,
  };
  saveChallengeStore(st);
  return true;
}

// ---- 邀請碼（零後端：把挑戰 key、期間、邀請人編進短碼）----
// 格式：CH1-<base36 key>-<yyyymmdd start>-<yyyymmdd end>-<name b64>
// 對方輸入後會以「同一期間」加入，並記錄 invitedBy。
function challengeInviteCode(){
  const a = challengeActive();
  if(!a) return '';
  const def = challengeDef(a.defKey);
  if(!def) return '';
  const name = ((typeof getProfile === 'function' ? getProfile().name : '') || '').trim().slice(0, 20);
  const b64 = (typeof btoa === 'function') ? btoa(encodeURIComponent(name)) : '';
  return `CH1-${a.defKey}-${String(a.startDate).replace(/-/g,'')}-${String(a.endDate || '').replace(/-/g,'')}-${b64}`;
}
function challengeParseInvite(code){
  const raw = String(code || '').trim();
  // 格式：CH1-<defKey>-<yyyymmdd>-<yyyymmdd|空>-<base64 name>（base64 可能含 + / =，不能只靠字元類）
  const parts = raw.split('-');
  if(parts.length < 4 || parts[0] !== 'CH1') return null;
  const def = challengeDef(parts[1]);
  if(!def) return null;
  const fmt = s => (s && /^\d{8}$/.test(s)) ? `${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}` : null;
  let name = '';
  const nameB64 = parts.slice(4).join('-');
  if(nameB64){
    try { name = decodeURIComponent(atob(nameB64)); } catch(e){ name = ''; }
  }
  return { defKey:parts[1], startDate:fmt(parts[2]), endDate:fmt(parts[3]), invitedBy:name };
}
function challengeInviteFromInput(){
  const el = document.getElementById('challengeInviteInput');
  const parsed = challengeParseInvite(el ? el.value : '');
  if(!parsed){ log(t('challenge.inviteInvalid')); return; }
  if(!challengeJoinInvite(parsed)){ log(t('challenge.inviteBusy')); return; }
  log(t('challenge.inviteJoined', { name: parsed.invitedBy || t('challenge.inviteFriend') }));
  try { renderChallenge(); renderHeaderLevel(); } catch(e){}
}
function challengeJoinInvite(parsed){
  const st = challengeStore();
  if(st.active) return false;
  const def = challengeDef(parsed.defKey);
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
  };
  st.baseline = st.baseline || {};
  st.baseline[parsed.defKey] = { xp: challengeXpInRange(db.exportAll(), '0000-01-01', start), level: prog.level.lv };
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
        ${a.invitedBy ? `<div class="chal-invited">👥 ${t('challenge.invitedBy', { name:escapeHtml(a.invitedBy) })}</div>` : ''}
        <div class="chal-actions">
          <button class="btn btn-secondary" onclick="shareChallengeInvite()">${t('challenge.invite')}</button>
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
// 邀請好友：把邀請碼複製到剪貼簿 + 生成邀請分享圖
function shareChallengeInvite(){
  const code = challengeInviteCode();
  if(!code){ log(t('challenge.busy')); return; }
  try {
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(code).then(() => log(t('challenge.inviteCopied')), () => {});
    }
  } catch(e){}
  try { challengeShareImage(); } catch(e){ console.error('[challenge share]', e); }
}
// 邀請分享圖：挑戰名 + 條件 + 期間 + 邀請碼 + QR
function challengeShareImage(){
  const a = challengeActive();
  const def = a && challengeDef(a.defKey);
  if(!def) return;
  const code = challengeInviteCode();
  const pr = challengeProgress(def, a.startDate, a.endDate || today(), db.exportAll());
  const W = 1080;
  const dark = isDark();
  const { bg, cardBg, fg, muted, accent, divider } = sharePalette(dark);
  const family = '"Segoe UI", "Noto Sans TC", sans-serif';
  const pad = 64, innerX = pad + 56, innerW = W - innerX * 2;
  const H = 1180;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = cardBg; roundRect(g, pad, pad, W - pad*2, H - pad*2, 40); g.fill();
  g.textAlign = 'left';
  let y = pad + 90;
  g.fillStyle = accent; g.font = `700 30px ${family}`;
  g.fillText(t('challenge.inviteKicker'), innerX, y);
  y += 70;
  g.fillStyle = fg; g.font = `800 56px ${family}`;
  g.fillText(`${def.ico} ${challengeName(def)}`, innerX, y);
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
  g.strokeStyle = divider; g.lineWidth = 2; g.beginPath(); g.moveTo(innerX, y); g.lineTo(W - innerX, y); g.stroke();
  y += 60;
  g.fillStyle = fg; g.font = `700 30px ${family}`;
  g.fillText(t('challenge.inviteCodeLabel'), innerX, y);
  y += 52;
  // 邀請碼：等寬感大字，方便手動輸入
  g.fillStyle = accent;
  g.font = `800 34px "SFMono-Regular", Menlo, Consolas, monospace`;
  const codeLines = [];
  let rest = code;
  while(rest.length > 30){ codeLines.push(rest.slice(0, 30)); rest = rest.slice(30); }
  if(rest) codeLines.push(rest);
  codeLines.forEach((ln, i) => g.fillText(ln, innerX, y + i * 46));
  y += codeLines.length * 46 + 20;
  g.fillStyle = muted; g.font = `400 24px ${family}`;
  g.fillText(t('challenge.inviteHowTo'), innerX, y);
  // 底部 QR 連到網站
  drawShareQr(g, W - pad - 44, H - pad - 40, 156, fg, cardBg, muted);
  showSharePreview(c.toDataURL('image/png'));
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
