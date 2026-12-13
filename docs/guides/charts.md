# Chart.js

> 只在動到圖表時需要讀。

- `vendor/chart.umd.min.js` 由 `life-game.html` 以 `defer` 載入；失敗才用 CDN fallback。
- 使用圖表前必須確認 `chartReady()`；`js/10-app.js` 有等待 Chart.js 就緒的重試迴圈。
- 圖表建在隱藏分頁時尺寸為 0，切換分頁後需重繪（`switchTab()` 已處理 `today` / `review`）。
- 國內不可用時用 `showChartUnavailable()` / `hideChartUnavailable()` 顯示降級提示，不要讓畫面空白。
