/* 06-today — 象限失衡提示、熱力圖、子維度評分、存檔
 * 由 life-game.html 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。
 * 拆分前位置：life-game.html 第 2831-3086 行。 */
// ============ 象限失衡提示 ============
function renderInsight(){
  const el = document.getElementById('insight');
  const vals = { mind: currentScores.mind, body: currentScores.body, spirit: currentScores.spirit, voc: currentScores.voc };
  const avg = DIM_ORDER.reduce((a,d)=>a+vals[d],0) / 4;
  // 找最低象限
  let lowKey = DIM_ORDER[0], highKey = DIM_ORDER[0];
  DIM_ORDER.forEach(d => { if (vals[d] < vals[lowKey]) lowKey = d; if (vals[d] > vals[highKey]) highKey = d; });
  const lowQ = QUAD_INDEX[lowKey];
  const highQ = QUAD_INDEX[highKey];
  const gap = vals[highKey] - vals[lowKey];
  // 找最低子維度
  let lowSub = null;
  QUADRANTS.forEach(q => q.subs.forEach(sub => {
    const v = currentSubs[sub.key];
    if (!lowSub || v < lowSub.v) lowSub = { q, sub, v };
  }));

  // 人生平衡指數：四象限標準差越小越均衡（0 最失衡、100 最均衡）
  const bi = balanceIndex(vals);
  const biColor = bi >= 75 ? '#047857' : bi >= 50 ? '#b45309' : '#b91c1c';
  const biLine = `<div style="margin-top:8px;display:flex;align-items:center;gap:8px">
<span style="font-size:12px;color:#6b7280">${escapeHtml(t('balance.label'))}</span>
<span class="balance-bar" style="flex:1;height:8px;border-radius:4px;background:#e5e7eb;overflow:hidden">
        <span style="display:block;height:100%;width:${bi}%;background:${biColor}"></span>
</span>
<span style="font-weight:800;color:${biColor};font-size:13px">${t('balance.v', { v: bi })}</span>
    </div>
    <div style="font-size:11px;color:#9ca3af;margin-top:2px">${escapeHtml(t('balance.sub'))}</div>`;

  if (gap <= 1) {
    el.className = 'insight none';
    el.innerHTML = t('insight.balanced', { avg: avg.toFixed(1) }) + biLine;
    return;
  }
  el.className = 'insight';
  el.innerHTML = t('insight.bottleneck', { icon: lowQ.icon, low: lowQ.name, v: vals[lowKey], high: highQ.name, gap })
    + '<br>' + t('insight.focus', { sub: lowSub.sub.name, v: lowSub.v }) + biLine;
}

// 人生平衡指數（0–100）：以四象限標準差映射，sd=0 → 100，sd≥3 → 0
function balanceIndex(vals){
  const arr = DIM_ORDER.map(k => Number(vals[k]) || 0);
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const variance = arr.reduce((a, b) => a + (b - mean) * (b - mean), 0) / arr.length;
  const sd = Math.sqrt(variance);
  return Math.max(0, Math.min(100, Math.round(100 - sd / 3 * 100)));
}

// ============ 子維度熱力圖 ============
// 分數 → 顏色：低分紅、中分黃、高分綠
function heatColor(v){
  if (v <= 3) return '#ef4444';
  if (v <= 5) return '#f59e0b';
  if (v <= 7) return '#84cc16';
  return '#16a34a';
}
function renderHeatmap(){
  const grid = document.getElementById('heatGrid');
  grid.innerHTML = QUADRANTS.map(q => `
    <div class="heat-row" style="--qc:${q.color}">
<span class="heat-label" style="color:var(--qc)">${quadIcon(q, 14)} ${q.short}</span>
${q.subs.map(sub => {
        const v = currentSubs[sub.key];
        return `<div class="heat-cell" data-quad="${q.key}" data-sub="${sub.key}" style="background:${heatColor(v)}" title="${t('heat.cellTitle', { name: sub.name })}"
          onclick="onHeatClick(this)" oncontextmenu="event.preventDefault();openSubDetail(this.dataset.quad,this.dataset.sub)">${sub.short}<br>${v}</div>`;
}).join('')}
    </div>`).join('');
  bindLongPress(grid);
}

// 長按熱力圖格子 → 開子維度詳情；短按 → 跳到滑桿
let heatLongPressed = false;
function onHeatClick(el){
  if (heatLongPressed) { heatLongPressed = false; return; }
  jumpToSub(el.dataset.quad, el.dataset.sub);
}
function bindLongPress(root){
  root.querySelectorAll('.heat-cell').forEach(el => {
    let t = null;
    let sx = 0, sy = 0;
    const start = (e) => {
      heatLongPressed = false;
      sx = e.clientX; sy = e.clientY;
      t = setTimeout(() => { heatLongPressed = true; openSubDetail(el.dataset.quad, el.dataset.sub); }, 700);
    };
    // 手指微移（>10px）→ 視為滾動而非長按，避免「點一下」被誤判成長按而吃掉 jumpToSub
    const move = (e) => {
      if (!t) return;
      if (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10) cancel();
    };
    const cancel = () => { clearTimeout(t); t = null; };
    el.addEventListener('pointerdown', start);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', cancel);
    el.addEventListener('pointerleave', cancel);
    el.addEventListener('pointercancel', cancel);
  });
}

// 點熱力圖格子：展開對應象限並滾動定位
// 注意：toggleSec 會切到 review 分頁，切換後版面還要重排（且 switchTab 30ms 後會重繪圖表），
// 同步 scrollIntoView 容易落在舊位置；改成等兩幀重排完後再滾。
function jumpToSub(quadKey, subKey){
  const sec = document.getElementById('rate');
  // 第一次點時 rate 未展開，toggleSec 會順便切到 review 分頁；
  // 但第二次點時 rate 已展開，toggleSec 不會再跑 → 分頁仍留在 today，
  // scrollIntoView 只會把頁面滾到隱藏的 review 卡片座標（看似沒反應）。
  // 所以分頁切換要自己明確做。
  if (!sec.classList.contains('open')) toggleSec('rate');
  activateCardTab(sec.closest('.card'));
  const quad = document.getElementById('quad-' + quadKey);
  if (quad && !quad.classList.contains('open')) quad.classList.add('open');
  const row = document.getElementById('sub-' + quadKey + '-' + subKey + '-val');
  if (!row) return;
  const target = row.closest('.sub-row') || row;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    target.scrollIntoView({ behavior:'smooth', block:'center' });
  }));
}

// ============ 子維度評分 ============
// 動態生成 4 象限 × 3 子維度的可展開滑桿
function renderQuadrants(){
  const wrap = document.getElementById('quadrantList');
  wrap.innerHTML = QUADRANTS.map(q => {
    const rows = q.subs.map(sub => `
<div class="sub-row" id="subrow-${q.key}-${sub.key}" style="--qc:${q.color}">
        <div class="row-head" onclick="openSubDetail('${q.key}','${sub.key}')">
          <span class="sub-name">${sub.name}</span>
          <span class="score" id="sub-${q.key}-${sub.key}-val" style="color:var(--qc)">${currentSubs[sub.key]}</span>
        </div>
        <input type="range" min="1" max="10" value="${currentSubs[sub.key]}"
          style="accent-color:var(--qc)"
          oninput="setSub('${q.key}','${sub.key}',this.value)">
        <div class="pillar-goal" data-goal="${sub.key}"></div>
</div>`).join('');
    const goal = db.getGoals()[q.key];
    const goalRow = `
<div class="sub-row goal-set">
        <div class="row-head">
          <span class="sub-name">${t('rate.goalRow')}</span>
          <span class="score" id="goal-${q.key}-val" style="color:#94a3b8">${goal != null ? goal : '—'}</span>
        </div>
        <input class="goal-range" type="range" min="1" max="10" value="${goal != null ? goal : 5}"
          oninput="setGoal('${q.key}',this.value)">
</div>`;
    return `
<div class="quad" id="quad-${q.key}">
        <div class="quad-head" onclick="toggleQuad('${q.key}')" style="--qc:${q.color}">
          <span class="name" style="color:var(--qc)">${quadIcon(q, 16)} ${q.name}</span>
          <span class="right">
            <span class="quad-score" id="quad-${q.key}-score" style="color:var(--qc)">${currentScores[q.key]}</span>
            <span class="chev">▶</span>
          </span>
        </div>
        <div class="quad-body">${rows}${goalRow}</div>
</div>`;
  }).join('');
  renderPillarGoals();
  safeRender('autoScore', renderAutoScoreNote);
}

// ============ 子維度目標（以行動次數計算，雷達圖下方結論）============
// 目標：在近 30 天內為該子維度累計 N 次行動（打卡或習慣）
const PILLAR_GOAL_PRESETS = [3, 5, 10, 15];
function subActionDates(subKey){
  const out = new Set();
  db.getCheckins().forEach(c => { if ((c.subs||[]).includes(subKey)) out.add(c.date); });
  return out;
}
// 近 N 天內有行動的「天數」
function recentActionCount(subKey, days = 30){
  const since = sinceDate(days - 1);
  return [...subActionDates(subKey)].filter(x => x >= since).length;
}
function setPillarGoal(subKey, v){
  const g = db.get('subGoals', {});
  if (v == null) delete g[subKey]; else g[subKey] = Number(v);
  db.set('subGoals', g);
  renderPillarGoals();
}
function renderPillarGoals(){
  const g = db.get('subGoals', {});
  document.querySelectorAll('.pillar-goal').forEach(el => {
    const subKey = el.dataset.goal;
    const q = SUB_INDEX[subKey] ? SUB_INDEX[subKey].quad : null;
    const goal = g[subKey] || 0;
    const cnt = recentActionCount(subKey);
    const pct = goal > 0 ? Math.min(100, Math.round(cnt / goal * 100)) : 0;
    let txt, cls;
    if (!goal) { txt = t('goal.none', { n: cnt }); cls = ''; }
    else if (cnt >= goal) { txt = t('goal.reached', { n: cnt, goal }); cls = 'ok'; }
    else { txt = t('goal.remain', { goal, d: goal - cnt, n: cnt }); cls = 'todo'; }
    el.innerHTML = `
<div class="pillar-goal-bar"><i style="width:${pct}%;background:${q.color}"></i></div>
<div class="pillar-goal-row">
        ${PILLAR_GOAL_PRESETS.map(n => `<span class="chip ${goal===n?'active':''}" onclick="setPillarGoal('${subKey}',${n})">${t('goal.times', { n })}</span>`).join('')}
        ${goal ? `<span class="chip" style="color:#9ca3af" onclick="setPillarGoal('${subKey}',null)">${t('goal.clear')}</span>` : ''}
</div>
<div class="pillar-goal-txt ${cls}">${txt}</div>`;
  });
  renderGoalSummary();
}
function renderGoalSummary(){
  const el = document.getElementById('goalSummary');
  if(!el) return;
  const g = db.get('subGoals', {});
  const items = Object.keys(g).filter(k => g[k] > 0).map(k => {
    const idx = SUB_INDEX[k];
    const q = idx ? idx.quad : null, sub = idx ? idx.sub : null;
    return { q, sub, goal: g[k], cnt: recentActionCount(k) };
  });
  if (!items.length) { el.replaceChildren(); return; }
  const done = items.filter(i => i.cnt >= i.goal).length;
  el.innerHTML = items.map(i => {
    const val = currentSubs[i.sub.key];
    const ok = i.cnt >= i.goal;
    return `<div class="insight-row" style="cursor:pointer;--qc:${i.q.color}" onclick="openSubDetail('${i.q.key}','${i.sub.key}')">
<span class="k" style="color:var(--qc);width:96px">${i.sub.short}</span>
<span class="bar-wrap"><span class="bar" style="width:${Math.min(100,i.cnt/i.goal*100)}%;background:${ok?'#16a34a':i.q.color}"></span></span>
<span style="width:70px;text-align:right;font-size:12px;color:#6b7280">${i.cnt}/${i.goal}${ok?' '+uiIcon('status-done', 12, '#16a34a'):''}</span>
    </div>`;
  }).join('') + `<div style="font-size:12px;color:#9ca3af;margin-top:6px">${t('goal.summary', { done, total: items.length })}</div>`;
}

function toggleQuad(key){
  document.getElementById('quad-'+key).classList.toggle('open');
}

// 拖動某個子項滑桿：更新子項 → 重算象限分 → 即時更新雷達圖/卡片/象限分數字
function setSub(quadKey, subKey, val){
  currentSubs[subKey] = parseInt(val);
  document.getElementById('sub-'+quadKey+'-'+subKey+'-val').textContent = val;
  currentScores = quadrantScores(currentSubs);
  document.getElementById('quad-'+quadKey+'-score').textContent = currentScores[quadKey];
  markStale();
  updateRadarData();
}

// 設定某象限的目標分（畫在雷達圖上的虛線圈）
function setGoal(quadKey, val){
  db.setGoal(quadKey, parseInt(val));
  document.getElementById('goal-'+quadKey+'-val').textContent = val;
  updateRadarData();
}

// 子項變動 ≠ 已保存：提示用戶記得按「保存評分」
let dirty = false;
function markStale(){
  dirty = true;
  const tip = document.getElementById('staleTip');
  if (tip) tip.textContent = t('rate.unsaved');
}
function clearStale(){
  dirty = false;
  const tip = document.getElementById('staleTip');
  if (tip) tip.textContent = '';
}
// 有未保存的評分時，關頁／刷新先攔一下
window.addEventListener('beforeunload', (e) => {
  if(!dirty) return;
  e.preventDefault();
  e.returnValue = t('rate.leave');
  return e.returnValue;
});

function saveScores(){
  db.saveAssessment(quadrantScores(currentSubs), { ...currentSubs });
  clearStale();
  // trend / review / snapshots / pillarGoals 由 db.on('assessments') 訂閱重繪
  log(t('log.scoresSaved'));
  renderGuide();
  checkAndUnlockBadges();
}

