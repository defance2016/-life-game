# SVG 圖示清單（自繪圖示計畫對照 emoji）

> 目的：把「定義型 emoji」換成自己畫的 SVG 圖示時，這份清單是**要畫哪些、對應哪個 emoji、畫多大、放哪裡**的對照表。
> 對應 emoji 的完整語意見 `docs/EMOJI.md`。
> 圖示授權：本專案原創，依 `LICENSE`（MIT）；不放第三方圖示集。

## 設計規格（畫之前先定）

- **畫布**：`24 × 24` viewBox，`stroke-width 2`，線條端點圓角（`stroke-linecap="round" stroke-linejoin="round"`）。
- **色彩**：只用 `currentColor`（吃 CSS 顏色，深淺色自動）。**不要寫死顏色**，不然深色模式會壞。
- **尺寸**：靠 CSS `width/height` 定，右下給 16 / 20 / 24 / 32 四種常見級。
- **檔案命名**：`images/icons/ui/<name>.svg`（kebab-case，如 `quad-mind.svg`）。
- **顯示**：建議做一個全域函式 `uiIcon(name, size)` 回 `<svg>`（inline），不要用 `<img>`：inline 才能跟著 `currentColor`。
- **無障礙**：裝飾用 `aria-hidden="true"`；只有圖示的按鈕要 `aria-label`。
- **fallback**：資料層保留原本 emoji 字串；SVG 找不到時退回 emoji，避免舊資料破圖。

## 1. 四象限（4 個）— `QUADRANTS[].icon`（`js/03-model.js`）

| 檔名 | 對應 emoji | 象限 key | 建議造型 | 顏色（CSS `--qc`） |
|---|---|---|---|---|
| `quad-mind.svg` | 🧠 | `mind` | 腦／燈泡 | `#3b82f6` 藍 |
| `quad-body.svg` | 💪 | `body` | 手臂／閃電 | `#22c55e` 綠 |
| `quad-spirit.svg` | 🙏 | `spirit` | 雙手合十／鴿／心 | `#a855f7` 紫 |
| `quad-voc.svg` | 💼 | `voc` | 公事包／齒輪 | `#f97316` 橘 |

> 注意：這 4 個 emoji 同時被 **12 枚象限成長徽章** 共用（`quad_mind_6/8/10`…），改一處全跟。

## 2. 底部導覽列（5 個）— `life-game.html` `.tabbar`

| 檔名 | 對應 emoji | 分頁 | 建議造型 |
|---|---|---|---|
| `tab-today.svg` | ☀️ | 今日 `today` | 太陽 |
| `tab-review.svg` | 📊 | 複盤 `review` | 長條圖 |
| `tab-log.svg` | 📓 | 記錄 `log` | 書本 |
| `tab-growth.svg` | 🌱 | 成長 `growth` | 嫩芽 |
| `tab-settings.svg` | ⚙️ | 設定 `settings` | 齒輪 |

## 3. 挑戰難度（3 個）— `CHALLENGE_TIER_ICONS`（`js/11-challenge.js`）

| 檔名 | 對應 emoji | 分級 | 建議造型 |
|---|---|---|---|
| `tier-bronze.svg` | 🥉 | 青銅 `bronze` | 獎牌 |
| `tier-silver.svg` | 🥈 | 白銀 `silver` | 獎牌 |
| `tier-gold.svg` | 🥇 | 黃金 `gold` | 獎牌（可加皇冠） |

## 4. 挑戰圖示（8 + 自訂 1）— `CHALLENGE_DEFS[].ico`

| 檔名 | 對應 emoji | 挑戰 key | 建議造型 |
|---|---|---|---|
| `ch-streak.svg` | 🔥 | `streak7` | 火燄 |
| `ch-all4.svg` | 🌈 | `all4` | 彩虹 |
| `ch-diary.svg` | ✍ | `diary5` | 筆／手寫 |
| `ch-xp.svg` | ⚡ | `xp100` | 閃電 |
| `ch-levelup.svg` | 🚀 | `levelup` | 火箭 |
| `ch-days.svg` | 📅 | `days10` | 月曆 |
| `ch-body.svg` | 💪 | `body15` | 手臂（可跟 `quad-body` 共用） |
| `ch-habit.svg` | 🌾 | `habit7` | 稻穗 |
| `ch-custom.svg` | 🎯 | 自訂預設 | 靶心 |

> 自訂挑戰的 emoji 是**使用者輸入的資料**（存 `challenges.custom[].ico`、包進 CH5 邀請碼）。
> 這格 SVG 只當「預設值／新挑戰」用，**使用者自己輸入的 emoji 保留**，不要強行換。

## 5. 心情分級（5 個）— `js/09a-diary.js` 陣列

| 檔名 | 對應 emoji | 值 | 建議造型 |
|---|---|---|---|
| `mood-1.svg` | 😢 | 1 | 難過臉 |
| `mood-2.svg` | 😔 | 2 | 低落臉 |
| `mood-3.svg` | 😐 | 3 | 平臉 |
| `mood-4.svg` | 🙂 | 4 | 微笑 |
| `mood-5.svg` | 😄 | 5 | 大笑 |

> `lucky7` 徽章條件文字（`badge.lucky7.desc`）也提到 😄，對應 `mood-5`。

## 合計

- 必畫：**4 + 5 + 3 + 8 + 5 = 25 個**
- 可選：自訂挑戰預設（🎯）→ 26；挑戰用 `ch-body` 可與 `quad-body` 共用不另畫 → 25。

## 6. 徽章（50 枚）— 第二批，非必換

`BADGE_DEFS` 的 emoji 有 43 個固定 + 12 個象限成長（共用象限 icon）。
**建議第二批再處理，或只換重複使用的幾個**（🔥 ⚡ 🌈 ✍ 🚀 已跟挑戰共用，可沿用）：

| 檔名（建議） | 對應 emoji | 徽章 code |
|---|---|---|
| `badge-days1.svg` | 🌱 | `days1` |
| `badge-days7.svg` | 🌿 | `days7` |
| `badge-days30.svg` | 🏆 | `days30` |
| `badge-days100.svg` | 👑 | `days100` |
| `badge-days365.svg` | 💎 | `days365` |
| `badge-streak3.svg` | 🕯 | `streak3` |
| `badge-streak7.svg` | 🔥 | `streak7` |
| `badge-streak14.svg` | ⚡ | `streak14` |
| `badge-streak30.svg` | 🌙 | `streak30` |
| `badge-streak60.svg` | 🌟 | `streak60` |
| `badge-streak100.svg` | 🏅 | `streak100` |
| `badge-sport.svg` | 🏃 | `sport10`、`sport50` |
| `badge-read.svg` | 📖 / 📚 | `read10`、`read50` |
| `badge-medit.svg` | 🧘 / 🕉 | `medit10`、`medit50` |
| `badge-sleep.svg` | 😴 | `sleep10` |
| `badge-diet.svg` | 🥗 | `diet10` |
| `badge-diary.svg` | ✍ | `diary30` |
| `badge-all4.svg` | 🌈 | `all4` |
| `badge-balance.svg` | 🎯 | `balance` |
| `badge-jump.svg` | 🚀 | `jump3` |
| `badge-comeback.svg` | 💥 | `comeback` |
| `badge-lucky7.svg` | 🍀 | `lucky7` |
| `badge-fullweek.svg` | 👣 | `fullWeek` |
| `badge-exp.svg` | 🧪 / 🔬 | `firstExp`、`exp5` |
| `badge-scientist.svg` | 🎓 | `exp15` |
| `badge-habit1.svg` | 🌾 | `habit1` |
| `badge-habit5.svg` | 🌳 | `habit5` |
| `badge-night.svg` | 🕯 | `nightOwl` |
| `badge-early.svg` | 🌅 | `earlyBird` |
| `badge-weekend.svg` | 📅 | `weekend` |
| `badge-vision.svg` | 🌟 | `vision` |
| `badge-mission.svg` | 🧭 | `mission` |
| `badge-issue.svg` | ❓ | `issue` |
| `badge-combo.svg` | 🔗 | `combo10` |
| `badge-ch-streak7.svg` | 🔥 | `ch_streak7` |
| `badge-ch-all4.svg` | 🌈 | `ch_all4` |
| `badge-ch-diary5.svg` | ✍ | `ch_diary5` |
| `badge-ch-xp100.svg` | ⚡ | `ch_xp100` |
| `badge-ch-levelup.svg` | 🚀 | `ch_levelup` |
| 象限成長 12 枚 | 🧠💪🙏💼 | `quad_<q>_<6/8/10>`（共用象限 icon，不另畫） |

> 徽章表共 43 個固定 code + 12 象限 = 50 枚；重複的 emoji 可共用同一張圖
> （如 `badge-streak7` 與 `ch-streak` 都用 🔥）。

## 7. 不改的（保留 emoji）

| 類別 | 原因 |
|---|---|
| `js/01-strings.js` 裡約 117 個 key 的裝飾 emoji（✅ ❌ ⚠️ 💡 ✨ 📤 📥 …） | 散在 i18n 文案字串中，改造成本高、收益低；而且 emoji 是純文字，跟字型自動縮放 |
| 自訂挑戰使用者輸入的 emoji（`ico`） | 是使用者資料，會進 LocalStorage 與 CH5 邀請碼，必須保留 |
| README 大標題 emoji（📸 📚 …） | 只影響文件，無 UI 需求 |
| 心情「很好」在 `lucky7` 文字描述裡 | 可換成 `mood-5` 的小圖示，或保留文字，視渲染而定 |

## 8. 需要順手處裡的技術點（不是畫圖，但換圖時要做）

1. **canvas 分享圖**（`js/08b-monthly.js`、`js/09b-share.js`、`js/11-challenge.js`）用 `fillText(emoji)`；
   SVG 不能直接 `fillText`，要改成 `new Image()` + `ctx.drawImage()`（用 `data:image/svg+xml` 或先預載）。
   建議第一階段先不動 canvas，維持 emoji；或把 canvas 上的 icon 改成先 rasterize。
2. **資料相容**：`QUADRANTS[].icon` 目前是 emoji 字串；建議**新增** `svg` 欄位（如 `svg: 'quad-mind'`）而非改掉 `icon`，
   讓舊資料／舊分享圖仍可 fallback。
3. **自訂挑戰 `ico`**：保留 emoji，不影響 CH5 邀請碼。
4. **無障礙**：inline SVG 加 `aria-hidden`，按鈕用 `aria-label` 補文字。

## 9. 進度（已完成）

- [x] 第 1–5 節（25 個）+ 徽章 50 個（實交 78 檔，重複圖共用）：已複製到 `images/icons/ui/`，
  以 `node scripts/gen-ui-icons.mjs` 內嵌到 `js/00c-icons.js` 的 `UI_ICON_INNER`（`--check` 可驗同步）。
  - 入口：`uiIcon(name, size, color)`；包裝：`quadIcon` / `badgeIcon` / `challengeIcon` / `challengeTierSvg` / `moodIcon`。
  - 徽章 code 與檔名不同名，對照表是 `js/00c-icons.js` 的 `BADGE_ICON`（象限成長用 `badge-quad-<q>-<target>`）。
  - emoji fallback 表：`UI_ICON_FALLBACK`；`QUADRANTS[].icon`、`CHALLENGE_DEFS[].ico`、`BADGE_DEFS[].ico` 保留 emoji 字串不動。
- [ ] canvas 分享圖（`08b-monthly.js` L295、`09b-share.js` L168/L198/L252、`11-challenge.js` L919/1203/1207）仍用 `fillText(emoji)`，第二階段再改 `drawImage`。
- [x] 徽章牆 55 張卡實測全有 SVG；sh scripts/verify.sh 通過。
- [x] 補畫 5 張（Lucide 風格：viewBox 24 / stroke-width 2 / round / currentColor）：`verdict-effective`（實驗結論·有效）、`verdict-ineffective`（無效）、`verdict-pending`（待觀察）、`status-done`（完成勾）、`status-hourglass`（待處理沙漏）。已接上 `09f-detail` verdict 按鈕與目標 chip、`09d-issues` 時間軸象限標籤、`11-challenge` 賽季 🔥 / 歷史狀態 / 牆格、`06-today` 目標達成勾、`09a-diary` 徽章牆標題與等級、`08c-ritual` 聚焦完成態。共 83 個 SVG 圖示。
- [ ] 仍保留：`verdict-pending` 以外的 `exp.makeHabit` ➕ 等 i18n 文案 emoji、modal/guide 的 ✕ ✓ 純 UI 符號、挑戰徽章名稱字串內的 emoji、canvas `fillText`。
