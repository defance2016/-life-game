#!/usr/bin/env node
// 檢查 life-game.html 外連的 <script> 是否都以 defer 載入。
// 原因：classic script 會依序阻塞解析，非 defer 的 js 會延後首次渲染。
// 用法：node scripts/check-scripts.mjs            （只檢查，有問題 exit 1）
//       node scripts/check-scripts.mjs --fix      （自動補上 defer）
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(ROOT, 'life-game.html');
const fix = process.argv.includes('--fix');

let html = readFileSync(FILE, 'utf8');
const problems = [];

const tagRe = /<script\b[^>]*\bsrc\s*=\s*["'][^"']+["'][^>]*>/gi;
html = html.replace(tagRe, (tag) => {
  const isModule = /\btype\s*=\s*["']module["']/i.test(tag);
  if (isModule || /\bdefer\b/i.test(tag)) return tag;
  const src = (tag.match(/\bsrc\s*=\s*["']([^"']+)["']/) || [])[1];
  problems.push(`<script src="${src}"> 沒有 defer`);
  return fix ? tag.replace(/>$/, ' defer>') : tag;
});

if (!problems.length) {
  console.log('✔ 所有外連 script 皆為 defer。');
  process.exit(0);
}
console.log('✖ 發現 ' + problems.length + ' 個問題：');
problems.forEach((p) => console.log('  - ' + p));
if (fix) {
  writeFileSync(FILE, html);
  console.log('→ 已自動補上 defer。');
  process.exit(0);
}
process.exit(1);
