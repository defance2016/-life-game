# PWA 圖示

> 只在新增／更名圖示、或改 `scripts/gen-icons.py` 時需要讀。

- `images/icons/*.png` 由 `python3 scripts/gen-icons.py` 生成（純標準庫，改色或造型請改腳本後重跑，不要手改 PNG）。
- 只能用 PNG：Chrome 的安裝提示與 Android splash 不接受 SVG 圖示。
- 新增或更名圖示後要同步更新 `manifest.json` 與 `life-sw.js` 的 `CORE`，`check-sw-cache.mjs` 會驗證兩邊一致。
- 產生的 PNG 為 git 追蹤物；CI 會驗證 `images/icons/` 與腳本輸出一致。
