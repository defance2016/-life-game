#!/bin/sh
# 專案驗證總入口：AGENTS.md 列出的檢查全部跑一遍，任一項失敗即回傳非 0。
# 用法：sh scripts/verify.sh
cd "$(dirname "$0")/.." || exit 1

fail=0
run() {
  name=$1
  shift
  printf '── %s\n' "$name"
  if "$@"; then :; else
    fail=1
    printf '✗ %s 失敗\n\n' "$name"
  fi
}

echo
run "逐檔語法檢查" sh -c 'for f in js/*.js life-sw.js; do node --check "$f" || exit 1; done && echo "✓ js/*.js 與 life-sw.js 語法正確"'
run "外連 script defer" node scripts/check-scripts.mjs
run "行內事件處理函式" node scripts/check-handlers.mjs
run "跨檔前向引用" node scripts/check-forward.mjs
run "Service Worker 快取" node scripts/check-sw-cache.mjs
run "manifest 可安裝性" python3 scripts/check-manifest.py
run "docs/INDEX.md 索引同步" node scripts/gen-index.mjs --check

# 拼接後再檢查一次，最接近瀏覽器實際的「共用全域作用域」行為。
tmp="${TMPDIR:-/tmp}/life-game-joined.js"
if cat js/*.js > "$tmp" && node --check "$tmp"; then
  echo '── 拼接後全域語法'
  echo '✓ 拼接後語法正確'
  rm -f "$tmp"
else
  fail=1
  echo '✗ 拼接後語法檢查失敗'
fi

echo
if [ "$fail" -eq 0 ]; then
  echo '✅ 全部通過'
else
  echo '❌ 有檢查未通過'
fi
exit "$fail"
