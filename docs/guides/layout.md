# 版面計算注意事項（分享圖）

> 只在修改 `js/09b-share.js` 的 `shareCard()` / `shareMonthly()` 時需要讀。

- `shareCard()` 用 canvas 手繪分享圖，採「先量算、後繪製」：
  所有 y 座標由具名間距常數推導，畫布高度隨內容自動調整。要調整版面時請改間距常數，
  不要改硬編碼座標（否則會重現元素重疊）。
- `wrapText()` 對拉丁文字按單字斷行、CJK 逐字斷行；新增呼叫端時記得 `measureOnly` 參數。
