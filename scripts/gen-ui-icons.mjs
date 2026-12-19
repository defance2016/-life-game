// 從 images/icons/ui/*.svg 產生 js/00c-icons.js 的 UI_ICON_INNER 表。
// 為什麼要內嵌：頁面渲染是同步 innerHTML 字串模板，fetch+DOMParser 的非同步版會閃動/競態。
// 用法：node scripts/gen-ui-icons.mjs           # 重寫 js/00c-icons.js
//       node scripts/gen-ui-icons.mjs --check   # 只驗證是否同步（verify 用）
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dir = resolve(root, 'images/icons/ui');
const outFile = resolve(root, 'js/00c-icons.js');
const BEGIN = 'const UI_ICON_INNER = {';
const END = '};';

const files = readdirSync(dir).filter((f) => f.endsWith('.svg')).sort();
const inner = {};
for (const f of files) {
  const name = f.replace(/\.svg$/, '');
  const src = readFileSync(resolve(dir, f), 'utf8').trim();
  inner[name] = src.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
}
const block = BEGIN + '\n' + Object.keys(inner).map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(inner[k])},`).join('\n') + '\n' + END;

const head = readFileSync(outFile, 'utf8');
const re = /const UI_ICON_INNER = \{[\s\S]*?\n\};/;
if (!re.test(head)) {
  console.error('js/00c-icons.js 找不到 UI_ICON_INNER 表');
  process.exit(1);
}
const next = head.replace(re, block);
const expected = `  ${JSON.stringify(files[0] || '')}:`;
if (process.argv.includes('--check')) {
  if (next !== head) {
    console.error('js/00c-icons.js 與 images/icons/ui/*.svg 不同步：請執行 node scripts/gen-ui-icons.mjs');
    process.exit(1);
  }
  console.log(`✓ SVG 圖示內嵌表同步（${files.length} 個）`);
} else {
  writeFileSync(outFile, next);
  console.log(`✓ 已更新 js/00c-icons.js（${files.length} 個 SVG 圖示${expected}）`);
}
