/* 08c-weekly — 週報洞察（V3-B）：近 7 天資料 → 3~4 句結論 + 分享文字
 * 不接後端、不用 AI：全部是規則模板（離線可用、隱私不變）。
 * 與 08c-ritual.js 同階段載入；兩檔都只用更早檔案已定義的全域。 */
// ============ 週報洞察 ============
function weekRange(days = 7){
  const end = new Date();
  const start = new Date(); start.setDate(start.getDate() - (days - 1));
  return { from: dateStr(start), to: dateStr(end) };
}
function inRange(date, from, to){ return date >= from && date <= to; }

// 取區間內的每日評分（同日取最後一筆）
function assessmentsIn(from, to){
  return db.getDailyAssessments().filter(a => inRange(a.date, from, to));
}
// 區間內平均象限分（沒有評分時退回最新）
function avgQuadScores(assList){
  const out = {};
  QUADRANTS.forEach(q => {
    const vals = assList.map(a => (a.scores || {})[q.key]).filter(v => typeof v === 'number');
    out[q.key] = vals.length ? Math.round(vals.reduce((a,b)=>a+b,0) / vals.length) : null;
  });
  return out;
}
function quadAvgSafe(scores, key){
  return scores[key] != null ? scores[key] : currentScores[key];
}

// 週報需要的所有數字
function weeklyStats(){
  const { from, to } = weekRange(7);
  const prevFrom = (() => { const d = new Date(from); d.setDate(d.getDate() - 7); return dateStr(d); })();
  const prevTo = (() => { const d = new Date(from); d.setDate(d.getDate() - 1); return dateStr(d); })();
  const cks = db.getCheckins().filter(c => inRange(c.date, from, to));
  const prevCks = db.getCheckins().filter(c => inRange(c.date, prevFrom, prevTo));
  const ass = assessmentsIn(from, to);
  const prevAss = assessmentsIn(prevFrom, prevTo);
  const cur = avgQuadScores(ass);
  const prev = avgQuadScores(prevAss);
  const scores = {};
  QUADRANTS.forEach(q => { scores[q.key] = quadAvgSafe(cur, q.key); });
  const bi = balanceIndex(scores);
  // 最弱 / 最強象限
  let weak = DIM_ORDER[0], strong = DIM_ORDER[0];
  DIM_ORDER.forEach(k => {
    if(scores[k] < scores[weak]) weak = k;
    if(scores[k] > scores[strong]) strong = k;
  });
  // 行動最多的子維度（打卡 subs 計次）
  const subDays = {};
  cks.forEach(c => { (c.subs || []).forEach(k => { subDays[k] = (subDays[k] || 0) + 1; }); });
  const topSub = Object.keys(subDays).sort((a,b) => subDays[b] - subDays[a])[0] || null;
  // 心情提振最大的象限（行動日 vs 非行動日）
  let moodBoost = null;
  const moodCks = cks.filter(c => c.mood);
  if(moodCks.length >= 2){
    QUADRANTS.forEach(q => {
      const keys = new Set(q.subs.map(s => s.key));
      let am=0, an=0, rm=0, rn=0;
      moodCks.forEach(c => {
        const acted = (c.subs || []).some(k => keys.has(k));
        if(acted){ am += c.mood; an++; } else { rm += c.mood; rn++; }
      });
      if(an && rn){
        const d = am/an - rm/rn;
        if(!moodBoost || d > moodBoost.d) moodBoost = { q, d };
      }
    });
    if(moodBoost && moodBoost.d < 0.5) moodBoost = null;
  }
  // 本週最常勾的習慣
  const habitCounts = {};
  cks.forEach(c => { (c.habits || []).forEach(id => { habitCounts[id] = (habitCounts[id] || 0) + 1; }); });
  const topHabitId = Object.keys(habitCounts).sort((a,b) => habitCounts[b] - habitCounts[a])[0];
  const topHabit = topHabitId ? db.getHabits().find(h => String(h.id) === String(topHabitId)) : null;
  return {
    from, to, cks, ass, scores, prev, bi,
    weak, strong, topSub, subDays, moodBoost,
    topHabit: topHabit ? { habit: topHabit, n: habitCounts[topHabitId] } : null,
    hasData: cks.length > 0 || ass.length > 0,
  };
}

// 週報的 3~4 句結論（回傳 { lines: [html...], text: 純文字 }）
function weeklyInsightLines(st){
  const lines = [];
  if(!st.hasData) return lines;
  // 1) 平衡
  if(st.bi >= 75) lines.push({ html: t('weekly.lineBalanceGood', { bi: st.bi }), text: t('weekly.lineBalanceGood', { bi: st.bi }) });
  else lines.push({ html: t('weekly.lineBalance', { bi: st.bi, q: escapeHtml(QUAD_INDEX[st.weak].name) }), text: t('weekly.lineBalance', { bi: st.bi, q: QUAD_INDEX[st.weak].name }) });
  // 2) 與上週比（只看是否有轉變）
  let bestDelta = null;
  DIM_ORDER.forEach(k => {
    if(st.prev[k] == null) return;
    const d = st.scores[k] - st.prev[k];
    if(!bestDelta || Math.abs(d) > Math.abs(bestDelta.d)) bestDelta = { q: k, d };
  });
  if(bestDelta && bestDelta.d !== 0){
    const dir = bestDelta.d > 0 ? t('weekly.dirUp') : t('weekly.dirDown');
    const txt = t('weekly.lineTrend', { q: escapeHtml(QUAD_INDEX[bestDelta.q].name), dir, d: Math.abs(bestDelta.d) });
    lines.push({ html: txt, text: txt });
  }
  // 3) 行動最多的子維度
  if(st.topSub && SUB_INDEX[st.topSub]){
    const sub = SUB_INDEX[st.topSub].sub;
    const txt = t('weekly.lineAction', { sub: escapeHtml(sub.short), n: st.subDays[st.topSub] });
    lines.push({ html: txt, text: txt });
  }
  // 4) 心情提振
  if(st.moodBoost){
    const txt = t('weekly.lineMood', { q: escapeHtml(st.moodBoost.q.name), d: '+' + st.moodBoost.d.toFixed(1) });
    lines.push({ html: txt, text: txt });
  }
  // 5) 習慣
  if(st.topHabit){
    const txt = t('weekly.lineHabit', { h: escapeHtml(st.topHabit.habit.text), n: st.topHabit.n });
    lines.push({ html: txt, text: txt });
  }
  // 6) 下週建議
  lines.push({ html: t('weekly.lineTodo', { q: escapeHtml(QUAD_INDEX[st.weak].name) }), text: t('weekly.lineTodo', { q: QUAD_INDEX[st.weak].name }) });
  return lines;
}

function renderWeekly(){
  const el = document.getElementById('weeklyBox');
  if(!el) return;
  const st = weeklyStats();
  if(!st.hasData){ el.innerHTML = `<div class="review-empty">${t('weekly.empty')}</div>`; return; }
  const lines = weeklyInsightLines(st);
  el.innerHTML = `<div class="weekly-wrap">
    <div class="weekly-head">
      ${t('weekly.title')}
      <span class="weekly-range">${t('weekly.weekOf', { from: st.from, to: st.to })}</span>
    </div>
    ${lines.map(l => `<div class="weekly-line">• ${l.html}</div>`).join('')}
    <div class="weekly-actions">
      <button class="btn btn-secondary" onclick="copyWeeklyText()">${t('weekly.copy')}</button>
      <button class="btn btn-secondary" onclick="shareWeeklyImage()">${t('weekly.share')}</button>
    </div>
  </div>`;
}

function weeklyPlainText(){
  const st = weeklyStats();
  if(!st.hasData) return '';
  return t('weekly.title') + ' ' + t('weekly.weekOf', { from: st.from, to: st.to }) + '\n'
    + weeklyInsightLines(st).map(l => '• ' + l.text).join('\n');
}

function copyWeeklyText(){
  const txt = weeklyPlainText();
  if(!txt) return;
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(txt).then(() => log(t('weekly.copied'))).catch(() => {
      // clipboard 不可用時退回舊法
      try { fallbackCopy(txt); log(t('weekly.copied')); } catch(e){ log(t('weekly.copyFail')); }
    });
  } else {
    try { fallbackCopy(txt); log(t('weekly.copied')); } catch(e){ log(t('weekly.copyFail')); }
  }
}
function fallbackCopy(txt){
  const ta = document.createElement('textarea');
  ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  if(!ok) throw new Error('copy failed');
}

// 週報圖卡（沿用 09b 的分享卡做法：canvas → 預覽彈層）
function shareWeeklyImage(){
  const st = weeklyStats();
  if(!st.hasData){ log(t('weekly.empty')); return; }
  const W = 1080, H = 1350;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const dark = isDark();
  const { bg, cardBg, fg, muted, accent, divider } = sharePalette(dark);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const pad = 64;
  g.fillStyle = cardBg; roundRect(g, pad, pad, W - pad*2, H - pad*2, 40); g.fill();
  g.textAlign = 'left';
  g.fillStyle = fg;
  g.font = 'bold 56px system-ui, -apple-system, "PingFang TC", sans-serif';
  g.fillText(t('weekly.title'), pad + 56, pad + 110);
  g.font = '26px system-ui, -apple-system, "PingFang TC", sans-serif';
  g.fillStyle = muted;
  g.fillText(t('weekly.weekOf', { from: st.from, to: st.to }), pad + 56, pad + 156);
  g.fillText(t('app.title'), pad + 56, pad + 194);
  let y = pad + 268;
  g.font = '30px system-ui, -apple-system, "PingFang TC", sans-serif';
  g.fillStyle = fg;
  // wrapText 回傳「行數」而非新 y 座標，要自己按行數推下一段位置
  const lineH = 42, maxLines = 2;
  const footerY = H - pad - 48; // 底部出品字基線
  const bottomLimit = footerY - 60; // 多少 y 以上要停（保留出品字空間）
  for(const l of weeklyInsightLines(st)){
    if(y + lineH > bottomLimit) break;
    const n = wrapText(g, '• ' + l.text, pad + 64, y, W - pad*2 - 128, lineH, maxLines);
    y += n * lineH + 16;
  }
  g.fillStyle = accent;
  g.font = 'bold 34px system-ui, -apple-system, "PingFang TC", sans-serif';
  g.textAlign = 'right';
  g.fillText(t('app.shortName'), W - pad - 56, footerY);
  // 左下角 QR：掃碼開啟網站（避開右側出品字）
  drawShareQr(g, pad + 56 + 156, H - pad - 34, 156, fg, cardBg, muted);
  showSharePreview(c.toDataURL('image/png'));
}
