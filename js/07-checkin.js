/* 07-checkin — 打卡：心情、標籤、習慣、連續天數
 * 由 life-game.html 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。
 * 拆分前位置：life-game.html 第 3087-3370 行。 */
// ============ 打卡 ============
// 一筆打卡是否「有效」：至少要有心情、日記、行動子維度或勾選習慣
function isMeaningfulCheckin(c){
  if(!c) return false;
  return !!c.mood || !!String(c.entry || '').trim()
    || (c.subs || []).length > 0 || (c.habits || []).length > 0;
}
// 歷史上的有效打卡日期集合
function validCheckinDates(){
  return new Set(db.getCheckins().filter(isMeaningfulCheckin).map(c => c.date));
}
let selectedSubTags = new Set();
let checkedHabits = new Set();

// 動態生成打卡用子維度標籤（4 組 × 3 子維度）
function renderTagGroups(){
  const wrap = document.getElementById('tagRow');
  wrap.innerHTML = QUADRANTS.map(q => `
    <div class="tag-group" style="--qc:${q.color}">
<span class="group-label" style="color:var(--qc)">${quadIcon(q, 14)}</span>
${q.subs.map(sub => `<span class="tag sub-tag" data-sub="${sub.key}" data-color="${q.color}"
        style="color:var(--qc)" onclick="toggleSubTag(this)">${sub.short}</span>`).join('')}
    </div>`).join('');
}

// 習慣清單（打卡時勾選）。沒有習慣時隱藏。
// 點擊名稱 → 勾選；點擊右側標籤 → 展開子維度歸屬設定（決定打卡時自動關聯哪個子維度）。
let habitSubEditor = null; // 目前展開歸屬設定的習慣 id
function renderHabits(){
  const wrap = document.getElementById('habitWrap');
  const habits = db.getHabits().filter(h => h.active);
  if(!habits.length){ wrap.replaceChildren(); return; }
  wrap.innerHTML = `
    <div class="habit-head" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
<span style="flex:1">${t('habit.todayDone', { n: habits.length })}</span>
<span class="habit-qtool" style="cursor:pointer;font-size:12px;color:#0f766e" onclick="checkAllHabits()">${t('habit.selectAll')}</span>
<span class="habit-qtool" style="cursor:pointer;font-size:12px;color:#0f766e" onclick="checkYesterdayMissed()">${t('habit.selectYesterdayMissed')}</span>
<span class="habit-qtool" style="cursor:pointer;font-size:12px;color:#94a3b8" onclick="clearHabitChecks()">${t('habit.clearChecks')}</span>
    </div>
    ${habits.map(h => {
const q = QUAD_INDEX[h.quad];
const sub = q ? q.subs.find(s => s.key === h.sub) : null;
const on = checkedHabits.has(h.id);
const open = habitSubEditor === h.id;
const label = q
        ? `${quadIcon(q, 12)} ${sub ? sub.short : t('habit.noSub')}`
        : t('habit.uncategorized');
const editor = open ? `<div class="habit-subs">
          ${QUADRANTS.map(qq => qq.subs.map(s => {
            const active = h.sub === s.key;
            return `<span class="tag sub-tag ${active ? 'selected' : ''}" style="color:${qq.color}"
              onclick="setHabitSub(${h.id},'${s.key}')">${quadIcon(qq, 12)} ${s.short}</span>`;
          }).join('')).join('')}
          ${h.sub ? `<span class="tag sub-tag" style="color:#94a3b8" onclick="setHabitSub(${h.id},'')">${t('goal.clear')}</span>` : ''}
        </div>` : '';
return `<div class="habit-row ${on ? 'checked' : ''}">
        <div class="habit-box" onclick="toggleHabit(${h.id})">${on ? '✓' : ''}</div>
        <span class="habit-text" onclick="toggleHabit(${h.id})">${escapeHtml(h.text)}</span>
        <span class="habit-quad" style="color:${q ? q.color : '#94a3b8'};cursor:pointer"
          title="${t('habit.setSubTitle')}" onclick="toggleHabitSubEditor(${h.id})">${label} ✎</span>
</div>${editor}`;
    }).join('')}`;
}
function toggleHabitSubEditor(id){
  habitSubEditor = (habitSubEditor === id) ? null : id;
  renderHabits();
}
// 設定習慣的子維度歸屬；設定了 sub 時自動同步 quad，打卡勾選該習慣就會自動關聯子維度
function setHabitSub(id, subKey){
  const h = db.getHabits().find(x => x.id === id);
  if(!h) return;
  if(!subKey){
    db.updateHabit(id, { sub: null });
    habitSubEditor = null;
    renderHabits(); renderHabitList();
    log(t('log.habitSubCleared'));
    return;
  }
  const q = SUB_INDEX[subKey] ? SUB_INDEX[subKey].quad : null;
  db.updateHabit(id, { sub: subKey, quad: q ? q.key : h.quad || null });
  habitSubEditor = null;
  renderHabits(); renderHabitList();
  log(t('log.habitSubSet'));
}
// 習慣管理（可啟用/停用、刪除）
function renderHabitList(){
  const el = document.getElementById('habitList');
  if(!el) return;
  const habits = db.getHabits();
  if(!habits.length){ el.innerHTML = `<div class="issue-empty">${t('habit.listEmpty')}</div>`; return; }
  el.innerHTML = habits.map(h => {
    const q = QUAD_INDEX[h.quad];
    const sub = q ? q.subs.find(s => s.key === h.sub) : null;
    return `<div class="habit-row ${h.active ? '' : 'off'}" style="cursor:default${q ? ';--qc:' + q.color : ''}">
<span class="habit-text" style="${h.active ? '' : 'color:#9ca3af;text-decoration:line-through'}">${escapeHtml(h.text)}</span>
${q ? `<span class="habit-quad" style="color:var(--qc)">${quadIcon(q, 12)}${sub ? ' ' + sub.short : ''}</span>` : `<span class="habit-quad" style="color:#94a3b8">${t('habit.uncatShort')}</span>`}
<span class="verdict-btn" onclick="toggleHabitActive(${h.id})">${h.active ? t('habit.deactivate') : t('habit.activate')}</span>
<span class="issue-del" onclick="deleteHabit(${h.id})">✕</span>
    </div>`;
  }).join('');
}

// 策略庫：已加入的習慣優先用 fromStrategy 標記，否則比對文字+子維度
// 自訂策略（customStrategies）排在預置策略之前，並附上刪除鈕。
function renderStrategyList(){
  const el = document.getElementById('strategyList');
  if(!el) return;
  // 象限下拉：預設的「不分象限」選項寫在 HTML，其餘依 QUADRANTS 補上（只補一次）
  const quadSel = document.getElementById('customStrategyQuad');
  if(quadSel && quadSel.options.length <= 1){
    QUADRANTS.forEach(q => {
      const opt = document.createElement('option');
      opt.value = q.key; opt.textContent = `${q.icon} ${q.short}`;
      quadSel.appendChild(opt);
    });
  }
  const habits = db.getHabits();
  const added = id => habits.some(h => h.fromStrategy === id);
  const custom = db.getCustomStrategies();
  const customHtml = custom.map(s => {
    const q = QUAD_INDEX[s.quad];
    const has = added(s.id);
    return `<div class="habit-row" style="cursor:default${q ? ';--qc:' + q.color : ''}">
<span class="habit-text">${escapeHtml(s.text)}</span>
${q ? `<span class="habit-quad" style="color:var(--qc)">${quadIcon(q, 12)} ${q.short}</span>` : `<span class="habit-quad" style="color:#94a3b8">${t('habit.uncatShort')}</span>`}
<span class="verdict-btn" style="${has ? 'color:#94a3b8;cursor:default' : 'color:#0f766e;cursor:pointer'}"
        ${has ? '' : `onclick="addStrategy('${s.id}')"`}>${has ? t('strategy.added') : t('strategy.addBtn')}</span>
<span class="issue-del" title="${t('issue.delete')}" onclick="deleteCustomStrategy('${s.id}')">✕</span>
    </div>`;
  }).join('');
  const libraryHtml = STRATEGY_LIBRARY.map(s => {
    const q = QUAD_INDEX[s.quad];
    const has = added(s.id);
    return `<div class="habit-row" style="cursor:default;--qc:${q.color}">
<span class="habit-text">${escapeHtml(s.name)}</span>
<span class="habit-quad" style="color:var(--qc)">${quadIcon(q, 12)} ${q.short}</span>
<span class="verdict-btn" style="${has ? 'color:#94a3b8;cursor:default' : 'color:#0f766e;cursor:pointer'}"
        ${has ? '' : `onclick="addStrategy('${s.id}')"`}>${has ? t('strategy.added') : t('strategy.addBtn')}</span>
    </div>`;
  }).join('');
  el.innerHTML = customHtml + libraryHtml;
}
function addStrategy(id){
  const s = STRATEGY_LIBRARY.find(x => x.id === id) || db.getCustomStrategies().find(x => x.id === id);
  if(!s) return;
  if(db.getHabits().some(h => h.fromStrategy === id)) return;
  const text = s.name || s.text;
  db.addHabit({ text, quad: s.quad, sub: s.sub, fromStrategy: id });
  renderHabitList(); renderHabits(); renderStrategyList();
  log(t('log.strategyAdded', { name: text }));
  checkAndUnlockBadges();
}
// 新增自訂策略：名稱必填，象限可選；空名稱不新增
function addCustomStrategy(){
  const nameEl = document.getElementById('customStrategyName');
  const text = (nameEl && nameEl.value || '').trim();
  if(!text){ log(t('log.strategyEmpty')); return; }
  const quadEl = document.getElementById('customStrategyQuad');
  const quad = (quadEl && quadEl.value) || null;
  db.addCustomStrategy(text, quad);
  if(nameEl) nameEl.value = '';
  renderStrategyList();
  log(t('log.strategyCustomAdded', { name: text }));
}
function deleteCustomStrategy(id){
  db.removeCustomStrategy(id);
  renderStrategyList();
  log(t('log.strategyCustomDeleted'));
}
function toggleHabitActive(id){
  const h = db.getHabits().find(x => x.id === id);
  db.updateHabit(id, { active: !h.active });
  renderHabitList(); renderHabits();
}
function deleteHabit(id){
  db.removeHabit(id);
  checkedHabits.delete(id);
  renderHabitList(); renderHabits(); renderTimeline();
  try { renderStrategyList(); } catch(e){ console.error('[render:strategyList]', e); }
  log(t('log.habitDeleted'));
}
function toggleHabit(id){
  if(checkedHabits.has(id)) checkedHabits.delete(id); else checkedHabits.add(id);
  renderHabits();
}
// 一鍵：全部勾選 / 只勾昨日沒勾 / 清除勾選
function checkAllHabits(){
  db.getHabits().filter(h => h.active).forEach(h => checkedHabits.add(h.id));
  renderHabits();
}
function checkYesterdayMissed(){
  const yDate = sinceDate(1);
  const prev = db.getCheckins().find(c => c.date === yDate);
  const doneYesterday = new Set((prev && prev.habits) || []);
  db.getHabits().filter(h => h.active).forEach(h => {
    if(doneYesterday.has(h.id)) checkedHabits.delete(h.id);
    else checkedHabits.add(h.id);
  });
  renderHabits();
}
function clearHabitChecks(){
  checkedHabits.clear();
  renderHabits();
}
function pickMood(m){
  selectedMood = (selectedMood === m) ? 0 : m; // 再點一次取消
  document.querySelectorAll('.mood').forEach(el=>{
    const on = parseInt(el.dataset.mood)===selectedMood;
    el.classList.toggle('selected', on);
    if(el.hasAttribute('aria-pressed')) el.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
function toggleSubTag(el){
  const t = el.dataset.sub;
  if(selectedSubTags.has(t)){ selectedSubTags.delete(t); el.classList.remove('selected'); }
  else { selectedSubTags.add(t); el.classList.add('selected'); }
  if(el.hasAttribute('aria-pressed')) el.setAttribute('aria-pressed', el.classList.contains('selected') ? 'true' : 'false');
  renderSynergyPreview();
}
// 今日打卡想修改時：把當天記錄回填到表單（Wal 同 input 重複點選也能）
let editingCheckin = false;
function loadCheckinToForm(c){
  if(!c) return;
  editingCheckin = true;
  selectedMood = c.mood || 0;
  selectedSubTags = new Set(c.subs || []);
  checkedHabits = new Set(c.habits || []);
  document.getElementById('diaryText').value = c.entry || '';
  document.querySelectorAll('.mood').forEach(el=>el.classList.toggle('selected', parseInt(el.dataset.mood)===selectedMood));
  document.querySelectorAll('.tag.sub-tag').forEach(el=>el.classList.toggle('selected', selectedSubTags.has(el.dataset.sub)));
  renderHabits();
  renderSynergyPreview();
  renderCheckinEditState();
}
function renderCheckinEditState(){
  const hint = document.getElementById('checkinEditHint');
  const cancel = document.getElementById('checkinCancelEdit');
  if(hint) hint.textContent = editingCheckin ? t('checkin.editing') : '';
  if(cancel) cancel.classList.toggle('hide', !editingCheckin);
}
function resetCheckinForm(){
  editingCheckin = false;
  selectedMood = 0; selectedSubTags = new Set(); checkedHabits = new Set();
  document.getElementById('diaryText').value = '';
  document.querySelectorAll('.mood').forEach(el=>el.classList.remove('selected'));
  document.querySelectorAll('.tag.sub-tag').forEach(el=>el.classList.remove('selected'));
  renderHabits();
  renderSynergyPreview();
  renderCheckinEditState();
}
function cancelEditCheckin(){
  resetCheckinForm();
  log(t('log.editCanceled'));
}
function prefillTodayCheckin(){
  if(editingCheckin) return; // 已有未保存的編輯
  const todayCk = db.getCheckins().find(c => c.date === today() && isMeaningfulCheckin(c));
  if(todayCk) loadCheckinToForm(todayCk);
}
// 快速打卡：延用昨天的「心情 + 行動標籤 + 習慣」，清空日記讓使用者補一句。
function continueYesterday(){
  const yDate = sinceDate(1);
  const prev = db.getCheckins().find(c => c.date === yDate && isMeaningfulCheckin(c));
  if(!prev){ log(t('quick.noYesterday')); return; }
  editingCheckin = false;
  selectedMood = prev.mood || 0;
  selectedSubTags = new Set(prev.subs || []);
  checkedHabits = new Set((prev.habits || []).filter(id => db.getHabits().some(h => h.id === id && h.active)));
  document.getElementById('diaryText').value = '';
  document.querySelectorAll('.mood').forEach(el => el.classList.toggle('selected', parseInt(el.dataset.mood) === selectedMood));
  document.querySelectorAll('.tag.sub-tag').forEach(el => el.classList.toggle('selected', selectedSubTags.has(el.dataset.sub)));
  renderHabits();
  renderSynergyPreview();
  renderCheckinEditState();
  log(t('quick.done'));
}
function saveCheckin(){
  const entry = document.getElementById('diaryText').value;
  // 打了勾的習慣 → 自動加入對應子維度標籤
  // 優先使用習慣自身的 sub；若未指定但有象限，用該象限的第一個子維度兜底
  const habitSubs = db.getHabits().filter(h => checkedHabits.has(h.id)).map(h => {
    if(h.sub) return h.sub;
    const q = QUAD_INDEX[h.quad];
    return q && q.subs.length ? q.subs[0].key : null;
  }).filter(Boolean);
  const subs = new Set([...selectedSubTags, ...habitSubs]);
  // 空打卡校驗：不寫入空紀錄，避免污染連續天數、趨勢與引導進度
  if(!isMeaningfulCheckin({ mood: selectedMood, subs: [...subs], habits: [...checkedHabits], entry })){
    log(t('log.checkinEmpty'));
    return;
  }
  db.saveCheckin({
    date: today(), mood: selectedMood, subs: [...subs], habits: [...checkedHabits], entry,
    ts: Date.now(),
  });
  log(editingCheckin ? t('log.checkinUpdated') : t('log.checkinSaved'));
  resetCheckinForm();
  // streak / diary / trend / review / pillarGoals 由 db.on('checkins') 訂閱重繪
  renderGuide();
  checkAndUnlockBadges();
}

// Streak：今天未打卡時從昨天往前算，保留歷史連續性
// 回傳 { streak, checkedToday }
function streakInfo(){
  const dates = validCheckinDates();
  const d = new Date();
  const checkedToday = dates.has(dateStr(d));
  if(!checkedToday) d.setDate(d.getDate() - 1); // 今天還沒打卡 → 從昨天回溯
  let streak = 0;
  for(let i = 0; i < 3650; i++){
    if(dates.has(dateStr(d))) streak++;
    else break;
    d.setDate(d.getDate() - 1);
  }
  return { streak, checkedToday };
}
function updateStreak(){
  const { streak, checkedToday } = streakInfo();
  const el = document.getElementById('streak');
  if(!streak) { el.textContent = t('streak.none'); return; }
  el.textContent = checkedToday
    ? t('streak.active', { n: streak })
    : t('streak.pending', { n: streak });
}

// 今日已打卡的視覺提示：標題旁的徽章 + 展開區的橫幅 + 按鈕改文字
// 靈感：打卡完後看到「✅ 今日已打卡」才有回饋感，也提示可以修改而非重複打
function renderCheckinDoneState(){
  const done = streakInfo().checkedToday;
  const badge = document.getElementById('checkinDoneBadge');
  if(badge){
    badge.textContent = t('checkin.doneBadge');
    badge.classList.toggle('hide', !done);
  }
  const banner = document.getElementById('checkinDoneBanner');
  if(banner){
    banner.textContent = t('checkin.doneBanner');
    banner.classList.toggle('hide', !done);
  }
  const btn = document.getElementById('checkinSaveBtn');
  if(btn){
    // 已打卡時按鈕改為「更新今日打卡」；移除 data-i18n 以免 applyI18n 蓋回原文字
    if(done){ btn.removeAttribute('data-i18n'); btn.textContent = t('btn.updateCheckin'); }
    else { btn.setAttribute('data-i18n', 'btn.saveCheckin'); btn.textContent = t('btn.saveCheckin'); }
  }
}
