/* 09d-issues — 問題追蹤、實驗時間軸、每日提醒、願景
 * 由 09-log.js 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。 */

// ============ 問題追蹤 ============
// HUMAN 3.0：以「問題」驅動實驗。每個問題可關聯到一個象限。
let selectedIssueQuad = null;

function renderIssueQuads(){
  const el = document.getElementById('issueQuads');
  el.innerHTML = QUADRANTS.map(q => `
    <span class="quad-pill ${selectedIssueQuad === q.key ? 'active' : ''}" style="color:${q.color}"
      data-quad="${q.key}" onclick="pickIssueQuad('${q.key}')">${quadIcon(q, 14)} ${q.short}</span>`).join('');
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
    const badge = q ? `<span class="issue-quad-badge" style="background:${q.color}" onclick="event.stopPropagation();cycleIssueQuad(${it.id})" title="${t('issue.switchQuad')}">${quadIcon(q, 12)} ${q.short}</span> ` : `<span class="issue-quad-badge" style="background:#cbd5e1" onclick="event.stopPropagation();cycleIssueQuad(${it.id})" title="${t('issue.assignQuad')}">${t('issue.uncategorized')}</span> `;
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
    const qTag = ev.quad ? `<span style="font-size:11px;font-weight:700;color:${ev.color};margin-left:6px;display:inline-flex;align-items:center;gap:2px">${quadIcon(ev.quad, 12)}${ev.quad.short}</span>` : '';
    const click = ev.issueId ? ` onclick="openIssueModal(${ev.issueId})"` : '';
    html += `<div class="tl-item" style="color:${ev.color}"${click}>
      <span class="tl-kind ${kcls}">${klabel}</span>${qTag}
      <div class="tl-title">${escapeHtml(ev.title)}</div>
      <div class="tl-sub">${escapeHtml(ev.sub)}</div>
    </div>`;
  });
  el.innerHTML = html;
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
