#!/usr/bin/env python3
# 載入時間對照（手動工具，不納入 CI）。
#
# 用途：改了 js 檔案切分方式（拆檔、合併、新增/刪除檔案）後，量「時間成本有沒有變貴」。
# 會自動把兩個 git 版本的專案各 checkout 到暫存目錄，起本機伺服器，用 Chromium 反覆量測，
# 印出中位數與差異。兩個版本都用獨立 browser 視窗，避免 JIT／快取跨版本污染。
#
# 前提：Python 版 Playwright + Chromium
#   pip install playwright && playwright install chromium
#
# 用法：
#   python3 scripts/timing.py                 # 預設比較 上次追蹤基準 vs 目前工作區
#   python3 scripts/timing.py --base HEAD~1   # 指定基準版本
#   python3 scripts/timing.py --runs 20       # 量測輪數（越多越穩，預設 15）
#   python3 scripts/timing.py --keep          # 保留暫存目錄以便檢查
#
# 量測項目（本機無節流，全部為中位數）：
#   冷 DCL / 冷 load        全新 profile 第一次載入（無 SW 快取）
#   SW 離線 DCL / load      Service Worker 接管後斷網重載（PWA 實際使用情境）
#
# 注意：這是「相對比較」工具，絕對毫秒數會隨機器狀態變動；請看兩欄的差異。
import argparse
import os
import shutil
import statistics
import subprocess
import sys
import tarfile
import tempfile
import time

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sys.exit('需要 Playwright：pip install playwright && playwright install chromium')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8188


def export_tree(ref, dest):
    """用 git archive 把某個 commit 的內容解到 dest（不動工作區）。"""
    os.makedirs(dest, exist_ok=True)
    archive = os.path.join(dest, '..', '_tmp.tar')
    with open(archive, 'wb') as f:
        r = subprocess.run(['git', '--no-pager', 'archive', ref], cwd=ROOT, stdout=f, stderr=subprocess.PIPE)
    if r.returncode != 0:
        sys.exit('git archive %s 失敗：%s' % (ref, r.stderr.decode().strip()))
    with tarfile.open(archive) as t:
        t.extractall(dest)
    os.remove(archive)


def current_tree(dest):
    """目前工作區（含未提交改動）：只複製頁面會用到的檔案，略過 .git 等。"""
    os.makedirs(dest, exist_ok=True)
    for name in ('life-game.html', 'life-sw.js', 'manifest.json'):
        shutil.copy2(os.path.join(ROOT, name), os.path.join(dest, name))
    for sub in ('js', 'images', 'vendor'):
        shutil.copytree(os.path.join(ROOT, sub), os.path.join(dest, sub), dirs_exist_ok=True)


def start_server(root):
    return subprocess.Popen(
        [sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'],
        cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )


NAV_TIMING = """() => {
  const n = performance.getEntriesByType('navigation')[0] || {};
  const res = performance.getEntriesByType('resource').filter(r => r.name.includes('/js/') && r.name.endsWith('.js'));
  return {
    dcl: n.domContentLoadedEventEnd > 0 ? n.domContentLoadedEventEnd - n.fetchStart : null,
    load: n.loadEventEnd > 0 ? n.loadEventEnd - n.fetchStart : null,
    n: res.length,
  };
}"""


def measure(root, runs, browser):
    cold, sw = [], []
    for _ in range(runs):
        # A. 冷啟動：每次開新 browser，等於全新 profile（無 SW、無 HTTP 快取）
        b = browser()
        page = b.new_context().new_page()
        page.goto('http://127.0.0.1:%d/life-game.html' % PORT, wait_until='load')
        cold.append(page.evaluate(NAV_TIMING))
        b.close()

        # B. SW 離線啟動：先讓 SW 接管，再斷網重載
        b = browser()
        ctx = b.new_context()
        page = ctx.new_page()
        page.goto('http://127.0.0.1:%d/life-game.html' % PORT, wait_until='load')
        try:
            page.wait_for_function('() => navigator.serviceWorker && navigator.serviceWorker.controller', timeout=10000)
        except Exception:
            pass
        time.sleep(0.4)
        ctx.set_offline(True)
        page.reload(wait_until='load')
        sw.append(page.evaluate(NAV_TIMING))
        b.close()
    return cold, sw


def run_tree(label, root, runs, browser):
    srv = start_server(root)
    time.sleep(0.8)
    try:
        cold, sw = measure(root, runs, browser)
    finally:
        srv.terminate()

    def med(rows, k):
        v = [r[k] for r in rows if r and r.get(k) is not None]
        return statistics.median(v) if v else float('nan')

    return {
        'label': label,
        'files': int(med(cold, 'n')),
        'cold_dcl': med(cold, 'dcl'), 'cold_load': med(cold, 'load'),
        'sw_dcl': med(sw, 'dcl'), 'sw_load': med(sw, 'load'),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', default=None, help='比較基準的 git ref（預設：上一個 commit）')
    ap.add_argument('--runs', type=int, default=15, help='量測輪數（預設 15）')
    ap.add_argument('--keep', action='store_true', help='保留暫存目錄')
    args = ap.parse_args()

    base_ref = args.base
    if base_ref is None:
        r = subprocess.run(['git', '--no-pager', 'rev-parse', '--short', 'HEAD~1'], cwd=ROOT,
                           capture_output=True, text=True)
        base_ref = r.stdout.strip() if r.returncode == 0 else 'HEAD'

    tmp = tempfile.mkdtemp(prefix='life-game-timing-')
    before_dir = os.path.join(tmp, 'before')
    after_dir = os.path.join(tmp, 'after')
    export_tree(base_ref, before_dir)
    current_tree(after_dir)

    with sync_playwright() as p:
        def new_browser():
            return p.chromium.launch()

        res_before = run_tree('基準 %s' % base_ref, before_dir, args.runs, new_browser)
        res_after = run_tree('目前工作區', after_dir, args.runs, new_browser)

    if not args.keep:
        shutil.rmtree(tmp, ignore_errors=True)
    else:
        print('暫存目錄：%s' % tmp)

    print('\n=== 載入時間對照（%d 輪中位數，本機無節流）===' % args.runs)
    print('%-12s %6s %12s %12s %12s %12s' % ('版本', '檔數', '冷DCL', '冷load', 'SW離線DCL', 'SW離線load'))
    for r in (res_before, res_after):
        print('%-12s %6d %10.1fms %10.1fms %10.1fms %10.1fms' % (
            r['label'], r['files'], r['cold_dcl'], r['cold_load'], r['sw_dcl'], r['sw_load']))

    b, a = res_before, res_after
    print('\n差異：冷DCL %+0.1fms  冷load %+0.1fms  SW離線DCL %+0.1fms  SW離線load %+0.1fms  檔數 %+d' % (
        a['cold_dcl'] - b['cold_dcl'], a['cold_load'] - b['cold_load'],
        a['sw_dcl'] - b['sw_dcl'], a['sw_load'] - b['sw_load'], a['files'] - b['files']))
    print('\n判讀：差異在幾十毫秒內屬於可接受（多檔請求的固定成本）；若冷DCL 增加 >150ms 需檢視是否多載了大檔。')


if __name__ == '__main__':
    main()
