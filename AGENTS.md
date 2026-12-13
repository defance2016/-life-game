# AGENTS.md — 給 AI 代理的專案指引

> 人類可讀的完整說明在 `README.md`。這裡只放「改程式前必須知道的事」。

## 專案性質

純前端 PWA，**沒有 build、沒有 npm、沒有 bundler**。直接用瀏覽器開 `life-game.html`，
或用任何靜態伺服器（`python3 -m http.server`）即可執行。所有資料存在 LocalStorage
（key 前綴 `life-game-v2:`）。

## 檔案結構

```
life-game.html      頁面骨架 + 內嵌 <style> + 17 個 <script defer>
manifest.json       PWA manifest（standalone、圖示、theme_color）
icons/              icon-192 / icon-512 / icon-maskable-512 / apple-touch-icon（PNG）
js/00-globals.js    全域錯誤兜底
js/01-strings.js    i18n（zh-Hant / en 字典 + t / setLang / applyI18n）
js/02-data.js       儲存命名空間、Schema 版本、遷移
js/03-model.js      db 物件、日期工具、QUADRANTS / SUB_INDEX / 子維度運算
js/04-badges.js     等級、ACTION_MAP、徽章定義、XP / 統計
js/05-charts.js     今日頁狀態（currentScores 等）、雷達圖繪製
js/06-today.js      象限提示、熱力圖、子維度評分與存檔
js/07-checkin.js    打卡、心情、標籤、習慣、連續天數
js/08a-trends.js    趨勢圖、每週複盤、最佳行動建議、心情相關性、跨象限聯動
js/08b-monthly.js   策略庫、習慣 ROI、月度回顧、關聯洞察、評分快照
js/09a-diary.js     日記列表、里程碑等級、徽章牆
js/09b-share.js     分享圖配色 + canvas 手繪分享卡
js/09c-backup.js    匯出／匯入、IndexedDB 自動備份、v1 舊資料搬移
js/09d-issues.js    問題追蹤、實驗時間軸、每日提醒、願景
js/09e-profile.js   個人資料、Header 人生進度、生日三段下拉
js/09f-detail.js    子維度詳情、問題詳情／實驗紀錄
js/10-app.js        分頁、引導、PWA、a11y、初始化與 boot
life-sw.js          Service Worker（CORE 預快取頁面 + 全部 js/*.js + manifest/圖示）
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
- `node scripts/check-sw-cache.mjs` 會檢查上面兩件事：漏放 `CORE`、改了 js 卻沒升版號都會報錯。

## 改程式碼前的驗證指令

```sh
sh scripts/verify.sh                                  # 下面全部檢查的總入口（CI 也用這支）
for f in js/*.js; do node --check "$f"; done          # 逐檔語法
node scripts/check-scripts.mjs                         # 外連 script 是否都有 defer
node scripts/check-handlers.mjs                        # 行內事件處理函式是否都存在
node scripts/check-forward.mjs                         # 跨檔前向引用
node scripts/check-sw-cache.mjs                       # CORE 覆蓋率 + 改 js 是否已升 CACHE 版號
python3 scripts/check-manifest.py                     # manifest 可安裝性（192/512/maskable）
```

拼接後的全域語法檢查（可選，最接近瀏覽器實際行為）：

```sh
cat js/*.js > /tmp/joined.js && node --check /tmp/joined.js
```

效能壓測（非 CI 檢查，改到 `buildStats`／遷移時手動跑）：

```sh
node scripts/bench-data.mjs    # 以合成資料量 1/5/10 年的 buildStats 與遷移耗時
```

瀏覽器實測（選用，需 Python Playwright；驗證雷達圖有畫出像素、SW active、離線可開）：

```sh
python3 -m http.server 8137 &
python3 scripts/smoke_test.py
```

CI：`.github/workflows/verify.yml` 在 push 到 `v2/master`／`main` 與 PR 時跑上面的檢查，
另外驗證 `icons/` 與 `scripts/gen-icons.py` 的輸出一致（圖示是產生物，不可手改）。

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

## PWA 圖示

- `icons/*.png` 由 `python3 scripts/gen-icons.py` 生成（純標準庫，改色或造型請改腳本後重跑，不要手改 PNG）。
- 只能用 PNG：Chrome 的安裝提示與 Android splash 不接受 SVG 圖示。
- 新增或更名圖示後要同步更新 `manifest.json` 與 `life-sw.js` 的 `CORE`，`check-sw-cache.mjs` 會驗證兩邊一致。

## 已知的版面計算注意事項

- `js/09b-share.js` 的 `shareCard()` 用 canvas 手繪分享圖，採「先量算、後繪製」：
  所有 y 座標由具名間距常數推導，畫布高度隨內容自動調整。要調整版面時請改間距常數，
  不要改硬編碼座標（否則會重現元素重疊）。
- `wrapText()` 對拉丁文字按單字斷行、CJK 逐字斷行；新增呼叫端時記得 `measureOnly` 參數。
