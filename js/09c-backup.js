/* 09c-backup — 資料匯出/匯入、IndexedDB 自動備份、v1 舊資料搬移
 * 由 09-log.js 拆出；AUTOBACKUP_DB/STORE/MAX 為本檔頂層常數。
 * 03-model.js 會呼叫 scheduleAutoBackup()（函式提升，跨檔可呼叫）。 */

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

// ============ 儲存容量提示 ============
// localStorage 每個 origin 約 5MB（多數瀏覽器），滿了就寫不進去，所以要先提醒使用者匯出備份。
// 用字串長度估算（UTF-16，1 字元約 2 bytes）而不是 navigator.storage.estimate()：
// 後者是整站（含 IndexedDB 快照）的數字，看不到 localStorage 本身的相對大小。
const STORAGE_LIMIT_BYTES = 5 * 1024 * 1024;
const STORAGE_WARN_RATIO = 0.75;
const STORAGE_FULL_RATIO = 0.9;
function storageUsageBytes(){
  let bytes = 0;
  try {
    for(let i = 0; i < localStorage.length; i++){
      const k = localStorage.key(i);
      if(!k || !k.startsWith(NS)) continue;
      bytes += (k.length + (localStorage.getItem(k) || '').length) * 2;
    }
  } catch(e){}
  return bytes;
}
function fmtBytes(b){
  if(b < 1024) return b + ' B';
  if(b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
  return (b / 1024 / 1024).toFixed(2) + ' MB';
}
function renderStorageUsage(){
  const box = document.getElementById('storageUsage');
  if(!box) return;
  const used = storageUsageBytes();
  const pct = Math.min(100, Math.round(used / STORAGE_LIMIT_BYTES * 100));
  const pctEl = document.getElementById('storagePct');
  const fill = document.getElementById('storageFill');
  const note = document.getElementById('storageNote');
  if(pctEl) pctEl.textContent = t('storage.usage', { used: fmtBytes(used), limit: '5 MB', pct });
  if(fill) fill.style.width = pct + '%';
  box.classList.remove('warn', 'full');
  if(pct >= STORAGE_FULL_RATIO * 100) box.classList.add('full');
  else if(pct >= STORAGE_WARN_RATIO * 100) box.classList.add('warn');
  if(note){
    const n = (db.getCheckins() || []).length;
    const a = (db.getAssessments() || []).length;
    const detail = t('storage.detail', { n, a, kb: Math.round(used / 1024) });
    let msg = t('storage.ok');
    if(pct >= STORAGE_FULL_RATIO * 100) msg = t('storage.full');
    else if(pct >= STORAGE_WARN_RATIO * 100) msg = t('storage.warn');
    note.textContent = detail + ' · ' + msg;
  }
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

