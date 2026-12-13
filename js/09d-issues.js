/* 09d-issues — 問題追蹤、實驗時間軸、個人資料、子維度/問題詳情、提醒、願景
 * 由 09-log.js 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。 */

// ============ 問題追蹤 ============
// HUMAN 3.0：以「問題」驅動實驗。每個問題可關聯到一個象限。
let selectedIssueQuad = null;

function renderIssueQuads(){
  const el = document.getElementById('issueQuads');
  el.innerHTML = QUADRANTS.map(q => `
    <span class="quad-pill ${selectedIssueQuad === q.key ? 'active' : ''}" style="color:${q.color}"
      data-quad="${q.key}" onclick="pickIssueQuad('${q.key}')">${q.icon} ${q.short}</span>`).join('');
}
function pickIssueQuad(key){
  selectedIssueQuad = (selectedIssueQuad === key) ? null : key;
  renderIssueQuads();
}
function renderIssues(){
  const el = document.getElementById('issueList');
  const list = db.getIssues();
  if(list.length === 0){ el.innerHTML = `<div class="issue-empty">${t('issue.empty')}</div>`; renderTimeline(); return; }
  el.innerHTML = list.map(it => {
    const q = QUAD_INDEX[it.quad];
    const badge = q ? `<span class="issue-quad-badge" style="background:${q.color}" onclick="event.stopPropagation();cycleIssueQuad(${it.id})" title="${t('issue.switchQuad')}">${q.icon} ${q.short}</span> ` : `<span class="issue-quad-badge" style="background:#cbd5e1" onclick="event.stopPropagation();cycleIssueQuad(${it.id})" title="${t('issue.assignQuad')}">${t('issue.uncategorized')}</span> `;
    const expCount = (it.experiments || []).length;
    const expTag = expCount ? t('issue.expCount', { n: expCount }) : '';
    return `
    <div class="issue-item ${it.done ? 'done' : ''}" onclick="openIssueModal(${it.id})">
      <div class="issue-check" onclick="event.stopPropagation();toggleIssue(${it.id})">${it.done ? '✓' : ''}</div>
      <div class="issue-main">
        <div class="issue-q">${escapeHtml(it.text)}</div>
        <div class="issue-meta">${badge}${t('issue.createdAt', { date: it.created })}${it.done ? ' · ' + t('issue.resolved') : ''}${expTag}</div>
      </div>
      <span class="issue-del" title="${t('issue.delete')}" onclick="event.stopPropagation();deleteIssue(${it.id})">✕</span>
    </div>`;
  }).join('');
  renderTimeline();
}

// ============ 問題 → 實驗 → 學習 時間軸 ============
// 把問題、每支實驗、轉成的習慣組成時間軸事件，依日期分組，最近的在上
function renderTimeline(){
  const el = document.getElementById('timeline');
  if(!el) return;
  const issues = db.getIssues();
  const habits = db.getHabits ? db.getHabits() : [];
  const events = [];
  issues.forEach(it => {
    const q = QUAD_INDEX[it.quad];
    const color = q ? q.color : '#94a3b8';
    events.push({ date: it.created, kind: 'issue', color, quad: q, issueId: it.id,
      title: it.text, sub: it.done ? t('tl.resolved') : t('tl.inProgress') + ((it.experiments||[]).length ? t('tl.expCount', { n: it.experiments.length }) : '') });
    (it.experiments || []).forEach(e => {
      const vmap = { effective: '✅ ' + t('exp.verdictEffective'), ineffective: '❌ ' + t('exp.verdictIneffective'), pending: '⏳ ' + t('exp.verdictPending') };
      events.push({ date: e.date, kind: 'exp', color, quad: q, issueId: it.id,
        title: e.hypothesis || e.steps || t('tl.expPlaceholder'),
        sub: (vmap[e.verdict] ? vmap[e.verdict] + ' · ' : '') + t('tl.fromIssue', { q: it.text }) });
    });
  });
  habits.forEach(h => {
    if(!h.fromIssue) return;
    const q = QUAD_INDEX[h.quad];
    events.push({ date: h.created, kind: 'learn', color: q ? q.color : '#94a3b8', quad: q, issueId: null,
      title: h.text, sub: t('tl.habitFrom', { q: h.fromIssue }) });
  });
  if(events.length === 0){ el.innerHTML = `<div class="tl-empty">${t('tl.empty')}</div>`; return; }
  // 新 → 舊
  events.sort((a,b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  const KIND = { issue:['tl-k-issue', t('tl.kIssue')], exp:['tl-k-exp', t('tl.kExp')], learn:['tl-k-learn', t('tl.kLearn')] };
  let html = '';
  let curDate = null;
  events.forEach(ev => {
    if(ev.date !== curDate){ curDate = ev.date; html += `<div class="tl-date">${ev.date}</div>`; }
    const [kcls, klabel] = KIND[ev.kind];
    const qTag = ev.quad ? `<span style="font-size:11px;font-weight:700;color:${ev.color};margin-left:6px">${ev.quad.icon}${ev.quad.short}</span>` : '';
    const click = ev.issueId ? ` onclick="openIssueModal(${ev.issueId})"` : '';
    html += `<div class="tl-item" style="color:${ev.color}"${click}>
      <span class="tl-kind ${kcls}">${klabel}</span>${qTag}
      <div class="tl-title">${escapeHtml(ev.title)}</div>
      <div class="tl-sub">${escapeHtml(ev.sub)}</div>
    </div>`;
  });
  el.innerHTML = html;
}

// ============ 個人資料 / Header 人生進度 ============
// 預期壽命可設定（預設 100 年），用來計算人生進度百分比
const DEFAULT_LIFE_EXPECTANCY = 100;
function lifeExpectancy(){
  const v = Number(getProfile().lifeExpectancy);
  return v > 0 && isFinite(v) ? Math.min(150, Math.max(1, v)) : DEFAULT_LIFE_EXPECTANCY;
}
function getProfile(){ return db.get('profile', { name:'', birth:'', mission:'' }); }
function ageInfo(){
  const p = getProfile();
  if(!p.birth) return null;
  const b = new Date(p.birth + 'T00:00:00');
  if(isNaN(b.getTime())) return null;
  const now = new Date();
  const ms = now - b;
  if(ms < 0) return null;
  const years = ms / (365.2425 * 24 * 3600 * 1000);
  return { years, age: Math.floor(years), pct: Math.min(100, years / lifeExpectancy() * 100) };
}
function renderHeader(){
  const p = getProfile();
  const hello = document.getElementById('hello');
  const bar = document.getElementById('lifebar');
  const info = ageInfo();
  const name = (p.name || '').trim();
  if(!name && !info){
    hello.textContent = t('header.helloEmpty');
    bar.classList.add('lifebar-hide');
    return;
  }
  const parts = [];
  parts.push(name ? t('header.hiName', { name: escapeHtml(name) }) : t('header.hi'));
  if(info) parts.push(t('header.agePct', { age: info.age, pct: Math.floor(info.pct) }));
  hello.innerHTML = parts.join(' · ');
  const missionEl = document.getElementById('headerMission');
  if(missionEl){
    const mission = (p.mission || '').trim();
    missionEl.textContent = mission;
    missionEl.style.display = mission ? 'block' : 'none';
  }
  if(info){
    bar.classList.remove('lifebar-hide');
    bar.innerHTML = `<i style="width:${info.pct.toFixed(1)}%"></i>`;
    bar.title = t('header.lifebarTitle', { y: info.years.toFixed(1), e: lifeExpectancy() });
  } else {
    bar.classList.add('lifebar-hide');
  }
}
function saveProfileField(key, val){
  const p = getProfile();
  p[key] = val;
  db.set('profile', p);
  renderHeader();
  renderProfileNote();
  if (key === 'mission') checkAndUnlockBadges();
}
function renderProfileNote(partial){
  const p = getProfile();
  const note = document.getElementById('profNote');
  if(!note) return;
  // 三個下拉只選了一部分（例如只選了年）：提醒還缺什麼，而不是顯示「未填生日」
  if(partial && !p.birth){
    const y = document.getElementById('profBirthY').value;
    const m = document.getElementById('profBirthM').value;
    const d = document.getElementById('profBirthD').value;
    note.textContent = (y || m || d) ? t('profileNote.partialBirth') : t('profileNote.needBirth');
    return;
  }
  const info = ageInfo();
  if(info) note.textContent = t('profileNote.done', { y: info.years.toFixed(1), d: Math.round(info.years * 365.25), left: Math.max(0, lifeExpectancy() - info.age), e: lifeExpectancy() });
  else if(!p.birth) note.textContent = t('profileNote.needBirth');
  else if(isNaN(new Date(p.birth + 'T00:00:00').getTime())) note.textContent = t('profileNote.badDate');
  else note.textContent = t('profileNote.futureDate');
}
function initProfile(){
  const p = getProfile();
  document.getElementById('profName').value = p.name || '';
  fillBirthSelects(p.birth || '');
  document.getElementById('profMission').value = p.mission || '';
  document.getElementById('profLifeExpect').value = p.lifeExpectancy || '';
  renderHeader();
  renderProfileNote();
}

// 生日拆成三段下拉。儲存格式仍是 YYYY-MM-DD，所以 ageInfo/匯入備份等下游邏輯完全不變。
const BIRTH_YEAR_MIN = 1900;

function monthNames(){
  // 用 Intl 依目前語言產生月名，免在字典裡塞 24 條字串
  const fmt = new Intl.DateTimeFormat(LANG === 'en' ? 'en' : 'zh-Hant', { month: 'long' });
  return Array.from({ length: 12 }, (_, i) => fmt.format(new Date(2020, i, 1)));
}

function daysInMonth(y, m){
  // m 為 1-12；new Date(y, m, 0) 取上個月最后一天
  return new Date(y, m, 0).getDate();
}

function fillSelect(el, items, placeholder){
  const frag = document.createDocumentFragment();
  if(placeholder){
    const o = document.createElement('option');
    o.value = ''; o.textContent = placeholder;
    frag.appendChild(o);
  }
  items.forEach(({ value, label }) => {
    const o = document.createElement('option');
    o.value = String(value); o.textContent = label;
    frag.appendChild(o);
  });
  el.replaceChildren(frag);
}

// 重建日下拉：天數随年月改變（2 月、30/31 天），且不能選到今天以後。
function refreshBirthDays(y, m, currentDay){
  const dayEl = document.getElementById('profBirthD');
  if(!dayEl) return;
  const maxDay = (y && m) ? daysInMonth(y, m) : 31;
  const todayDate = new Date();
  const sameMonthToday = !!y && !!m
    && todayDate.getFullYear() === Number(y)
    && todayDate.getMonth() + 1 === Number(m);
  // 選到「今年的本月」時，只列到今天；否則列到月底
  const limit = sameMonthToday ? todayDate.getDate() : maxDay;
  const items = [];
  for(let d = 1; d <= limit; d++) items.push({ value: d, label: String(d) });
  fillSelect(dayEl, items, t('profile.birthPick'));
  if(currentDay && currentDay <= limit) dayEl.value = String(currentDay);
  refreshBirthMonths(y);
}

// 年選到今年時，未來的月份不該能選（否則會出現「今年下個月」這種不可能生日）。
function refreshBirthMonths(y){
  const mEl = document.getElementById('profBirthM');
  if(!mEl) return;
  const todayDate = new Date();
  const isThisYear = Number(y) === todayDate.getFullYear();
  const maxMonth = isThisYear ? todayDate.getMonth() + 1 : 12;
  const keep = mEl.value;
  fillSelect(mEl, monthNames().slice(0, maxMonth).map((name, i) => ({ value: i + 1, label: name })), t('profile.birthPick'));
  if(keep && Number(keep) <= maxMonth) mEl.value = keep;
}

function fillBirthSelects(birth){
  const [by, bm, bd] = (birth || '').split('-');
  const thisYear = new Date().getFullYear();
  const years = [];
  for(let y = thisYear; y >= BIRTH_YEAR_MIN; y--) years.push({ value: y, label: String(y) });
  fillSelect(document.getElementById('profBirthY'), years, t('profile.birthPick'));
  fillSelect(document.getElementById('profBirthM'), monthNames().map((name, i) => ({ value: i + 1, label: name })), t('profile.birthPick'));
  document.getElementById('profBirthY').value = by || '';
  document.getElementById('profBirthM').value = bm ? String(Number(bm)) : '';
  refreshBirthDays(by, bm, bd ? Number(bd) : 0);
}

function onBirthChange(){
  const y = document.getElementById('profBirthY').value;
  const m = document.getElementById('profBirthM').value;
  const dEl = document.getElementById('profBirthD');
  const prevD = dEl.value;
  refreshBirthDays(y, m, prevD);
  if(!y || !m || !dEl.value){
    // 只選了一部分：不清掉已存的出生日，只提醒還缺什麼
    renderProfileNote(true);
    return;
  }
  const iso = `${y}-${String(m).padStart(2,'0')}-${String(dEl.value).padStart(2,'0')}`;
  // 選到未來（例如今年選了本月的未到日期）：不存，直接說明原因。
  // 不能交給 renderProfileNote()：它對「沒存檔生日」一律回 needBirth，
  // 而未來日期本來就不會被寫進 p.birth，branch futureDate 永遠走不到。
  if(iso > today()){
    document.getElementById('profNote').textContent = t('profileNote.futureDate');
    return;
  }
  saveProfileField('birth', iso);
}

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
  document.getElementById('subModalTitle').innerHTML = `<span style="color:${q.color}">${q.icon} ${sub.name}</span>`;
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
      onclick="closeSubDetail();openBadgeWall()">${d.ico} ${escapeHtml(d.name)} ${tierChip(d)}${on ? '' : ' · ' + t('subdetail.locked')}</span>`;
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
      <span class="chip">🎯 ${goalTxt}</span>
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
    { k:'effective', ico:'✅', label: t('exp.verdictEffective') },
    { k:'ineffective', ico:'❌', label: t('exp.verdictIneffective') },
    { k:'pending', ico:'⏳', label: t('exp.verdictPending') },
  ];
  const nEff = exps.filter(e => e.verdict === 'effective').length;
  const nIneff = exps.filter(e => e.verdict === 'ineffective').length;
  const statLine = exps.length ? `<div class="issue-meta" style="margin-bottom:10px">${t('exp.stat', { n: exps.length, e: nEff, i: nIneff })}</div>` : '';
  const verdictLabel = (v) => (VERDICTS.find(x => x.k === v) || {}).label || '';
  const expHtml = exps.length
    ? exps.map(e => {
        const sec = (label, val) => val ? `<div class="exp-sec"><b>${label}</b><span>${escapeHtml(val)}</span></div>` : '';
        const vBtns = VERDICTS.map(v => `<span class="verdict-btn ${e.verdict === v.k ? 'active-' + v.k : ''}" onclick="setVerdict(${it.id},${e.id},'${v.k}')">${v.ico} ${v.label}</span>`).join('');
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
    <div class="modal-quad">${q ? `<span class="issue-quad-badge" style="background:${q.color}">${q.icon} ${q.name}</span>` : `<span class="issue-quad-badge" style="background:#cbd5e1">${t('issue.uncategorized')}</span>`}${it.done ? ` <span style="color:#16a34a;font-weight:700;font-size:12px">${t('issue.resolved')}</span>` : ''}</div>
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
        <span class="group-label" style="color:var(--qc)">${q.icon}</span>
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

// ============ 每日提醒 / PWA ============
let remindTimer = null;
function renderReminder(){
  const r = db.getReminder();
  document.getElementById('remindSwitch').classList.toggle('on', !!r.on);
  document.getElementById('remindTime').value = r.time || '21:00';
  const note = document.getElementById('remindNote');
  if(!('Notification' in window)){ note.textContent = t('reminder.unsupported'); }
  else if(Notification.permission === 'denied'){ note.textContent = t('reminder.denied'); }
  else if(r.on){ note.textContent = t('reminder.on', { time: r.time }); }
  else { note.textContent = t('reminder.offHint'); }
  scheduleReminder();
}
async function toggleReminder(){
  const r = db.getReminder();
  if(!r.on && 'Notification' in window && Notification.permission === 'default'){
    try { await Notification.requestPermission(); } catch(e){}
  }
  r.on = !r.on;
  db.setReminder(r);
  renderReminder();
}
function setRemindTime(v){
  const r = db.getReminder(); r.time = v; db.setReminder(r); renderReminder();
}
// 每分鐘檢查一次是否到提醒時間，一天只提醒一次
function scheduleReminder(){
  if(remindTimer) clearInterval(remindTimer);
  const r = db.getReminder();
  if(!r.on) return;
  remindTimer = setInterval(checkReminder, 60 * 1000);
  checkReminder();
}
function checkReminder(){
  const r = db.getReminder();
  if(!r.on) return;
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
  if(hhmm !== r.time) return;
  const todayStr = today();
  if(db.rawGet('reminderLast') === todayStr) return;
  if(db.getCheckins().some(c => c.date === todayStr)) return;
  db.rawSet('reminderLast', todayStr);
  const msg = t('reminder.body');
  if('Notification' in window && Notification.permission === 'granted'){
    try { new Notification(t('reminder.title'), { body: msg, icon: PWA_ICON }); } catch(e){}
  }
  log(t('log.reminder', { msg }));
}

// ============ 願景 ============
function initVision(){
  const v = db.getVision();
  const input = document.getElementById('vision');
  input.value = v;
  input.addEventListener('change', ()=>{
    db.setVision(input.value);
    log(t('log.visionSaved'));
    renderGuide();
    checkAndUnlockBadges();
  });
}
