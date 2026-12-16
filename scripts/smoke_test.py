#!/usr/bin/env python3
# 瀏覽器實測（手動工具，不納入 CI）。
#
# 前提：需要 Python 版 Playwright 與 Chromium，且本機已起靜態伺服器：
#   pip install playwright && playwright install chromium
#   python3 -m http.server 8137 &
#   python3 scripts/smoke_test.py
#
# 為什麼不進 CI：專案本體是零依賴的純前端；這支只為「眼睛看不到的部分」
# （雷達圖是否真的畫出像素、SW 是否 active、離線能不能開）把關。
#
# 除了「不報錯」，這裡也對幾個核心流程做真正的結果斷言（打卡→日記、切分頁→
# 圖表、匯出→匯入還原、分享卡有像素），避免「跑得起來但功能壞了」的回歸。
import sys

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sys.exit('需要 Playwright：pip install playwright && playwright install chromium')

BASE = "http://localhost:8137/life-game.html"
errors = []
out = []
checks = []  # (名稱, bool, 補充說明)


def rep(k, v):
    out.append((k, v))


def check(name, ok, detail=''):
    checks.append((name, bool(ok), detail))


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    # 用中文 locale，驗證繁體介面
    ctx = browser.new_context(locale="zh-TW", viewport={"width": 390, "height": 844})
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(f"[{m.type}] {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"[pageerror] {e}"))

    page.goto(BASE, wait_until="networkidle")
    rep("locale=zh-TW title", page.title())
    check("頁面標題含『Level up your life』", "Level up your life" in page.title(), page.title())

    fns = page.evaluate("""() => ['buildStats','computeProgress','refreshRadarChart','createRadarChart',
      'renderHeatmap','setupPWA','installApp','shareCard','migrateStorage']
      .map(n => n + ':' + (typeof window[n])).join(' ')""")
    rep("functions", fns)
    check("核心全域函式皆已載入", all(x.endswith(':function') for x in fns.split()), fns)

    # buildStats 對空資料不炸
    bs = page.evaluate("() => { try { const s = buildStats({checkins:[],issues:[],habits:[]}); return 'ok longest=' + s.longest; } catch(e) { return 'ERR ' + e.message; } }")
    rep("buildStats(empty)", bs)
    check("buildStats(空資料) 不丟例外", bs.startswith("ok"), bs)

    # 雷達圖 canvas 是否真的有像素
    radar = page.evaluate("""() => {
      const c = document.querySelector('canvas');
      if (!c) return 'no canvas';
      const painted = c.width > 0 && c.height > 0;
      const chart = window.chartReady ? chartReady() : null;
      return `canvas ${c.width}x${c.height} painted=${painted} chartReady=${chart}`;
    }""")
    rep("radar canvas", radar)
    check("雷達圖 canvas 有尺寸且 chartReady", "painted=true" in radar and "chartReady=true" in radar, radar)

    # 實際寫入兩筆打卡（含一天有日記）＋一筆每日評分，讓日記／熱力圖／趨勢圖都有資料
    page.evaluate("""() => {
      localStorage.setItem('life-game-v2:checkins', JSON.stringify([
        { date: '2026-12-12', mood: 3, subs: ['mindFocus'], habits: [], entry: '', ts: Date.now() - 86400000 },
        { date: '2026-12-13', mood: 4, subs: ['mindLearn','bodyFitness'], habits: [], entry: '實測日記內容 ABC', ts: Date.now() }
      ]));
      const subs = { mindLearn:7, mindFocus:6, mindEmotion:5, bodyFitness:8, bodyDiet:6, bodyRecover:5 };
      const scores = { mind:6, body:Math.round((8+6+5)/3), spirit:0, voc:0 };
      localStorage.setItem('life-game-v2:assessments', JSON.stringify([
        { date: '2026-12-13', subs, scores, ts: Date.now() }
      ]));
    }""")
    page.reload(wait_until="networkidle")
    page.wait_for_timeout(600)
    rep("打卡後 h1", page.locator("h1").first.is_visible())
    rep("熱力圖格子數", page.evaluate("document.querySelectorAll('.heat-cell, .sub-cell, [data-sub]').length"))
    check("熱力圖有格子", page.evaluate("document.querySelectorAll('.heat-cell, .sub-cell, [data-sub]').length") > 0)

    # 切到「日記」分頁，驗證列表真的渲染出兩筆（含日記文字）
    page.evaluate("() => switchTab('log')")
    page.wait_for_timeout(400)
    diary_items = page.evaluate("() => document.querySelectorAll('#diaryList .diary-item').length")
    diary_has_entry = page.evaluate("() => (document.querySelector('#diaryList')?.innerText || '').includes('實測日記內容 ABC')")
    rep("日記筆數", diary_items)
    check("日記分頁渲染出打卡紀錄", diary_items >= 2, f"items={diary_items}")
    check("日記內容含寫入的文字", diary_has_entry)

    # 切到「複盤」分頁並展開趨勢區，驗證折線圖 canvas 被繪製
    page.evaluate("() => switchTab('review')")
    page.wait_for_timeout(300)
    page.evaluate("() => { const el = document.getElementById('trend'); if (el && !el.classList.contains('open')) toggleSec('trend'); }")
    page.wait_for_timeout(700)
    line_ok = page.evaluate("""() => {
      const c = document.querySelector('#line');
      return !!c && c.width > 0 && c.height > 0 && c.style.display !== 'none';
    }""")
    rep("趨勢圖 #line", line_ok)
    check("切到複盤頁、展開趨勢後有繪製折線圖", line_ok)

    # 匯出 → 清空 → 匯入，驗證資料往返一致
    roundtrip = page.evaluate("""() => {
      const before = JSON.parse(localStorage.getItem('life-game-v2:checkins') || '[]');
      const dump = db.exportAll();
      localStorage.removeItem('life-game-v2:checkins');
      db.importAll(JSON.parse(JSON.stringify(dump)));
      const after = JSON.parse(localStorage.getItem('life-game-v2:checkins') || '[]');
      return { before: before.length, after: after.length, same: JSON.stringify(before) === JSON.stringify(after) };
    }""")
    rep("匯出/匯入往返", roundtrip)
    check("匯出→匯入後打卡資料一致", roundtrip["same"] and roundtrip["after"] == roundtrip["before"], str(roundtrip))

    # 分享卡 canvas 是否有實際像素（非全透明）
    share_ok = page.evaluate("""async () => {
      try {
        shareCard();
        await new Promise(r => setTimeout(r, 400));
        const c = document.getElementById('shareImg') || document.querySelector('#shareCanvas canvas') || document.querySelector('canvas');
        if (!c) return { ok: false, why: 'no canvas' };
        const w = c.width, h = c.height;
        if (!w || !h) return { ok: false, why: 'zero size' };
        // 抽樣 pixel，確認不是全透明
        const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
        const tctx = tmp.getContext('2d'); tctx.drawImage(c, 0, 0);
        const data = tctx.getImageData(0, 0, Math.min(w, 50), Math.min(h, 50)).data;
        let painted = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 0) painted++;
        return { ok: painted > 0, painted, w, h };
      } catch (e) { return { ok: false, why: e.message }; }
    }""")
    rep("分享卡 canvas", share_ok)
    check("分享卡 canvas 有繪出像素", share_ok.get("ok"), str(share_ok))

    # ===== V3-A：今日聚焦（選子維度 → 寫原因 → 完成）=====
    page.evaluate("() => switchTab('today')")
    page.wait_for_timeout(200)
    focus_ok = page.evaluate("""() => {
      try {
        const p = getProfile(); p.focus = {}; db.set('profile', p); renderFocus();
        startFocus();
        pickFocusSub(QUADRANTS[0].subs[0].key);
        setFocusWhy('測試原因'); setFocusAction('測試行動');
        finishFocus();
        return !!document.querySelector('#focusBox .focus-done');
      } catch (e) { return false; }
    }""")
    rep("今日聚焦完成狀態", focus_ok)
    check("今日聚焦流程可完成並顯示完成狀態", focus_ok)

    # ===== V3-B：本週洞察（選到複盤頁並展開，應有週報文字）=====
    page.evaluate("() => switchTab('review')")
    page.wait_for_timeout(200)
    page.evaluate("() => { const el = document.getElementById('weekly'); if (el && !el.classList.contains('open')) toggleSec('weekly'); }")
    page.wait_for_timeout(400)
    weekly_txt = page.locator("#weeklyBox").inner_text()
    rep("本週洞察", weekly_txt[:60].replace("\n", " | "))
    check("本週洞察有渲染文字", len(weekly_txt.strip()) > 0)

    # ===== V3-C：成就時刻（把子維度拉到 9 分並保存 → 彈層）=====
    moment_open = page.evaluate("""() => {
      try {
        currentSubs['mindLearn'] = 9;
        currentScores = quadrantScores(currentSubs);
        saveScores();
        const m = document.getElementById('momentMask');
        return !!m && m.classList.contains('open');
      } catch (e) { return false; }
    }""")
    page.wait_for_timeout(300)
    rep("成就時刻彈層", moment_open)
    check("子維度跨過門檻時彈出成就時刻", moment_open)
    # 關掉彈層避免後續測試卡住
    page.evaluate("() => { const m = document.getElementById('momentMask'); if (m) m.classList.remove('open'); }")

    # 等待 SW 啟用
    page.wait_for_timeout(1500)
    sw = page.evaluate("""() => navigator.serviceWorker.getRegistrations().then(rs =>
      rs.map(r => r.active ? 'active:' + r.active.scriptURL : (r.installing ? 'installing' : 'waiting')))""")
    rep("SW", sw)
    check("Service Worker 已啟用", any(s.startswith("active:") for s in sw), str(sw))
    caches = page.evaluate("caches.keys().then(k => k)")
    rep("caches", caches)
    check("已建立 SW 快取", any(c.startswith("life-game-") for c in caches), str(caches))

    # 離線（SW 已啟用後）
    ctx.set_offline(True)
    page.reload(wait_until="domcontentloaded", timeout=8000)
    page.wait_for_timeout(800)
    offline_h1 = page.locator("h1").first.is_visible()
    offline_data = page.evaluate("localStorage.getItem('life-game-v2:checkins') !== null")
    rep("offline h1", offline_h1)
    rep("offline 仍有打卡資料", offline_data)
    check("離線仍能載入頁面", offline_h1)
    check("離線仍保留打卡資料", offline_data)
    ctx.set_offline(False)

    # 桌機
    dctx = browser.new_context(locale="zh-TW", viewport={"width": 1440, "height": 900})
    dp = dctx.new_page()
    dp.goto(BASE, wait_until="networkidle")
    dp.wait_for_timeout(500)
    rep("desktop h1", dp.locator("h1").first.is_visible())
    rep("desktop 卡片數", dp.evaluate("document.querySelectorAll('main .card').length"))
    check("桌機版頁面可載入", dp.locator("h1").first.is_visible())

    browser.close()

for k, v in out:
    print(f"{k:>26}: {v}")

print("\n=== 斷言 ===")
failed = [c for c in checks if not c[1]]
for name, ok, detail in checks:
    print(f"{'✓' if ok else '✗'} {name}" + (f"  ({detail})" if not ok and detail else ""))
print(f"\n通過 {len(checks) - len(failed)}/{len(checks)} 項")

print("=== 錯誤 ===")
for e in errors[:20]:
    print(e)
print("(無錯誤)" if not errors else "")
sys.exit(1 if (errors or failed) else 0)
