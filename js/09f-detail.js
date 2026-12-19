/* 09f-detail — 子維度詳情、問題詳情 / 實驗紀錄
 * 由 09d-issues.js 拆出；activeIssueId / pendingHabit 為本檔頂層狀態。
 * 注意：09d-issues.js 的 renderIssues() 會被本檔呼叫（函式提升，跨檔可調用）。 */

// ============ 子維度詳情（長按或點名稱） ============
function subScoreHistory(subKey){
  // 從所有 assessment 中抽出該子維度的分數序列
  return db.getAssessments()
    .map(a => ({ date: a.date, val: a.subs[subKey] }))
    .filter(x => x.val != null);
}
function openSubDetail(quadKey, subKey){
  const q = QUAD_INDEX[quadKey];
  const sub = q.subs.find(s => s.key === subKey);
  if(!sub) return;
  document.getElementById('subModalTitle').innerHTML = `<span style="color:${q.color}">${quadIcon(q, 18)} ${sub.name}</span>`;
  // 標題與正文統一以 --qc 傳遞象限色（子元素沿用 var(--qc)）
  document.getElementById('subModalTitle').style.setProperty('--qc', q.color);
  document.getElementById('subModalBody').style.setProperty('--qc', q.color);
  const hist = subScoreHistory(subKey);
  const val = currentSubs[subKey];
  const goal = db.get('subGoals', {})[subKey] || 0;
  const actions = subActionDates(subKey);
  const actionDays = [...actions].toSorted((a,b) => b.localeCompare(a));
  // 分數變化歷程
  const histHtml = hist.length
    ? `<div class="entry-list">${hist.toReversed().map(h => `<div class="entry-row"><span class="ed">${h.date}</span><span class="es" style="color:var(--qc)">${h.val}</span></div>`).join('')}</div>`
    : `<div class="subdetail-empty">${t('subdetail.emptyScore')}</div>`;
  // 行動日歷程
  const actHtml = actionDays.length
    ? `<div class="entry-list">${actionDays.map(d => `<div class="entry-row"><span class="ed">${d}</span><span class="es" style="color:var(--qc)">${t('subdetail.acted')}</span></div>`).join('')}</div>`
    : `<div class="subdetail-empty">${t('subdetail.emptyAction')}</div>`;
  // 相關徽章（依子維度所屬象限）
  const got = db.getBadges();
  const rel = BADGE_DEFS.filter(d =>
    (d.quad === quadKey) || (d.action && ACTION_MAP[d.action].sub === subKey));
  const chips = rel.length ? rel.map(d => {
    const on = !!got[d.code];
    return `<span class="chip badge-mini ${on ? 'on b-' + d.tier : ''}" title="${escapeHtml(d.desc)}"
      onclick="closeSubDetail();openBadgeWall()">${badgeIcon(d, 14)} ${escapeHtml(d.name)} ${tierChip(d)}${on ? '' : ' · ' + t('subdetail.locked')}</span>`;
  }).join('') : `<span class="subdetail-empty">${t('subdetail.noBadge')}</span>`;
  // 相關習慣
  const relHabits = db.getHabits().filter(h => h.sub === subKey || (h.quad === quadKey && !h.sub));
  const habitHtml = relHabits.length
    ? relHabits.map(h => `<div class="entry-row"><span class="ed">${escapeHtml(h.text)}</span><span class="es" style="color:${h.active?q.color:'#9ca3af'}">${h.active?t('subdetail.active'):t('subdetail.inactive')}</span></div>`).join('')
    : `<div class="subdetail-empty">${t('subdetail.noHabit')}</div>`;
  const goalTxt = goal
    ? t(recentActionCount(subKey) >= goal ? 'subdetail.goalReached' : 'subdetail.goalLine', { n: recentActionCount(subKey), goal })
    : t('subdetail.noGoal');
  document.getElementById('subModalBody').innerHTML = `
    <div style="display:flex;gap:16px;margin-bottom:6px">
      <div><div class="subdetail-sec" style="margin:0">${t('subdetail.curScore')}</div><div style="font-size:30px;font-weight:800;color:var(--qc)">${val}</div></div>
      <div><div class="subdetail-sec" style="margin:0">${t('subdetail.actionDays')}</div><div style="font-size:30px;font-weight:800;color:var(--qc)">${actions.size}</div></div>
      <div><div class="subdetail-sec" style="margin:0">${t('subdetail.scoreCount')}</div><div style="font-size:30px;font-weight:800;color:var(--qc)">${hist.length}</div></div>
    </div>
    <div class="chip-row" style="margin-bottom:6px">
      <span class="chip">${uiIcon('ch-mission', 14)} ${goalTxt}</span>
    </div>
    <div class="subdetail-sec">${t('subdetail.scoreHist')}</div>
    ${histHtml}
    <div class="subdetail-sec">${t('subdetail.actionHist')}</div>
    ${actHtml}
    <div class="subdetail-sec">${t('subdetail.badges')}</div>
    <div class="chip-row">${chips}</div>
    <div class="subdetail-sec">${t('subdetail.habits')}</div>
    ${habitHtml}`;
  document.getElementById('subModal').classList.add('open');
}
function closeSubDetail(){ document.getElementById('subModal').classList.remove('open'); }

// ============ 問題詳情 / 實驗紀錄 ============
let activeIssueId = null;
function openIssueModal(id){
  activeIssueId = id;
  renderIssueModal();
  document.getElementById('issueModal').classList.add('open');
}
function closeIssueModal(){
  document.getElementById('issueModal').classList.remove('open');
  activeIssueId = null;
}
function renderIssueModal(){
  const it = db.getIssues().find(x => x.id === activeIssueId);
  if(!it) { closeIssueModal(); return; }
  const q = QUAD_INDEX[it.quad];
  document.getElementById('modalTitle').textContent = it.text;
  const exps = it.experiments || [];
  const VERDICTS = [
    { k:'effective', ico:'verdict-effective', label: t('exp.verdictEffective') },
    { k:'ineffective', ico:'verdict-ineffective', label: t('exp.verdictIneffective') },
    { k:'pending', ico:'verdict-pending', label: t('exp.verdictPending') },
  ];
  const nEff = exps.filter(e => e.verdict === 'effective').length;
  const nIneff = exps.filter(e => e.verdict === 'ineffective').length;
  const statLine = exps.length ? `<div class="issue-meta" style="margin-bottom:10px">${t('exp.stat', { n: exps.length, e: nEff, i: nIneff })}</div>` : '';
  const verdictLabel = (v) => (VERDICTS.find(x => x.k === v) || {}).label || '';
  const expHtml = exps.length
    ? exps.map(e => {
        const sec = (label, val) => val ? `<div class="exp-sec"><b>${label}</b><span>${escapeHtml(val)}</span></div>` : '';
        const vBtns = VERDICTS.map(v => `<span class="verdict-btn ${e.verdict === v.k ? 'active-' + v.k : ''}" onclick="setVerdict(${it.id},${e.id},'${v.k}')">${uiIcon(v.ico, 14)} ${v.label}</span>`).join('');
        const toHabit = e.verdict === 'effective' && e.steps
          ? `<span class="exp-tohabit ${e.habitId ? 'done' : ''}" onclick="${e.habitId ? '' : `makeHabit(${it.id},${e.id})`}">${e.habitId ? t('exp.habitDone') : t('exp.makeHabit')}</span>`
          : '';
        return `<div class="exp-card">
          <div class="exp-date"><span>${e.date}${e.verdict ? ` · <span style="color:#475569;font-weight:700">${verdictLabel(e.verdict)}</span>` : ''}</span><span class="exp-del" onclick="deleteExperiment(${it.id},${e.id})" title="${t('issue.delete')}">✕</span></div>
          ${sec(t('exp.hypothesis'), e.hypothesis)}${sec(t('exp.steps'), e.steps)}${sec(t('exp.result'), e.result)}${sec(t('exp.conclusion'), e.conclusion)}
          <div class="verdict-row"><span class="vhint">${t('exp.verdictHint')}</span>${vBtns}</div>
          ${toHabit}
        </div>`;
      }).join('')
    : `<div class="exp-empty">${t('exp.empty')}</div>`;
  document.getElementById('modalBody').innerHTML = `
    <div class="modal-quad">${q ? `<span class="issue-quad-badge" style="background:${q.color}">${quadIcon(q, 12)} ${q.name}</span>` : `<span class="issue-quad-badge" style="background:#cbd5e1">${t('issue.uncategorized')}</span>`}${it.done ? ` <span style="color:#16a34a;font-weight:700;font-size:12px">${t('issue.resolved')}</span>` : ''}</div>
    <button class="btn btn-secondary" style="margin-bottom:12px" onclick="shareIssueImage(${it.id})">${t('issue.share')}</button>
    ${statLine}
    <div class="exp-form">
      <h4>${t('exp.formTitle')}</h4>
      <div class="exp-field"><label>${t('exp.hypoLabel')}</label><textarea id="expHypo" rows="2" placeholder="${t('exp.hypoPh')}"></textarea></div>
      <div class="exp-field"><label>${t('exp.stepsLabel')}</label><textarea id="expSteps" rows="2" placeholder="${t('exp.stepsPh')}"></textarea></div>
      <div class="exp-field"><label>${t('exp.resultLabel')}</label><textarea id="expResult" rows="2" placeholder="${t('exp.resultPh')}"></textarea></div>
      <div class="exp-field"><label>${t('exp.conclLabel')}</label><textarea id="expConcl" rows="2" placeholder="${t('exp.conclPh')}"></textarea></div>
      <button class="btn btn-primary" style="margin-top:6px" onclick="saveExperiment(${it.id})">${t('exp.submit')}</button>
    </div>
    <div class="exp-list">${expHtml}</div>`;
}
function saveExperiment(issueId){
  const get = (id) => (document.getElementById(id)?.value || '').trim();
  const exp = { hypothesis: get('expHypo'), steps: get('expSteps'), result: get('expResult'), conclusion: get('expConcl') };
  if(!exp.hypothesis && !exp.steps && !exp.result && !exp.conclusion){ log(t('log.expEmpty')); return; }
  db.addExperiment(issueId, exp);
  renderIssueModal();
  renderIssues();
  log(t('log.expSaved'));
  checkAndUnlockBadges();
}
function deleteExperiment(issueId, expId){
  db.removeExperiment(issueId, expId);
  renderIssueModal();
  renderIssues();
  log(t('log.expDeleted'));
}
// 標記實驗結論：有效 / 無效 / 待觀察（再點一次取消）
function setVerdict(issueId, expId, verdict){
  const it = db.getIssues().find(x => x.id === issueId);
  const e = (it.experiments || []).find(x => x.id === expId);
  const next = e && e.verdict === verdict ? '' : verdict;
  db.updateExperiment(issueId, expId, { verdict: next });
  renderIssueModal();
  renderIssues();
  checkAndUnlockBadges();
}
// 把有效實驗的步驟轉成習慣（歸屬問題的象限／子維度）
// 若問題未分類，先彈窗選一個子維度，確保之後打卡勾選時能自動關聯
let pendingHabit = null; // { issueId, expId, text, quad }
function makeHabit(issueId, expId){
  const it = db.getIssues().find(x => x.id === issueId);
  const e = (it.experiments || []).find(x => x.id === expId);
  if(!it || !e) return;
  const text = e.steps || e.hypothesis || it.text;
  if(it.quad){ finishMakeHabit(issueId, expId, text, it.quad, null); return; }
  pendingHabit = { issueId, expId, text, quad: null };
  openHabitSubPicker();
}
function finishMakeHabit(issueId, expId, text, quad, sub){
  const habit = db.addHabit({ text, quad: quad || null, sub: sub || null, fromIssue: (db.getIssues().find(x => x.id === issueId) || {}).text });
  db.updateExperiment(issueId, expId, { habitId: habit[0].id });
  closeHabitSubPicker();
  renderIssueModal();
  renderIssues();
  renderHabits();
  renderHabitList();
  log(sub ? t('log.habitAddedSub') : t('log.habitAdded'));
  checkAndUnlockBadges();
}
function openHabitSubPicker(){
  let mask = document.getElementById('habitSubMask');
  if(!mask){
    mask = document.createElement('div');
    mask.id = 'habitSubMask';
    mask.className = 'modal-mask';
    mask.style.zIndex = 60;
    mask.onclick = (ev)=>{ if(ev.target === mask) closeHabitSubPicker(); };
    document.body.appendChild(mask);
  }
  mask.innerHTML = `<div class="modal" style="max-width:460px">
    <div class="modal-head"><span class="modal-title">${t('habitpicker.title')}</span><span class="modal-close" onclick="closeHabitSubPicker()">✕</span></div>
    <div class="modal-body">
      <div style="font-size:13px;color:#6b7280;margin-bottom:10px">${t('habitpicker.hint')}</div>
      ${QUADRANTS.map(q => `<div class="tag-group" style="margin-bottom:8px;--qc:${q.color}">
        <span class="group-label" style="color:var(--qc)">${quadIcon(q, 14)}</span>
        ${q.subs.map(s => `<span class="tag sub-tag" style="color:var(--qc)"
          onclick="pickHabitSub('${s.key}')">${s.short}</span>`).join('')}
      </div>`).join('')}
      <button class="btn btn-secondary" onclick="skipHabitSub()">${t('habitpicker.skip')}</button>
    </div>
  </div>`;
  mask.classList.add('open');
}
function closeHabitSubPicker(){
  const mask = document.getElementById('habitSubMask');
  if(mask) mask.classList.remove('open');
  pendingHabit = null;
}
function pickHabitSub(subKey){
  if(!pendingHabit) return;
  const q = SUB_INDEX[subKey] ? SUB_INDEX[subKey].quad : null;
  const { issueId, expId, text } = pendingHabit;
  finishMakeHabit(issueId, expId, text, q ? q.key : null, subKey);
}
function skipHabitSub(){
  if(!pendingHabit) return;
  const { issueId, expId, text } = pendingHabit;
  finishMakeHabit(issueId, expId, text, null, null);
}
// 切換問題所屬象限：未分類 → mind → body → spirit → voc → 未分類
function cycleIssueQuad(id){
  const it = db.getIssues().find(x => x.id === id);
  const order = [null, ...DIM_ORDER];
  const next = order[(order.indexOf(it.quad) + 1) % order.length];
  db.updateIssue(id, { quad: next });
  renderIssues();
}
function addIssue(){
  const input = document.getElementById('issueInput');
  const text = input.value.trim();
  if(!text){ log(t('log.issueEmpty')); return; }
  db.addIssue(text, selectedIssueQuad);
  input.value = '';
  selectedIssueQuad = null;
  renderIssueQuads();
  renderIssues();
  renderReview();
  log(t('log.issueAdded'));
  checkAndUnlockBadges();
}
function toggleIssue(id){
  const it = db.getIssues().find(x => x.id === id);
  db.updateIssue(id, { done: !it.done });
  renderIssues();
  renderReview();
}
function deleteIssue(id){
  db.removeIssue(id);
  renderIssues();
  renderReview();
  log(t('log.issueDeleted'));
}
function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

