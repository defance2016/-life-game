/* 08-stats — 趨勢、複盤、相關性、聯動、月度回顧、洞察、快照
 * 由 life-game.html 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。
 * 拆分前位置：life-game.html 第 3372-4079 行。 */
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
          <span class="cr-name" style="color:var(--qc)">${r.q.icon} ${r.q.name}</span>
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

// ============ 策略庫：預置好習慣（點一下加入習慣清單）============
const STRATEGY_LIBRARY = [
  { id:'read20',   quad:'mind',   sub:'mindLearn' },
  { id:'deepWork', quad:'mind',   sub:'mindFocus' },
  { id:'breathe',  quad:'mind',   sub:'mindEmotion' },
  { id:'walk',     quad:'body',   sub:'bodyFitness' },
  { id:'sleep7',   quad:'body',   sub:'bodyDiet' },
  { id:'stretch',  quad:'body',   sub:'bodyRecover' },
  { id:'journal',  quad:'spirit', sub:'spiritMeaning' },
  { id:'valueCheck', quad:'spirit', sub:'spiritValues' },
  { id:'meditate', quad:'spirit', sub:'spiritCalm' },
  { id:'ship',     quad:'voc',    sub:'vocOutput' },
  { id:'learnSkill', quad:'voc',  sub:'vocSkill' },
  { id:'trackMoney', quad:'voc',  sub:'vocFinance' },
];
STRATEGY_LIBRARY.forEach(s => {
  Object.defineProperty(s, 'name', { get(){ return t('strategy.' + s.id); } });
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

// ============ 習慣 ROI：哪些習慣真的讓對應子維度分數動了 ============
// 對每個習慣：統計它被勾選的次數，並取它對應子維度在「最早 vs 最近一筆每日評分」之間的變化。
// 兩者放在一起，就能看出「很常做但分數沒動」的習慣。
function renderHabitROI(){
  const el = document.getElementById('roiBox');
  if(!el) return;
  const habits = db.getHabits();
  const ass = db.getDailyAssessments();
  if(!habits.length || ass.length < 2){
    if(!habits.length){ el.replaceChildren(); return; }
    el.innerHTML = `<div class="corr-wrap">
<div class="corr-title">${t('roi.title')}</div>
<div class="corr-hint">${t('roi.empty')}</div>
    </div>`;
    return;
  }
  const first = ass[0], last = ass[ass.length - 1];
  const cks = db.getCheckins();
  const rows = habits.map(h => {
    const times = cks.filter(c => (c.habits || []).includes(h.id)).length;
    const subKey = h.sub || (h.quad ? (QUAD_INDEX[h.quad] || {}).subs?.[0]?.key : null);
    let delta = null, subName = '', color = '#94a3b8';
    if (subKey){
const a = first.subs[subKey], b = last.subs[subKey];
if (typeof a === 'number' && typeof b === 'number'){
        delta = b - a;
        const idx = SUB_INDEX[subKey];
        const q = idx ? idx.quad : null, sub = idx ? idx.sub : null;
        if (sub){ subName = sub.short; color = q.color; }
}
    }
    let verdict, vcls;
    if (times < 3 || delta === null){ verdict = t('roi.watch'); vcls = 'gap-two'; }
    else if (delta > 0){ verdict = t('roi.keep'); vcls = 'gap-ok'; }
    else { verdict = t('roi.drop'); vcls = 'gap-one'; }
    return { h, times, delta, subName, color, verdict, vcls };
  }).filter(r => r.times > 0);
  if(!rows.length){
    el.innerHTML = `<div class="corr-wrap">
<div class="corr-title">${t('roi.title')}</div>
<div class="corr-hint">${t('roi.hint')}</div>
    </div>`;
    return;
  }
  rows.sort((a, b) => b.times - a.times);
  el.innerHTML = `<div class="corr-wrap">
    <div class="corr-title">${t('roi.title')}</div>
    <div class="corr-hint">${t('roi.hint')}</div>
    ${rows.map(r => {
const deltaTxt = r.delta === null ? t('roi.noScore')
        : (r.delta > 0 ? t('monthly.deltaUp', { d: r.delta }) : r.delta < 0 ? t('monthly.deltaDown', { d: Math.abs(r.delta) }) : t('monthly.deltaFlat'));
const deltaColor = r.delta === null ? '#9ca3af' : r.delta > 0 ? '#047857' : r.delta < 0 ? '#b91c1c' : '#6b7280';
return `<div class="corr-row">
        <div class="cr-head">
          <span style="font-weight:600;flex:1">${escapeHtml(r.h.text)}</span>
          <span style="font-size:12px;color:#6b7280">${t('roi.times', { n: r.times })}</span>
          <span style="font-size:12px;font-weight:700;color:${deltaColor}">${r.subName ? r.subName + ' ' : ''}${deltaTxt}</span>
        </div>
        <div class="insight-gap ${r.vcls}" style="font-size:12px">${r.verdict}</div>
</div>`;
    }).join('')}
  </div>`;
}

// 今日打卡的即時組合提示（勾選標籤時出現）
function renderSynergyPreview(){
  const el = document.getElementById('synergyHint');
  if(!el) return;
  const qs = new Set();
  QUADRANTS.forEach(q => { if (q.subs.some(s => selectedSubTags.has(s.key))) qs.add(q.key); });
  const arr = [...qs];
  const active = SYNERGIES.filter(s => s.quads.every(q => arr.includes(q)));
  const missing = SYNERGIES.filter(s => !s.quads.every(q => arr.includes(q)) && s.quads.some(q => arr.includes(q)))
    .sort((a, b) => b.quads.filter(q => arr.includes(q)).length - a.quads.filter(q => arr.includes(q)).length);
  if (!active.length && !missing.length) { el.replaceChildren(); return; }
  const nameOf = k => QUAD_INDEX[k];
  let html = '';
  if (active.length) {
    html += active.map(s => `<div class="syn-hit">${t('syn.hit', { name: s.name, icons: s.quads.map(q => nameOf(q).icon).join(' + '), xp: s.xp })}</div>`).join('');
  }
  if (!active.length && missing.length) {
    const s = missing[0];
    const lack = s.quads.filter(q => !arr.includes(q)).map(q => nameOf(q).name);
    html += `<div class="syn-miss">${t('syn.miss', { lack: lack.join(' / '), name: s.name, xp: s.xp })}</div>`;
  }
  el.innerHTML = html;
}

// 每週複盤區塊：組合里程碑與各組合命中次數
function renderSynergyReport(){
  const el = document.getElementById('synergyBox');
  if(!el) return;
  const week = synergyStats(7);
  const all = synergyStats(null);
  if (!all.days) { el.replaceChildren(); return; }
  const nameOf = k => QUAD_INDEX[k];
  const hitted = Object.keys(all.hit).sort((a, b) => all.hit[b] - all.hit[a]);
  el.innerHTML = `<div class="corr-wrap">
    <div class="corr-title">${t('syn.title')}</div>
    <div class="corr-hint">${t('syn.hint')}</div>
    <div class="syn-xp-row">
<div class="syn-xp"><div class="v">${all.total}</div><div class="k">${t('syn.totalXp')}</div></div>
<div class="syn-xp"><div class="v" style="color:#0f766e">${week.xp}</div><div class="k">${t('syn.weekXp')}</div></div>
<div class="syn-xp"><div class="v">${all.comboDays}</div><div class="k">${t('syn.comboDays')}</div></div>
    </div>
    ${hitted.length ? hitted.map(n => {
const s = SYNERGIES.find(x => x.name === n);
return `<div class="insight-row" style="background:transparent;padding:4px 0">
        <span class="k" style="width:110px">${s.quads.map(q => nameOf(q).icon).join('+')} ${n}</span>
        <span class="bar-wrap"><span class="bar" style="width:${Math.min(100, all.hit[n] / all.comboDays * 100)}%;background:#0f766e"></span></span>
        <span style="width:52px;text-align:right;font-size:12px;color:#6b7280">${t('syn.times', { n: all.hit[n] })}</span>
</div>`;
    }).join('') : `<div class="corr-hint" style="margin:0">${t('syn.empty')}</div>`}
    <div class="corr-hint" style="margin-top:8px;margin-bottom:0">${t('syn.inspiration')}${SYNERGIES.slice(0, 3).map(s => `<b>${s.name}</b>（${s.hint}）`).join(' / ')}</div>
  </div>`;
}

// ============ 月度回顧：近 30 天彙整 + 生成圖片 ============
function monthlyStats(){
  return monthlyStatsFor(0);
}
// offset=0 近 30 天；offset=1 再往前 30 天（用於「與上月相比」）
function monthlyStatsFor(offset){
  const end = new Date(); end.setDate(end.getDate() - offset * 30);
  const start = new Date(); start.setDate(start.getDate() - offset * 30 - 29);
  const pad = n => String(n).padStart(2, '0');
  const fmt = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const since = fmt(start), until = fmt(end);
  const inRange = ds => ds >= since && ds <= until;
  const cks = db.getCheckins().filter(c => inRange(c.date) && isMeaningfulCheckin(c));
  const ass = db.getDailyAssessments();
  const inMonth = ass.filter(a => inRange(a.date));
  const checkinDays = new Set(cks.map(c => c.date)).size;
  const moodCks = cks.filter(c => c.mood);
  const avgMood = moodCks.length ? (moodCks.reduce((a, c) => a + c.mood, 0) / moodCks.length) : null;
  const xp = cks.reduce((a, c) => a + quadsOfCheckin(c).length + synergiesOf(c).reduce((x, sy) => x + sy.xp, 0), 0);
  // 分數變化：區間內最早 vs 最新（不足兩筆則用區間首筆 vs 全局最新）
  const first = inMonth[0] || ass[0] || null;
  const last = inMonth.length ? inMonth[inMonth.length - 1] : (ass[ass.length - 1] || null);
  let bestSub = null, worstSub = null;
  if (first && last){
    QUADRANTS.forEach(q => q.subs.forEach(sub => {
const a = first.subs[sub.key], b = last.subs[sub.key];
if (typeof a !== 'number' || typeof b !== 'number') return;
const dl = b - a;
const rec = { q, sub, d: dl };
if (!bestSub || dl > bestSub.d) bestSub = rec;
if (!worstSub || dl < worstSub.d) worstSub = rec;
    }));
    if (bestSub && bestSub.d <= 0) bestSub = null;
    if (worstSub && worstSub.d >= 0) worstSub = null;
  }
  // 最常行動象限
  const qd = {};
  QUADRANTS.forEach(q => { qd[q.key] = 0; });
  cks.forEach(c => quadsOfCheckin(c).forEach(k => { qd[k] = (qd[k] || 0) + 1; }));
  let activeKey = null;
  QUADRANTS.forEach(q => { if (activeKey === null || qd[q.key] > qd[activeKey]) activeKey = q.key; });
  if (activeKey !== null && !qd[activeKey]) activeKey = null;
  const curVals = last ? last.scores : currentScores;
  const bi = balanceIndex(curVals);
  const { streak } = streakInfo();
  return { checkinDays, avgMood, xp, first, last, bestSub, worstSub, activeKey, activeDays: qd, bi, streak, hasData: cks.length || inMonth.length };
}

function renderMonthly(){
  const el = document.getElementById('monthlyBox');
  if(!el) return;
  const m = monthlyStats();
  if(!m.hasData){ el.innerHTML = `<div class="review-empty">${t('monthly.empty')}</div>`; return; }
  const prev = monthlyStatsFor(1);
  const subLine = (rec) => {
    if(!rec) return t('monthly.na');
    const txt = rec.d > 0 ? t('monthly.deltaUp', { d: rec.d }) : t('monthly.deltaDown', { d: Math.abs(rec.d) });
    return `<span style="color:${rec.q.color};font-weight:700">${escapeHtml(rec.sub.short)} ${txt}</span>`;
  };
  // 與上月相比的 ↑↓ 小標
  const delta = (cur, prevV) => {
    if(!prev.hasData || prevV === null || prevV === undefined || cur === null || cur === undefined) return '';
    const d = cur - prevV;
    if(Math.abs(d) < 0.05) return `<span style="color:#6b7280;font-size:11px;margin-left:6px">${t('monthly.deltaFlat')}</span>`;
    const color = d > 0 ? '#047857' : '#b91c1c';
    const arrow = d > 0 ? '↑' : '↓';
    const val = Math.abs(d) % 1 === 0 ? Math.abs(d) : Math.abs(d).toFixed(1);
    return `<span style="color:${color};font-size:11px;margin-left:6px">${arrow}${val}</span>`;
  };
  const activeQ = m.activeKey ? QUAD_INDEX[m.activeKey] : null;
  el.innerHTML = `
    <div class="review-row"><span class="k">${t('monthly.checkinDays')}</span><span class="v">${t('monthly.days', { n: m.checkinDays })}${delta(m.checkinDays, prev.checkinDays)}</span></div>
    <div class="review-row"><span class="k">${t('monthly.avgMood')}</span><span class="v">${m.avgMood ? t('monthly.mood', { v: m.avgMood.toFixed(1) }) : t('monthly.na')}${m.avgMood && prev.avgMood ? delta(m.avgMood, prev.avgMood) : ''}</span></div>
    <div class="review-row"><span class="k">${t('monthly.xp')}</span><span class="v">${t('monthly.xpVal', { n: m.xp })}${delta(m.xp, prev.xp)}</span></div>
    <div class="review-row"><span class="k">${t('monthly.bestSub')}</span><span class="v">${subLine(m.bestSub)}</span></div>
    <div class="review-row"><span class="k">${t('monthly.worstSub')}</span><span class="v">${subLine(m.worstSub)}</span></div>
    <div class="review-row"><span class="k">${t('monthly.mostActive')}</span><span class="v" style="color:${activeQ ? activeQ.color : '#6b7280'}">${activeQ ? activeQ.icon + ' ' + activeQ.name : t('monthly.na')}</span></div>
    <div class="review-row"><span class="k">${t('monthly.balanceNow')}</span><span class="v">${t('balance.v', { v: m.bi })}${delta(m.bi, prev.bi)}</span></div>
    <div class="review-row"><span class="k">${t('monthly.streakNow')}</span><span class="v">${t('monthly.days', { n: m.streak })}</span></div>
    <div style="font-size:11px;color:#9ca3af;margin-top:8px">${t('monthly.vsPrev')} · ${t('monthly.hint')}</div>`;
}

function shareMonthly(){
  const m = monthlyStats();
  if(!m.hasData){ log(t('monthly.empty')); return; }
  const W = 1080, H = 1350;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const dark = isDark();
  const { bg, cardBg, fg, muted, accent, divider } = sharePalette(dark);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const pad = 64;
  g.fillStyle = cardBg; roundRect(g, pad, pad, W - pad*2, H - pad*2, 40); g.fill();
  g.fillStyle = fg; g.textAlign = 'left';
  g.font = 'bold 56px system-ui, -apple-system, "PingFang TC", sans-serif';
  g.fillText(t('sec.monthly'), pad + 56, pad + 110);
  g.font = '28px system-ui, -apple-system, "PingFang TC", sans-serif';
  g.fillStyle = muted;
  g.fillText(t('app.title'), pad + 56, pad + 158);
  const curVals = m.last ? m.last.scores : currentScores;
  const bi = m.bi;
  const biColor = bi >= 75 ? '#047857' : bi >= 50 ? '#b45309' : '#b91c1c';
  // 平衡指數大圓
  const cx = W - pad - 180, cy = pad + 120, r = 90;
  g.strokeStyle = dark ? '#334155' : '#e5e7eb'; g.lineWidth = 18;
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI*2); g.stroke();
  g.strokeStyle = biColor; g.lineWidth = 18; g.lineCap = 'round';
  g.beginPath(); g.arc(cx, cy, r, -Math.PI/2, -Math.PI/2 + Math.PI*2*bi/100); g.stroke();
  g.fillStyle = biColor; g.textAlign = 'center';
  g.font = 'bold 54px system-ui, sans-serif';
  g.fillText(String(bi), cx, cy + 12);
  g.font = '22px system-ui, -apple-system, "PingFang TC", sans-serif';
  g.fillText(t('balance.label'), cx, cy + 48);
  g.textAlign = 'left';
  // 數據列
  const rowsData = [
    [t('monthly.checkinDays'), t('monthly.days', { n: m.checkinDays })],
    [t('monthly.avgMood'), m.avgMood ? t('monthly.mood', { v: m.avgMood.toFixed(1) }) : t('monthly.na')],
    [t('monthly.xp'), t('monthly.xpVal', { n: m.xp })],
    [t('monthly.streakNow'), t('monthly.days', { n: m.streak })],
  ];
  let y = pad + 240;
  rowsData.forEach(([k, v]) => {
    g.fillStyle = muted; g.font = '30px system-ui, -apple-system, "PingFang TC", sans-serif';
    g.fillText(k, pad + 56, y);
    g.fillStyle = fg; g.font = 'bold 30px system-ui, -apple-system, "PingFang TC", sans-serif';
    g.textAlign = 'right'; g.fillText(v, W - pad - 56, y); g.textAlign = 'left';
    y += 56;
    g.strokeStyle = divider; g.lineWidth = 1;
    g.beginPath(); g.moveTo(pad + 56, y - 28); g.lineTo(W - pad - 56, y - 28); g.stroke();
  });
  // 最進步 / 退步
  const subTxt = (rec, sign) => {
    if(!rec) return t('monthly.na');
    const d = rec.d > 0 ? t('monthly.deltaUp', { d: rec.d }) : t('monthly.deltaDown', { d: Math.abs(rec.d) });
    return rec.sub.short + ' ' + d;
  };
  y += 16;
  g.fillStyle = muted; g.font = '28px system-ui, -apple-system, "PingFang TC", sans-serif';
  g.fillText(t('monthly.bestSub'), pad + 56, y);
  g.fillStyle = m.bestSub ? m.bestSub.q.color : muted; g.font = 'bold 28px system-ui, sans-serif';
  g.textAlign = 'right'; g.fillText(subTxt(m.bestSub, 1), W - pad - 56, y); g.textAlign = 'left';
  y += 48;
  g.fillStyle = muted; g.font = '28px system-ui, -apple-system, "PingFang TC", sans-serif';
  g.fillText(t('monthly.worstSub'), pad + 56, y);
  g.fillStyle = m.worstSub ? m.worstSub.q.color : muted; g.font = 'bold 28px system-ui, sans-serif';
  g.textAlign = 'right'; g.fillText(subTxt(m.worstSub, -1), W - pad - 56, y); g.textAlign = 'left';
  // 四象限分數 + 目前象限
  y += 72;
  const gw = (W - pad*2 - 112) / 4;
  QUADRANTS.forEach((q, i) => {
    const x = pad + 56 + i * gw;
    g.fillStyle = q.color; g.font = 'bold 44px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText(String(curVals[q.key]), x + gw/2, y + 20);
    g.fillStyle = muted; g.font = '24px system-ui, -apple-system, "PingFang TC", sans-serif';
    g.fillText(q.icon + ' ' + q.short, x + gw/2, y + 58);
  });
  g.textAlign = 'left';
  g.fillStyle = muted; g.font = '24px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText(t('app.tagline'), W/2, H - pad - 40);
  c.toBlob(blob => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `life-monthly-${today()}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    log(t('log.imgDownloaded'));
  });
}

// ============ 行動 ↔ 分數關聯洞察 ============
// 統計近 30 天打卡中，各子維度被「行動標籤」餵養的次數，與目前分數對比，
// 找出「很努力但分數沒動」或「沒在動但分數偏低」的落差。
function renderInsights(){
  const el = document.getElementById('insightBox');
  if(!el) return;
  const cks = db.getCheckins();
  const ass = db.getAssessments();
  const subVals = ass.length ? ass[ass.length-1].subs : currentSubs;
  // 近 30 天
  const since = sinceDate(29);
  const recent = cks.filter(c => c.date >= since);
  const counts = {};
  recent.forEach(c => (c.subs || []).forEach(k => { counts[k] = (counts[k] || 0) + 1; }));
  if(!recent.length){
    el.innerHTML = `<div class="review-empty" style="margin-top:14px">${t('insight.empty')}</div>`;
    return;
  }
  const maxCount = Math.max(1, ...Object.values(counts));
  // 針對每個子維度算「行動次數」vs「分數」差距：分數低但行動多 = 努力沒 effect
  const rows = [];
  QUADRANTS.forEach(q => q.subs.forEach(sub => {
    const n = counts[sub.key] || 0;
    const v = subVals[sub.key];
    rows.push({ q, sub, n, v, pressure: n * 10 - v * 1.0 });
  }));
  // 排序：行動多且分數低的最該注意（pressure 大）
  const hot = rows.toSorted((a,b) => b.pressure - a.pressure)[0];
  const cold = rows.toSorted((a,b) => a.pressure - b.pressure).find(r => r.v <= 5);

  let advice = '';
  if(hot.n > 0 && hot.v <= 5) advice = t('insight.hot', { sub: hot.sub.name, n: hot.n, v: hot.v });
  else if(cold) advice = t('insight.cold', { sub: cold.sub.name, v: cold.v });
  else advice = t('insight.ok');

  el.innerHTML = `
    <div style="font-size:13px;color:#6b7280;margin:16px 0 8px">${t('insight.title')}</div>
    ${rows.filter(r => r.n > 0 || r.v <= 5).sort((a,b)=>b.n-a.n).slice(0,6).map(r => {
const gapCls = r.n > 0 && r.v <= 4 ? 'gap-one' : (r.v <= 5 ? 'gap-two' : 'gap-ok');
return `<div class="insight-row" style="--qc:${r.q.color}">
        <span style="min-width:78px;color:var(--qc);font-weight:600">${r.sub.short}</span>
        <span style="min-width:44px;color:#6b7280">${t('insight.times', { n: r.n })}</span>
        <span class="bar-wrap"><span class="bar" style="width:${r.n>0 ? Math.max(3, r.n / maxCount * 100).toFixed(0) : 0}%;background:${r.q.color}"></span></span>
        <span style="min-width:30px;text-align:right" class="insight-gap ${gapCls}">${t('insight.points', { n: r.v })}</span>
</div>`;
    }).join('')}
    <div class="insight" style="margin-top:10px;${advice.startsWith('✅') ? 'background:#ecfdf5;border-color:#a7f3d0;color:#047857' : ''}">${advice}</div>`;
}

// ============ 評分快照對比 ============
// 兩次 assessment 之間，12 個子維度的升降
function renderSnapshots(){
  const ass = db.getDailyAssessments();
  const fromSel = document.getElementById('snapFrom');
  const toSel = document.getElementById('snapTo');
  const grid = document.getElementById('snapGrid');
  if (ass.length < 2) {
    fromSel.replaceChildren(); toSel.replaceChildren();
    grid.innerHTML = `<div class="review-empty">${t('snap.needTwo')}</div>`;
    return;
  }
  const opts = ass.map((a,i) => `<option value="${i}">${a.date} #${i+1}</option>`).join('');
  const prevFrom = fromSel.value, prevTo = toSel.value;
  fromSel.innerHTML = opts; toSel.innerHTML = opts;
  fromSel.value = prevFrom !== '' && prevFrom < ass.length ? prevFrom : String(ass.length - 2);
  toSel.value = prevTo !== '' && prevTo < ass.length ? prevTo : String(ass.length - 1);
  drawSnapshot();
}
function drawSnapshot(){
  const ass = db.getDailyAssessments();
  const a = ass[parseInt(document.getElementById('snapFrom').value)];
  const b = ass[parseInt(document.getElementById('snapTo').value)];
  const grid = document.getElementById('snapGrid');
  if (!a || !b) return;
  grid.innerHTML = QUADRANTS.map(q => q.subs.map(sub => {
    const from = a.subs[sub.key], to = b.subs[sub.key];
    const dlt = to - from;
    const cls = dlt > 0 ? 'up' : dlt < 0 ? 'down' : 'flat';
    const arrow = dlt > 0 ? '↑' : dlt < 0 ? '↓' : '→';
    return `<div class="snap-item" style="--qc:${q.color}">
<span style="color:var(--qc);font-weight:600">${sub.name}</span>
<span><span class="from-to">${from} → ${to}</span>
<span class="delta ${cls}" style="margin-left:6px">${arrow}${dlt !== 0 ? Math.abs(dlt) : ''}</span></span>
    </div>`;
  }).join('')).join('');
}
