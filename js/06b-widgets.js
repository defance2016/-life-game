/* 06b-widgets — 今日頁小工具（V3.1）：
 *   1. 打卡年曆（Heatmap 月曆）
 *   2. 生命平衡環（四象限圓環 + 平衡指數）
 *   3. 快速一鍵打卡
 *   4. 專注計時器
 * 全部重用既有資料（checkins / assessments / currentScores），不新增 Schema。 */

// ============ 1. 打卡年曆（Heatmap 年曆）============
// 顯示一整年（1~12 月），每格一天，預設當前年份，可切換年份。
// 沒有星期標題；月份標示對齊在該月第一欄上方（GitHub 風格）。
// 點格子 → 顯示該日摘要（心情 / 子維度 / 日記）。
let calYear = new Date().getFullYear();

// 取得某年的一整年週陣列：每週 7 天（週一~週日），首尾不完整週用 null 補齊
function calendarWeeks(year){
  const y = year || calYear;
  const firstDow = (new Date(y, 0, 1).getDay() + 6) % 7; // 週一=0，前面的空格數
  const start = new Date(y, 0, 1 - firstDow);
  const endDate = new Date(y, 11, 31);
  const weeks = [];
  const cur = new Date(start);
  const todayStr = dateStr(new Date());
  while(cur <= endDate){
    const days = [];
    for(let d = 0; d < 7; d++){
      if(cur.getFullYear() !== y) days.push(null);
      else {
        const ds = dateStr(cur);
        days.push({ date: ds, future: ds > todayStr });
      }
      cur.setDate(cur.getDate() + 1);
    }
    weeks.push(days);
  }
  return weeks;
}

// 當天打卡「內容豐富度」→ 年曆深淺用
// 心情 1 分、日記 1 分、子維度每項 1 分、習慣每項 1 分，同一天多筆取最豐富的那筆
function checkinRichnessByDate(){
  const out = {};
  db.getCheckins().forEach(c => {
    if(!isMeaningfulCheckin(c)) return;
    const score = (c.mood ? 1 : 0) + (String(c.entry || '').trim() ? 1 : 0)
      + (c.subs || []).length + (c.habits || []).length;
    out[c.date] = Math.max(out[c.date] || 0, score);
  });
  return out;
}

function renderCalendar(){
  const el = document.getElementById('calBox');
  if(!el) return;
  const weeks = calendarWeeks(calYear);
  const richness = checkinRichnessByDate();
  // 方格顏色：無打卡 → 淡灰；有打卡 → 依當天內容豐富度分 3 級
  // （只寫日記/只點心情=淺；心情+子維度或習慣=中；4 項以上=深）
  const cellStyle = (date, future) => {
    if(future) return 'background:transparent;border:1px dashed #e5e7eb';
    const sc = richness[date] || 0;
    if(!sc) return 'background:#f1f5f9';
    const lv = sc >= 4 ? 3 : sc >= 2 ? 2 : 1;
    return `background:${lv === 3 ? '#0f766e' : lv === 2 ? '#2dd4bf' : '#99f6e4'}`;
  };
  const todayStr = today();
  // 每欄一週：同一欄是「週一~週日」固定 7 格
  const cols = weeks.map(wk => `<div class="cal-col">${wk.map(d => {
    if(!d) return `<span class="cal-cell cal-empty"></span>`;
    const isToday = d.date === todayStr;
    const cls = `cal-cell${isToday ? ' today' : ''}${d.future ? ' future' : ''}`;
    return `<span class="${cls}" data-date="${d.date}" style="${cellStyle(d.date, d.future)}" title="${d.date}" onclick="showDaySummary('${d.date}')"></span>`;
  }).join('')}</div>`).join('');
  // 月份標示：該欄第一天所在的月份與上一欄不同時，放大月標（對齊該欄上方）
  let lastM = -1;
  const monthLabels = weeks.map(wk => {
    const first = wk.find(d => d);
    const m = first ? Number(first.date.slice(5, 7)) : -1;
    if(m > 0 && m !== lastM){ lastM = m; return `<span class="cal-month">${m}月</span>`; }
    if(m > 0) lastM = m;
    return '<span class="cal-month"></span>';
  }).join('');
  const curY = new Date().getFullYear();
  el.innerHTML = `<div class="cal-wrap">
    <div class="cal-head">
      <button class="cal-nav" onclick="calYearPrev()" aria-label="prev year">‹</button>
      <span class="cal-year">${calYear}</span>
      <button class="cal-nav" onclick="calYearNext()" aria-label="next year">›</button>
    </div>
    <div class="cal-scroll">
      <div class="cal-months">${monthLabels}</div>
      <div class="cal-grid">${cols}</div>
    </div>
    <div class="cal-legend"><span>少</span><i style="background:#f1f5f9"></i><i style="background:#99f6e4"></i><i style="background:#2dd4bf"></i><i style="background:#0f766e"></i><span>多</span></div>
  </div>`;

  // 年份切換：只重畫年曆，不動其他區塊
}

function calYearPrev(){ calYear--; renderCalendar(); }
function calYearNext(){ calYear++; renderCalendar(); }

// 點擊年曆格子 → 顯示當日摘要（用一個簡單提示區塊，不開新彈層）
function showDaySummary(date){
  const el = document.getElementById('calNote');
  if(!el) return;
  const ck = db.getCheckins().find(c => c.date === date && isMeaningfulCheckin(c));
  if(!ck){ el.textContent = t('cal.empty', { date }); return; }
  const mood = ['','😢','😔','😐','🙂','😄'][ck.mood] || '';
  const subs = (ck.subs || []).map(k => SUB_INDEX[k] ? SUB_INDEX[k].sub.short : k).join('、');
  const parts = [mood, subs, ck.entry ? `「${ck.entry}」` : ''].filter(Boolean).join(' · ');
  el.textContent = `${date}：${parts || t('cal.noDetail')}`;
}

// ============ 2. 生命平衡環（四象限圓環 + 平衡指數）============
// 用 SVG 畫四個圓環（每個象限一個），旁邊顯示平衡指數。
function renderBalanceRings(){
  const el = document.getElementById('ringsBox');
  if(!el) return;
  const scores = currentScores;
  const bi = balanceIndex(scores);
  const R = 30, C = 2 * Math.PI * R;
  const ring = (key) => {
    const q = QUAD_INDEX[key];
    const v = Math.max(0, Math.min(10, scores[key] || 0));
    const off = C * (1 - v / 10);
    return `<div class="ring-item" style="--qc:${q.color}">
      <svg viewBox="0 0 80 80" class="ring-svg">
        <circle cx="40" cy="40" r="${R}" class="ring-bg"/>
        <circle cx="40" cy="40" r="${R}" class="ring-fg" stroke="${q.color}"
          stroke-dasharray="${C}" stroke-dashoffset="${off}" transform="rotate(-90 40 40)"/>
      </svg>
      <div class="ring-val" style="color:${q.color}">${v}</div>
      <div class="ring-lbl">${q.short}</div>
    </div>`;
  };
  const biColor = bi >= 75 ? '#047857' : bi >= 50 ? '#b45309' : '#b91c1c';
  el.innerHTML = `<div class="rings-wrap">
    <div class="rings-grid">${DIM_ORDER.map(ring).join('')}</div>
    <div class="rings-bi"><span class="bi-num" style="color:${biColor}">${bi}</span><span class="bi-lbl">${t('balance.label')}</span></div>
  </div>`;
}

// ============ 3. 快速一鍵打卡 ============
// 把昨天的打卡（心情 / 子維度 / 習慣）直接當今天打卡保存；沒有昨天就沿用上週同一天。
function quickSaveCheckin(){
  const yesterday = sinceDate(1);
  let src = db.getCheckins().find(c => c.date === yesterday && isMeaningfulCheckin(c));
  if(!src){
    // 找不到昨天 → 找最近一筆（最多過去 7 天）
    const cks = db.getCheckins().filter(c => isMeaningfulCheckin(c) && c.date < today()).sort((a,b) => a.date < b.date ? 1 : -1);
    src = cks[0] || null;
  }
  if(!src){
    log(t('quick.noYesterday'));
    return;
  }
  const validHabits = (src.habits || []).filter(id => db.getHabits().some(h => h.id === id && h.active));
  db.saveCheckin({
    date: today(),
    mood: src.mood || 0,
    subs: (src.subs || []).slice(),
    habits: validHabits,
    entry: '',
    ts: Date.now(),
  });
  log(t('quick.saved', { date: src.date }));
  // 重繪由 db.on('checkins') 訂閱處理
}

// ============ 4. 專注計時器（番茄鐘）============
// 25 分鐘專注；開始前先選一個子維度，時間到自動把該子維度加入打卡（未保存狀態）。
// 用時間戳計算剩餘時間（背景分頁會節流 setInterval，不能只靠計數）。
let focusTimer = null; // { endAt, subKey, paused, remainMs }
let timerTid = null;
const FOCUS_MINUTES = 25;

// 只更新數字，不重建 DOM：按鈕是穩定元素，點擊當下不會被 innerHTML 換掉導致回饋消失
function updateTimerDisplay(){
  const el = document.getElementById('timerBox');
  if(!el) return;
  const disp = el.querySelector('.timer-display');
  if(!disp) return;
  const st = focusTimer;
  const remainMs = st ? Math.max(0, (st.paused ? st.remainMs : st.endAt - Date.now())) : FOCUS_MINUTES * 60000;
  const mm = String(Math.floor(remainMs / 60000)).padStart(2, '0');
  const ss = String(Math.floor((remainMs % 60000) / 1000)).padStart(2, '0');
  const running = !!(st && !st.paused);
  disp.className = `timer-display${running ? ' running' : ''}`;
  disp.textContent = `${running ? '⏱' : '⏰'} ${mm}:${ss}`;
}

function renderFocusTimer(){
  const el = document.getElementById('timerBox');
  if(!el) return;
  const st = focusTimer;
  const subKey = st && st.subKey;
  const sub = subKey && SUB_INDEX[subKey] ? SUB_INDEX[subKey].sub : null;
  el.innerHTML = `<div class="timer-wrap">
    <div class="timer-display"></div>
    ${sub ? `<div class="timer-sub" style="color:${SUB_INDEX[subKey].quad.color}">${sub.short}</div>` : `<div class="timer-sub">${t('timer.pickSub')}</div>`}
    <div class="timer-actions">
      <button class="btn btn-primary" id="timerMainBtn" onclick="startTimer()"></button>
      <button class="btn btn-secondary${st ? '' : ' hide'}" id="timerResetBtn" onclick="resetTimer()">${t('timer.reset')}</button>
    </div>
  </div>`;
  syncTimerButtons();
  updateTimerDisplay();
}

// 按主按鈕在「開始/繼續/暫停」間切換，只改文字與事件，不重建按鈕
function syncTimerButtons(){
  const el = document.getElementById('timerBox');
  if(!el) return;
  const main = el.querySelector('#timerMainBtn');
  const reset = el.querySelector('#timerResetBtn');
  const st = focusTimer;
  if(main){
    if(st && !st.paused){
      main.textContent = t('timer.pause');
      main.setAttribute('onclick', 'pauseTimer()');
    } else {
      main.textContent = st ? t('timer.resume') : t('timer.start');
      main.setAttribute('onclick', 'startTimer()');
    }
  }
  if(reset) reset.classList.toggle('hide', !st);
}

// 開始 / 繼續計時；若尚未選子維度，用目前最弱的子維度當預設
function startTimer(){
  if(!focusTimer){
    // 選最弱的子維度當預設（找不到就選第一個）
    let weakKey = null, weakV = Infinity;
    Object.keys(SUB_INDEX).forEach(k => {
      const v = Number(currentSubs[k]) || 0;
      if(v < weakV){ weakV = v; weakKey = k; }
    });
    focusTimer = { endAt: Date.now() + FOCUS_MINUTES * 60000, subKey: weakKey, paused: false, remainMs: FOCUS_MINUTES * 60000 };
  } else if(focusTimer.paused){
    focusTimer.endAt = Date.now() + focusTimer.remainMs;
    focusTimer.paused = false;
  }
  syncTimerButtons();
  updateTimerDisplay();
  tickTimer();
}

function pauseTimer(){
  if(!focusTimer || focusTimer.paused) return;
  focusTimer.remainMs = Math.max(0, focusTimer.endAt - Date.now());
  focusTimer.paused = true;
  syncTimerButtons();
  updateTimerDisplay();
  tickTimer();
}

function resetTimer(){
  focusTimer = null;
  renderFocusTimer();
  clearTimeout(timerTid);
  timerTid = null;
}

// 每秒更新顯示；計時到 0 → 完成
function tickTimer(){
  updateTimerDisplay();
  if(focusTimer && !focusTimer.paused && focusTimer.endAt <= Date.now()){
    finishTimer();
    return;
  }
  clearTimeout(timerTid);
  timerTid = null;
  if(focusTimer && !focusTimer.paused){
    timerTid = setTimeout(tickTimer, 250);
  }
}

function finishTimer(){
  const subKey = focusTimer && focusTimer.subKey;
  focusTimer = null;
  renderFocusTimer();
  if(subKey && SUB_INDEX[subKey]){
    // 時間到 → 把子維度加入打卡表單（未保存，由使用者決定要不要存）
    if(!selectedSubTags.has(subKey)) selectedSubTags.add(subKey);
    renderTagGroups();
    log(t('timer.done', { sub: SUB_INDEX[subKey].sub.short }));
  } else {
    log(t('timer.doneNoSub'));
  }
  checkAndUnlockBadges();
}

function pickTimerSub(quadKey, subKey){
  if(!focusTimer) focusTimer = { endAt: Date.now() + FOCUS_MINUTES * 60000, subKey, paused: false, remainMs: FOCUS_MINUTES * 60000 };
  else focusTimer.subKey = subKey;
  renderFocusTimer();
}
