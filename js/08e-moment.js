/* 08e-moment — 成就時刻（V3-C）：子維度突破門檻 → 彈層、本週最強/最弱象限高亮
 * 全前台、零後端。門檻狀態存 profile.moments，不新增 DATA_KEYS。 */
// ============ 成就時刻 ============
const MOMENT_THRESHOLDS = [6, 8, 9, 10];

// 記錄已慶祝的門檻：profile.moments = { subKey: 最高已慶祝分數 }
function momentStore(){
  const p = getProfile();
  return (p.moments && typeof p.moments === 'object' && !Array.isArray(p.moments)) ? p.moments : {};
}
function saveMomentStore(store){
  const p = getProfile();
  p.moments = store;
  db.set('profile', p);
}

// 儲存評分後呼叫：回傳本次觸發的成就彈層清單（由 showMomentToast 彈層顯示）
// 只在「分數上升跨越門檻」時觸發；分數下降不重設（避免反覆彈層打擾）
function checkSkillMoments(){
  const subs = db.getLatestSubs();
  const store = momentStore();
  let changed = false;
  const hits = [];
  Object.keys(SUB_INDEX).forEach(subKey => {
    const v = Number(subs[subKey]) || 0;
    const prev = Number(store[subKey]) || 0;
    const crossed = MOMENT_THRESHOLDS.filter(th => v >= th && prev < th);
    if(!crossed.length) return;
    const top = crossed[crossed.length - 1];
    // 一次只報最高那個門檻（避免連續彈 4 次）
    hits.push({ subKey, v, threshold: top });
    store[subKey] = top;
    changed = true;
  });
  if(changed) saveMomentStore(store);
  return hits;
}

// 儲存評分後呼叫：若有新跨過門檻則彈層（供 saveScores 包裝器一行呼叫）
function checkSkillMomentsAndToast(){
  const hits = checkSkillMoments();
  if(hits.length) showMomentToast(hits);
}

// 本週最強 / 最弱象限（用於彈層與今日頁高亮）
function weeklyExtremes(){
  const { from, to } = weekRange(7);
  const ass = assessmentsIn(from, to);
  const avg = avgQuadScores(ass);
  const scores = {};
  QUADRANTS.forEach(q => { scores[q.key] = quadAvgSafe(avg, q.key); });
  let weak = DIM_ORDER[0], strong = DIM_ORDER[0];
  DIM_ORDER.forEach(k => {
    if(scores[k] < scores[weak]) weak = k;
    if(scores[k] > scores[strong]) strong = k;
  });
  return { weak, strong, scores };
}

// 今日頁：把最強 / 最弱象限在分數卡上加高亮
function renderQuadHighlight(){
  const ex = weeklyExtremes();
  ['mind','body','spirit','voc'].forEach(k => {
    const el = document.getElementById('sv-' + k);
    if(!el) return;
    const card = el.closest('.score-item');
    if(!card) return;
    card.classList.toggle('strong', k === ex.strong);
    card.classList.toggle('weak', k === ex.weak);
    card.title = k === ex.strong
      ? t('moment.strongest', { q: QUAD_INDEX[k].name, v: ex.scores[k] })
      : k === ex.weak
        ? t('moment.weakest', { q: QUAD_INDEX[k].name, v: ex.scores[k] })
        : '';
  });
}

// 成就彈層：序列顯示 hits（可多個），顯示完再顯示本週極值
let momentQueue = [];
let momentOpenFlag = false;
function showMomentToast(hits){
  if(hits && hits.length) momentQueue.push(...hits);
  if(!momentOpenFlag) flushMomentToast();
}
function flushMomentToast(){
  if(!momentQueue.length){
    const open = document.getElementById('momentMask');
    if(open) open.classList.remove('open');
    momentOpenFlag = false;
    return;
  }
  momentOpenFlag = true;
  const hit = momentQueue[0];
  const idx = SUB_INDEX[hit.subKey];
  if(!idx){ momentQueue.shift(); flushMomentToast(); return; }
  const q = idx.quad, sub = idx.sub;
  let mask = document.getElementById('momentMask');
  if(!mask){
    mask = document.createElement('div');
    mask.id = 'momentMask';
    mask.className = 'modal-mask moment-mask';
    mask.style.zIndex = 118;
    mask.onclick = (e) => { if(e.target === mask) nextMomentToast(); };
    document.body.appendChild(mask);
  }
  mask.innerHTML = `<div class="modal moment-modal">
    <div class="moment-body">
      <div class="moment-kicker">${t('moment.kicker')}</div>
      <div class="moment-ico" style="color:${q.color}">${quadIcon(q, 48)}</div>
      <div class="moment-name">${escapeHtml(sub.name)}</div>
      <div class="moment-desc" style="color:${q.color}">${t('moment.threshold', { sub: escapeHtml(sub.name), v: hit.v })}</div>
      <button class="btn btn-primary" onclick="nextMomentToast()">${t('moment.continue')}</button>
      <div class="moment-left">${momentQueue.length > 1 ? '+' + (momentQueue.length - 1) : ''}</div>
    </div>
  </div>`;
  mask.classList.add('open');
}
function nextMomentToast(){
  momentQueue.shift();
  flushMomentToast();
}
