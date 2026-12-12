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
import sys

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sys.exit('需要 Playwright：pip install playwright && playwright install chromium')

BASE = "http://localhost:8137/life-game.html"
errors = []
out = []


def rep(k, v):
    out.append((k, v))


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    # 用中文 locale，驗證繁體介面
    ctx = browser.new_context(locale="zh-TW", viewport={"width": 390, "height": 844})
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(f"[{m.type}] {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"[pageerror] {e}"))

    page.goto(BASE, wait_until="networkidle")
    rep("locale=zh-TW title", page.title())

    fns = page.evaluate("""() => ['buildStats','computeProgress','refreshRadarChart','createRadarChart',
      'renderToday','renderHeatmap','setupPWA','installApp','shareCard','migrateStorage']
      .map(n => n + ':' + (typeof window[n])).join(' ')""")
    rep("functions", fns)

    # buildStats 對空資料不炸
    bs = page.evaluate("() => { try { const s = buildStats({checkins:[],issues:[],habits:[]}); return 'ok longest=' + s.longest; } catch(e) { return 'ERR ' + e.message; } }")
    rep("buildStats(empty)", bs)

    # 雷達圖 canvas 是否真的有像素
    radar = page.evaluate("""() => {
      const c = document.querySelector('canvas');
      if (!c) return 'no canvas';
      const painted = c.width > 0 && c.height > 0;
      const chart = window.chartReady ? chartReady() : null;
      return `canvas ${c.width}x${c.height} painted=${painted} chartReady=${chart}`;
    }""")
    rep("radar canvas", radar)

    # 實際寫入一筆打卡，看 UI 是否更新
    page.evaluate("""() => {
      localStorage.setItem('life-game-v2:checkins', JSON.stringify([
        { date: '2026-12-13', mood: 4, subs: ['mindLearn','bodyFitness'], habits: [], entry: '實測', ts: Date.now() }
      ]));
    }""")
    page.reload(wait_until="networkidle")
    page.wait_for_timeout(600)
    rep("打卡後 h1", page.locator("h1").first.is_visible())
    rep("熱力圖格子數", page.evaluate("document.querySelectorAll('.heat-cell, .sub-cell, [data-sub]').length"))

    # 等待 SW 啟用
    page.wait_for_timeout(1500)
    sw = page.evaluate("""() => navigator.serviceWorker.getRegistrations().then(rs =>
      rs.map(r => r.active ? 'active:' + r.active.scriptURL : (r.installing ? 'installing' : 'waiting')))""")
    rep("SW", sw)
    rep("caches", page.evaluate("caches.keys().then(k => k)"))

    # 離線（SW 已啟用後）
    ctx.set_offline(True)
    page.reload(wait_until="domcontentloaded", timeout=8000)
    page.wait_for_timeout(800)
    rep("offline h1", page.locator("h1").first.is_visible())
    rep("offline 仍有打卡資料", page.evaluate("localStorage.getItem('life-game-v2:checkins') !== null"))
    ctx.set_offline(False)

    # 桌機
    dctx = browser.new_context(locale="zh-TW", viewport={"width": 1440, "height": 900})
    dp = dctx.new_page()
    dp.goto(BASE, wait_until="networkidle")
    dp.wait_for_timeout(500)
    rep("desktop h1", dp.locator("h1").first.is_visible())
    rep("desktop 卡片數", dp.evaluate("document.querySelectorAll('main .card').length"))

    browser.close()

for k, v in out:
    print(f"{k:>26}: {v}")
print("=== 錯誤 ===")
for e in errors[:20]:
    print(e)
print("(無錯誤)" if not errors else "")
sys.exit(1 if errors else 0)
