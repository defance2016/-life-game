// 從 js/*.js 掃出頂層 function / const / let，產生「符號 → 檔案」索引，寫進 docs/INDEX.md。
// 用法：
//   node scripts/gen-index.mjs           # 重寫 docs/INDEX.md 的自動區段
//   node scripts/gen-index.mjs --check   # 只驗證是否同步（CI / verify.sh 用），不同步則 exit 1
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dir = resolve(root, 'js');
const indexFile = resolve(root, 'docs', 'INDEX.md');
const BEGIN = '<!-- BEGIN AUTO-GEN -->';
const END = '<!-- END AUTO-GEN -->';

const files = readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
const rows = []; // { name, kind, file }
for (const f of files) {
  const src = readFileSync(resolve(dir, f), 'utf8');
  // 只抓行首宣告（頂層），與 check-forward.mjs 的判準一致
  for (const m of src.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm)) rows.push({ name: m[1], kind: 'fn', file: f });
  for (const m of src.matchAll(/^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gm)) rows.push({ name: m[1], kind: 'var', file: f });
}

const byFile = new Map();
for (const r of rows) {
  if (!byFile.has(r.file)) byFile.set(r.file, []);
  byFile.get(r.file).push(r);
}

const out = [];
out.push('依檔案分組（`fn` = 函式，`var` = 頂層常數／變數）：');
out.push('');
for (const [f, list] of byFile) {
  out.push(`### \`${f}\``);
  const fns = list.filter((r) => r.kind === 'fn').map((r) => '`' + r.name + '`');
  const vars = list.filter((r) => r.kind === 'var').map((r) => '`' + r.name + '`');
  if (fns.length) out.push(`- fn：${fns.join(' ')}`);
  if (vars.length) out.push(`- var：${vars.join(' ')}`);
  out.push('');
}
const generated = out.join('\n');

const doc = readFileSync(indexFile, 'utf8');
const re = new RegExp(`${BEGIN}[\\s\\S]*?${END}`);
if (!re.test(doc)) {
  console.error(`找不到 ${BEGIN} / ${END} 標記`);
  process.exit(1);
}
const next = doc.replace(re, `${BEGIN}\n${generated}${END}`);

if (process.argv.includes('--check')) {
  if (next !== doc) {
    console.error('docs/INDEX.md 與原始碼不同步：請執行 node scripts/gen-index.mjs');
    process.exit(1);
  }
  console.log(`✓ 索引同步（${files.length} 個檔案、${rows.length} 個符號）`);
} else {
  writeFileSync(indexFile, next);
  console.log(`✓ 已更新 docs/INDEX.md（${files.length} 個檔案、${rows.length} 個符號）`);
}
