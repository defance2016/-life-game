/* 06c-autoscore — 自動評分引擎（積極版）
 * 依近 30 天的打卡行動（子維度出現天數、習慣完成天數）與上次手動分數，
 * 算出 12 個子維度的建議分數，並可直接套用到評分滑桿。
 * 放在 06b-widgets.js 之後載入（會用到 currentSubs / renderQuadrants 等，限執行期呼叫）。 */

// ============ 自動評分（積極版）============
// 係數：活動佔 70%、上次手動分數佔 30%，每次最多跳 4 分（積極但避免一次爆衝到 10）
const AUTO_SCORE_DAYS = 30;
const AUTO_WEIGHT_ACTIVITY = 0.7;
const AUTO_WEIGHT_BASE = 0.3;
const AUTO_MAX_STEP = 4;

// 把某個子維度的「行動日」集合算出來：打卡 subs 有標它、或勾選了對應習慣的日期
function autoActionDatesBySub(){
  const cks = db.getCheckins() || [];
  const habits = db.getHabits() || [];
  // 習慣 id → 子維度 key（含 h.quad 兜底）
  const habitSub = new Map();
  habits.forEach(h => {
    let subKey = h.sub;
    if(!subKey && h.quad && QUAD_INDEX[h.quad] && QUAD_INDEX[h.quad].subs.length) subKey = QUAD_INDEX[h.quad].subs[0].key;
    if(subKey) habitSub.set(h.id, subKey);
  });
  const out = {};
  Object.keys(SUB_INDEX).forEach(k => { out[k] = new Set(); });
  cks.forEach(c => {
    const date = c.date;
    if(!date) return;
    (c.subs || []).forEach(k => { if(out[k]) out[k].add(date); });
    (c.habits || []).forEach(id => {
      const k = habitSub.get(id);
      if(k && out[k]) out[k].add(date);
    });
  });
  return out;
}

// 某子維度的平均心情（僅供情緒調節加權；沒有心情資料回 null）
function avgMoodIn(sinceDateStr){
  const cks = (db.getCheckins() || []).filter(c => c.date >= sinceDateStr && c.mood > 0);
  if(!cks.length) return null;
  return cks.reduce((a, c) => a + c.mood, 0) / cks.length;
}

// 計算單一子維度的建議分數
// 行動分 = 近 N 天行動天數 / N * 10（上限 10）
// 情緒調節另加權：avgMood（1-5）→ /5*10，取行動分與心情分各半（沒有心情就只用行動）
// 最後與上次手動分數混合（70% 活動 + 30% 基準），並限制單次跳幅 <= 4
function autoScoreFor(subKey, actionDates, base, moodAvg, hasAnyData){
  const since = sinceDate(AUTO_SCORE_DAYS - 1);
  const days = [...(actionDates[subKey] || [])].filter(d => d >= since).length;
  // 完全沒打卡資料（新使用者）→ 不建議任何變動，避免把所有分數從 5 壓到 2
  if(!hasAnyData){
    return { subKey, score: base, base, days: 0, activity: 0, reason: t('autoscore.noData', { n: AUTO_SCORE_DAYS }) };
  }
  let activity = Math.min(10, Math.round(days / AUTO_SCORE_DAYS * 10));
  if(subKey === 'mindEmotion' && moodAvg != null){
    const moodScore = Math.round(moodAvg / 5 * 10);
    activity = Math.round((activity + moodScore) / 2);
  }
  let suggest = Math.round(activity * AUTO_WEIGHT_ACTIVITY + base * AUTO_WEIGHT_BASE);
  // 積極又有上限：至少 1 分、最多跳 4
  suggest = Math.max(1, Math.min(10, suggest));
  suggest = Math.max(base - AUTO_MAX_STEP, Math.min(base + AUTO_MAX_STEP, suggest));
  return {
    subKey,
    score: suggest,
    base,
    days,
    activity,
    reason: days > 0 ? t('autoscore.reason', { days, n: AUTO_SCORE_DAYS }) : t('autoscore.noData', { n: AUTO_SCORE_DAYS }),
  };
}

// 回傳全部 12 子維度的建議：{ [subKey]: { score, base, days, activity, reason } }
function computeAutoScores(){
  const actionDates = autoActionDatesBySub();
  const since = sinceDate(AUTO_SCORE_DAYS - 1);
  const moodAvg = avgMoodIn(since);
  const hasAnyData = (db.getCheckins() || []).some(c => c.date >= since);
  const baseSubs = currentSubs || db.getLatestSubs();
  const out = {};
  Object.keys(SUB_INDEX).forEach(k => {
    const base = Number(baseSubs[k]) || 5;
    out[k] = autoScoreFor(k, actionDates, base, moodAvg, hasAnyData);
  });
  return out;
}

// 把建議分數套用到「全部」子維度滑桿（不直接寫 localStorage，使用者仍要按「保存評分」才存）
function applyAutoScores(){
  const sugg = computeAutoScores();
  Object.keys(sugg).forEach(k => {
    currentSubs[k] = sugg[k].score;
    const idx = SUB_INDEX[k];
    if(!idx) return;
    const val = document.getElementById(`sub-${idx.quad.key}-${k}-val`);
    if(val) val.textContent = sugg[k].score;
    const input = document.querySelector(`#subrow-${idx.quad.key}-${k} input[type=range]`);
    if(input) input.value = sugg[k].score;
  });
  // 重新計算象限分（保留滑桿上的值，只更新層級數字）
  currentScores = quadrantScores(currentSubs);
  QUADRANTS.forEach(q => {
    const el = document.getElementById(`quad-${q.key}-score`);
    if(el) el.textContent = currentScores[q.key];
  });
  markStale();
  updateRadarData();
  renderAutoScoreNote();
  log(t('autoscore.applied'));
}

// 畫出／更新評分區頂端的自動評分說明列（有幾個子維度的建議分與現況不同）
function renderAutoScoreNote(){
  const el = document.getElementById('autoScoreNote');
  if(!el) return;
  const sugg = computeAutoScores();
  const diffs = Object.keys(sugg).filter(k => sugg[k].score !== sugg[k].base).length;
  el.innerHTML = diffs
    ? `<b>${t('autoscore.title')}</b> ${t('autoscore.diffCount', { n: diffs, n2: AUTO_SCORE_DAYS })} <span class="auto-score-link" onclick="applyAutoScores()">${t('autoscore.applyAll')}</span>`
    : `<b>${t('autoscore.title')}</b> ${t('autoscore.inSync')}`;
}
