/* 13-preview — 賽事編輯器「分享圖預覽」區塊（從 12-event-editor.js 拆出）
 * 預覽狀態、版面/主題、拖曳方塊座標、貼圖與自訂主題、canvas 重繪與下載。
 * 與其他 js/*.js 共用全域作用域：依賴 09b-share.js（shareThemeStyle / 繪圖工具）、
 * 11-challenge.js（challengeCustoms / challengeShareImage）。
 * 必須排在 12-event-editor.js 之前：12 檔尾的 boot 會立刻呼叫 renderEventEditor()（→ eventPreviewPanelHtml），
 * 那時若本檔還沒執行就 ReferenceError。函式宣告跨檔會提升，但本檔的 let eventPreview 不會。
 * 兩頁都會載入本檔：life-game.html（主站）與 event-editor.html（獨立頁）。 */

// 獨立頁不載 10-app.js，沒有 setupPWA 也就沒註冊 SW；這裡補上，否則離線開編輯器是白頁。
// 主站由 setupPWA 註冊（要多掛 controllerchange 提示），所以只在 setupPWA 缺位時才做。
if(typeof setupPWA !== 'function' && 'serviceWorker' in navigator && location.protocol.startsWith('http')){
  navigator.serviceWorker.register('life-sw.js').catch(() => {});
}

// ---- 分享圖預覽（本頁用同一套 canvas 繪圖：challengeShareImage 傳 def + preview 選項）----
// 狀態放記憶體：選哪一場（"draft" 或既有 key）、可編輯文字、主題與版面（A）；
// 另有 B：直接拖曳圖上的文字方塊（pos 以 0–1 相對座標存）＋自訂貼圖文字（stickers）。
// 每次輸入只重繒預覽 canvas，不整頁重繪（不然表單會失焦）。
let eventPreview = {
  pick: 'draft', kicker: '', title: '', desc: '', periodText: '', progressText: '', footNote: '',
  theme: null, dark: null, align: null, qr: true, qrUrl: '',
  // B：文字方塊相對位（省略＝用預設位置）與貼圖
  pos: {}, stickers: [],
};
// 預覽圖上「可以拖的方塊」：key 對到 challengeShareImage 的 omit 名稱
const EVENT_PREVIEW_BLOCKS = ['kicker', 'title', 'desc', 'periodText', 'progressText', 'footNote'];
// 預覽用「這場」的 def：draft → 用目前草稿（未填名不給）；key → 用清單裡存的 def
function eventPreviewDef(){
  const key = eventPreview.pick;
  if(key === 'draft'){
    const d = challengeEditorDraft().draft;
    if(!String(d.name || '').trim()) return null;
    const raw = challengeDraftToRaw(d, 'ev_preview');
    return Object.assign({ badge:null, custom:true }, raw);
  }
  const c = challengeCustoms().find(x => x && x.key === key);
  if(!c) return null;
  return challengeDef(c.key) || Object.assign({ badge:null, custom:true }, c);
}
// 換場：全部還原預設
function eventPreviewPick(v){
  eventPreview.pick = v;
  eventPreview.kicker = ''; eventPreview.title = ''; eventPreview.desc = '';
  eventPreview.periodText = ''; eventPreview.progressText = ''; eventPreview.footNote = '';
  eventPreview.theme = null; eventPreview.dark = null; eventPreview.align = null;
  eventPreview.qr = true; eventPreview.qrUrl = '';
  eventPreview.pos = {}; eventPreview.stickers = [];
  renderEventEditor();
}
function eventPreviewEdit(field, v){
  eventPreview[field] = v;
  eventPreviewDraw();
}
function eventPreviewTheme(v){
  eventPreview.theme = v;
  eventPreviewDraw();
}
function eventPreviewToggleDark(v){
  // 三選一：null（跟系統）／true 暗／false 明
  eventPreview.dark = (v === 'dark') ? true : (v === 'light' ? false : null);
  eventPreviewDraw();
}
function eventPreviewAlign(v){
  eventPreview.align = (v === 'left' || v === 'center') ? v : null;
  eventPreviewDraw();
}
function eventPreviewQrToggle(v){
  eventPreview.qr = (v !== 'off');
  eventPreviewDraw();
}
// 預覽文字值：給 overlay 顯示用（空＝用預設）
function eventPreviewText(key, def){
  const v = eventPreview[key];
  if(v) return v;
  try {
    if(key === 'kicker') return t(shareThemeKickerKey('challenge.inviteKicker', def.theme));
    if(key === 'title') return shareThemeTitle(def, challengeDisplayName(def));
    if(key === 'desc') return challengeDesc(def);
    if(key === 'periodText') return t('challenge.invitePeriod', { from: today(), to: def.days > 0 ? challengeAddDays(today(), def.days) : '∞' });
    if(key === 'progressText') return t('challenge.inviteProgressLine', { cur: 0, goal: Math.max(1, Number(def.target) || 1) });
    if(key === 'footNote') return t('challenge.previewInviteNote');
  } catch(e){}
  return '';
}
// 預覽用常數：canvas 尺寸與底圖預設值（roster 只有主站場次才畫，預覽固定 1180 高）
const EVENT_PREVIEW_W = 1080, EVENT_PREVIEW_H = 1180;
// 套用預覽主題（未指定時用 def 本身的主題）
function eventPreviewThemeKey(def){
  return (eventPreview.theme === null || eventPreview.theme === undefined) ? ((def && def.theme) || '') : eventPreview.theme;
}
// 對齊：preview.align 有選就用；否則跟主題預設（center 版型置中，其餘靠左）
function eventPreviewAlignMode(def){
  if(eventPreview.align === 'left' || eventPreview.align === 'center') return eventPreview.align;
  const st = (typeof shareThemeStyle === 'function') ? shareThemeStyle(eventPreviewThemeKey(def)) : null;
  return (st && st.layout === 'center') ? 'center' : 'left';
}
// 預設座標：跟 challengeShareImage 的版型公式一致（W=1080, H=1180）→ 六個文字方塊一開始就有 handle 可拖
// y 存底圖的 baseline（底圖 textBaseline='alphabetic'）；canvas 繪製與 handle 定位時再換算
function eventPreviewDefaultPos(def){
  const st = (typeof shareThemeStyle === 'function') ? shareThemeStyle(eventPreviewThemeKey(def)) : null;
  let top = 64 + 86;
  if(st && st.layout === 'ribbon') top = 64 + 56 + 74;
  else if(st) top = 64 + 132;
  const innerX = 64 + 56, innerW = EVENT_PREVIEW_W - innerX * 2;
  const center = eventPreviewAlignMode(def) === 'center';
  const x = center ? innerX + innerW / 2 : innerX;
  const yKicker = top, yTitle = yKicker + 70, yDesc = yTitle + 64,
        yPeriod = yDesc + 96, yProgress = yPeriod + 56, yFoot = yProgress + 56 + 60 + 52 + 48;
  // kicker/title 跟隨對齊模式（底圖用 kPos.align），其餘內文固定靠左
  return {
    kicker: { x: x / EVENT_PREVIEW_W, y: yKicker / EVENT_PREVIEW_H, align: center ? 'center' : 'left' },
    title: { x: x / EVENT_PREVIEW_W, y: yTitle / EVENT_PREVIEW_H, align: center ? 'center' : 'left' },
    desc: { x: innerX / EVENT_PREVIEW_W, y: yDesc / EVENT_PREVIEW_H },
    periodText: { x: innerX / EVENT_PREVIEW_W, y: yPeriod / EVENT_PREVIEW_H },
    progressText: { x: innerX / EVENT_PREVIEW_W, y: yProgress / EVENT_PREVIEW_H },
    footNote: { x: innerX / EVENT_PREVIEW_W, y: yFoot / EVENT_PREVIEW_H },
  };
}
// 拿方塊位置的統一入口：拖過就用拖的，沒拖過用預設座標
function eventPreviewPosOf(key, def, defaults){
  return eventPreview.pos[key] || (defaults || eventPreviewDefaultPos(def))[key];
}
// 視窗尺寸變了 canvas 顯示尺寸也變 → overlay 要重算座標（只綁一次）
let _eventPreviewResizeBound = false;
function eventPreviewBindResize(){
  if(_eventPreviewResizeBound) return;
  _eventPreviewResizeBound = true;
  window.addEventListener('resize', () => {
    const canvas = document.getElementById('evPreviewCanvas');
    const def = eventPreviewDef();
    if(!canvas || !def || !canvas.classList.contains('ev-preview-show')) return;
    eventPreviewLayoutOverlay(canvas.width, canvas.height, def);
  });
}
// 重繒預覽：canvas 繪底圖（omit 掉被拖走的文字）→ 再把 overlay 文字與貼圖畫上去
function eventPreviewDraw(){
  const canvas = document.getElementById('evPreviewCanvas');
  const def = eventPreviewDef();
  // 預覽按鈕 disabled 狀態跟著 reb（草稿首次填名時不用整頁重繪就能點）
  document.querySelectorAll('.ev-preview-panel .ev-preview-draw-btn').forEach(b => { b.disabled = !def; });
  if(!canvas) return;
  if(!def || typeof challengeShareImage !== 'function'){
    canvas.classList.remove('ev-preview-show');
    return;
  }
  const startDate = today();
  const endDate = def.days > 0 ? challengeAddDays(startDate, def.days) : '';
  // 六個方塊一律由 overlay 負責繪製（底圖全部 omit）：「位置」只有一份來源，handle 在哪文字就在哪
  // 這樣沒拖過的方塊也不會跟底圖重疊成兩層
  const omit = EVENT_PREVIEW_BLOCKS.slice();
  const opts = {
    def: Object.assign({}, def, { key: def.key || 'ev_preview' }),
    startDate, endDate,
    progress: { cur: 0, goal: Math.max(1, Number(def.target) || 1), done: false },
    omit,
    preview: {
      kicker: eventPreview.kicker, title: eventPreview.title, desc: eventPreview.desc,
      periodText: eventPreview.periodText, progressText: eventPreview.progressText, footNote: eventPreview.footNote,
      qr: eventPreview.qr, qrUrl: eventPreview.qrUrl,
      dark: (eventPreview.dark === null) ? undefined : eventPreview.dark,
      align: (eventPreview.align === null) ? undefined : eventPreview.align,
    },
  };
  opts.preview.theme = (eventPreview.theme === null) ? (def.theme || '') : eventPreview.theme;
  let baseUrl = '';
  try { baseUrl = challengeShareImage(opts); } catch(e){ console.error('[event preview]', e); return; }
  if(!baseUrl) return;
  const base = new Image();
  base.onload = () => {
    try {
      canvas.width = base.width; canvas.height = base.height;
      const g = canvas.getContext('2d');
      g.drawImage(base, 0, 0);
      eventPreviewOverlayPaint(g, canvas.width, canvas.height, def);
      canvas.classList.add('ev-preview-show');
      eventPreviewLayoutOverlay(canvas.width, canvas.height, def);
    } catch(e){ console.error('[event preview paint]', e); }
  };
  base.src = baseUrl;
}
// 把被拖走的文字（＋貼圖）畫在 canvas 上；字型與底圖共用同一套（字級取原版型數值）
const EVENT_PREVIEW_FONT = '"Segoe UI", "Noto Sans TC", sans-serif';
const EVENT_PREVIEW_SIZE = { kicker:30, title:56, desc:30, periodText:34, progressText:34, footNote:24 };
function eventPreviewOverlayPaint(g, W, H, def){
  const dark = (eventPreview.dark === null) ? isDark() : eventPreview.dark;
  const defWithTheme = Object.assign({}, def, { theme: eventPreviewThemeKey(def) });
  const pal = sharePaletteFor(defWithTheme, dark);
  const colors = { kicker: pal.accent, title: pal.fg, desc: pal.muted, periodText: pal.fg, progressText: pal.accent, footNote: pal.muted };
  const weights = { kicker:700, title:800, desc:400, periodText:700, progressText:700, footNote:400 };
  const innerX = 64 + 56, innerW = W - innerX * 2;
  const defaults = eventPreviewDefaultPos(def);
  EVENT_PREVIEW_BLOCKS.forEach(k => {
    // 沒拖過就用預設座標；底圖全部 omit，所以六個都要畫
    const p = eventPreviewPosOf(k, def, defaults);
    if(!p) return;
    const txt = eventPreviewText(k, def);
    if(!txt) return;
    const size = EVENT_PREVIEW_SIZE[k];
    g.save();
    g.fillStyle = colors[k];
    g.font = `${weights[k]} ${size}px ${EVENT_PREVIEW_FONT}`;
    // y 以 baseline 存：alfabetic 與底圖一致，換行行距也照底圖
    g.textBaseline = 'alphabetic';
    const centered = (k === 'kicker' || k === 'title') && eventPreviewAlignMode(def) === 'center';
    g.textAlign = centered ? 'center' : 'left';
    if(k === 'desc' || k === 'footNote'){
      // 長文字用現有 wrapText；換行寬度與行距照底圖（desc innerW/42、footNote innerW-200/36）
      const w = (k === 'footNote') ? innerW - 200 : innerW;
      const lh = (k === 'footNote') ? 36 : 42;
      wrapText(g, txt, p.x * W, p.y * H, w, lh, 2, false);
    } else {
      g.fillText(txt, p.x * W, p.y * H);
    }
    g.restore();
  });
  // 自訂貼圖（可拖的 emoji／文字／自己的圖片）：置中對齊
  eventPreview.stickers.forEach(s => {
    const sz = s.size || 72;
    if(s.src){
      // 圖片貼圖：以「寬或高＝size」等比縮放，中心點 = (x,y)
      // 用全域圖片快取（下方 load 時建立）— 尚未載完就略過，載完會再重繪
      const im = eventPreviewStickerImage(s);
      if(!im) return;
      const k = sz / Math.max(im.width || 1, im.height || 1);
      const w = im.width * k, h = im.height * k;
      g.save();
      g.drawImage(im, s.x * W - w / 2, s.y * H - h / 2, w, h);
      g.restore();
      return;
    }
    const txt = String(s.text || '').trim();
    if(!txt) return;
    g.save();
    g.fillStyle = s.color || pal.fg;
    g.font = `800 ${sz}px ${EVENT_PREVIEW_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(txt, s.x * W, s.y * H);
    g.restore();
  });
}
// 貼圖圖片快取：src（dataUrl）→ Image；載入後觸發一次預覽重繪
const _eventPreviewImgs = {};
function eventPreviewStickerImage(s){
  const src = s && s.src;
  if(!src) return null;
  const c = _eventPreviewImgs[src];
  if(c && c.complete && c.naturalWidth) return c;
  if(!c){
    const im = new Image();
    im.onload = () => { try { eventPreviewDraw(); } catch(e){} };
    im.src = src;
    _eventPreviewImgs[src] = im;
  }
  return null;
}
// ---- 分享主題（自訂）：把編輯好的預覽圖排好（文字／位置／貼圖／色系／對齊）存下來重用 ----
// 存在 challenges.customThemes[]（不升 SCHEMA_VERSION，非破壞性新增）。
// 一筆 theme: { key, name, kicker, title, desc, periodText, progressText, footNote,
//   theme, dark, align, qr, pos, stickers, ico }
// pos / stickers 是 0–1 相對座標，跟 eventPreview 同形狀；套用時直接覆蓋 eventPreview。
function challengeThemeStore(){
  const st = challengeStore();
  return Array.isArray(st.customThemes) ? st.customThemes : [];
}
function saveChallengeThemeStore(list){
  const st = challengeStore();
  st.customThemes = list;
  saveChallengeStore(st);
}
// 目前預覽狀態 → 一筆可存的 theme；name 由使用者給（空就 fallback）
function eventThemeSnapshot(name){
  const nm = String(name || '').trim().slice(0, 20);
  if(!nm) return null;
  return {
    key: 'th_' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
    name: nm,
    kicker: eventPreview.kicker, title: eventPreview.title, desc: eventPreview.desc,
    periodText: eventPreview.periodText, progressText: eventPreview.progressText, footNote: eventPreview.footNote,
    theme: eventPreview.theme, dark: eventPreview.dark, align: eventPreview.align,
    qr: eventPreview.qr,
    // pos / stickers 深拷貝（不改到目前預覽的活物件）
    pos: JSON.parse(JSON.stringify(eventPreview.pos || {})),
    stickers: JSON.parse(JSON.stringify(eventPreview.stickers || [])),
  };
}
// 存目前樣式為主題（按鈕呼叫）
function eventPreviewSaveTheme(){
  const nm = (typeof prompt === 'function' ? prompt(t('challenge.previewThemeName')) : '') || '';
  if(!String(nm).trim()) return;
  const snap = eventThemeSnapshot(nm);
  if(!snap) return;
  const list = challengeThemeStore().slice();
  // 同名就覆蓋（避免一直堆重複）
  const i = list.findIndex(x => x && x.name === snap.name);
  if(i >= 0) list[i] = snap; else list.push(snap);
  if(list.length > 20) list.splice(0, list.length - 20);
  saveChallengeThemeStore(list);
  renderEventEditor();
  eventLog(t('challenge.previewThemeSaved'));
}
// 套用自訂主題到目前預覽（複製一份，之後改預覽不會動到主題）
function eventPreviewApplyTheme(key){
  const th = challengeThemeStore().find(x => x && x.key === key);
  if(!th) return;
  eventPreview.kicker = th.kicker || ''; eventPreview.title = th.title || ''; eventPreview.desc = th.desc || '';
  eventPreview.periodText = th.periodText || ''; eventPreview.progressText = th.progressText || ''; eventPreview.footNote = th.footNote || '';
  eventPreview.theme = (th.theme === undefined) ? null : th.theme;
  eventPreview.dark = (th.dark === undefined) ? null : th.dark;
  eventPreview.align = (th.align === undefined) ? null : th.align;
  eventPreview.qr = (th.qr !== false);
  eventPreview.pos = JSON.parse(JSON.stringify(th.pos || {}));
  eventPreview.stickers = JSON.parse(JSON.stringify(th.stickers || []));
  renderEventEditor();
  eventLog(t('challenge.previewThemeApplied'));
}
function eventPreviewDeleteTheme(key){
  const list = challengeThemeStore().filter(x => x && x.key !== key);
  saveChallengeThemeStore(list);
  renderEventEditor();
}
// 下拉選擇：有 key 就套用，選「管理」就把目前選到的再按一次選項？
// 這裡做兩段：選一台主題→套用；選「管理」→ prompt 要刪哪一顆（同名數少，直接列出編號）
function eventPreviewMyThemePick(v){
  if(!v) return;
  if(v === '__del__'){
    const list = challengeThemeStore();
    if(!list.length) return;
    const names = list.map((x, i) => (i + 1) + '. ' + x.name).join('\n');
    const ans = (typeof prompt === 'function' ? prompt(t('challenge.previewThemeDelHint') + '\n' + names) : '') || '';
    const i = Math.round(Number(ans)) - 1;
    if(i >= 0 && i < list.length) eventPreviewDeleteTheme(list[i].key);
    else renderEventEditor();
    return;
  }
  eventPreviewApplyTheme(v);
}
// overlay DOM（拖曳方塊）：canvas 上面疊可拖的絕對定位 div；座標用 0–1 相對
// 位置一律對齊 canvas 實際顯示框（stage 可能比 canvas 寬），handle 的中心對到文字 baseline 的視覺中心
function eventPreviewLayoutOverlay(W, H, def){
  const stage = document.getElementById('evPreviewStage');
  if(!stage) return;
  const canvas = document.getElementById('evPreviewCanvas');
  const old = stage.querySelector('.ev-preview-ov');
  if(old) old.remove();
  // stage 內邊距與 canvas 顯示位置：ov 要用 canvas 的實際位置，不然百分比會偏
  const stRect = stage.getBoundingClientRect();
  const cRect = canvas ? canvas.getBoundingClientRect() : stRect;
  const cw = cRect.width || 1, ch = cRect.height || 1;
  const sc = cw / W;
  const box = document.createElement('div');
  box.className = 'ev-preview-ov';
  box.style.left = (cRect.left - stRect.left) + 'px';
  box.style.top = (cRect.top - stRect.top) + 'px';
  box.style.width = cw + 'px';
  box.style.height = ch + 'px';
  const defaults = eventPreviewDefaultPos(def);
  const items = [];
  EVENT_PREVIEW_BLOCKS.forEach(k => {
    const txt = eventPreviewText(k, def);
    if(!txt) return;
    const p = eventPreviewPosOf(k, def, defaults);
    if(!p) return;
    // y 存 baseline；overlay 以文字中線放置，往上補半個字高（中文字視覺中心約 0.35em）
    items.push({ k, label: txt, x: p.x, y: p.y, size: EVENT_PREVIEW_SIZE[k], align: p.align });
  });
  (eventPreview.stickers || []).forEach((s) => {
    const label = s.src ? (t('challenge.previewStickerImage') || '🖼') : (s.text || '✳');
    items.push({ k: 'sticker:' + s.id, label: label, x: s.x, y: s.y, size: s.size || 72, sticker: s });
  });
  items.forEach(it => {
    const d = document.createElement('div');
    d.className = 'ev-preview-handle' + (it.sticker ? ' ev-preview-handle-sticker' : '');
    if(it.sticker && it.sticker.src){
      // 圖片貼圖：handle 用縮圖當背景，大小同 canvas 的繪製尺寸
      d.classList.add('ev-preview-handle-img');
      const pxSize = Math.max(16, Math.round(it.size * sc));
      d.style.width = pxSize + 'px';
      d.style.height = pxSize + 'px';
      d.style.backgroundImage = 'url(' + JSON.stringify(it.sticker.src) + ')';
      d.textContent = '';
    } else {
      d.textContent = it.label;
    }
    d.style.left = (it.x * 100) + '%';
    // baseline → middle：offset = -0.35em（em 用實際顯示字級）
    const px = Math.max(10, Math.round(it.size * sc));
    if(!(it.sticker && it.sticker.src)) d.style.fontSize = px + 'px';
    d.style.top = (it.y * 100) + '%';
    // 靠左對齊：handle 從字首往右長，transform 不置中 x，避免左邊被撐出 canvas
    d.style.transform = (it.sticker || it.align === 'center') ? 'translate(-50%, calc(-50% - 0.35em))' : 'translate(0, calc(-50% - 0.35em))';
    if(it.sticker) d.style.transform = 'translate(-50%, -50%)';
    d.dataset.key = it.k;
    d.dataset.align = it.align || 'left';
    box.appendChild(d);
    eventPreviewBindDrag(d, it, box);
  });
  stage.appendChild(box);
  eventPreviewBindResize();
}
// 拖曳：pointerdown 記開始位，move 更新（%），up 寫回 eventPreview → 重繒
// 位移量只算 move 期間的 delta，避免抓住字尾時跳到指標中心
function eventPreviewBindDrag(el, it, box){
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const rect = (box || el.parentElement).getBoundingClientRect();
    const startX = (el._nx !== undefined) ? el._nx : it.x;
    const startY = (el._ny !== undefined) ? el._ny : it.y;
    const px0 = e.clientX, py0 = e.clientY;
    const move = (ev) => {
      const x = Math.min(1, Math.max(0, startX + (ev.clientX - px0) / rect.width));
      const y = Math.min(1, Math.max(0, startY + (ev.clientY - py0) / rect.height));
      el.style.left = (x * 100) + '%';
      el.style.top = (y * 100) + '%';
      el._nx = x; el._ny = y;
    };
    const up = () => {
      const nx = (el._nx !== undefined) ? el._nx : startX;
      const ny = (el._ny !== undefined) ? el._ny : startY;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if(it.sticker){
        const s = eventPreview.stickers.find(z => z.id === it.sticker.id);
        if(s){ s.x = nx; s.y = ny; }
      } else if(it.k !== 'sticker'){
        eventPreview.pos[it.k] = { x: nx, y: ny };
      }
      eventPreviewDraw();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}
// 新增貼圖（下一個 id；預設放中央，大小 72，白/黑依主題）
function eventPreviewAddSticker(){
  const id = 'st' + Date.now().toString(36);
  eventPreview.stickers.push({ id, text: '✨ 加油', x: 0.5, y: 0.5, size: 72, color: '' });
  // 貼圖清單是 DOM，新增後要重繪面板才看得到輸入框
  renderEventEditor();
}
// 新增圖片貼圖：選圖 → 縮圖轉 dataUrl 存進 sticker（不存原檔，只存縮圖，避免 LocalStorage 撐爆）
const EVENT_PREVIEW_IMG_MAX = 512;
function eventPreviewAddImage(){
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = () => {
    const f = inp.files && inp.files[0];
    if(!f) return;
    if(f.size > 6 * 1024 * 1024){ log(t('challenge.previewImgTooBig')); return; }
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        try {
          const k = Math.min(1, EVENT_PREVIEW_IMG_MAX / Math.max(im.width || 1, im.height || 1));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(im.width * k));
          c.height = Math.max(1, Math.round(im.height * k));
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          const src = c.toDataURL('image/png');
          const id = 'st' + Date.now().toString(36);
          eventPreview.stickers.push({ id, src, x: 0.5, y: 0.5, size: 160 });
          _eventPreviewImgs[src] = im;
          renderEventEditor();
        } catch(e){ log(t('challenge.previewImgFail')); }
      };
      im.onerror = () => log(t('challenge.previewImgFail'));
      im.src = fr.result;
    };
    fr.onerror = () => log(t('challenge.previewImgFail'));
    fr.readAsDataURL(f);
  };
  inp.click();
}
// 貼圖編輯（改字／字級）：即時重繒
function eventPreviewStickerEdit(id, field, v){
  const s = eventPreview.stickers.find(z => z.id === id);
  if(!s) return;
  if(field === 'size'){
    const max = s.src ? 480 : 240;
    s.size = Math.max(24, Math.min(max, Math.round(Number(v) || 72)));
  } else {
    s[field] = v;
  }
  eventPreviewDraw();
}
function eventPreviewStickerRemove(id){
  eventPreview.stickers = eventPreview.stickers.filter(z => z.id !== id);
  renderEventEditor();
}
// 統一還原：文字、版面、位置、貼圖、主題全回預設
function eventPreviewResetAll(){
  eventPreview.kicker = ''; eventPreview.title = ''; eventPreview.desc = '';
  eventPreview.periodText = ''; eventPreview.progressText = ''; eventPreview.footNote = '';
  eventPreview.theme = null; eventPreview.dark = null; eventPreview.align = null;
  eventPreview.qr = true; eventPreview.qrUrl = '';
  eventPreview.pos = {}; eventPreview.stickers = [];
  renderEventEditor();
}
// 預覽區面板 html：選場（草稿＋清單）＋A 欄位＋B 拖曳舞台＋貼圖＋按鈕
function eventPreviewPanelHtml(){
  const def = eventPreviewDef();
  const customs = challengeCustoms();
  const draftName = String(challengeEditorDraft().draft.name || '').trim();
  const draftLabel = t('challenge.previewPickDraft') + (draftName ? '：' + draftName : '');
  const pickOpts = [`<option value="draft"${eventPreview.pick === 'draft' ? ' selected' : ''}>${escapeHtml(draftLabel)}</option>`]
    .concat(customs.map(c => `<option value="${escapeHtml(String(c.key))}"${eventPreview.pick === c.key ? ' selected' : ''}>${escapeHtml((c.ico || '🎯') + ' ' + (c.name || ''))}</option>`)).join('');
  const themeVal = (eventPreview.theme === null) ? ((def && def.theme) || '') : eventPreview.theme;
  const themeOpts = [`<option value=""${!themeVal ? ' selected' : ''}>${escapeHtml(t('challenge.themeNone'))}</option>`]
    .concat(CHALLENGE_THEMES.filter(th => th.key).map(th => `<option value="${th.key}"${themeVal === th.key ? ' selected' : ''}>${th.emoji} ${escapeHtml(t('challenge.theme.' + th.key))}</option>`)).join('');
  const darkVal = (eventPreview.dark === null) ? 'auto' : (eventPreview.dark ? 'dark' : 'light');
  const darkOpts = ['auto','light','dark'].map(v => `<option value="${v}"${darkVal === v ? ' selected' : ''}>${escapeHtml(t('challenge.previewDark.' + v))}</option>`).join('');
  const alignVal = eventPreview.align || 'auto';
  const alignOpts = ['auto','left','center'].map(v => `<option value="${v}"${alignVal === v ? ' selected' : ''}>${escapeHtml(t('challenge.previewAlign.' + v))}</option>`).join('');
  const qrVal = eventPreview.qr ? 'on' : 'off';
  // 自訂分享主題：存下來的樣式（下拉套用＋刪）
  const myThemes = challengeThemeStore();
  const myThemeOpts = `<option value="">${escapeHtml(t('challenge.previewThemePick'))}</option>` +
    myThemes.map(x => `<option value="${escapeHtml(x.key)}">${escapeHtml(x.name)}</option>`).join('') +
    (myThemes.length ? `<option value="__del__">${escapeHtml(t('challenge.previewThemeManage'))}</option>` : '');
  const myThemeHtml = `<div class="ev-preview-mytheme">
    <label class="ev-field"><span>${escapeHtml(t('challenge.previewMyThemes'))}</span>
      <select id="evPreviewMyThemeSel" onchange="eventPreviewMyThemePick(this.value)">${myThemeOpts}</select></label>
  </div>`;
  const stickerHtml = (eventPreview.stickers || []).map(s => `<div class="ev-preview-sticker">${s.src ? `
      <img class="ev-preview-sticker-thumb" src="${escapeHtml(s.src)}" alt="${escapeHtml(t('challenge.previewStickerImage'))}">
      <span class="ev-preview-sticker-img-label">${escapeHtml(t('challenge.previewStickerImage'))}</span>
    ` : `
      <input type="text" maxlength="20" value="${escapeHtml(s.text || '')}" oninput="eventPreviewStickerEdit('${escapeHtml(s.id)}','text',this.value)" aria-label="${escapeHtml(t('challenge.previewStickerText'))}">
    `}
      <input type="number" min="24" max="${s.src ? 480 : 240}" value="${escapeHtml(String(s.size || 72))}" oninput="eventPreviewStickerEdit('${escapeHtml(s.id)}','size',this.value)" aria-label="${escapeHtml(t('challenge.previewStickerSize'))}">
      <button type="button" class="chal-del" onclick="eventPreviewStickerRemove('${escapeHtml(s.id)}')" title="${escapeHtml(t('challenge.previewStickerRemove'))}" aria-label="${escapeHtml(t('challenge.previewStickerRemove'))}">🗑</button>
    </div>`).join('');
  const noDef = !def;
  return `<div class="ev-preview-panel">
    <label class="ev-field"><span>${escapeHtml(t('challenge.previewPickLabel'))}</span>
      <select id="evPreviewPick" onchange="eventPreviewPick(this.value)">${pickOpts}</select></label>
    <div class="ev-preview-fields">
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewKicker'))}</span>
        <input type="text" maxlength="40" value="${escapeHtml(eventPreview.kicker)}" placeholder="${escapeHtml(t('challenge.previewKickerPh'))}" oninput="eventPreviewEdit('kicker', this.value)"></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewTitleLabel'))}</span>
        <input type="text" maxlength="40" value="${escapeHtml(eventPreview.title)}" placeholder="${escapeHtml(t('challenge.previewTitlePh'))}" oninput="eventPreviewEdit('title', this.value)"></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewDesc'))}</span>
        <input type="text" maxlength="80" value="${escapeHtml(eventPreview.desc)}" placeholder="${escapeHtml(t('challenge.previewDescPh'))}" oninput="eventPreviewEdit('desc', this.value)"></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewPeriodText'))}</span>
        <input type="text" maxlength="40" value="${escapeHtml(eventPreview.periodText)}" placeholder="${escapeHtml(t('challenge.previewPeriodPh'))}" oninput="eventPreviewEdit('periodText', this.value)"></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewProgressText'))}</span>
        <input type="text" maxlength="30" value="${escapeHtml(eventPreview.progressText)}" placeholder="${escapeHtml(t('challenge.previewProgressPh'))}" oninput="eventPreviewEdit('progressText', this.value)"></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewFootNote'))}</span>
        <input type="text" maxlength="60" value="${escapeHtml(eventPreview.footNote)}" placeholder="${escapeHtml(t('challenge.previewFootNotePh'))}" oninput="eventPreviewEdit('footNote', this.value)"></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewThemeLabel'))}</span>
        <select id="evPreviewThemeSel" onchange="eventPreviewTheme(this.value)">${themeOpts}</select></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewDarkLabel'))}</span>
        <select id="evPreviewDarkSel" onchange="eventPreviewToggleDark(this.value)">${darkOpts}</select></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewAlignLabel'))}</span>
        <select id="evPreviewAlignSel" onchange="eventPreviewAlign(this.value)">${alignOpts}</select></label>
      <label class="ev-field"><span>${escapeHtml(t('challenge.previewQrLabel'))}</span>
        <select id="evPreviewQrSel" onchange="eventPreviewQrToggle(this.value)">
          <option value="on"${qrVal === 'on' ? ' selected' : ''}>${escapeHtml(t('challenge.previewQrOn'))}</option>
          <option value="off"${qrVal === 'off' ? ' selected' : ''}>${escapeHtml(t('challenge.previewQrOff'))}</option>
        </select></label>
    </div>
    <div class="ev-preview-hint">${escapeHtml(t('challenge.previewDragHint'))}</div>
    ${myThemeHtml}
    <div class="ev-preview-stage" id="evPreviewStage">
      <canvas id="evPreviewCanvas" class="ev-preview-canvas" aria-label="${escapeHtml(t('challenge.previewTitle'))}"></canvas>
    </div>
    ${noDef ? `<div class="chal-custom-hint">${escapeHtml(t('challenge.previewNeedDef'))}</div>` : ''}
    <div class="ev-item-actions">
      <button type="button" class="btn btn-secondary ev-btn ev-preview-draw-btn" onclick="eventPreviewAddSticker()"${noDef ? ' disabled' : ''}>${escapeHtml(t('challenge.previewAddSticker'))}</button>
      <button type="button" class="btn btn-secondary ev-btn ev-preview-draw-btn" onclick="eventPreviewAddImage()"${noDef ? ' disabled' : ''}>${escapeHtml(t('challenge.previewAddImage'))}</button>
      <button type="button" class="btn btn-secondary ev-btn ev-preview-draw-btn" onclick="eventPreviewDraw()"${noDef ? ' disabled' : ''}>${escapeHtml(t('challenge.previewRender'))}</button>
      <button type="button" class="btn btn-secondary ev-btn ev-preview-draw-btn" onclick="eventPreviewSaveTheme()"${noDef ? ' disabled' : ''}>${escapeHtml(t('challenge.previewSaveTheme'))}</button>
      <button type="button" class="btn btn-primary ev-btn ev-preview-draw-btn" onclick="eventPreviewDownload()"${noDef ? ' disabled' : ''}>${escapeHtml(t('challenge.previewDownload'))}</button>
      <button type="button" class="btn btn-secondary ev-btn ev-preview-draw-btn" onclick="eventPreviewResetAll()"${noDef ? ' disabled' : ''}>${escapeHtml(t('challenge.previewReset'))}</button>
    </div>
    ${stickerHtml ? `<div class="ev-preview-stickers">${stickerHtml}</div>` : ''}
  </div>`;
}
// 還原成預設文字（相容舊呼叫，轉給 eventPreviewResetAll）
function eventPreviewReset(){ eventPreviewResetAll(); }
// 下載預覽圖（canvas → dataUrl）
function eventPreviewDownload(){
  const canvas = document.getElementById('evPreviewCanvas');
  if(!canvas || !canvas.classList.contains('ev-preview-show')) return;
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = t('share.filename', { date: today() });
  a.click();
}
