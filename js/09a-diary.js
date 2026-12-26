/* 09a-diary — 日記列表、里程碑等級、徽章牆
 * 由 09-log.js 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。
 * 注意：diaryFilter / diaryLimit / diaryQueryTimer / badgeToastQueue 是本檔頂層狀態。 */

// ============ 日記列表 ============
function renderDiary(){
  const el = document.getElementById('diaryList');
  const all = db.getCheckins().toReversed();
  if(!all.length){ el.innerHTML=`<div style="color:#9ca3af;font-size:14px">${t('diary.empty')}</div>`; return; }
  // 子維度 key → {name, color} 查表
  const subMap = {};
  Object.keys(SUB_INDEX).forEach(k => { const { quad, sub } = SUB_INDEX[k]; subMap[k] = { name: sub.short, color: quad.color }; });
  // 篩選：全部 / 有寫日記 / 含特定象限行動
  const f = diaryFilter;
  let list = all;
  if (f.mode === 'entry') list = all.filter(c => (c.entry || '').trim());
  else if (f.mode === 'quad' && f.quad) {
    const q = QUAD_INDEX[f.quad];
    const keys = new Set(q.subs.map(s => s.key));
    list = all.filter(c => (c.subs || []).some(k => keys.has(k)));
  }
  if (f.q) {
    const kw = f.q.toLowerCase();
    list = list.filter(c => {
const subNames = (c.subs || []).map(k => subMap[k] ? subMap[k].name : k).join(' ');
return (c.entry || '').toLowerCase().includes(kw) || c.date.includes(kw) || subNames.toLowerCase().includes(kw);
    });
  }
  const shown = list.slice(0, diaryLimit);
  const filterBar = `
    <div class="diary-filters">
<div class="df-chips">
  <span class="df-chip ${f.mode==='all'?'active':''}" onclick="setDiaryFilter('all')">${t('diary.filterAll', { n: all.length })}</span>
  <span class="df-chip ${f.mode==='entry'?'active':''}" onclick="setDiaryFilter('entry')">${t('diary.filterEntry')}</span>
  ${QUADRANTS.map(q => `<span class="df-chip ${f.mode==='quad'&&f.quad===q.key?'active':''}" style="--c:${q.color}" onclick="setDiaryFilter('quad','${q.key}')">${quadIcon(q, 14)}</span>`).join('')}
</div>
<input class="df-search" placeholder="${t('diary.searchPh')}" value="${escapeHtml(f.q || '')}" oninput="setDiaryQuery(this.value)">
    </div>`;
  if (!list.length) {
    el.innerHTML = filterBar + `<div style="color:#9ca3af;font-size:14px">${t('diary.noMatch')}</div>`;
    return;
  }
  el.innerHTML = filterBar + shown.map(c=>{
    const mood = moodIcon(c.mood, 14);
    const subs = (c.subs || []).map(k => subMap[k] ? `<span style="color:${subMap[k].color};font-weight:600">${subMap[k].name}</span>` : `<span style="color:#9ca3af">${escapeHtml(String(k))}</span>`).join(' · ');
    const tagLine = subs;
    // 當天達成的策略組合
    const syn = synergiesOf(c);
    return `<div class="diary-item">
<div class="date">${c.date} ${mood}${syn.length ? ` <span style="color:#0f766e;font-size:11px">${t('diary.syn', { names: syn.map(s=>s.name).join(' / '), xp: syn.reduce((a,s)=>a+s.xp,0) })}</span>` : ''}</div>
<div class="text">${escapeHtml(c.entry || t('diary.noEntry'))}</div>
${tagLine ? `<div style="font-size:11px;color:#9ca3af;margin-top:2px">${tagLine}</div>` : ''}
    </div>`;
  }).join('')
    + (list.length > shown.length
? `<div class="diary-more" onclick="loadMoreDiary()">${t('diary.more', { n: list.length - shown.length })}</div>`
: `<div class="diary-count">${f.mode!=='all'||f.q ? t('diary.countFiltered', { n: list.length }) : t('diary.count', { n: list.length })}</div>`);
}

// 日記篩選 / 分頁狀態
let diaryFilter = { mode:'all', quad:null, q:'' };
let diaryLimit = 12;
function setDiaryFilter(mode, quad){
  if (mode === diaryFilter.mode && (!quad || quad === diaryFilter.quad)) { mode = 'all'; quad = null; }
  diaryFilter = { ...diaryFilter, mode, quad: quad || null };
  diaryLimit = 12;
  renderDiary();
}
let diaryQueryTimer = null;
function setDiaryQuery(v){
  clearTimeout(diaryQueryTimer);
  diaryQueryTimer = setTimeout(() => {
    diaryFilter.q = v;
    diaryLimit = 12;
    renderDiary();
    const inp = document.querySelector('.df-search');
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }, 250);
}
function loadMoreDiary(){ diaryLimit += 12; renderDiary(); }

// ============ 里程碑：等級 + 徽章牆 ============
// 舊版只畫連續天數；現在等級看累計 XP、徽章看瞬時成就，兩者獨立觸發。
function currentStreak(){
  return streakInfo().streak;
}
function tierChip(def){
  const tier = TIERS[def.tier] || TIERS.copper;
  return `<span class="tier tier-${def.tier}">${tier.name}</span>`;
}
function renderBadges(){
  const el = document.getElementById('badgeList');
  if(!el) return;
  const prog = computeProgress();
  const badges = prog.badges;
  const pct = Math.round(prog.unlockedCount / prog.totalCount * 100);
  const head = `
    <div class="badge-wall-head">
<div>
  <div class="bwh-title">${uiIcon('badge-all4', 14)} ${t('badge.unlocked', { n: prog.unlockedCount, total: prog.totalCount })}</div>
  <div class="bwh-sub">${t('badge.wallSub')}</div>
</div>
<div class="bwh-pct">${pct}%</div>
    </div>
    <div class="bwh-bar"><i style="width:${pct}%"></i></div>`;
  // 各象限等級
  const lvRow = `<div class="quad-level-row">${QUADRANTS.map(q => {
    const ql = prog.quadLevels[q.key];
    const hint = ql.nextTh != null ? t('quadlevel.need', { d: ql.remain }) : t('quadlevel.max');
    return `<span class="ql-pill" style="border-color:${q.color};color:${q.color}" title="${t('quadlevel.title', { name: q.name, d: ql.count, hint })}"` + `">
${quadIcon(q, 14)} Lv${ql.lv}<em>${t('quadlevel.days', { d: ql.count })}</em></span>`;
  }).join('')}</div>`;
  const guideEmpty = (!prog.unlockedCount && !prog.stats.valid.length)
    ? `<div class="badge-wall-empty">${t('badge.wallEmpty')}</div>` : '';
  const groups = BADGE_GROUPS.map(g => {
    const defs = BADGE_DEFS.filter(d => badgeGroupOf(d) === g.key);
    if(!defs.length) return '';
    const got = defs.filter(d => badges[d.code]).length;
    const cards = defs.map(d => {
const on = !!badges[d.code];
const pr = on ? null : badgeProgress(d, prog.stats);
const prTxt = pr ? `　${Math.min(pr.cur, pr.goal)}/${pr.goal}` : '';
return `<div class="badge b-${d.tier} ${on ? 'unlocked' : ''}" title="${escapeHtml(d.desc)}${on ? ' · ' + t('badge.toastDate', { date: badges[d.code] }) : ''}">
  <div class="ico">${badgeIcon(d, 24)}</div>
  <div class="nm">${escapeHtml(d.name)}</div>
  <div class="req">${on ? badges[d.code] : tierChip(d) + prTxt}</div>
</div>`;
    }).join('');
    return `<div class="badge-group">
<div class="bg-title">${g.title} <span>${got}/${defs.length}</span></div>
<div class="badges">${cards}</div>
    </div>`;
  }).join('');
  el.innerHTML = head + lvRow + guideEmpty + groups;
}

// Header 等級列：Lv + 稱號 + XP 進度
function renderHeaderLevel(){
  const el = document.getElementById('headerLevel');
  if(!el) return;
  const p = computeProgress();
  const needXP = p.next ? Math.max(0, p.next.xp - p.totalXP) : 0;
  const nextTxt = p.next ? `${p.totalXP}/${p.next.xp} XP` : `${p.totalXP} XP`;
  const right = p.next ? t('hl.need', { d: needXP, lv: p.next.lv }) : t('hl.max');
  // 差不到 20% 就升等：條變金色＋光掃，給「就要到了」的臨門一腳
  const near = !!p.next && p.levelProgress >= 80;
  el.innerHTML = `
    <div class="hl-top">
      <span class="hl-badge"><b>${p.level.lv}</b></span>
      <span class="hl-lv">${uiIcon('ch-xp', 14)} Lv${p.level.lv} ${p.level.name}</span>
      <span class="hl-xp">${nextTxt}</span>
    </div>
    <div class="hl-bar${near ? ' hl-near' : ''}${p.next ? '' : ' hl-max'}"><i style="width:${p.levelProgress.toFixed(1)}%"></i></div>
    <div class="hl-hint${near ? ' hl-near-txt' : ''}">${right} · ${t('hl.badges', { n: p.unlockedCount, total: p.totalCount })}</div>`;
}

// 解鎖彈層
let badgeToastQueue = [];
let badgeToastOpen = false;
function showBadgeToast(codes){
  if(!codes || !codes.length) return;
  badgeToastQueue.push(...codes.filter(c => !badgeToastQueue.includes(c)));
  if(!badgeToastOpen) flushBadgeToast();
}
function flushBadgeToast(){
  if(!badgeToastQueue.length){
    const open = document.getElementById('badgeMask');
    if(open) open.classList.remove('open');
    badgeToastOpen = false;
    return;
  }
  badgeToastOpen = true;
  const code = badgeToastQueue[0];
  const d = badgeDef(code);
  if(!d){ badgeToastQueue.shift(); flushBadgeToast(); return; }
  const tier = TIERS[d.tier] || TIERS.copper;
  let mask = document.getElementById('badgeMask');
  if(!mask){
    mask = document.createElement('div');
    mask.id = 'badgeMask';
    mask.className = 'modal-mask badge-mask';
    mask.style.zIndex = 120;
    mask.onclick = (e)=>{ if(e.target === mask) nextBadgeToast(); };
    document.body.appendChild(mask);
  }
  mask.innerHTML = `<div class="modal badge-modal">
    <div class="badge-modal-body">
<div class="bm-kicker">${t('badge.toastKicker')}</div>
<div class="bm-ico">${badgeIcon(d, 64)}</div>
<div class="bm-tier" style="background:${tier.bg};color:${tier.color}">${tier.name}</div>
<div class="bm-name">${escapeHtml(d.name)}</div>
<div class="bm-desc">${escapeHtml(d.desc)}</div>
<div class="bm-left">${badgeToastQueue.length - 1 ? t('badge.toastMore', { n: badgeToastQueue.length - 1 }) : ''}</div>
<button class="btn btn-primary" onclick="nextBadgeToast()">${t('btn.continue')}</button>
    </div>
  </div>`;
  mask.classList.add('open');
}
function nextBadgeToast(){
  badgeToastQueue.shift();
  flushBadgeToast();
}
function openBadgeWall(){
  const el = document.getElementById('badges');
  if(!el) return;
  if(!el.classList.contains('open')) toggleSec('badges');
  el.scrollIntoView({ behavior:'smooth', block:'start' });
}

