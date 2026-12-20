# Emoji 對應表與使用規範

> 用途：專案裡每個 emoji 代表什麼、放在哪裡、能不能改。
> 由上表程式碼（`js/03-model.js`、`js/04-badges.js`、`js/11-challenge.js`）與 `js/01-strings-zh.js`／`js/01-strings-en.js` 字典整理而成。
> 改 emoji 前請先看文末「修改要求」。

## 1. 定義型 emoji（有語意對應，屬資料）

這些寫在資料結構或渲染程式裡，會被分享圖、邀請碼或 LocalStorage 帶走。
**不是裝飾**，改動等同改功能語意。

### 1.1 四象限（`js/03-model.js` `QUADRANTS[].icon`）

| 象限 key | 名稱 | emoji | 顏色 |
|---|---|---|---|
| `mind` | 心智 | 🧠 | `#3b82f6` |
| `body` | 身體 | 💪 | `#22c55e` |
| `spirit` | 心靈 | 🙏 | `#a855f7` |
| `voc` | 職業 | 💼 | `#f97316` |

> 同一個 emoji 也用在象限相關 UI：今日頁象限提示、打卡標籤、習慣歸屬、子維度詳情、日記篩選、問題歸屬、月度回顧、分享卡、象限成長徽章（`BADGE_DEFS` 的 `quad_*` 直接用 `q.icon`）。

### 1.2 底部導覽列（`life-game.html` `.tabbar`）

| 分頁 | emoji |
|---|---|
| 今日 (`today`) | ☀️ |
| 複盤 (`review`) | 📊 |
| 記錄 (`log`) | 📓 |
| 成長 (`growth`) | 🌱 |
| 設定 (`settings`) | ⚙️ |

### 1.3 挑戰難度分級（`js/11-challenge.js` `CHALLENGE_TIER_ICONS`）

| 分級 key | 名稱 | emoji |
|---|---|---|
| `bronze` | 青銅 | 🥉 |
| `silver` | 白銀 | 🥈 |
| `gold` | 黃金 | 🥇 |

### 1.4 內建挑戰（`js/11-challenge.js` `CHALLENGE_DEFS[].ico`）

| 挑戰 key | 名稱 | emoji | 判定 | 難度 |
|---|---|---|---|---|
| `streak7` | 連勝 7 天 | 🔥 | 連續打卡 7 天 | 白銀 |
| `all4` | 四象限全開 | 🌈 | 同一天四象限都打勾 | 白銀 |
| `diary5` | 日記 5 篇 | ✍ | 寫 5 篇日記 | 青銅 |
| `xp100` | XP 衝刺 | ⚡ | 累積 100 XP | 青銅 |
| `levelup` | 等級提升 | 🚀 | 升 1 級 | 黃金 |
| `days10` | 累積打卡 10 天 | 📅 | 打卡 10 天 | 青銅 |
| `body15` | 身體行動 15 次 | 💪 | 身體象限子維度行動 15 次 | 白銀 |
| `habit7` | 執行習慣 7 天 | 🌾 | 執行習慣累計 7 天 | 青銅 |
| 自訂挑戰預設 | — | 🎯 | 使用者自選 | 依目標 × 天數 |

> 自訂挑戰的 `ico` 由使用者輸入（上限 4 字元，預設 🎯），會存進 `challenges.custom[]`，
> 並**包進 CH5 邀請碼**帶到其他裝置。改預設值要同步 `challengeCustomNewDraft()`、`submitCustomChallenge()`、`challengeCustomUnpack()`。

### 1.5 心情分級（`js/09a-diary.js`；`mood` 1–5，0 為空）

| 值 | emoji |
|---|---|
| 1 | 😢 |
| 2 | 😔 |
| 3 | 😐 |
| 4 | 🙂 |
| 5 | 😄 |

### 1.6 徽章（`js/04-badges.js` `BADGE_DEFS`，共 50 枚）

`tier`：copper 銅／silver 銀／gold 金／diamond 鑽。名稱與描述由字典 `badge.<code>.name/.desc` 取出。

#### A · 打卡里程碑

| code | emoji | 名稱 | 條件 | 等級 |
|---|---|---|---|---|
| `days1` | 🌱 | 起步 | 完成第一次打卡 | 銅 |
| `days7` | 🌿 | 一週 | 累計打卡 7 天 | 銅 |
| `days30` | 🏆 | 一月 | 累計打卡 30 天 | 銀 |
| `days100` | 👑 | 百日 | 累計打卡 100 天 | 金 |
| `days365` | 💎 | 年度 | 累計打卡 365 天 | 鑽 |

#### B · 連續天數

| code | emoji | 名稱 | 條件 | 等級 |
|---|---|---|---|---|
| `streak3` | 🕯 | 三日 | 連續打卡 3 天 | 銅 |
| `streak7` | 🔥 | 一週不間斷 | 連續打卡 7 天 | 銅 |
| `streak14` | ⚡ | 雙週 | 連續打卡 14 天 | 銀 |
| `streak30` | 🌙 | 滿月 | 連續打卡 30 天 | 金 |
| `streak60` | 🌟 | 兩月 | 連續打卡 60 天 | 金 |
| `streak100` | 🏅 | 百連 | 連續打卡 100 天 | 鑽 |

#### C · 象限成長（每個象限 6 / 8 / 10 分，emoji 跟隨象限）

| code | emoji | 名稱 | 條件 | 等級 |
|---|---|---|---|---|
| `quad_mind_10` / `quad_mind_8` / `quad_mind_6` | 🧠 | 心智 {6/8/10} 分 | 心智象限分數達到 {v} | 銅／銀／金 |
| `quad_body_10` / `quad_body_8` / `quad_body_6` | 💪 | 身體 {6/8/10} 分 | 身體象限分數達到 {v} | 銅／銀／金 |
| `quad_spirit_10` / `quad_spirit_8` / `quad_spirit_6` | 🙏 | 心靈 {6/8/10} 分 | 心靈象限分數達到 {v} | 銅／銀／金 |
| `quad_voc_10` / `quad_voc_8` / `quad_voc_6` | 💼 | 職業 {6/8/10} 分 | 職業象限分數達到 {v} | 銅／銀／金 |

> 由 `QUADRANTS.flatMap(... [10,8,6] ...)` 產生，共 12 枚。

#### D · 行動達成

| code | emoji | 名稱 | 條件 | 等級 |
|---|---|---|---|---|
| `sport10` | 🏃 | 運動 10 天 | 累計 10 天體能行動 | 銅 |
| `sport50` | 🏃 | 運動 50 天 | 累計 50 天體能行動 | 銀 |
| `read10` | 📖 | 閱讀 10 天 | 累計 10 天認知學習行動 | 銅 |
| `read50` | 📚 | 閱讀 50 天 | 累計 50 天認知學習行動 | 銀 |
| `medit10` | 🧘 | 冥想 10 天 | 累計 10 天內在平靜行動 | 銅 |
| `medit50` | 🕉 | 冥想 50 天 | 累計 50 天內在平靜行動 | 銀 |
| `sleep10` | 😴 | 早睡 10 天 | 累計 10 天飲食睡眠行動 | 銅 |
| `diet10` | 🥗 | 飲食 10 天 | 累計 10 天健康飲食行動 | 銅 |
| `diary30` | ✍ | 日記 30 天 | 在 30 天寫下日記 | 銀 |

#### E · 單日事件

| code | emoji | 名稱 | 條件 | 等級 |
|---|---|---|---|---|
| `all4` | 🌈 | 全面發展 | 同一天四象限都打勾 | 金 |
| `balance` | 🎯 | 完美平衡 | 四象限分數相差不超過 1 | 金 |
| `jump3` | 🚀 | 大幅躍進 | 單次評分比上次高至少 3 分 | 銀 |
| `comeback` | 💥 | 逆轉勝 | 最低象限從 3 分以下走到 7 分以上 | 銀 |
| `lucky7` | 🍀 | 幸運七 | 連續 7 天心情都是 😄 | 銀 |
| `fullWeek` | 👣 | 週末戰士 | 連兩天週末都打卡 | 銅 |

#### I · 問題 → 實驗 → 學習

| code | emoji | 名稱 | 條件 | 等級 |
|---|---|---|---|---|
| `firstExp` | 🧪 | 研究員 | 累計記錄 5 支實驗（首支） | 銅 |
| `exp5` | 🔬 | 研究員 | 累計記錄 5 支實驗 | 銀 |
| `exp15` | 🎓 | 科學家 | 累計記錄 15 支實驗 | 金 |
| `habit1` | 🌾 | 開始累積 | 把有效實驗轉成第一個習慣 | 銅 |
| `habit5` | 🌳 | 系統化 | 從實驗轉出 5 個習慣 | 銀 |

#### E · 特殊彩蛋

| code | emoji | 名稱 | 條件 | 等級 |
|---|---|---|---|---|
| `nightOwl` | 🕯 | 夜貓子 | 深夜打卡 | 銅 |
| `earlyBird` | 🌅 | 早起鳥 | 清晨打卡 | 銅 |
| `weekend` | 📅 | 週末戰士 | 連續兩個週末天打卡 | 銅 |
| `vision` | 🌟 | 願景家 | 寫下一句話願景 | 銅 |
| `mission` | 🧭 | 使命在身 | 填寫使命宣言 | 銅 |
| `issue` | ❓ | 會問問題 | 新增第一個問題 | 銅 |
| `combo10` | 🔗 | 策略家 | 累計 10 天達成跨象限組合 | 銀 |

#### J · 挑戰賽（由挑戰模組解鎖）

| code | emoji | 名稱 | 條件 | 等級 |
|---|---|---|---|---|
| `ch_streak7` | 🔥 | 連勝 | 完成「連勝 7 天」挑戰 | 銀 |
| `ch_all4` | 🌈 | 全開 | 完成「四象限全開」挑戰 | 銀 |
| `ch_diary5` | ✍ | 筆耕 | 完成「日記 5 篇」挑戰 | 銅 |
| `ch_xp100` | ⚡ | 衝刺 | 完成「XP 衝刺」挑戰 | 銅 |
| `ch_levelup` | 🚀 | 升級 | 完成「等級提升」挑戰 | 金 |

> 註：`BADGE_DEFS` 內 `nightOwl` 與 `streak3` 共用 🕯、`weekend` 與 `days10`/`weekend` 共用 📅；
> 重複使用是刻意的（同一「意象」不同門檻）。

### 1.7 功能圖示（程式硬編碼）

| 用途 | emoji | 檔案 |
|---|---|---|
| 專注計時器 | ⏱ | `js/01-strings.js` `timer.title/done*` |
| 打卡年曆／日期 | 🗓 | `01-strings.js` `cal.title`、`life-game.html` |
| 一鍵打卡／延用昨日 | ⚡ | `quick.oneTap`、`quick.continueYesterday` |
| 分享進度圖 | 📈 | `challenge.shareProgress` |
| 分享成就圖 | 📸 | `challenge.shareDone`、`btn.shareImage` |
| 邀請好友 | 📤 | `challenge.invite`、`weekly.share` |
| 匯入 | 📥 | `btn.importLegacy` |
| 已複製 | 📋 | `challenge.inviteCopied`、`weekly.copy` |
| 同場人數／名單 | 👥 | `challenge.inviteJoined`、`challenge.partyUpdated` |
| 邀請掃碼提示 | 👇 | `challenge.inviteScanHint` |
| 最後一天提醒 | ⏰ | `challenge.lastDayBody` |
| 提醒通知 | 🔔 | `log.reminder` |
| 問題（issue） | ❓ | `tl.kIssue`、徽章 `issue` |
| 實驗 | 🧪 | `issue.expCount`、`tl.expCount` |
| 待驗證 | ⏳ | `js/09f-detail.js`、`js/09d-issues.js` |
| 挑戰歷程牆 | 🏅 | `challenge.wallTitle`、`sec.badges` |
| 成就時刻 | ✨ | `moment.kicker` |
| 歷史失敗標記 | ⌛ | `js/11-challenge.js`（歷程牆） |
| 刪除 | 🗑 | `challenge.customDeleted`、自訂挑戰刪除鈕 |
| 寫日記／編輯 | ✎ | `js/07-checkin.js` 習慣編輯 |
| 「你」（同場名單標記） | 🫵 | `js/11-challenge.js` `chal-peer-self` |
| 心情「很好」 | 😄 | `lucky7` 條件文字 |
| 歷史回歸 ✓ | ✓ | `js/07-checkin.js` 習慣勾選、`exp.habitDone` |

## 2. 裝飾型 emoji（只是點綴，可自由換）

這些出現在 UI 文案或 toast，**不影響資料正確性**；但 **ZH/EN 兩份字典要一起改**。

### 2.1 狀態／提示

| emoji | 語意 | 主要 key |
|---|---|---|
| ✅ | 成功／達成／已儲存 | `log.*Saved`、`checkin.doneBadge`、`focus.done`、`autoscore.applied`、`goal.reached`、`insight.ok`、`insight.balanced`… |
| ❌ | 失敗／錯誤 | `log.badJson`、`log.expEmpty`、`log.importFailed`、`log.issueEmpty`、`log.restoreFailed`… |
| ⚠️ | 警告 | `log.error`、`log.saveFailed`、`storage.warn`、`insight.hot`、`insight.bottleneck`、`corr.adviceDown`、`roi.drop` |
| 💡 | 建議／洞察 | `advice.title`、`insight.cold`、`syn.inspiration`、`review.expLinked`、`review.expPlain` |
| ✨ | 驚喜／成就 | `moment.kicker`、`syn.hit` |
| 🔗 | 關聯／連結 | `syn.title`、`diary.syn` |
| 👀 | 觀察 | `roi.watch` |
| 🔄 / 🔁 | 更新／重複 | `update.ready`、`subdetail.habits` |
| ⚪ | 未分類 | `habit.uncategorized` |
| ⛔ | 禁止／已滿 | `storage.full` |
| 🟢 | 進行中／狀態點 | `rings.title` |
| 👋 | 問候 | `header.helloEmpty` |
| ➕ | 新增 | `exp.makeHabit`、`challenge.customAdd` |
| 🔥 | 連續／熱 | `streak.active`、`focus.streak` |
| 🤖 | 自動化 | `autoscore.title` |
| 💬 | 回報／對話 | `sec.feedback` |
| 📰 | 週報 | `weekly.title` |
| 🏆 | 挑戰／成就 | `challenge.*Kicker`、`challenge.title`、`sec.challenge`、`challenge.done` |
| 🏅 | 徽章 | `sec.badges`、`subdetail.badges`、`log.badgeUnlocked` |
| 📅 | 日期 | `subdetail.actionHist` |
| 📈 | 趨勢 | `subdetail.scoreHist` |
| 🎯 | 聚焦 | `focus.title` |
| 🌱 | 引導 | `guide.title`、`tl.kLearn` |
| 📸 | 分享圖 | `challenge.shareDone`、`btn.shareImage` |
| 📤 | 分享 | `challenge.invite`、`weekly.share` |
| 📋 | 複製 | `challenge.inviteCopied`、`weekly.copy` |
| 🔔 | 提醒 | `log.reminder` |

### 2.2 README 大標題（`README.md`）

| emoji | 標題 |
|---|---|
| 📸 | 📸 截圖 |
| 📚 | 📚 目錄 |
| ✨ | ✨ 功能總覽 |
| 🧠 | 🧠 四象限的維度結構 |
| 📱 | 📱 安裝到手機 |
| 📁 | 📁 專案結構 |
| 💾 | 💾 資料與備份 |
| 🛠 | 🛠 開發 |
| 📝 | 📝 授權 |

### 2.3 純文字記號（非 emoji，但同屬符號）

| 記號 | 用途 | 位置 |
|---|---|---|
| ✓ | 勾選／通過 | `07-checkin.js`、`01-strings.js`、`scripts/check-*.mjs` |
| ✕ | 關閉 | `09c-backup.js`、`07-checkin.js` |
| ✗ | 失敗 | `scripts/smoke_test.py`、`bench-data.mjs`、`check-manifest.py` |
| ✔ / ✖ | 通過／失敗 | `scripts/check-scripts.mjs` |

## 3. 修改要求（改 emoji 前必看）

1. **定義型只改一處**：
   - 象限 → `js/03-model.js` `QUADRANTS[].icon`（所有地方都跟它取）。
   - 挑戰 → `js/11-challenge.js` `CHALLENGE_DEFS[].ico`／`CHALLENGE_TIER_ICONS`。
   - 徽章 → `js/04-badges.js` `BADGE_DEFS[].ico`。**不要**只改字典名稱裡的 emoji；`ch_diary5` 等徽章的字典名稱也帶 emoji（`✍ 筆耕`），兩邊要一致。
   - 心情 → `js/09a-diary.js` 的 `['','😢','😔','😐','🙂','😄']`；`lucky7` 條件文字 `badge.lucky7.desc` 也提到 😄，一起改。
   - 導覽列 → `life-game.html` `.tabbar .tb-ico`。
2. **ZH 與 EN 同步**：`js/01-strings-zh.js` 的 `const ZH = {...}` 與 `js/01-strings-en.js` 的 `const EN = {...}` 兩檔都要改。漏改會出現兩語言不同圖示。
3. **裝飾型與文案的字串**：改完跑 `sh scripts/verify.sh`（會做語法／字典／索引檢查），再 `node scripts/gen-index.mjs`（若新增了函式或全域常數）。
4. **不要改 emoji 的資料格式**：自訂挑戰 `ico` 上限 4 個 UTF-16 code unit（`slice(0,4)`）；超過會被截斷。膚色／ZWJ 組合會超長，避免使用。
5. **不要用 emoji 取代功能狀態**：達成／失敗已有 `✅/❌/⌛` 的語意約定（歷程牆、清單、徽章），不要換成同義不同字的面。
6. **不是圖片檔**：emoji 全部由系統字型呈現，專案不打包 emoji 圖檔（見 `docs/THIRD-PARTY-NOTICES.md`），所以換 emoji 不需要改 `images/`。
7. **分享卡 canvas**：`js/09b-share.js`、`js/08b-monthly.js`、`js/11-challenge.js` 用 `g.fillText(q.icon + ...)` 直接畫 emoji。換象限／挑戰 emoji 會**同時改到分享圖**，需目視確認不被字型吃字。
8. **邀請碼相容**：CH5 自訂挑戰會把 `ico` 編進碼內；改自訂預設 emoji 只影響新碼，舊碼仍可解析、不影響舊資料。

## 4. 快速索引：emoji → 分類

| emoji | 分類 | 別名 |
|---|---|---|
| 🧠 💪 🙏 💼 | 象限定義 | 心智／身體／心靈／職業 |
| ☀️ 📊 📓 🌱 ⚙️ | 導覽列 | 今日／複盤／記錄／成長／設定 |
| 🥉 🥈 🥇 | 挑戰難度 | 青銅／白銀／黃金 |
| 🎯 🔥 🌈 ⚡ 🚀 ✍ 📅 🌾 | 挑戰圖示 | 自訂／連勝／四象限／XP／升級／日記／打卡／習慣 |
| 😢 😔 😐 🙂 😄 | 心情 1–5 | — |
| ✅ ❌ ⚠️ ⛔ | 狀態 | 成功／失敗／警告／禁止 |
| 💡 ✨ 🔗 👀 | 洞察 | 建議／驚喜／關聯／觀察 |
| 📤 📥 📋 👥 👇 | 邀請分享 | 邀請／匯入／複製／同場／掃碼 |
| 🏆 🏅 ⌛ | 挑戰／徽章 | 挑戰／歷程牆／失敗 |
| ⏱ 🗓 ⚡ 🔔 ⏰ | 工具 | 計時器／年曆／一鍵／提醒／倒數 |
| 🧪 🔬 ❓ ⏳ | 問題實驗 | 實驗／研究／問題／待驗證 |
| ✓ ✕ ✗ ✔ ✖ | 文字記號 | 勾／關／錯 |

---

**相關文件**：`AGENTS.md`（專案指引）、`docs/THIRD-PARTY-NOTICES.md`（授權）、`docs/guides/layout.md`（分享圖版面）。
本文件為手動維護；若改了定義型 emoji 的數量（新增徽章／挑戰），請同步更新這裡的表格。
