// 生命遊戲框架 v2 — Service Worker（離線快取）
// 注意：CACHE 名稱需與 v1（life-game-v1）不同，否則同源下兩個版本會互相覆蓋快取。
// 只快取同源頁面（跨域請求直接放給瀏覽器，見 fetch handler）。
const CACHE = 'life-game-v2.76';
const CORE = [
  './life-game.html',
  // 賽事編輯器獨立頁（設定頁與今日頁的入口都連到這裡；不載 10-app.js）
  './event-editor.html',
  // 樣式從 html 抽出成獨立檔：改 html 不必重載 67KB CSS，離線也要有它
  './styles.css',
  './',
  // Pages 首頁轉址頁：離線時導覽到 / 也要能開，所以一起預快取
  './index.html',
  // PWA：manifest 與圖示（Chrome 安裝提示與 Android splash 只讀得到預快取的靜態檔）
  './manifest.json',
  './images/icons/icon-192.png',
  './images/icons/icon-512.png',
  './images/icons/icon-maskable-512.png',
  './images/icons/apple-touch-icon.png',
  // 頁面腳本（經典 script，順序不可調換；改動這些檔案時請一併升級 CACHE 版號）
  './js/00-globals.js',
  './js/00c-icons.js',
  './js/01-strings.js',
  './js/01-strings-zh.js',
  './js/01-strings-en.js',
  './js/02-data.js',
  './js/03-model.js',
  './js/04-badges.js',
  './js/05-charts.js',
  './js/06-today.js',
  './js/06b-widgets.js',
  './js/06c-autoscore.js',
  './js/07-checkin.js',
  './js/08a-trends.js',
  './js/08b-monthly.js',
  './js/08c-ritual.js',
  './js/08d-weekly.js',
  './js/08e-moment.js',
  './js/09a-diary.js',
  './js/09b-qr.js',
  './js/09b-share.js',
  './js/09c-backup.js',
  './js/09d-issues.js',
  './js/09e-profile.js',
  './js/09f-detail.js',
  './js/11-challenge.js',
  './js/12-event-editor.js',
  './js/13-preview.js',
  './js/10-app.js',
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  // 逐檔快取（allSettled）：addAll 只要有一個 URL 失敗就整批 abort，
  // 導致新 CACHE 是空的、舊 CACHE 又被 activate 刪掉 → 手機端出現新舊 js 混搭。
  e.waitUntil(
    caches.open(CACHE).then((c) => Promise.allSettled(CORE.map((url) => c.add(url))))
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k.startsWith('life-game-')).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // 只對同源做快取：跨域（例如 CDN 的 Chart.js）直接放給瀏覽器，不然離線時會用到
  // 舊的 CDN 回應，而且跨域快取不在我們控制範圍。
  let sameOrigin = false;
  try { sameOrigin = new URL(req.url).origin === self.location.origin; } catch(_){}
  if (!sameOrigin) return;
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit || net;
    })
  );
});
