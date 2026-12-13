/* 09-log — 日記、徽章牆、分享圖、備份、問題追蹤、個人資料、提醒
 * 由 life-game.html 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。
 * 拆分前位置：life-game.html 第 4081-5237 行。 */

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
  ${QUADRANTS.map(q => `<span class="df-chip ${f.mode==='quad'&&f.quad===q.key?'active':''}" style="--c:${q.color}" onclick="setDiaryFilter('quad','${q.key}')">${q.icon}</span>`).join('')}
</div>
<input class="df-search" placeholder="${t('diary.searchPh')}" value="${escapeHtml(f.q || '')}" oninput="setDiaryQuery(this.value)">
    </div>`;
  if (!list.length) {
    el.innerHTML = filterBar + `<div style="color:#9ca3af;font-size:14px">${t('diary.noMatch')}</div>`;
    return;
  }
  el.innerHTML = filterBar + shown.map(c=>{
    const mood = ['','😢','😔','😐','🙂','😄'][c.mood] || '';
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
  <div class="bwh-title">🏅 ${t('badge.unlocked', { n: prog.unlockedCount, total: prog.totalCount })}</div>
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
${q.icon} Lv${ql.lv}<em>${t('quadlevel.days', { d: ql.count })}</em></span>`;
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
  <div class="ico">${d.ico}</div>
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
  const nextTxt = p.next ? `${p.totalXP}/${p.next.xp}` : `${p.totalXP} XP`;
  const right = p.next ? t('hl.need', { d: Math.max(0, p.next.xp - p.totalXP), lv: p.next.lv }) : t('hl.max');
  el.innerHTML = `
    <div class="hl-top">
      <span class="hl-lv">⚡ Lv${p.level.lv} ${p.level.name}</span>
<span class="hl-xp">${nextTxt} XP</span>
    </div>
    <div class="hl-bar"><i style="width:${p.levelProgress.toFixed(1)}%"></i></div>
    <div class="hl-hint">${right} · ${t('hl.badges', { n: p.unlockedCount, total: p.totalCount })}</div>`;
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
<div class="bm-ico">${d.ico}</div>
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

// ============ 分享圖配色 ============
// 深色模式下主題色 #0f766e 對比不足，改用較亮的 #5eead4（與 CSS 深色主題一致）。
function sharePalette(dark){
  return {
    bg: dark ? '#0f172a' : '#f4f6f8',
    cardBg: dark ? '#1e293b' : '#ffffff',
    fg: dark ? '#e2e8f0' : '#1f2937',
    muted: dark ? '#94a3b8' : '#6b7280',
    accent: dark ? '#5eead4' : '#0f766e',
    accentFill: dark ? 'rgba(45,212,191,.16)' : 'rgba(15,118,110,.16)',
    divider: dark ? '#334155' : '#f1f5f9',
    track: dark ? '#334155' : '#e5e7eb',
  };
}

// ============ 分享成圖片 ============
// 用 canvas 繪製一張可分享的方形卡片：標題 + 願景 + 雷達 + 四象限分數 + 瓶頸提示
// 版面採「先量算、後繪製」：先得到願景行數等可變量，推導所有 y 座標與畫布高度，
// 確保任何情境（無願景／長願景／英文介面）都不會讓雷達、徽章、卡片、文字互相重疊。
function shareCard(){
  const W = 1080;
  const dark = isDark();
  const { bg, cardBg, fg, muted, accent, accentFill } = sharePalette(dark);
  const family = '"Segoe UI", "Noto Sans TC", sans-serif';

  // ---- 1) 量算：願景先試排一次，只為了知道行數 ----
  const vision = db.getVision().trim();
  const measure = document.createElement('canvas').getContext('2d');
  let visionLines = 0;
  if(vision){
    measure.font = `italic 400 32px ${family}`;
    visionLines = wrapText(measure, vision, W/2, 210, W-160, 44, 2, true);
  }

  // ---- 2) 垂直節奏（所有間距集中在此，方便調整）----
  const TITLE_Y = 100, TAGLINE_Y = 142;
  const VISION_Y = 210, VISION_LH = 44;
  // 願景下緣：last line baseline + 字高一半（descender）
  const visionBottom = visionLines ? VISION_Y + (visionLines - 1) * VISION_LH + 16 : TAGLINE_Y;
  const BADGE_GAP = 46;          // 願景/副標 → 徽章
  const badgeY = visionBottom + BADGE_GAP;
  const RADAR_GAP = 70;          // 徽章基準線 → 雷達頂端軸標籤中心
  const R = 215, LABEL_OFF = 46, LABEL_H = 30;
  const cy = badgeY + RADAR_GAP + LABEL_H / 2 + LABEL_OFF + R;
  const radarBottom = cy + R + LABEL_OFF + LABEL_H / 2;
  const cardW = 220, cardH = 120, gap = 24;
  const startX = W/2 - (cardW*2 + gap)/2;
  const startY = radarBottom + 34;
  const cardsBottom = startY + cardH*2 + gap;
  const lowY = cardsBottom + 45;   // 瓶頸文字基準線
  const dateY = lowY + 48;         // 日期基準線
  const H = Math.round(dateY + 40);

  // ---- 3) 繪製 ----
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');

  // 背景
  g.fillStyle = bg; g.fillRect(0,0,W,H);

  // 標題
  g.textAlign = 'center';
  g.fillStyle = accent;
  g.font = `700 52px ${family}`;
  g.fillText(t('share.cardTitle'), W/2, TITLE_Y);
  g.fillStyle = muted;
  g.font = `400 26px ${family}`;
  g.fillText(t('app.tagline'), W/2, TAGLINE_Y);

  // 願景
  if(vision){
    g.fillStyle = fg;
    g.font = `italic 400 32px ${family}`;
    wrapText(g, vision, W/2, VISION_Y, W-160, VISION_LH, 2);
  }
  g.textAlign = 'center';

  // 等級徽章
  try {
    const prog = computeProgress();
    const lvTxt = `⚡ Lv${prog.level.lv} ${prog.level.name}   🏅 ${prog.unlockedCount}/${prog.totalCount}`;
    g.fillStyle = accent;
    g.font = `700 28px ${family}`;
    g.fillText(lvTxt, W/2, badgeY);
  } catch(e){}

  // 雷達圖（手繪）
  const cx = W/2;
  const axes = QUADRANTS; // 4 軸
  const scoreOf = (q)=> currentScores[q.key];
  // 同心網格
  g.strokeStyle = dark ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.10)';
  g.lineWidth = 2;
  for(let ring=1; ring<=5; ring++){
    const rr = R * ring/5;
    g.beginPath();
    axes.forEach((q,i)=>{
const a = -Math.PI/2 + i * (2*Math.PI/4);
const x = cx + Math.cos(a)*rr, y = cy + Math.sin(a)*rr;
i===0 ? g.moveTo(x,y) : g.lineTo(x,y);
    });
    g.closePath(); g.stroke();
  }
  // 軸線
  axes.forEach((q,i)=>{
    const a = -Math.PI/2 + i * (2*Math.PI/4);
    g.strokeStyle = dark ? 'rgba(255,255,255,.15)' : 'rgba(0,0,0,.12)';
    g.beginPath(); g.moveTo(cx,cy); g.lineTo(cx + Math.cos(a)*R, cy + Math.sin(a)*R); g.stroke();
  });
  // 分數多邊形
  const pts = axes.map((q,i)=>{
    const a = -Math.PI/2 + i * (2*Math.PI/4);
    const v = Math.max(0, Math.min(10, scoreOf(q))) / 10;
    return { x: cx + Math.cos(a)*R*v, y: cy + Math.sin(a)*R*v, q };
  });
  g.beginPath();
  pts.forEach((p,i)=> i===0 ? g.moveTo(p.x,p.y) : g.lineTo(p.x,p.y));
  g.closePath();
  g.fillStyle = accentFill; g.fill();
  g.lineWidth = 4; g.strokeStyle = accent; g.stroke();
  // 頂點點 + 軸標籤
  pts.forEach(p=>{
    g.beginPath(); g.arc(p.x, p.y, 9, 0, Math.PI*2);
    g.fillStyle = p.q.color; g.fill();
    g.lineWidth = 3; g.strokeStyle = cardBg; g.stroke();
  });
  axes.forEach((q,i)=>{
    const a = -Math.PI/2 + i * (2*Math.PI/4);
    const lx = cx + Math.cos(a)*(R+LABEL_OFF), ly = cy + Math.sin(a)*(R+LABEL_OFF);
    const label = `${q.icon} ${q.short}`;
    g.font = `700 30px ${family}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // 先描一層背景色，讓標籤即使壓到網格線/多邊形也保持可讀
    g.lineWidth = 8; g.strokeStyle = dark ? '#0f172a' : '#f4f6f8';
    g.lineJoin = 'round'; g.strokeText(label, lx, ly);
    g.fillStyle = q.color;
    g.fillText(label, lx, ly);
  });
  g.textBaseline = 'alphabetic';

  // 四象限分數卡片
  axes.forEach((q,i)=>{
    const col = i % 2, row = Math.floor(i/2);
    const x = startX + col*(cardW+gap);
    const y = startY + row*(cardH+gap);
    g.fillStyle = dark ? hexToRgba(q.color,.16) : hexToRgba(q.color,.10);
    roundRect(g, x, y, cardW, cardH, 20); g.fill();
    g.textAlign = 'center';
    g.fillStyle = q.color;
    g.font = '700 56px "Segoe UI", sans-serif';
    g.fillText(String(scoreOf(q)), x + cardW/2, y + 62);
    g.font = `400 22px ${family}`;
    g.fillStyle = muted;
    g.fillText(q.name, x + cardW/2, y + 96);
  });

  // 瓶頸提示
  const vals = axes.map(q=>scoreOf(q));
  const lowQ = axes[vals.indexOf(Math.min(...vals))];
  const lowTxt = t('share.lowest', { icon: lowQ.icon, name: lowQ.name, score: scoreOf(lowQ) });
  g.textAlign = 'center';
  g.fillStyle = fg;
  fitFont(g, lowTxt, W-120, '700', 30, 20);
  g.fillText(lowTxt, W/2, lowY);
  g.fillStyle = muted;
  g.font = `400 22px ${family}`;
  g.fillText(new Intl.DateTimeFormat(LANG === 'zh-Hant' ? 'zh-TW' : 'en-US', { dateStyle: 'long' }).format(new Date()), W/2, dateY);

  const dataUrl = c.toDataURL('image/png');
  showSharePreview(dataUrl);
}

function hexToRgba(hex, a){
  const h = hex.replace('#','');
  const r = parseInt(h.slice(0,2),16), gg = parseInt(h.slice(2,4),16), b = parseInt(h.slice(4,6),16);
  return `rgba(${r},${gg},${b},${a})`;
}
// 設定字級：從 maxSize 逐步降到 minSize，直到文字寬度不超 maxW（用於單行標題避免溢出畫布）。
function fitFont(g, text, maxW, weight, maxSize, minSize){
  const family = '"Segoe UI", "Noto Sans TC", sans-serif';
  let size = maxSize;
  for(; size > minSize; size--){
    g.font = `${weight} ${size}px ${family}`;
    if(g.measureText(text).width <= maxW) break;
  }
  g.font = `${weight} ${size}px ${family}`;
}

function roundRect(g, x, y, w, h, r){
  g.beginPath();
  g.moveTo(x+r,y); g.arcTo(x+w,y,x+w,y+h,r); g.arcTo(x+w,y+h,x,y+h,r);
  g.arcTo(x,y+h,x,y,r); g.arcTo(x,y,x+w,y,r); g.closePath();
}
// 自動換行繪製；measureOnly=true 時只回傳行數不實際繪製（供 shareCard 先量算版面）。
// 拉丁文字按「單字」斷行，避免 every single d / ay. 這種從單字中間切開；
// CJK 逐字斷行（中文無空白可依存，全角標點後的空白也不能把它們黏成一行）。
function wrapText(g, text, x, y, maxW, lineH, maxLines, measureOnly){
  // 先按空白切成「詞」，再把含 CJK 的詞拆成單個字元，讓中文能逐字換行
  const tokens = text.split(/(?<=\s+)(?=\S)/).filter(Boolean).flatMap(tk =>
    /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(tk) ? Array.from(tk) : [tk]
  );
  let line = '', lines = [], truncated = false;
  for(const tk of tokens){
    const test = line + tk;
    if(g.measureText(test).width > maxW && line){
      lines.push(line.trimEnd()); line = tk;
      if(lines.length >= maxLines){ truncated = true; break; }
    } else line = test;
  }
  if(lines.length < maxLines && line) lines.push(line.trimEnd());
  // 超出 maxLines 仍有剩餘文字：把最後一行截到不超寬再加省略號，避免文字溢出畫布
  if(truncated){
    let cut = Array.from(lines[lines.length-1]);
    while(cut.length && g.measureText(cut.join('') + '…').width > maxW) cut.pop();
    lines[lines.length-1] = cut.join('').trimEnd() + '…';
  }
  if(!measureOnly) lines.forEach((ln,i)=> g.fillText(ln, x, y + i*lineH));
  return lines.length;
}

// 分享預覽彈層
function showSharePreview(dataUrl){
  let mask = document.getElementById('shareMask');
  if(!mask){
    mask = document.createElement('div');
    mask.id = 'shareMask';
    mask.className = 'modal-mask';
    mask.onclick = (e)=>{ if(e.target===mask) mask.classList.remove('open'); };
    mask.innerHTML = `<div class="modal" style="max-width:520px">
<div class="modal-head"><span class="modal-title">${t('share.preview')}</span><span class="modal-close" onclick="document.getElementById('shareMask').classList.remove('open')">✕</span></div>
<div class="modal-body" style="text-align:center">
  <img id="shareImg" alt="${t('share.imgAlt')}" style="width:100%;border-radius:12px;box-shadow:0 4px 20px rgba(0,0,0,.2)">
  <button class="btn btn-primary" style="margin-top:14px" onclick="downloadShare()">${t('btn.download')}</button>
  <button class="btn btn-secondary" id="shareNativeBtn" style="display:none" onclick="shareNative()">${t('btn.shareTo')}</button>
  <div style="font-size:12px;color:#94a3b8;margin-top:8px">${t('share.hint')}</div>
</div>
    </div>`;
    document.body.appendChild(mask);
  }
  document.getElementById('shareImg').src = dataUrl;
  // 原生分享（Web Share API 支援檔案時顯示按鈕）
  const btn = mask.querySelector('#shareNativeBtn');
  btn.style.display = (navigator.canShare) ? '' : 'none';
  mask.classList.add('open');
}
function downloadShare(){
  const img = document.getElementById('shareImg');
  const a = document.createElement('a');
  a.href = img.src;
  a.download = t('share.filename', { date: today() });
  a.click();
  log(t('log.imgDownloaded'));
}
async function shareNative(){
  try{
    const img = document.getElementById('shareImg');
    const blob = await (await fetch(img.src)).blob();
    const file = new File([blob], t('share.filename', { date: today() }), { type:'image/png' });
    if(navigator.canShare && navigator.canShare({ files:[file] })){
await navigator.share({ files:[file], title:t('share.title'), text:t('share.text') });
    } else { downloadShare(); }
  }catch(e){ log(t('log.shareCanceled')); }
}

// ============ 資料備份：匯出 / 匯入 ============
function exportData(){
  const data = db.exportAll();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `life-game-backup-${today()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  log(t('log.exported'));
}

// ============ 自動備份（IndexedDB） ============
// 目的：LocalStorage 被清（清瀏覽器資料、無痕關閉）時，至少還有一份完整快照。
// 儲存策略：保留最近 MAX_SNAPS 份，每次快照帶時間戳與版本號，可直接還原或匯出。
const AUTOBACKUP_DB = 'life-game-v2-backups';
const AUTOBACKUP_STORE = 'snapshots';
const AUTOBACKUP_MAX = 10;

function openBackupDB(){
  return new Promise((resolve, reject) => {
    if(!('indexedDB' in window)) return reject(new Error('IndexedDB 不支援'));
    const req = indexedDB.open(AUTOBACKUP_DB, 1);
    req.onupgradeneeded = () => {
const idb = req.result;
if(!idb.objectStoreNames.contains(AUTOBACKUP_STORE)){
  const store = idb.createObjectStore(AUTOBACKUP_STORE, { keyPath:'ts' });
  store.createIndex('ts', 'ts', { unique:true });
}
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('開啟備份資料庫失敗'));
  });
}

function idbTx(idb, mode, fn){
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(AUTOBACKUP_STORE, mode);
    const store = tx.objectStore(AUTOBACKUP_STORE);
    let result, req;
    try { req = fn(store); }
    catch(e){ reject(e); return; }
    if(req){
req.onsuccess = () => { result = req.result; };
req.onerror = () => reject(req.error);
    }
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('交易取消'));
  });
}

// 備份排程：料數改變後延遲 1.5 秒寫一次（避免連續編輯時頻繁寫入）
let autoBackupTimer = null;
let autoBackupPending = false;
let lastAutoBackupTs = 0;

function scheduleAutoBackup(){
  autoBackupPending = true;
  if(autoBackupTimer) clearTimeout(autoBackupTimer);
  autoBackupTimer = setTimeout(() => { autoBackupTimer = null; writeAutoBackup(); }, 1500);
}

async function writeAutoBackup({
  force = false,
} = {}){
  if(!autoBackupPending && !force) return false;
  // 沒任何資料就不備份，避免空快照擠掉真實資料
  const data = db.exportAll();
  const hasContent = data.vision || data.assessments.length || data.checkins.length
    || data.issues.length || data.habits.length || (data.profile && Object.keys(data.profile).length);
  if(!hasContent){ autoBackupPending = false; return false; }
  try {
    const idb = await openBackupDB();
    const ts = Date.now();
    // 同一毫秒的極端情況加 1，保證 key 唯一
    const key = ts > lastAutoBackupTs ? ts : lastAutoBackupTs + 1;
    await idbTx(idb, 'readwrite', (store) => store.put({ ts:key, savedAt: new Date().toISOString(), data }));
    lastAutoBackupTs = key;
    autoBackupPending = false;
    await pruneAutoBackups(idb);
    idb.close();
    renderBackupStatus();
    return true;
  } catch(e){
    console.warn('自動備份失敗：', e);
    return false;
  }
}

async function pruneAutoBackups(idb){
  const keys = await idbTx(idb, 'readonly', (store) => store.getAllKeys());
  if(!keys || keys.length <= AUTOBACKUP_MAX) return keys || [];
  const drop = keys.sort((a,b) => a - b).slice(0, keys.length - AUTOBACKUP_MAX);
  await idbTx(idb, 'readwrite', (store) => { drop.forEach(k => store.delete(k)); });
  return drop;
}

async function listAutoBackups(){
  const idb = await openBackupDB();
  const all = await idbTx(idb, 'readonly', (store) => store.getAll());
  idb.close();
  return (all || []).sort((a,b) => b.ts - a.ts);
}

// 儲存層變更後統一掛在這裡（資料層寫入即排程備份）
function renderBackupStatus(){
  const el = document.getElementById('backupStatus');
  if(!el) return;
  if(!lastAutoBackupTs){ el.textContent = ''; return; }
  const d = new Date(lastAutoBackupTs);
  const p = n => String(n).padStart(2, '0');
  el.textContent = t('backup.status', { when: `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` });
}

async function openBackupList(){
  let mask = document.getElementById('backupMask');
  if(!mask){
    mask = document.createElement('div');
    mask.id = 'backupMask';
    mask.className = 'modal-mask';
    mask.onclick = (e)=>{ if(e.target===mask) mask.classList.remove('open'); };
    document.body.appendChild(mask);
  }
  mask.innerHTML = `<div class="modal" style="max-width:520px">
    <div class="modal-head"><span class="modal-title">${t('backup.modalTitle')}</span><span class="modal-close" onclick="document.getElementById('backupMask').classList.remove('open')">✕</span></div>
    <div class="modal-body" id="backupModalBody"><div style="font-size:13px;color:#9ca3af">${t('backup.loading')}</div></div>
  </div>`;
  mask.classList.add('open');
  let list = [];
  try { list = await listAutoBackups(); }
  catch(e){ document.getElementById('backupModalBody').innerHTML = `<div style="font-size:13px;color:#b45309">${t('backup.unsupported')}</div>`; return; }
  const body = document.getElementById('backupModalBody');
  if(!list.length){ body.innerHTML = `<div style="font-size:13px;color:#9ca3af">${t('backup.empty')}</div>`; return; }
  body.innerHTML = `<div class="corr-hint" style="margin-bottom:10px">${t('backup.listHint', { n: list.length, max: AUTOBACKUP_MAX })}</div>`
    + list.map(b => {
const d = new Date(b.ts);
const p = n => String(n).padStart(2, '0');
const when = `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
const dt = b.data || {};
const stat = t('backup.stat', { c: (dt.checkins||[]).length, a: (dt.assessments||[]).length, i: (dt.issues||[]).length });
return `<div class="habit-row" style="cursor:default">
  <div style="flex:1;min-width:0">
    <div style="font-size:13px;font-weight:600">${when}</div>
    <div style="font-size:11px;color:#9ca3af">${stat}</div>
  </div>
  <span class="verdict-btn" onclick="restoreAutoBackup(${b.ts})">${t('backup.restore')}</span>
  <span class="verdict-btn" onclick="downloadAutoBackup(${b.ts})">${t('backup.download')}</span>
</div>`;
    }).join('');
}

async function downloadAutoBackup(ts){
  const list = await listAutoBackups();
  const snap = list.find(b => b.ts === ts);
  if(!snap) return;
  const blob = new Blob([JSON.stringify(snap.data, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `life-game-autobackup-${new Date(ts).toISOString().slice(0,19).replace(/[:T]/g,'-')}.json`;
  a.click();
  URL.revokeObjectURL(url);
  log(t('log.autoBackupDownloaded'));
}

async function restoreAutoBackup(ts){
  const list = await listAutoBackups();
  const snap = list.find(b => b.ts === ts);
  if(!snap) return;
  if(!window.confirm(t('log.restoreConfirm'))) return;
  try { exportData(); } catch(e){}
  try {
    db.importAll(snap.data);
    migrateStorage();
    reloadAppState();
    renderPillarGoals();
    document.getElementById('backupMask')?.classList.remove('open');
    log(t('log.restored'));
  } catch(e){ log(t('log.restoreFailed')); }
}
// 子維度 key 合法集合（匯入驗證用）
function isValidSubKey(k){ return k in SUB_INDEX; }

// 匯入前的結構驗證：回傳 { ok, error, data }
function validateBackup(data){
  if(!data || typeof data !== 'object' || Array.isArray(data)) return { ok:false, error:'備份格式不正確' };
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const arrayKeys = ['assessments','checkins','issues','habits'];
  for(const k of arrayKeys){
    if(data[k] !== undefined && !Array.isArray(data[k])) return { ok:false, error:`備份的 ${k} 格式不正確` };
  }
  if(data.vision !== undefined && typeof data.vision !== 'string') return { ok:false, error:'備份的願景格式不正確' };
  for(const k of ['goals','subGoals','profile','reminder']){
    if(data[k] !== undefined && !isObj(data[k])) return { ok:false, error:`備份的 ${k} 格式不正確` };
  }
  if(data.guideDismissed !== undefined && typeof data.guideDismissed !== 'boolean') return { ok:false, error:'備份的引導標記格式不正確' };

  // 陣列元素的基本結構校驗：有問題的項目跳過（不讓壞檔弄崩渲染）
  const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const isId = v => typeof v === 'number' && Number.isFinite(v);
  if(data.assessments) data.assessments = data.assessments.filter(a => isObj(a) && isDate(a.date));
  if(data.checkins) data.checkins = data.checkins.map(c => {
    if(!isObj(c) || !isDate(c.date)) return null;
    return {
...c,
subs: Array.isArray(c.subs) ? c.subs.filter(isValidSubKey) : [],
habits: Array.isArray(c.habits) ? c.habits.filter(isId) : [],
    };
  }).filter(Boolean);
  if(data.issues) data.issues = data.issues.map(it => {
    if(!isObj(it) || typeof it.text !== 'string') return null;
    const q = QUADRANTS.some(x => x.key === it.quad) ? it.quad : null;
    const experiments = (Array.isArray(it.experiments) ? it.experiments : []).filter(isObj)
.map(e => ({ ...e, verdict: ['effective','ineffective','pending',''].includes(e.verdict) ? e.verdict : '' }));
    return { ...it, quad: q, experiments };
  }).filter(Boolean);
  if(data.habits) data.habits = data.habits.map(h => {
    if(!isObj(h) || typeof h.text !== 'string') return null;
    const q = QUADRANTS.some(x => x.key === h.quad) ? h.quad : null;
    const sub = isValidSubKey(h.sub) ? h.sub : null;
    return { ...h, quad: q, sub, active: h.active !== false };
  }).filter(Boolean);
  return { ok:true, data };
}

function importData(input){
  const file = input.files && input.files[0];
  if(!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try { data = JSON.parse(reader.result); }
    catch(e){ log(t('log.badJson')); return; }
    const result = validateBackup(data);
    if(!result.ok){ log('❌ ' + result.error); return; }
    // 覆蓋前二次確認，並先自動匯出目前資料作為保險
    if(!window.confirm(t('log.importConfirm'))){ log(t('log.importCanceled')); return; }
    try { exportData(); } catch(e){ /* 備份失敗不阻斷匯入 */ }
    try { db.importAll(result.data); }
    catch(e){ log(t('log.importFailed')); return; }
    reloadAppState();
    log(t('log.imported'));
  };
  reader.readAsText(file);
  input.value = '';
}

// ---- v1 舊資料搬移（同網域下的 life-game.html 使用無前綴 key）----
const LEGACY_DISMISS_KEY = 'legacyDismissed';
function renderLegacyImport(){
  const btn = document.getElementById('legacyBtn');
  const note = document.getElementById('legacyNote');
  if(!btn || !note) return;
  // 只有「本版尚無資料 + 偵測到 v1 資料 + 使用者未略過」時才提示
  const show = db.hasLegacyData() && !db.hasOwnData() && !db.get(LEGACY_DISMISS_KEY, false);
  btn.style.display = show ? '' : 'none';
  if(!show){ note.textContent = ''; return; }
  const cks = (() => { try { return JSON.parse(localStorage.getItem('checkins') || '[]').length; } catch(e){ return 0; } })();
  note.innerHTML = t('legacy.detected', { n: cks })
    + ` <span style="color:#b45309;font-weight:600;cursor:pointer;text-decoration:underline" onclick="dismissLegacyImport()">${t('legacy.decline')}</span>`;
}
function importLegacyData(){
  if(!window.confirm(t('log.legacyConfirm'))){ log(t('log.legacyCanceled')); return; }
  try { db.importLegacy(); }
  catch(e){ log(t('log.legacyFailed')); return; }
  // 啟動時 migrateStorage 已跑過，這裡要再跑一次讓搬過來的舊版本資料升級
  migrateStorage();
  reloadAppState();
  renderPillarGoals();
  log(t('log.legacyImported'));
}
function dismissLegacyImport(){
  db.set(LEGACY_DISMISS_KEY, true);
  renderLegacyImport();
}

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
