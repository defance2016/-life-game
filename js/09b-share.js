/* 09b-share — 分享圖配色與 canvas 繪製
 * 由 09-log.js 拆出；sharePalette 只供本檔與 08b-monthly.js 的分享圖使用。 */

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
// 分享圖角落的 QR 連到這個網站；放成全域常數，方便日後網址變更只改一處。
const SHARE_SITE_URL = 'https://defance2016.github.io/-life-game/life-game.html';
// 在分享圖右下角繪製 QR 碼與「掃碼開啟」文字；讓看到圖的人能掃碼打開網站。
// qrDraw 若不存在（舊快取或載入失敗）則靜靜跳過，不影響分享圖本身。
function drawShareQr(g, rightX, bottomY, size, fg, bg, muted){
  if(typeof window.qrDraw !== 'function') return;
  const qrX = rightX - size, qrY = bottomY - size;
  if(!qrDraw(g, SHARE_SITE_URL, qrX, qrY, size, fg, bg)) return;
  g.fillStyle = muted;
  g.font = '600 22px "Segoe UI", "Noto Sans TC", sans-serif';
  g.textAlign = 'right';
  g.textBaseline = 'bottom';
  g.fillText(t('share.qrLabel'), rightX, qrY - 10);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
}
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
  const QR_SIZE = 190;
  // 右側 QR 要比卡片區低；底部至少留出 QR 與其上方文字的高度，兩者取大。
  const H = Math.round(Math.max(dateY + 40, cardsBottom + 30 + QR_SIZE + 48));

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

  // 瓶頸提示（左側，留出右側 QR 的寬度，避免與 QR 重疊）
  const vals = axes.map(q=>scoreOf(q));
  const lowQ = axes[vals.indexOf(Math.min(...vals))];
  const lowTxt = t('share.lowest', { icon: lowQ.icon, name: lowQ.name, score: scoreOf(lowQ) });
  g.textAlign = 'left';
  g.fillStyle = fg;
  fitFont(g, lowTxt, W - 100 - QR_SIZE - 90, '700', 30, 20);
  g.fillText(lowTxt, 50, lowY);
  g.fillStyle = muted;
  g.font = `400 22px ${family}`;
  g.fillText(new Intl.DateTimeFormat(LANG === 'zh-Hant' ? 'zh-TW' : 'en-US', { dateStyle: 'long' }).format(new Date()), 50, dateY);
  // 右下角 QR：掃碼開啟網站
  drawShareQr(g, W - 50, H - 36, QR_SIZE, fg, cardBg, muted);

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

