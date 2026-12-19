/* 08a-trends — 趨勢圖、每週複盤、最佳行動建議、心情相關性、跨象限聯動
 * 由 08-stats.js 拆出；trendView 與 SYNERGIES / quadsOfCheckin / synergiesOf / synergyStats 為本檔頂層宣告。
 * 注意：08b-monthly.js 會用到這些函式（函式提升，跨檔可調用）。 */

// ============ 趨勢圖 ============
let trendView = 'quad';
function setTrendView(v){
  trendView = v;
  document.querySelectorAll('#trendTabs .tab').forEach(t => t.classList.toggle('active', t.dataset.view === v));
  renderTrend();
}
function renderTrend(){
  const ctx = document.getElementById('line');
  if(lineChart){ lineChart.destroy(); lineChart = null; }
  if(!ctx || !chartReady()){ showChartUnavailable(); return; }

  // 無資料時給空狀態提示（否則卡片只剩一片空白，看起來像壞了）
  const trendEmpty = () => {
    const box = ctx.parentElement;
    if(ctx) ctx.style.display = 'none';
    let hint = box.querySelector('.chart-empty');
    if(!hint){ hint = document.createElement('div'); hint.className = 'chart-empty'; box.appendChild(hint); }
    hint.textContent = t('trend.empty');
  };
  const clearEmpty = () => {
    ctx.style.display = '';
    const hint = ctx.parentElement.querySelector('.chart-empty');
    if(hint) hint.remove();
  };

  if (trendView === 'mood') {
    // 心情：每個打卡日一條折線（同一天多筆取平均）
    const cks = db.getCheckins().filter(c => c.mood);
    if(cks.length === 0){ trendEmpty(); return; }
    clearEmpty();
    const byDate = {};
    cks.forEach(c => { (byDate[c.date] = byDate[c.date] || []).push(c.mood); });
    const labels = Object.keys(byDate).sort();
    const data = labels.map(d => Math.round(byDate[d].reduce((a,b)=>a+b,0)/byDate[d].length*10)/10);
    lineChart = new Chart(ctx, {
type:'line',
data:{ labels, datasets:[{ label:t('trend.mood'), data, borderColor:'#0f766e', backgroundColor:'rgba(15,118,110,.10)', fill:true, tension:.3, pointRadius:3 }] },
options:{ responsive:true, maintainAspectRatio:false, scales:{ y:{ min:0, max:5, ticks:{ stepSize:1, color:chartTickColor() }, grid:{ color:chartGridColor() }, border:{ color:chartGridColor() } }, x:{ ticks:{ color:chartTickColor() }, grid:{ color:chartGridColor() } } }, plugins:{ legend:{ display:false } } }
    });
    return;
  }

  const ass = db.getDailyAssessments();
  if(ass.length < 1){ trendEmpty(); return; }
  clearEmpty();
  const labels = ass.map(a=>a.date);
  let ds;
  if (trendView === 'sub') {
    // 子維度：12 條細線，顏色用所屬象限色的深淺變化
    const shades = ['#60a5fa','#3b82f6','#1d4ed8'];
    const needle = ['#86efac','#22c55e','#15803d'];
    const spirit = ['#d8b4fe','#a855f7','#7e22ce'];
    const voc = ['#fdba74','#f97316','#c2410c'];
    const palettes = [shades, needle, spirit, voc];
    ds = [];
    QUADRANTS.forEach((q, qi) => q.subs.forEach((sub, si) => {
ds.push({ label: sub.name, data: ass.map(a => a.subs[sub.key]), borderColor: palettes[qi][si], borderWidth:1.5, pointRadius:1.5, tension:.3 });
    }));
  } else {
    ds = QUADRANTS.map(q => ({
label: q.name, data: ass.map(a=>a.scores[q.key]), borderColor:q.color, borderWidth:2, pointRadius:2, tension:.3
    }));
  }
  lineChart = new Chart(ctx, {
    type:'line',
    data:{ labels, datasets: ds },
    options:{ responsive:true, maintainAspectRatio:false, scales:{ y:{min:0,max:10, ticks:{ color:chartTickColor() }, grid:{ color:chartGridColor() }, border:{ color:chartGridColor() } }, x:{ ticks:{ color:chartTickColor() }, grid:{ color:chartGridColor() } } }, plugins:{legend:{display:true, position:'bottom', labels:{ color:chartLegendColor(), boxWidth:10, font:{ size:10 } }}} }
  });
}

// ============ 每週複盤 ============
// 近 7 天：平均象限分、打卡天數、最弱子維度、建議一個實驗
function renderReview(){
  const box = document.getElementById('reviewBox');
  const ass = db.getDailyAssessments();
  const cks = db.getCheckins();
  const since = sinceDate(6);
  const weekCk = cks.filter(c => c.date >= since);
  if (!ass.length && !cks.length) { box.innerHTML = `<div class="review-empty">${t('review.empty')}</div>`; renderMoodCorrelation(); renderSynergyReport(); renderHabitROI(); safeRender('bestAction', renderBestAction, 'adviceBox'); safeRender('monthly', renderMonthly, 'monthlyBox'); return; }

  // 本週各象限平均（取自 fallback：最新 assessment）
  const latest = ass.length ? ass[ass.length-1] : null;
  const scores = latest ? latest.scores : quadrantScores(currentSubs);
  const subVals = latest ? latest.subs : currentSubs;
  let lowSub = null;
  QUADRANTS.forEach(q => q.subs.forEach(sub => {
    const v = subVals[sub.key];
    if (!lowSub || v < lowSub.v) lowSub = { sub, v, q };
  }));
  const days = new Set(weekCk.map(c=>c.date)).size;
  const avgMood = weekCk.filter(c=>c.mood).length ? (weekCk.filter(c=>c.mood).reduce((a,c)=>a+c.mood,0)/weekCk.filter(c=>c.mood).length).toFixed(1) : '—';
  const quadLine = QUADRANTS.map(q => `<span style="color:${q.color};font-weight:700">${q.short} ${scores[q.key]}</span>`).join(' · ');

  // 問題 ↔ 象限：優先推薦「最弱象限」底下未解的問題
  const openIssues = db.getIssues().filter(it => !it.done);
  const linked = openIssues.filter(it => it.quad === lowSub.q.key);
  const pick = linked.length ? linked : openIssues.filter(it => !it.quad);
  let experiment;
  if (pick.length) {
    const it = pick[0];
    experiment = t('review.expLinked', { q: escapeHtml(it.text), sub: escapeHtml(lowSub.sub.name) });
  } else {
    experiment = t('review.expPlain', { sub: escapeHtml(lowSub.sub.name) });
    if (!openIssues.length) experiment += t('review.expTip');
  }
  const issueLine = openIssues.length
    ? `<div class="review-row"><span class="k">${t('review.openIssues')}</span><span class="v">${t('review.openIssuesN', { n: openIssues.length })}</span></div>`
    : '';

  box.innerHTML = `
    <div class="review-row"><span class="k">${t('review.weekCheckin')}</span><span class="v">${t('review.weekDays', { n: days })}</span></div>
    <div class="review-row"><span class="k">${t('review.avgMood')}</span><span class="v">${avgMood}</span></div>
    <div class="review-row"><span class="k">${t('review.quadNow')}</span><span class="v">${quadLine}</span></div>
    <div class="review-row"><span class="k">${t('review.lowestSub')}</span><span class="v" style="color:${lowSub.q.color}">${t('review.lowestVal', { name: lowSub.sub.name, v: lowSub.v })}</span></div>
    ${issueLine}
    <div class="insight" style="margin-top:10px">${experiment}</div>`;
  renderInsights();
  renderMoodCorrelation();
  renderSynergyReport();
  renderHabitROI();
  safeRender('bestAction', renderBestAction, 'adviceBox');
  safeRender('monthly', renderMonthly, 'monthlyBox');
}

// ============ 最佳行動建議（合併心情相關性 + 習慣 ROI + 平衡指數）============
function renderBestAction(){
  const el = document.getElementById('adviceBox');
  if(!el) return;
  const cks = db.getCheckins().filter(c => c.mood);
  const ass = db.getDailyAssessments();
  let text = '';

  // 1) 心情提振象限：行動日平均心情明顯較高，但已多日沒為它行動
  if(cks.length >= 2){
    const rows = QUADRANTS.map(q => {
const keys = new Set(q.subs.map(s => s.key));
let am = 0, an = 0, rm = 0, rn = 0;
cks.forEach(c => { const acted = (c.subs || []).some(k => keys.has(k)); if(acted){ am += c.mood; an++; } else { rm += c.mood; rn++; } });
return { q, actN: an, actAvg: an ? am/an : null, restAvg: rn ? rm/rn : null, delta: (an && rn) ? am/an - rm/rn : null };
    }).filter(r => r.delta != null && r.actN >= 2);
    // 選提振最多（且 ≥0.5）的象限
    rows.sort((a, b) => b.delta - a.delta);
    const top = rows[0];
    if(top && top.delta >= 0.5){
// 已多少天未為此象限行動
const keys = new Set(top.q.subs.map(s => s.key));
const dated = db.getCheckins().filter(c => (c.subs || []).some(k => keys.has(k))).map(c => c.date).sort();
const lastDate = dated.length ? dated[dated.length - 1] : null;
const dd = lastDate ? dateDiff(lastDate, today()) : null;
if(dd !== null && dd >= 3){
        text = t('advice.moodBoost', { q: top.q.name, d: '+' + top.delta.toFixed(1), a: top.actAvg.toFixed(1), b: top.restAvg.toFixed(1), days: dd });
}
    }
  }

  // 2) 習慣 ROI：投入多但分數沒動
  if(!text && ass.length >= 2){
    const first = ass[0], last = ass[ass.length - 1];
    const habits = db.getHabits();
    const allCk = db.getCheckins();
    const rows = habits.map(h => {
const times = allCk.filter(c => (c.habits || []).includes(h.id)).length;
const subKey = h.sub || (h.quad ? (QUAD_INDEX[h.quad] || {}).subs?.[0]?.key : null);
if(!subKey || typeof first.subs[subKey] !== 'number' || typeof last.subs[subKey] !== 'number') return null;
const sub = SUB_INDEX[subKey] ? SUB_INDEX[subKey].sub : null;
return { sub, times, delta: last.subs[subKey] - first.subs[subKey] };
    }).filter(Boolean);
    const drop = rows.filter(r => r.times >= 3 && r.delta <= 0).sort((a, b) => b.times - a.times)[0];
    if(drop) text = t('advice.roiDrop', { sub: drop.sub.name, n: drop.times });
  }

  // 3) 平衡指數：最弱象限
  if(!text){
    const subs = db.getLatestSubs();
    const scores = quadrantScores(subs);
    const bi = balanceIndex(scores);
    let lowKey = DIM_ORDER[0];
    DIM_ORDER.forEach(k => { if(scores[k] < scores[lowKey]) lowKey = k; });
    const lowQ = QUAD_INDEX[lowKey];
    if(bi < 75) text = t('advice.balance', { bi, q: lowQ.name });
  }

  // 4) 都很均衡
  if(!text){
    if(!cks.length && !ass.length){ el.replaceChildren(); return; }
    text = t('advice.keep');
  }
  el.innerHTML = `<div class="corr-wrap" style="margin-top:0;border-top:none;padding-top:0">
    <div class="corr-title">${t('advice.title')}</div>
    <div class="insight" style="margin-top:6px">${text}</div>
  </div>`;
}

// ============ 心情 ↔ 象限相關性 ============
// 用打卡的心情（1-5）與「當天是否對某象限的子維度行動（勾子維度標籤）」
// 比對行動日 vs 非行動日的心情差異，找出「哪個象限的行動最能提振/拖累心情」。
// 統一的空白/提示容器：避免四個分支各自拼同一段 HTML
function corrWrap(bodyHtml){
  return `<div class="corr-wrap"><div class="corr-title">${t('corr.title')}</div>${bodyHtml}</div>`;
}
function corrHint(hint){ return corrWrap(`<div class="corr-hint">${hint}</div>`); }

function renderMoodCorrelation(){
  const el = document.getElementById('corrBox');
  if(!el) return;
  const cks = db.getCheckins().filter(c => c.mood);
  // 不足 2 天無法比較：用同一句提示（原本 none / one 兩分支重複）
  if(cks.length < 2){
    el.innerHTML = corrHint(t('corr.one'));
    return;
  }
  const rows = QUADRANTS.map(q => {
    const qSubKeys = new Set(q.subs.map(s => s.key));
    let actMood = 0, actN = 0, restMood = 0, restN = 0;
    cks.forEach(c => {
const acted = (c.subs || []).some(k => qSubKeys.has(k));
if(acted){ actMood += c.mood; actN++; } else { restMood += c.mood; restN++; }
    });
    const actAvg = actN ? actMood / actN : null;
    const restAvg = restN ? restMood / restN : null;
    const delta = (actAvg != null && restAvg != null) ? actAvg - restAvg : null;
    return { q, actN, restN, actAvg, restAvg, delta };
  });
  const valid = rows.filter(r => r.delta != null);
  if(!valid.length){
    el.innerHTML = corrHint(t('corr.cannot'));
    return;
  }
  // 影響最大（正或負）排前面
  valid.sort((a,b) => Math.abs(b.delta) - Math.abs(a.delta));
  const top = valid[0];
  const defs = [
    { name: t('corr.mood1'), emoji:'😢' },
    { name: t('corr.mood2'), emoji:'😔' },
    { name: t('corr.mood3'), emoji:'😐' },
    { name: t('corr.mood4'), emoji:'🙂' },
    { name: t('corr.mood5'), emoji:'😄' },
  ];
  const moodTeX = (v) => defs[Math.max(0, Math.min(4, Math.round(v) - 1))].emoji + ' ' + v.toFixed(1);
  const verdict = (d) => {
    if(d >= 0.5) return ['gap-ok', t('corr.up')];
    if(d <= -0.5) return ['gap-one', t('corr.down')];
    return ['gap-two', t('corr.flat')];
  };
  const adviceCls = top.delta >= 0.5 ? 'background:#ecfdf5;border-color:#a7f3d0;color:#047857' : '';
  const advice = top.delta >= 0.5
    ? t('corr.adviceUp', { quad: top.q.name, d: '+' + top.delta.toFixed(1) })
    : (top.delta <= -0.5
? t('corr.adviceDown', { quad: top.q.name, d: top.delta.toFixed(1) })
: t('corr.adviceFlat'));
  el.innerHTML = corrWrap(`
    <div class="corr-hint">${t('corr.hint')}</div>
    ${valid.map(r => {
const [cls, txt] = verdict(r.delta);
const actW = Math.max(0, Math.min(100, (r.actAvg / 5) * 100));
const restW = Math.max(0, Math.min(100, (r.restAvg / 5) * 100));
return `<div class="corr-row" style="--qc:${r.q.color}">
        <div class="cr-head">
          <span class="cr-name" style="color:var(--qc)">${quadIcon(r.q, 14)} ${r.q.name}</span>
          <span class="cr-verdict ${cls}">${r.delta >= 0 ? '+' : ''}${r.delta.toFixed(1)} · ${txt}</span>
        </div>
        <div class="cr-bars">
          <div class="corr-mini"><span class="cm-label">${t('corr.actDays', { n: r.actN })}</span><span class="cm-track"><span class="cm-fill" style="width:${actW}%;background:${r.q.color}"></span></span><span class="cm-val">${moodTeX(r.actAvg)}</span></div>
          <div class="corr-mini"><span class="cm-label">${t('corr.otherDays', { n: r.restN })}</span><span class="cm-track"><span class="cm-fill" style="width:${restW}%;background:#cbd5e1"></span></span><span class="cm-val">${moodTeX(r.restAvg)}</span></div>
        </div>
</div>`;
    }).join('')}
    <div class="insight" style="margin-top:10px;${adviceCls}">${advice}</div>
  `);
}


// ============ 跨象限聯動（策略組合）============
// 概念：單一象限的行動只能推動自己；同時服務多個象限的「組合」能產生額外加乘。
// 判定窗口：同一天打卡勾選的標籤中，若涵蓋多個象限即視為一組策略。
const SYNERGIES = [
  { id:'body-spirit',   quads:['body','spirit'],   xp:2 },
  { id:'mind-body',     quads:['mind','body'],     xp:2 },
  { id:'mind-voc',      quads:['mind','voc'],      xp:2 },
  { id:'spirit-voc',    quads:['spirit','voc'],    xp:2 },
  { id:'mind-spirit',   quads:['mind','spirit'],   xp:1 },
  { id:'body-voc',      quads:['body','voc'],      xp:1 },
];
SYNERGIES.forEach(s => {
  Object.defineProperty(s, 'name', { get(){ return t('synergy.' + s.id + '.name'); } });
  Object.defineProperty(s, 'hint', { get(){ return t('synergy.' + s.id + '.hint'); } });
});

// 當天打卡涵蓋的象限集合
function quadsOfCheckin(c){
  const set = new Set();
  QUADRANTS.forEach(q => { if (q.subs.some(s => (c.subs || []).includes(s.key))) set.add(q.key); });
  return [...set];
}
// 找出某天達成的聯動組合
function synergiesOf(c){
  const qs = quadsOfCheckin(c);
  return SYNERGIES.filter(s => s.quads.every(q => qs.includes(q)));
}
// 累計 XP 與組合統計（可限定近 N 天）
function synergyStats(days){
  let cks = db.getCheckins();
  if (days) {
    const since = sinceDate(days - 1);
    cks = cks.filter(c => c.date >= since);
  }
  const hit = {}; // 組合名 → 次數
  let xp = 0, comboDays = 0;
  cks.forEach(c => {
    const ss = synergiesOf(c);
    if (ss.length) comboDays++;
    ss.forEach(s => { xp += s.xp; hit[s.name] = (hit[s.name] || 0) + 1; });
  });
  // 單獨行動的基礎 XP：每個勾選的象限 +1（讓對比看得出組合的價值）
  const baseXp = cks.reduce((a, c) => a + quadsOfCheckin(c).length, 0);
  return { xp, baseXp, total: xp + baseXp, comboDays, days: cks.length, hit };
}

