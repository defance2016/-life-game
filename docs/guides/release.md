# 改版與上線流程

> 只在「要改功能並發布」時需要讀。日常開發大原則：改完先 `sh scripts/verify.sh`，全綠再提交。

## 一次改動的完整流程

### 1. 動手前先定位

```sh
# 查「某個函式在哪個檔」，不要整檔讀
grep -n "function 你要找的名字" js/*.js
# 或查索引
open docs/INDEX.md
```

相關細節按需開 `docs/guides/`：改圖表 → `charts.md`；改圖示 → `pwa-icons.md`；改分享圖版面 → `layout.md`。

### 2. 改程式碼

- 經典 script、共用全域作用域，**新增檔案要維持載入順序**（`life-game.html` 的 `<script>` 順序＝執行順序）。
- 改到跨檔依賴（頂層 `const`/`let`）時，跑 `node scripts/check-forward.mjs` 確認沒有前向引用。

### 3. 改了 `js/` 或 `life-game.html` → **一定要升 CACHE**

打開 `life-sw.js`，把 `CACHE` 版號往上加一個：

```js
const CACHE = 'life-game-v2.12';   // → 'life-game-v2.13'
```

**沒升版號，已安裝的使用者會一直吃舊快取（新 HTML 配舊 JS，可能直接壞掉）。**
若新增了 js 檔，同時要把檔名加進 `CORE` 陣列。

### 4. 跑驗證

```sh
sh scripts/verify.sh
```

它會檢查：逐檔語法、`defer`、行內事件函式、跨檔前向引用、SW 快取覆蓋與版號、manifest 可安裝性、`docs/INDEX.md` 是否同步、拼接後全域語法。

若改了 `js/` 的函式或變數，先更新索引再跑驗證：

```sh
node scripts/gen-index.mjs     # 重寫 docs/INDEX.md 的自動區段
```

### 5. 提交

```sh
git add -A
git commit -m "feat(v2): 說明這次改了什麼"
```

### 6. 推送（GitHub Pages 會自動重新部署）

```sh
git push origin refs/heads/v2/master:refs/heads/main
```

> 本地分支是 `v2/master`，GitHub 上的分支是 `main`，所以要用上面的寫法。

推送後到 <https://github.com/defance2016/-life-game/actions> 看 CI 是否全綠；
Pages 約 1 分鐘後更新到 <https://defance2016.github.io/-life-game/>。

---

## 認證：push 需要 token

GitHub 不接受密碼，要用 **Personal Access Token（classic）**，勾 `repo` + `workflow`。
token 不會長期存在本機；需要時再放：

```sh
# 1. 把 token 寫進（已被 .gitignore 排除，不會進版控）
/Users/defance/Desktop/2026GODOTAI/2026Ren/.git-token.txt

# 2. 用 token 推送（不要在對話或指令裡直接貼 token）
TOKEN=$(tr -d '\r\n' < .git-token.txt)
git -c credential.helper= push "https://defance2016:${TOKEN}@github.com/defance2016/-life-game.git" \
  refs/heads/v2/master:refs/heads/main

# 3. 推完删除
rm -f .git-token.txt
```

- token 到期（預設自訂，建議 30 天）後要重新產生，否則 push 會回 `Invalid username or token`。
- 若回 `without workflow scope`，表示 token 漏勾 `workflow`，去 Settings → Tokens 補勾即可（token 字串不變）。

---

## 發版（打 tag）

功能穩定、想留一個回滾錨點時：

```sh
git tag -a v2.1 -m "v2.1：這次的重點"
git push origin refs/tags/v2.1
```

目前已有的 tag：`v1.0-stable`、`v2.0`。

---

## 選用：發布前跑瀏覽器實測

```sh
python3 -m http.server 8137 &
python3 scripts/smoke_test.py    # 15 項斷言，全綠才安心
```

需要 Python Playwright：`pip install playwright && playwright install chromium`。

---

## 常見狀況

| 症狀 | 原因 | 處理 |
|---|---|---|
| 改了程式，線上卻是舊的 | 忘了升 `CACHE` | 升版號再推；`verify.sh` 會先擋住 |
| 離線打開是空白 | 新檔案沒加進 `CORE` | 加進 `life-sw.js` 的 `CORE` |
| CI 紅燈「索引不同步」 | 改了 js 沒重跑索引 | `node scripts/gen-index.mjs` 後再提交 |
| push 回 `Invalid username or token` | token 過期或漏 `workflow` | 重新產生／補勾 scope |
| Pages 首頁 404 | 缺 `index.html` | 已存在，勿刪 |
