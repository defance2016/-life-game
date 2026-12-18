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
// 自訂比賽名：有存就用，沒存才退回內建名稱
function challengeDisplayName(def){
  const a = challengeActive();
  const custom = (a && a.defKey === def.key && String(a.name || '').trim()) ? String(a.name).trim() : '';
  return custom || challengeName(def);
}
function challengeName(def){ return t('challenge.' + def.key + '.name'); }
function challengeDesc(def){ return t('challenge.' + def.key + '.desc'); }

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

// ---- 邀請碼（零後端：把挑戰 key、期間、邀請人與比賽名編進短碼）----
// 格式：CH2-<defKey>-<yyyymmdd start>-<yyyymmdd end>-<b64 invitedBy>.<b64 比賽名>
// 第 5 段用「.」分隔兩個 base64：base64 本身可能含 + / =，但不會含「.」，
// 所以不用額外跳脫就能拆；舊的 CH1 仍可解析（沒有比賽名）。
function challengeInviteCode(){
  const a = challengeActive();
  if(!a) return '';
  const def = challengeDef(a.defKey);
  if(!def) return '';
  const who = ((typeof getProfile === 'function' ? getProfile().name : '') || '').trim().slice(0, 20);
  const title = String(a.name || '').trim().slice(0, 30);
  const enc = s => (typeof btoa === 'function') ? btoa(encodeURIComponent(s)) : '';
  return `CH2-${a.defKey}-${String(a.startDate).replace(/-/g,'')}-${String(a.endDate || '').replace(/-/g,'')}-${enc(who)}.${enc(title)}`;
}
function challengeParseInvite(code){
  const raw = String(code || '').trim();
  // split('-')：defKey/日期不含「-」，但 base64 可能含；所以第 5 段之後再合併回來
  const parts = raw.split('-');
  if(parts.length < 4) return null;
  const ver = parts[0];
  if(ver !== 'CH1' && ver !== 'CH2') return null;
  const def = challengeDef(parts[1]);
  if(!def) return null;
  const fmt = s => (s && /^\d{8}$/.test(s)) ? `${s.slice(0,4)}-${s.slice(4,6)}-${s.slice(6,8)}` : null;
  const dec = b64 => {
    if(!b64) return '';
    try { return decodeURIComponent(atob(b64)); } catch(e){ return ''; }
  };
  const tail = parts.slice(4).join('-');
  // CH2： invitedBy.name；舊 CH1 整段都是 invitedBy（沒有比賽名）
  const dot = (ver === 'CH2') ? tail.indexOf('.') : -1;
  const nameB64 = (dot >= 0) ? tail.slice(0, dot) : tail;
  const titleB64 = (dot >= 0) ? tail.slice(dot + 1) : '';
  return { defKey:parts[1], startDate:fmt(parts[2]), endDate:fmt(parts[3]), invitedBy:dec(nameB64), name:dec(titleB64) };
}
function challengeInviteFromInput(){
  const el = document.getElementById('challengeInviteInput');
  const parsed = challengeParseInvite(el ? el.value : '');
  if(!parsed){ log(t('challenge.inviteInvalid')); return; }
  if(!challengeJoinInvite(parsed)){ log(t('challenge.inviteBusy')); return; }
  log(t('challenge.inviteJoined', { name: parsed.invitedBy || t('challenge.inviteFriend') }));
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
  try { log(t('challenge.inviteJoined', { name: parsed.invitedBy || t('challenge.inviteFriend') })); } catch(e){}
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
    // 主辦人的比賽名：同場大家看到同一個名字，也能在設定頁自己改
    name: String(parsed.name || '').trim().slice(0, 30),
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
    defKey: a.defKey, name: a.name || '', startDate: a.startDate, endDate: a.endDate || today(),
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
  if(!challengeEnabled()){ el.innerHTML = ''; return; }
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
          <span class="chal-name">${escapeHtml(challengeDisplayName(def))}</span>
          <span class="chal-days">${t('challenge.daysLeft', { n:left })}</span></div>
        <div class="chal-desc">${escapeHtml(challengeDesc(def))}</div>
        <div class="chal-bar"><i style="width:${pct}%"></i></div>
        <div class="chal-prog">${t('challenge.progress', { cur:pr.cur, goal:pr.goal })} · ${t('challenge.reward', { xp:def.xp || 0 })}</div>
        ${a.invitedBy ? `<div class="chal-invited">👥 ${t('challenge.invitedBy', { name:escapeHtml(a.invitedBy) })}</div>` : ''}
        <div class="chal-actions">
          <button class="btn btn-primary" onclick="shareChallengeProgress()">${t('challenge.shareProgress')}</button>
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
      const label = String(h.name || '').trim() || challengeName(d);
      return `<div class="chal-hist-item">${mark} ${escapeHtml(label)} · ${h.endDate || h.finishedAt}${h.rewardXP ? ' · +' + h.rewardXP + ' XP' : ''}</div>`;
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
  if(!url){ log(t('challenge.busy')); return; }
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
// 邀請分享圖：挑戰名 + 條件 + 期間 + 邀請碼 + QR（QR 帶 ?ch=，掃了直接加入）
function challengeShareImage(){
  const a = challengeActive();
  const def = a && challengeDef(a.defKey);
  if(!def) return;
  const inviteUrl = challengeInviteUrl();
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
  g.fillText(`${def.ico} ${challengeDisplayName(def)}`, innerX, y);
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
    if(qrDraw(g, inviteUrl || SHARE_SITE_URL, qrX, qrY, size, fg, cardBg)){
      g.fillStyle = muted;
      g.font = `600 22px ${family}`;
      g.textAlign = 'right';
      g.textBaseline = 'bottom';
      g.fillText(t('challenge.inviteScan'), W - pad - 44, qrY - 10);
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
    }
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
  const W = 1080, H = 1220;
  const dark = isDark();
  const { bg, cardBg, fg, muted, accent, accentFill, divider, track } = sharePalette(dark);
  const family = '"Segoe UI", "Noto Sans TC", sans-serif';
  const pad = 64, innerX = pad + 56, innerW = W - innerX * 2, innerRight = W - innerX;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = cardBg; roundRect(g, pad, pad, W - pad*2, H - pad*2, 40); g.fill();
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  let y = pad + 86;
  // kicker + 品牌
  g.fillStyle = accent; g.font = `700 28px ${family}`;
  g.fillText(t('challenge.progressKicker'), innerX, y);
  y += 74;
  // 比賽名（有自訂用自訂名，太長先縮字級，仍超寬就截掉加⋯）
  const title = `${def.ico} ${challengeDisplayName(def)}`;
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
  g.strokeStyle = divider; g.lineWidth = 2; g.beginPath(); g.moveTo(innerX, y); g.lineTo(innerRight, y); g.stroke();
  y += 46;
  // 底部：邀請碼說明 + QR（與邀請分享圖同一條連結，掃了直接加入同場）
  const inviteUrl = challengeInviteUrl();
  g.fillStyle = accent; g.font = `700 28px ${family}`;
  g.fillText(t('challenge.inviteScanHint'), innerX, y + 30);
  g.fillStyle = muted; g.font = `400 24px ${family}`;
  wrapText(g, t('challenge.inviteShareText'), innerX, y + 70, innerW - 200, 34, 2, false);
  if(typeof window.qrDraw === 'function'){
    const qrSize = 160, qrX = innerRight - qrSize, qrY = H - pad - 48 - qrSize;
    if(qrDraw(g, inviteUrl || SHARE_SITE_URL, qrX, qrY, qrSize, fg, cardBg)){
      g.fillStyle = muted; g.font = `600 22px ${family}`;
      g.textAlign = 'right'; g.textBaseline = 'bottom';
      g.fillText(t('challenge.inviteScan'), innerRight, qrY - 10);
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    }
  }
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
  try { renderChallenge(); renderChallengeSwitch(); } catch(e){}
}
