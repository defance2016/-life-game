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
// 節慶主題的分享圖配色：用主題色 tone 染 accent / 淡底 / 分隔線（不碰 bg/fg/muted 等可讀性欄位）
// 顏色來自 11-challenge.js 的 CHALLENGE_THEMES（每筆一個 color / accentDark），這里只組 light-dark。
function sharePaletteForTheme(themeKey, dark){
  const p = sharePalette(dark);
  const th = (typeof CHALLENGE_THEME_MAP === 'object' && CHALLENGE_THEME_MAP && themeKey) ? CHALLENGE_THEME_MAP[themeKey] : null;
  if(!th) return p;
  const hex = (dark ? th.accentDark : th.color) || p.accent;
  const rgb = shareHexToRgb(hex);
  p.accent = hex;
  p.accentFill = rgb ? `rgba(${rgb}, ${dark ? '.18' : '.14'})` : p.accentFill;
  // 卡面染一層淡主題色
  const r2 = shareHexToRgb(th.color);
  if(r2) p.cardBg = dark ? `rgb(${Math.round(r2[0]*.25 + 10)},${Math.round(r2[1]*.25 + 12)},${Math.round(r2[2]*.25 + 20)})` : `rgb(${Math.round(r2[0]*.05 + 245)},${Math.round(r2[1]*.05 + 245)},${Math.round(r2[2]*.05 + 245)})`;
  return p;
}
function shareHexToRgb(hex){
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if(!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
// 依 challenge def 決定分享圖配色（一般或節慶主題）
function sharePaletteFor(def, dark){
  return (def && def.theme) ? sharePaletteForTheme(def.theme, dark) : sharePalette(dark);
}

// ============ 節慶主題分享圖（主題版型 + 裝飾 + kicker） ============
// 三張挑戰分享圖都是 1080 寬的 canvas；共用同一套裝飾畫法與版型參數，主題只要加一筆 table
// 就能自己決定：kicker 文案、角落裝飾、版型（裝飾放哪、標題對齊、有沒有頂部彩帶）。
// 裝飾只畫在「卡面內緣、QR 與文字框之外」：左上角（kicker 上方 60px）與右下角（QR 右側），
// 中間內容區一律留白，避免蓋到標題、進度條、玩家列與 QR。
const SHARE_THEME_STYLE = {
  xmas:     { kicker:'challenge.kicker.xmas',     layout:'snow',      decor:'snow' },
  newyear:  { kicker:'challenge.kicker.newyear',  layout:'ribbon',    decor:'firework' },
  cny:      { kicker:'challenge.kicker.cny',      layout:'ribbon',    decor:'lantern' },
  valentine:{ kicker:'challenge.kicker.valentine',layout:'center',    decor:'hearts' },
  midautumn:{ kicker:'challenge.kicker.midautumn',layout:'moon',      decor:'moon' },
  halloween:{ kicker:'challenge.kicker.halloween',layout:'ribbon',    decor:'pumpkin' },
  birthday: { kicker:'challenge.kicker.birthday', layout:'confetti',  decor:'balloons' },
  national: { kicker:'challenge.kicker.national', layout:'ribbon',    decor:'stars' },
};
// 主題分享圖的版型描述：沒有主題就回 null（走原本的一般版型）
function shareThemeStyle(themeKey){
  return (themeKey && SHARE_THEME_STYLE[themeKey]) ? SHARE_THEME_STYLE[themeKey] : null;
}
// 分享圖的 kicker key：主題有專屬文案就用（沒翻譯就退回一般 kicker，不顯示 key）
// 回傳的是 i18n key，由呼叫端自己包 t(...)，跟其他 t('challenge.xxx') 寫法一致。
function shareThemeKickerKey(baseKey, themeKey){
  const st = shareThemeStyle(themeKey);
  if(!st) return baseKey;
  const k = t(st.kicker);
  return (k && k !== st.kicker) ? st.kicker : baseKey;
}
// 標題行：主題 emoji 放前面（若使用者填的 ico 已是主題 emoji 就不重複）
function shareThemeTitle(def, title){
  const th = (def && def.theme && typeof CHALLENGE_THEME_MAP === 'object' && CHALLENGE_THEME_MAP) ? CHALLENGE_THEME_MAP[def.theme] : null;
  const ico = String((def && def.ico) || '').trim();
  const tico = (th && th.emoji) || '';
  if(!tico) return ico ? `${ico} ${title}` : title;
  return ico ? `${tico} ${ico === tico ? '' : ico + ' '}${title}`.replace(/\s+/g, ' ') : `${tico} ${title}`;
}
// 分享圖裝飾：依主題在 canvas 角落畫小圖形（純 arc/line/path，不用外部圖片）
// 坐标系是整張圖 (0..W, 0..H)；只畫「角」：左上/右上/右下（QR 左側或上方）、左下，不進內容區
function drawShareDeco(g, themeKey, W, H, pad, pal, dark, layout, dock){
  const st = shareThemeStyle(themeKey);
  if(!st) return;
  // 版型：內文從 innerX = pad + 56 起。裝飾只畫在「內側 56px 帶」上（pad ~ pad+56），
  // 所以左上/左下擺 x = pad+28 附近、半徑 ≤ 30，不會摸到任何文字。
  const litX = pad + 22;        // 左側裝飾中心 x
  const botY = H - pad - 40;    // 底部裝飾 y
  // 頂部裝飾基準 y：ribbon 版型的彩帶高 56px，裝飾要往下讓到彩帶下方
  const topY = (layout === 'ribbon') ? (pad + 56 + 46) : (pad + 62);
  const rgb = shareHexToRgb(pal.accent) || [15,118,110];
  const alpha = dark ? 0.42 : 0.30;
  const soft = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
  const fill = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha * 0.35})`;
  const rnd = (seed) => { const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const star = (cx, cy, r, a) => { g.beginPath(); for(let i = 0; i < a * 2; i++){ const rr = i % 2 ? r * 0.45 : r; const ang = -Math.PI / 2 + i * Math.PI / a; g.lineTo(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr); } g.closePath(); g.fill(); };
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  switch(st.decor){
    case 'snow': {
      // 雪花：上方兩角各 1 顆、右下 QR 旁 2 顆；六角主幹 + 分叉
      g.strokeStyle = soft; g.fillStyle = soft;
      const flake = (cx, cy, r) => {
        g.lineWidth = Math.max(3, r * 0.09);
        for(let i = 0; i < 6; i++){
          const a = i * Math.PI / 3;
          g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.stroke();
          for(const s of [-1, 1]){
            const bx = cx + Math.cos(a) * r * 0.62, by = cy + Math.sin(a) * r * 0.62;
            const ba = a + s * 0.65;
            g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.cos(ba) * r * 0.32, by + Math.sin(ba) * r * 0.32); g.stroke();
          }
        }
      };
      // 左下角當底部裝飾（避開右邊 QR）
      flake(litX + 6, topY - 6, 26);
      flake(W - pad - 30, pad + 32, 22);
      flake(litX, botY - 4, 24);
      flake(W - pad - 32, topY + 120, 14);
      for(let i = 0; i < 16; i++){ g.beginPath(); g.arc(pad + 70 + rnd(i) * (W - pad * 2 - 140), pad + 30 + rnd(i + 50) * 260, 2.5 + rnd(i + 9) * 2.5, 0, Math.PI * 2); g.fill(); }
      break;
    }
    case 'firework': {
      // 煙火：以兩角為中心畫放射狀短線 + 端點小圓
      g.strokeStyle = soft; g.fillStyle = soft;
      const burst = (cx, cy, r, n, seed) => {
        g.lineWidth = 4;
        for(let i = 0; i < n; i++){
          const a = (i / n) * Math.PI * 2 + rnd(seed) * 0.4;
          const l = r * (0.55 + rnd(seed + i) * 0.45);
          g.beginPath(); g.moveTo(cx + Math.cos(a) * r * 0.22, cy + Math.sin(a) * r * 0.22); g.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l); g.stroke();
          g.beginPath(); g.arc(cx + Math.cos(a) * l, cy + Math.sin(a) * l, 4, 0, Math.PI * 2); g.fill();
        }
      };
      burst(litX + 14, topY - 10, 30, 12, 3);
      burst(W - pad - 30, pad + 30, 22, 10, 7);
      burst(litX + 6, botY - 6, 28, 12, 11);
      break;
    }
    case 'lantern': {
      // 燈籠：紅燈籠（矩形身 + 上下蓋 + 吊線 + 流蘇）
      g.strokeStyle = soft; g.fillStyle = fill;
      const lantern = (cx, cy, w) => {
        const h = w * 1.2;
        g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy - h * 0.85); g.lineTo(cx, cy - h * 0.6); g.stroke();
        g.fillStyle = soft; roundRect(g, cx - w * 0.32, cy - h * 0.6, w * 0.64, h * 0.16, 4); g.fill();
        g.fillStyle = fill; g.beginPath(); g.ellipse(cx, cy, w * 0.5, h * 0.48, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = soft; g.lineWidth = 3; g.beginPath(); g.ellipse(cx, cy, w * 0.5, h * 0.48, 0, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.moveTo(cx, cy - h * 0.48); g.lineTo(cx, cy + h * 0.48); g.stroke();
        g.fillStyle = soft; roundRect(g, cx - w * 0.28, cy + h * 0.48, w * 0.56, h * 0.12, 4); g.fill();
        g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy + h * 0.6); g.lineTo(cx, cy + h * 0.92); g.stroke();
      };
      lantern(litX + 14, topY + 2, 30);
      lantern(W - pad - 30, pad + 34, 26);
      lantern(litX + 6, botY - 16, 26);
      break;
    }
    case 'hearts': {
      g.fillStyle = fill; g.strokeStyle = soft; g.lineWidth = 4;
      const heart = (cx, cy, s) => {
        g.beginPath();
        g.moveTo(cx, cy + s * 0.5);
        g.bezierCurveTo(cx - s * 0.9, cy - s * 0.1, cx - s * 0.35, cy - s * 0.75, cx, cy - s * 0.28);
        g.bezierCurveTo(cx + s * 0.35, cy - s * 0.75, cx + s * 0.9, cy - s * 0.1, cx, cy + s * 0.5);
        g.closePath(); g.fill(); g.stroke();
      };
      heart(litX + 16, topY - 2, 24); heart(W - pad - 30, pad + 30, 18); heart(litX + 8, botY - 10, 20);
      heart(litX + 44, topY - 24, 10); heart(W - pad - 52, pad + 50, 10);
      break;
    }
    case 'moon': {
      // 滿月 + 星星
      g.fillStyle = fill; g.beginPath(); g.arc(litX + 10, topY + 4, 28, 0, Math.PI * 2); g.fill();
      g.strokeStyle = soft; g.lineWidth = 4; g.beginPath(); g.arc(litX + 10, topY + 4, 28, 0, Math.PI * 2); g.stroke();
      g.fillStyle = soft;
      star(litX + 50, topY - 16, 8, 5); star(W - pad - 28, pad + 32, 13, 5); star(litX + 12, botY - 26, 9, 5); star(litX, botY - 4, 13, 5);
      break;
    }
    case 'pumpkin': {
      // 南瓜：橘色圓 + 蒂 + 兩個三角眼 + 笑嘴（線條畫，避免多色）
      g.fillStyle = fill; g.strokeStyle = soft; g.lineWidth = 4;
      const pump = (cx, cy, r) => {
        g.beginPath(); g.ellipse(cx, cy, r * 1.15, r, 0, 0, Math.PI * 2); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(cx, cy - r); g.lineTo(cx + r * 0.14, cy - r * 1.34); g.stroke();
        g.beginPath(); g.moveTo(cx - r * 0.42, cy - r * 0.12); g.lineTo(cx - r * 0.18, cy - r * 0.12); g.lineTo(cx - r * 0.30, cy - r * 0.36); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(cx + r * 0.42, cy - r * 0.12); g.lineTo(cx + r * 0.18, cy - r * 0.12); g.lineTo(cx + r * 0.30, cy - r * 0.36); g.closePath(); g.fill();
        g.beginPath(); g.arc(cx, cy + r * 0.08, r * 0.5, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
      };
      pump(litX + 14, topY + 4, 26); pump(litX + 8, botY - 22, 20);
      break;
    }
    case 'balloons': {
      // 氣球：橢圓 + 打結 + 線
      g.fillStyle = fill; g.strokeStyle = soft; g.lineWidth = 3;
      const balloon = (cx, cy, r) => {
        g.beginPath(); g.ellipse(cx, cy, r * 0.82, r, 0, 0, Math.PI * 2); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(cx, cy + r); g.lineTo(cx - r * 0.16, cy + r * 1.18); g.lineTo(cx + r * 0.16, cy + r * 1.18); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(cx, cy + r * 1.18); g.quadraticCurveTo(cx + r * 0.3, cy + r * 1.6, cx, cy + r * 2); g.stroke();
      };
      balloon(litX + 12, topY - 2, 22); balloon(litX + 46, topY - 14, 16); balloon(litX + 6, botY - 32, 18);
      break;
    }
    case 'stars': {
      g.fillStyle = soft;
      star(litX + 14, topY - 2, 20, 5); star(litX + 50, topY + 22, 10, 5); star(W - pad - 26, pad + 32, 15, 5); star(litX + 6, botY - 24, 15, 5); star(litX + 38, botY + 4, 8, 5);
      break;
    }
  }
  g.restore();
}
// 分享圖頂部主題彩帶（ribbon 版型用）：卡面上緣一小段主題色，上面寫「主題 emoji + 主題名」
// 呼叫放在卡面底色之後、內容之前；回傳是否畫了（讓內容自己決定要不要往下讓）
function drawShareRibbon(g, themeKey, W, pad, pal, dark, family, label){
  const st = shareThemeStyle(themeKey);
  if(!st || !label) return false;
  const h = 56, r = 40;
  const x = pad, y = pad, w = W - pad * 2;
  g.save();
  // 只填「卡面上緣」：上兩個角圓角、下緣切平
  g.fillStyle = pal.accent;
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r);
  g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r);
  g.closePath(); g.fill();
  g.fillStyle = dark ? '#0f172a' : '#ffffff';
  g.font = `800 28px ${family}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, W / 2, y + h / 2 + 2);
  g.restore();
  return true;
}

// ============ 分享成圖片 ============
// 分享圖角落的 QR 連到這個網站；放成全域常數，方便日後網址變更只改一處。
const SHARE_SITE_URL = 'https://defance2016.github.io/-life-game/life-game.html';
// 分享圖是否顯示 QR 碼：預設開啟；可在設定頁關閉（某些社群平台限制圖片內二維碼）。
function shareQrEnabled(){
  const p = (typeof getProfile === 'function') ? getProfile() : {};
  return p.shareQr !== false;
}
function toggleShareQr(){
  const p = (typeof getProfile === 'function') ? getProfile() : {};
  p.shareQr = !shareQrEnabled(); // 開啟 → 關、關閉 → 開
  db.set('profile', p);
  renderShareQrSwitch();
}
function renderShareQrSwitch(){
  const el = document.getElementById('shareQrSwitch');
  if(el) el.classList.toggle('on', shareQrEnabled());
}
// 在分享圖右下角繪製 QR 碼與「掃碼開啟」文字；讓看到圖的人能掃碼打開網站。
// qrDraw 若不存在（舊快取或載入失敗）則靜靜跳過，不影響分享圖本身。
function drawShareQr(g, rightX, bottomY, size, fg, bg, muted){
  if(!shareQrEnabled()) return;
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
// 畫挑戰分享圖的外框（背景 + 卡面 + 裝飾）；回傳 { pad, innerX, innerW, innerRight, y } 供後續內容排版
// 三張圖共用：一般（無主題）完全照旧（y = pad + 86），不會改變既有版型；有主題就擠出頂部裝飾帶與彩帶，不蓋文字。
// dock：底部要預留的高度（QR + 頁腳）；只有有主題時才把底部裝飾往上移到 dock 之上。
function shareThemeFrame(g, themeKey, W, H, pal, dark, family, dock){
  const { bg, cardBg, accent } = pal;
  const pad = 64, innerX = pad + 56, innerW = W - innerX * 2, innerRight = W - innerX;
  const st = shareThemeStyle(themeKey);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // 有主題時在背景（卡面外圈）也撒一層淡主題色圓晕，讓圖在動態牆上更像「節慶卡片」
  if(st){
    const rgb = shareHexToRgb(accent) || [15,118,110];
    const soft = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${dark ? 0.16 : 0.12})`;
    g.fillStyle = soft;
    g.beginPath(); g.arc(W - pad * 0.6, pad * 0.6, 220, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(pad * 0.4, H - pad * 0.5, 180, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = cardBg; roundRect(g, pad, pad, W - pad * 2, H - pad * 2, 40); g.fill();
  if(st) drawShareDeco(g, themeKey, W, H, pad, pal, dark, st.layout, dock);
  let top = pad + 86;
  if(st && st.layout === 'ribbon'){
    const th = (typeof CHALLENGE_THEME_MAP === 'object' && CHALLENGE_THEME_MAP && CHALLENGE_THEME_MAP[themeKey]) || null;
    const label = th ? `${th.emoji} ${t('challenge.theme.' + themeKey)}` : '';
    // 彩帶高 56px，內容起點改成 pad + 56 + 74（kicker 與彩帶下邊留 18px）
    if(drawShareRibbon(g, themeKey, W, pad, pal, dark, family, label)) top = pad + 56 + 74;
  } else if(st){
    // center / 其他主題：往下讓出裝飾帶（kicker 不會撞左上角的雪花/燈籠/月黑）；裝飾頂約到 pad+120
    top = pad + 132;
  }
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  return { pad, innerX, innerW, innerRight, y: top };
}
// 主題專屬的「版型」差異：center 版型把 kicker 置中（其餘照左對齊）；回傳 x 與 textAlign
function shareThemeKickerPos(themeKey, innerX, innerW, innerRight){
  const st = shareThemeStyle(themeKey);
  if(st && st.layout === 'center') return { x: innerX + innerW / 2, align: 'center' };
  return { x: innerX, align: 'left' };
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

// ============ 問題分享圖 ============
// 把單一問題畫成一張卡片：問題文字 + 象限 + 實驗歷程摘要 + 底部 QR（連到網站）。
// 為什麼做分享圖：問題需要別人回應，文字轉圖比純文字散發更容易被看到與轉傳。
function shareIssueImage(issueId){
  const it = db.getIssues().find(x => x.id === issueId);
  if(!it) return;
  const W = 1080;
  const dark = isDark();
  const { bg, cardBg, fg, muted, accent, divider } = sharePalette(dark);
  const family = '"Segoe UI", "Noto Sans TC", sans-serif';
  const pad = 64, innerX = pad + 56, innerW = W - innerX * 2;
  const exps = it.experiments || [];
  const q = QUAD_INDEX[it.quad];
  const Q_LH = 58;

  // 每支實驗只挑「有內容」的欄位（假設 / 結果 / 結論），避免空洞內容撐滿卡片
  const expBlocks = exps.map(e => {
    const rows = [];
    if(e.hypothesis) rows.push([t('issue.shareImgHypo'), e.hypothesis]);
    if(e.result) rows.push([t('issue.shareImgResult'), e.result]);
    if(e.conclusion) rows.push([t('issue.shareImgConcl'), e.conclusion]);
    return rows;
  }).filter(r => r.length);

  // 單一量算+繪製：paint=false 只推高度不畫，避免量算與繪製兩套韻律走音
  const measure = document.createElement('canvas').getContext('2d');
  function renderBody(g, paint){
    const m = paint ? g : measure;
    let y = pad + 100;
    // 小標題
    if(paint){ m.fillStyle = accent; m.font = `700 28px ${family}`; m.fillText(t('issue.shareImgTitle'), innerX, y); }
    y += 44;
    // 問題原文
    m.font = `700 44px ${family}`;
    if(paint) m.fillStyle = fg;
    const qn = wrapText(m, it.text, innerX, y, innerW, Q_LH, 4, !paint);
    y += qn * Q_LH + 8;
    // 象限
    if(q){
      if(paint){ m.fillStyle = q.color; m.font = `700 26px ${family}`; m.fillText(`${q.icon} ${q.name}`, innerX, y + 24); }
      y += 44;
    }
    // 建立日期（+ 已解決）
    if(paint){ m.fillStyle = muted; m.font = `400 22px ${family}`; m.fillText(t('issue.shareImgCreated', { date: it.created }) + (it.done ? ' · ' + t('issue.resolved') : ''), innerX, y + 16); }
    y += 38;
    // 分隔線
    if(paint){ m.strokeStyle = divider; m.lineWidth = 2; m.beginPath(); m.moveTo(innerX, y); m.lineTo(W - innerX, y); m.stroke(); }
    y += 44;
    // 實驗歷程
    if(expBlocks.length){
      if(paint){ m.fillStyle = accent; m.font = `700 28px ${family}`; m.fillText(t('issue.shareImgExps', { n: expBlocks.length }), innerX, y); }
      y += 40;
      expBlocks.forEach(rows => {
        const blockTop = y;
        rows.forEach(([label, val]) => {
          if(paint){ m.fillStyle = muted; m.font = `700 22px ${family}`; m.fillText(label, innerX + 24, y + 22); }
          y += 30;
          m.font = `400 26px ${family}`;
          if(paint) m.fillStyle = fg;
          const n = wrapText(m, val, innerX + 24, y + 26, innerW - 24, 36, 2, !paint);
          y += n * 36 + 10;
        });
        if(paint){ m.fillStyle = hexToRgba(accent, .35); m.fillRect(innerX, blockTop, 6, y - blockTop - 8); }
        y += 22;
      });
    } else {
      if(paint){ m.fillStyle = muted; m.font = `400 26px ${family}`; m.fillText(t('issue.shareImgNoExp'), innerX, y + 26); }
      y += 40;
    }
    return y;
  }

  // 先量一次取得內容底部，再決定畫布高度（底部留給邀請文字 + QR）
  const contentBottom = renderBody(null, false);
  const footBase = contentBottom + 76;
  const H = Math.round(footBase + 190);

  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = cardBg; roundRect(g, pad, pad, W - pad*2, H - pad*2, 40); g.fill();
  g.textAlign = 'left';
  renderBody(g, true);

  // 底部：邀請回應的文字 + QR
  g.fillStyle = fg; g.font = `600 26px ${family}`;
  g.fillText(t('issue.shareImgAsk'), innerX, footBase - 34);
  g.fillStyle = muted; g.font = `400 22px ${family}`;
  g.fillText(t('app.tagline'), innerX, footBase);
  drawShareQr(g, W - pad - 44, footBase + 12, 156, fg, cardBg, muted);

  showSharePreview(c.toDataURL('image/png'));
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
  const pushLine = (s) => lines.push(s.trimEnd());
  for(const tk of tokens){
    // 單一 token 本身已超過行寬（如無空格的長網址、邀請連結）：逐字元硬斷成多行，避免溢出畫布
    if(g.measureText(tk).width > maxW){
      if(line.trim()) { pushLine(line); line = ''; }
      if(lines.length >= maxLines){ truncated = true; break; }
      let rest = Array.from(tk);
      while(rest.length && lines.length < maxLines){
        let part = '';
        while(rest.length && g.measureText(part + rest[0]).width <= maxW) part += rest.shift();
        if(!part) part = rest.shift(); // 單字元仍超寬（極窄欄）→ 硬塞避免死循環
        pushLine(part);
      }
      if(rest.length) truncated = true;
      if(truncated) break;
      continue;
    }
    const test = line + tk;
    if(g.measureText(test).width > maxW && line){
      pushLine(line); line = tk;
      if(lines.length >= maxLines){ truncated = true; break; }
    } else line = test;
  }
  if(lines.length < maxLines && line) pushLine(line);
  // 超出 maxLines 仍有剩餘文字，或長 token 硬斷後還有殘餘：把最後一行截到不超寬再加省略號
  if(truncated){
    let cut = Array.from(lines[lines.length-1].trimEnd());
    while(cut.length && g.measureText(cut.join('').trimEnd() + '…').width > maxW) cut.pop();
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

