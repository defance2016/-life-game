# AGENTS.md — 給 AI 代理的專案指引

> 人類可讀的完整說明在 `README.md`。這裡只放「改程式前必須知道的事」。

## 專案性質

純前端 PWA，**沒有 build、沒有 npm、沒有 bundler**。直接用瀏覽器開 `life-game.html`，
或用任何靜態伺服器（`python3 -m http.server`）即可執行。所有資料存在 LocalStorage
（key 前綴 `life-game-v2:`）。

## 檔案結構

```
life-game.html      頁面骨架 + 內嵌 <style> + 11 個 <script defer>
js/00-globals.js    全域錯誤兜底
js/01-strings.js    i18n（zh-Hant / en 字典 + t / setLang / applyI18n）
js/02-data.js       儲存命名空間、Schema 版本、遷移
js/03-model.js      db 物件、日期工具、QUADRANTS / SUB_INDEX / 子維度運算
js/04-badges.js     等級、ACTION_MAP、徽章定義、XP / 統計
js/05-charts.js     今日頁狀態（currentScores 等）、雷達圖繪製
js/06-today.js      象限提示、熱力圖、子維度評分與存檔
js/07-checkin.js    打卡、心情、標籤、習慣、連續天數
js/08-stats.js      趨勢、複盤、相關性、聯動、月度回顧、洞察、快照
js/09-log.js        日記、徽章牆、分享圖、備份（IDB）、問題追蹤、個人資料
js/10-app.js        分頁、引導、PWA、a11y、初始化與 boot
life-sw.js          Service Worker（CORE 預快取頁面 + 全部 js/*.js）
vendor/             Chart.js 本地副本（載入失敗才退回 CDN）
scripts/            開發用檢查腳本（見下）
```

## 最重要的三條規則

### 1. 這些腳本是「經典 script」，不是 ES module

- 全部共用全域作用域，**載入順序＝原始碼順序，不可調換**。
- 原因：HTML 有大量行內 `onclick="fn(...)"`，`fn` 必須是全域函式；另有 `window.safeRender`。
  改成 module 會讓它們全部失效。

### 2. 新增／搬移程式碼時，注意 `const`/`let` 的執行時序

- 函式宣告會提升，跨檔呼叫沒問題。
- 但 `js/*.js` 是依序執行，**頂層執行語句**（例如 `let currentScores = db.getLatestScores()`、
  檔案尾端的 boot 段）只能使用「本檔或更早檔案」已定義的 `const`/`let`。
- 要新增跨檔依賴時，先跑 `node scripts/check-forward.mjs` 確認沒有前向引用。

### 3. 改動 `js/` 任何檔案，必須同步改 `life-sw.js`

- `CORE` 陣列列出所有要預快取的腳本，新增檔案要加進去。
- **同時把 `CACHE` 版本號往上加**（如 `life-game-v2.1` → `v2.2`），否則使用者會一直吃舊快取。

## 改程式碼前的驗證指令

```sh
for f in js/*.js; do node --check "$f"; done          # 逐檔語法
node scripts/check-scripts.mjs                         # 外連 script 是否都有 defer
node scripts/check-handlers.mjs                        # 行內事件處理函式是否都存在
node scripts/check-forward.mjs                         # 跨檔前向引用
```

拼接後的全域語法檢查（可選，最接近瀏覽器實際行為）：

```sh
cat js/*.js > /tmp/joined.js && node --check /tmp/joined.js
```

## 寫程式風格

- 沿用現有風格：2 空格縮排、`if(...)` 不加空格、繁體中文註解。
- 註解寫「為什麼」而非「做了什麼」。
- **不要重排、不要重新格式化**既有程式碼；做外科手術式的最小改動。

## 資料與相容性

- 資料 key：`vision` `assessments` `checkins` `goals` `subGoals` `issues` `reminder`
  `habits` `profile` `guideDismissed` `badges`（皆加前綴 `life-game-v2:`）。
- Schema 版本在 `js/02-data.js`（`SCHEMA_VERSION` + `MIGRATIONS`）。改資料結構要加遷移，不直接改舊資料。
- 改 `SCHEMA_VERSION` 會觸發使用者資料遷移，屬於破壞性變更，需先確認。

## Chart.js

- `vendor/chart.umd.min.js` 由 `life-game.html` 以 `defer` 載入；失敗才用 CDN fallback。
- 使用圖表前必須確認 `chartReady()`；`js/10-app.js` 有等待 Chart.js 就緒的重試迴圈。

## 已知的版面計算注意事項

- `js/09-log.js` 的 `shareCard()` 用 canvas 手繪分享圖，採「先量算、後繪製」：
  所有 y 座標由具名間距常數推導，畫布高度隨內容自動調整。要調整版面時請改間距常數，
  不要改硬編碼座標（否則會重現元素重疊）。
- `wrapText()` 對拉丁文字按單字斷行、CJK 逐字斷行；新增呼叫端時記得 `measureOnly` 參數。
