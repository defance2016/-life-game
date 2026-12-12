#!/usr/bin/env python3
"""檢查 manifest.json 是否滿足 Chrome 的可安裝條件（純標準庫）。

可安裝 ≠ 可安裝得好看：缺少 192/512 或 maskable 時，Chrome 不會提供安裝橫幅，
Android 也沒有 splash。這些在瀏覽器裡只會靜默失效，所以在 CI 擋下來。
"""
import json
import pathlib
import sys

manifest = json.loads(pathlib.Path('manifest.json').read_text('utf-8'))
icons = manifest.get('icons', [])
errors = []

for key in ('name', 'short_name', 'start_url', 'display', 'icons'):
    if key not in manifest:
        errors.append(f'缺少必要欄位 {key}')

if manifest.get('display') not in ('standalone', 'fullscreen', 'minimal-ui'):
    errors.append(f"display={manifest.get('display')!r} 不支援安裝")

sizes = {i.get('sizes') for i in icons}
for need in ('192x192', '512x512'):
    if need not in sizes:
        errors.append(f'缺少 {need} 圖示（目前 {sorted(s for s in sizes if s)}）')

if not any(i.get('purpose') == 'maskable' for i in icons):
    errors.append('缺少 purpose=maskable 的圖示')

root = pathlib.Path('.')
for icon in icons:
    src = icon.get('src', '').lstrip('./')
    if src and not (root / src).is_file():
        errors.append(f'圖示檔案不存在：{src}')

for e in errors:
    print(f'::error::{e}' if __import__('os').environ.get('GITHUB_ACTIONS') else f'✗ {e}')

if errors:
    sys.exit(1)
print(f'✓ manifest 可安裝（{len(icons)} 個圖示）')
