// 資料層效能與正確性壓測（無依賴，node scripts/bench-data.mjs）
//
// 目的：純前端 PWA 的資料全在 LocalStorage，長期使用者的 checkins/assessments
// 會長到數千筆；這裡用合成資料量測純函式耗時，確認渲染前的計算不會拖垮頁面。
// 只載入 02/03/04 三支（不含任何 DOM 相關腳本），提供最小假全域讓它們能執行。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { performance } from 'node:perf_hooks';

const root = resolve(import.meta.dirname, '..');

// 以記憶體模擬 localStorage；03-model 只在函式內部使用，不會在載入時被呼叫。
const store = new Map();
const sandbox = {
  console,
  Date,
  Math,
  JSON,
  Number,
  String,
  Array,
  Object,
  Set,
  Map,
  isFinite,
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  },
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.navigator = { language: 'zh-Hant' };
vm.createContext(sandbox);

for (const f of ['01-strings.js', '01-strings-zh.js', '01-strings-en.js', '02-data.js', '03-model.js', '04-badges.js', '08a-trends.js', '08b-monthly.js']) {
  vm.runInContext(readFileSync(resolve(root, 'js', f), 'utf8'), sandbox, { filename: f });
}
// 經典 script 的頂層 const 在瀏覽器會掛到全域，但 vm 的 const/let 不會掛到 sandbox 物件；
// 用同一情境求值取出要測的符號。
const api = vm.runInContext(
  '({ QUADRANTS, buildStats, migrateSchema, quadrantScores })',
  sandbox,
);
const { QUADRANTS, buildStats, migrateSchema, quadrantScores } = api;

if (!buildStats || !QUADRANTS) {
  console.error('載入失敗：buildStats 或 QUADRANTS 不存在');
  process.exit(1);
}

// ---- 合成資料 ----
const SUB_KEYS = QUADRANTS.flatMap((q) => q.subs.map((s) => s.key));
const pad = (n) => String(n).padStart(2, '0');
function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

function makeCheckins(n) {
  const out = [];
  const base = new Date(2023, 0, 1);
  for (let i = 0; i < n; i++) {
    const d = new Date(base.getTime() + i * 86400000);
    // 每筆附 1~3 個隨機子維度行動，模擬真實密度
    const subs = SUB_KEYS.filter(() => Math.random() < 0.2);
    out.push({ date: ymd(d), mood: 1 + (i % 5), subs, habits: [], entry: i % 3 ? '' : '日記內容', ts: d.getTime() });
  }
  return out.reverse(); // 儲存順序是新到舊
}

function makeAssessments(n) {
  const out = [];
  const base = new Date(2023, 0, 1);
  for (let i = 0; i < n; i++) {
    const subs = {};
    for (const k of SUB_KEYS) subs[k] = 1 + ((i + k.length) % 10);
    out.push({ date: ymd(new Date(base.getTime() + i * 86400000)), subs, scores: quadrantScores(subs) });
  }
  return out;
}

function timeIt(label, fn, runs = 5) {
  fn(); // 暖機，避免 JIT 首次編譯計入
  const times = [];
  let result;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    result = fn();
    times.push(performance.now() - t0);
  }
  const best = Math.min(...times);
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  console.log(`  ${label.padEnd(38)} 最佳 ${best.toFixed(1).padStart(6)}ms   平均 ${avg.toFixed(1).padStart(6)}ms`);
  return result;
}

console.log('\n=== 資料層壓測 ===\n');
for (const n of [365, 1825, 3650]) {
  const checkins = makeCheckins(n);
  console.log(`checkins = ${n} 筆（約 ${(n / 365).toFixed(1)} 年）`);
  const stats = timeIt('buildStats', () => buildStats({ checkins, issues: [], habits: [] }));
  console.log(`    連續天數=${stats.longest} 行動日=${stats.dateSet.size} 組合日=${stats.comboDays}\n`);
}

for (const n of [100, 1000, 5000]) {
  const data = { checkins: [], assessments: makeAssessments(n), issues: [], habits: [] };
  console.log(`assessments = ${n} 筆`);
  timeIt('migrateSchema（全量再遷移）', () => migrateSchema(JSON.parse(JSON.stringify(data))));
  console.log('');
}

// ---- 正確性：migrateSchema 是冪等的 ----
console.log('=== 正確性檢查 ===');
const sample = { checkins: [{ date: '2024-01-01', mood: 3, tags: ['mind'] }], assessments: [{ date: '2024-01-01', scores: { mind: 7 } }] };
const once = migrateSchema(JSON.parse(JSON.stringify(sample)));
const twice = migrateSchema(JSON.parse(JSON.stringify(once)));
const msg = JSON.stringify(once) === JSON.stringify(twice) ? '✓ migrateSchema 冪等' : '✗ migrateSchema 非冪等';
console.log('  ' + msg);
if (once.checkins[0].subs.length !== 3) console.log('  ✗ v0 tags 未展開為 3 個子維度：', once.checkins[0].subs);
console.log('');

if (msg.startsWith('✗')) process.exit(1);
