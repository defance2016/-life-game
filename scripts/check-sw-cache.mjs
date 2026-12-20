// 檢查 life-sw.js 的預快取兩件事：
//   1. CORE 是否涵蓋 js/ 下所有檔案（新增腳本卻忘記加，離線時會 404）
//   2. 工作區若改了 js/、life-game.html 或 life-sw.js 本身，CACHE 版號是否已相對 HEAD 升過
//      ——沒升版號，已安裝的使用者會一直吃舊快取（新 HTML 配舊 JS）。
// 以「檔案內容 vs HEAD 的 blob」比對，不用 git status：後者依賴 index 的 stat 快取，
// 在某些沙箱／檔案系統下會回報乾淨，導致檢查被靜默跳過（本腳本正是為此重寫）。
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..');
const git = (args) => execFileSync('git', ['--no-optional-locks', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const cacheOf = (src) => (src.match(/const\s+CACHE\s*=\s*['"]([^'"]+)['"]/) || [])[1];

let issues = 0;

// 1. CORE 覆蓋率
const swSrc = readFileSync(resolve(root, 'life-sw.js'), 'utf8');
const coreMatch = swSrc.match(/const\s+CORE\s*=\s*\[([\s\S]*?)\];/);
if (!coreMatch) {
  console.log('找不到 life-sw.js 的 CORE 陣列');
  process.exit(1);
}
const core = [...coreMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1].replace(/^\.\//, ''));
const jsFiles = readdirSync(resolve(root, 'js')).filter((f) => f.endsWith('.js')).sort();
for (const f of jsFiles) {
  if (!core.includes(`js/${f}`)) {
    console.log(`CORE 缺少 js/${f}（新增腳本要加進 life-sw.js 預快取）`);
    issues++;
  }
}
for (const c of core) {
  if (c.startsWith('js/') && !jsFiles.includes(c.slice(3))) {
    console.log(`CORE 列出不存在的腳本 ${c}`);
    issues++;
  }
  // 圖示／manifest 被 CORE 列出但檔案不存在，安裝橫幅會破圖。
  if ((c.startsWith('images/') || c === 'manifest.json') && !existsSync(resolve(root, c))) {
    console.log(`CORE 列出的 ${c} 不存在（跑 python3 scripts/gen-icons.py 重生成圖示）`);
    issues++;
  }
}

// manifest.json 引用的每個圖示必須真的存在，否則 Chrome 不給安裝。
if (existsSync(resolve(root, 'manifest.json'))) {
  const mf = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));
  for (const ico of mf.icons || []) {
    const p = ico.src.replace(/^\.\//, '');
    if (!existsSync(resolve(root, p))) {
      console.log(`manifest.json 引用的 ${p} 不存在`);
      issues++;
    } else if (!core.includes(p)) {
      console.log(`${p} 未列入 CORE（離線安裝時會取不到圖示）`);
      issues++;
    }
  }
} else {
  console.log('缺少 manifest.json（PWA 安裝會失效）');
  issues++;
}

// 2. 工作區改動是否伴隨升版號
const current = cacheOf(swSrc);
const headOf = (path) => {
  try { return git(['show', `HEAD:${path}`]); } catch { return null; }
};
// 改了 CSS 一樣要升版號：styles.css 由瀏覽器快取＋SW 預快取，不升會舊樣式配新 HTML
const sources = ['life-game.html', 'styles.css', ...jsFiles.map((f) => `js/${f}`), 'life-sw.js'];
const changed = sources.filter((p) => {
  const head = headOf(p);
  return head !== null && readFileSync(resolve(root, p), 'utf8') !== head;
});
const headCache = cacheOf(headOf('life-sw.js') || '');
if (changed.length && !(current && headCache && current !== headCache)) {
  console.log(`工作區改動了 ${changed.join(', ')}，但 CACHE 未升版號（仍是 ${current}；否則使用者吃舊快取）`);
  issues++;
}

// 3. 設定頁底部顯示的版本小字（#appVersion）要跟 CACHE 的數字一致
const htmlSrc = existsSync(resolve(root, 'life-game.html')) ? readFileSync(resolve(root, 'life-game.html'), 'utf8') : '';
const verMatch = htmlSrc.match(/id="appVersion"[^>]*>([^<]+)</);
const cacheVer = (current || '').replace(/^life-game-v/, '');
if (!verMatch) {
  console.log('life-game.html 缺少 #appVersion 版本小字');
  issues++;
} else if (verMatch[1].trim() !== `v${cacheVer}`) {
  console.log(`#appVersion 顯示 ${verMatch[1].trim()} 與 CACHE 版號 v${cacheVer} 不一致（升 CACHE 時要一併改）`);
  issues++;
}

console.log(issues ? `${issues} 處 Service Worker 快取問題` : `✓ Service Worker 快取正常（CACHE=${current}，預快取 ${core.length} 項）`);
process.exit(issues ? 1 : 0);
