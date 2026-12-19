// 檢查跨檔「前向引用」：每個檔案的頂層執行語句，不應用到排序在後面的檔案才宣告的名字。
// 註：函式宣告會提升，所以只要是「函式內」的引用都不算問題。
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dir = resolve(root, 'js');
const files = readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
const srcs = files.map((f) => ({ f, src: readFileSync(resolve(dir, f), 'utf8') }));

const declaredIn = {};
for (const { f, src } of srcs) {
  for (const m of src.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm)) if (!declaredIn[m[1]]) declaredIn[m[1]] = f;
  for (const m of src.matchAll(/^(?:const|let|var)\s+([A-Za-z_$][\w$]*)/gm)) if (!declaredIn[m[1]]) declaredIn[m[1]] = f;
}

let issues = 0;
srcs.forEach(({ f, src }, idx) => {
  let depth = 0;
  src.split('\n').forEach((ln, i) => {
    const t = ln.trim();
    const isDecl = /^(?:function|async function|const|let|var|class)\b/.test(t);
    if (depth === 0 && t && !isDecl && !/^(\/\/|\/\*|\*|\}|[,\]\)])/.test(t)) {
      // 排除箭頭函式/匿名函式的形參：`x => ...`、`(a, b) => ...`、`.map(x => ...)`
      const paramNames = new Set();
      for (const pm of t.matchAll(/(?:\(([^()]*)\)|\b([A-Za-z_$][\w$]*))\s*=>/g)) {
        const list = pm[1] ?? pm[2] ?? '';
        for (const n of list.split(',')) if (n.trim()) paramNames.add(n.trim().split(/[=\s]/)[0]);
      }
      // 剝掉字串內容與「.prop / obj.prop」式屬性存取，否則 window.I18N 會被當成 I18N 的前向引用
      const scan = t
        .replace(/(['"`])(?:\\.|(?!\1).)*\1/g, ' ')
        .replace(/\.\s*[A-Za-z_$][\w$]*/g, ' ');
      for (const m of scan.matchAll(/\b([A-Za-z_$][\w$]*)\b/g)) {
        const n = m[1];
        if (paramNames.has(n)) continue;
        if (declaredIn[n] && files.indexOf(declaredIn[n]) > idx) {
          console.log(`前向引用 ${f}:${i + 1} -> ${n} (宣告於 ${declaredIn[n]})`);
          issues++;
        }
      }
    }
    for (const ch of ln) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
  });
});
console.log(issues ? `${issues} 處前向引用` : '✓ 無前向引用（頂層執行語句只用到本檔或更早檔案的宣告）');
