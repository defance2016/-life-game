// 靜態檢查：html 裡所有行內 on*="fn(...)" 呼叫的函式，是否都有在 js/*.js 宣告（function 或 const=()）。
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const html = readFileSync(resolve(root, 'life-game.html'), 'utf8');
const jsFiles = readdirSync(resolve(root, 'js')).filter((f) => f.endsWith('.js')).sort();
const js = jsFiles.map((f) => readFileSync(resolve(root, 'js', f), 'utf8')).join('\n');

const declared = new Set();
for (const m of js.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm)) declared.add(m[1]);
for (const m of js.matchAll(/^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gm)) declared.add(m[1]);
for (const m of js.matchAll(/window\.([A-Za-z_$][\w$]*)\s*=/g)) declared.add(m[1]);

// 抓行內屬性裡的 ident(
const handlers = new Map();
for (const m of html.matchAll(/\son[a-z]+\s*=\s*"([^"]*)"/g)) {
  for (const c of m[1].matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) handlers.set(c[1], true);
}
// 排除語言內建 / DOM 屬性 / 事件物件方法
const ignore = new Set(['if', 'else', 'return', 'this', 'event', 'then', 'catch', 'setTimeout', 'clearInterval', 'setInterval', 'requestAnimationFrame', 'alert', 'confirm', 'parseInt', 'parseFloat', 'Number', 'String', 'Array', 'Object', 'Math',
  // DOM / 方法呼叫（不是全域函式）
  'createElement', 'appendChild', 'getElementById', 'click', 'querySelector', 'querySelectorAll', 'addEventListener']);
const missing = [...handlers.keys()].filter((n) => !ignore.has(n) && !declared.has(n));
console.log(`js 檔數：${jsFiles.length}；已宣告名字：${declared.size}；行內事件引用：${handlers.size}`);
console.log(missing.length ? '✗ 缺少宣告：' + missing.join(', ') : '✓ 所有行內事件處理函式皆有宣告');
