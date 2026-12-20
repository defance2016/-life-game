/* 08c-ritual — 今日聚焦儀式（V3-A）：選一個最想調整的子維度 → 寫下原因 → 配一個小行動
 * 與其他 js/*.js 共用全域作用域，載入順序不可調換。
 * 資料放 profile.focus（不新增 DATA_KEYS，避免動 Schema 版本）。 */
// ============ 今日聚焦 ============
// 一天的聚焦紀錄：{ date, sub, why, action, done }
// 存在 profile 裡（profile.focus = { 'YYYY-MM-DD': {...} }），只保留近 14 天避免膨脹。
const FOCUS_DAYS_KEEP = 14;

function focusStore(){
  const p = getProfile();
  return (p.focus && typeof p.focus === 'object' && !Array.isArray(p.focus)) ? p.focus : {};
}
function focusToday(){ return focusStore()[today()] || null; }
function saveFocusStore(store){
  const keys = Object.keys(store).sort();
  // 只留最近 FOCUS_DAYS_KEEP 筆（store 的 key 為日期字串，可直接排序）
  if(keys.length > FOCUS_DAYS_KEEP){
    keys.slice(0, keys.length - FOCUS_DAYS_KEEP).forEach(k => delete store[k]);
  }
  const p = getProfile();
  p.focus = store;
  db.set('profile', p);
}

// 開一場新聚焦（若今天已聚焦過 → 回傳 null 供 UI 顯示）
function startFocus(){
  const f = focusToday();
  if(f && f.step === 'why') return;
  const store = focusStore();
  store[today()] = { date: today(), sub: f ? f.sub : null, why: f ? f.why : '', action: f ? f.action : '', step: 'why', done: false };
  saveFocusStore(store);
  renderFocus();
}

// 選 / 改聚焦的子維度
function pickFocusSub(subKey){
  const store = focusStore();
  const rec = store[today()] || { date: today(), why:'', action:'', step:'why', done:false };
  rec.sub = subKey;
  store[today()] = rec;
  saveFocusStore(store);
  renderFocus();
}

// 寫下「為什麼」
function setFocusWhy(v){
  const store = focusStore();
  const rec = store[today()] || { date: today(), sub:'', action:'', done:false };
  rec.why = String(v || '').slice(0, 120);
  store[today()] = rec;
  saveFocusStore(store);
}

// 配一個小行動（可選）
function setFocusAction(v){
  const store = focusStore();
  const rec = store[today()] || { date: today(), sub:'', why:'', done:false };
  rec.action = String(v || '').slice(0, 120);
  store[today()] = rec;
  saveFocusStore(store);
}

// 完成今日聚焦 → 同時把該子維度加進打卡（可手動再改）
function finishFocus(){
  const rec = focusToday();
  if(!rec || !rec.sub) return;
  const store = focusStore();
  rec.done = true;
  rec.step = 'done';
  store[today()] = rec;
  saveFocusStore(store);
  // 把聚焦子維度加入打卡表單（若尚未選）
  if(!selectedSubTags.has(rec.sub)) selectedSubTags.add(rec.sub);
  renderTagGroups();
  if(rec.action) log(t('focus.addedAction', { action: rec.action }));
  else log(t('focus.done'));
  renderFocus();
  checkAndUnlockBadges();
}

// 取消今日聚焦
function clearFocus(){
  const store = focusStore();
  delete store[today()];
  saveFocusStore(store);
  renderFocus();
}

function focusPendingCount(){
  const store = focusStore();
  return Object.values(store).filter(r => r && r.done).length;
}

// 聚焦連續天數：從今天往回數，有 done 紀錄的天數（今天未完成可從昨天往前，保留 streak）
function focusStreak(){
  const store = focusStore();
  const dates = new Set(Object.keys(store).filter(k => store[k] && store[k].done));
  let n = 0;
  const d = new Date();
  if(!dates.has(dateStr(d))) d.setDate(d.getDate() - 1);
  while(dates.has(dateStr(d))){ n++; d.setDate(d.getDate() - 1); }
  return n;
}

// 渲染今日聚焦卡（插在 today 頁）
function renderFocus(){
  const el = document.getElementById('focusBox');
  if(!el) return;
  const rec = focusToday();
  const streak = focusStreak();
  const streakLine = streak > 0
    ? `<div class="focus-streak">${t('focus.streak', { n: streak })}</div>`
    : '';
  if(rec && rec.step === 'done'){
    const idx = rec.sub ? SUB_INDEX[rec.sub] : null;
    el.innerHTML = `<div class="focus-done">
      <div class="focus-done-ico">${uiIcon('status-done', 26, '#16a34a')}</div>
      <div class="focus-done-txt">
        <div>${t('focus.todayDone', { sub: idx ? escapeHtml(idx.sub.short) : '' })}</div>
        ${rec.why ? `<div class="focus-done-sub">「${escapeHtml(rec.why)}」</div>` : ''}
        ${rec.action ? `<div class="focus-done-sub">${t('focus.actionLabel')}：${escapeHtml(rec.action)}</div>` : ''}
      </div>
      <button class="btn btn-secondary" style="margin-top:8px" onclick="clearFocus()">${t('focus.redo')}</button>
    </div>${streakLine}`;
    return;
  }
  const subIdx = rec && rec.sub ? SUB_INDEX[rec.sub] : null;
  if(!rec){
    el.innerHTML = `<div class="focus-start">
      <button class="btn btn-primary" onclick="startFocus()">${t('focus.start')}</button>
      <div class="focus-hint">${t('focus.desc')}</div>
    </div>${streakLine}`;
    return;
  }
  // 步驟 1：選子維度（若尚未選）
  if(!rec.sub){
    el.innerHTML = `<div class="focus-step">${t('focus.pickSub')}</div>
      <div class="focus-chips">
        ${QUADRANTS.map(q => `<div class="focus-group" style="--qc:${q.color}">
          <span class="focus-ql" style="color:var(--qc)">${quadIcon(q, 14)} ${q.short}</span>
          ${q.subs.map(sub => `<span class="tag sub-tag" style="color:var(--qc)" onclick="pickFocusSub('${sub.key}')">${sub.short}</span>`).join('')}
        </div>`).join('')}
      </div>
      <button class="btn btn-secondary" style="margin-top:8px" onclick="clearFocus()">${t('btn.cancel')}</button>${streakLine}`;
    return;
  }
  el.innerHTML = `<div class="focus-step">${t('focus.whyTitle', { sub: escapeHtml(subIdx.sub.short) })}</div>
    <input id="focusWhy" class="focus-input" maxlength="120" value="${escapeHtml(rec.why || '')}"
      placeholder="${t('focus.whyPh')}" oninput="setFocusWhy(this.value)">
    <div class="focus-step" style="margin-top:10px">${t('focus.actionTitle')}</div>
    <input id="focusAction" class="focus-input" maxlength="120" value="${escapeHtml(rec.action || '')}"
      placeholder="${t('focus.actionPh')}" oninput="setFocusAction(this.value)">
    <div class="focus-actions">
      <button class="btn btn-primary" onclick="finishFocus()">${t('focus.finish')}</button>
      <button class="btn btn-secondary" onclick="clearFocus()">${t('btn.cancel')}</button>
    </div>${streakLine}`;
}
