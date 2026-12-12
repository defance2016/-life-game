/* 02-data — 資料服務層：命名空間、Schema 版本、遷移
 * 由 life-game.html 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。
 * 拆分前位置：life-game.html 第 1865-1966 行。 */
// ============================================================
// 資料服務層（Data Service Layer）
// 現在用 LocalStorage，未來換 Supabase 只改這裡，畫面不動
// ============================================================

// ---- 儲存命名空間 ----
// v2 使用自己的前綴，避免與 v1（同網域下的 life-game.html）共用資料、互相覆蓋。
// 舊版 v1 的 key 完全沒有前綴，因此只要「移除前綴」就能還原成 v1 的 key。
const NS = 'life-game-v2:';
const nsKey = (key) => NS + key;

// ---- Schema 版本化 ----
// 目前資料版本。任何「資料結構」變更（新增/改名/刪除欄位、改寫值域）都要 +1，
// 並在 MIGRATIONS 補上對應的「上一版 → 這一版」轉換函式。
const SCHEMA_VERSION = 2;
const SCHEMA_KEY = '__schemaVersion';

// 遷移表：MIGRATIONS[n] 負責把資料從第 n 版轉到第 n+1 版（就地修改後回傳）
// 注意：只能用純粹的字鈴/陣列操作，不要依賴 DOM 或圖表。
const MIGRATIONS = [
  // v0 → v1：早期資料沒有版本標記。把散落各處的「讀取時補丁」集中在這裡：
  //   - assessments 只有四象限 scores → 補齊 12 子維度 subs
  //   - checkins.tags（象限 key）→ subs（該象限的子維度）
  //   - issues[].experiment（舊單一實驗字串）→ 併入 experiments[]
  //   - 廢棄的 issue.experiment 欄位清除
  (data) => {
    // assessments：舊資料每個子維度 = 該象限分
    data.assessments = (data.assessments || []).map(a => {
const subs = a.subs && Object.keys(a.subs).length ? a.subs : subsFromQuadrantScores(a.scores);
return { ...a, subs, scores: quadrantScores(subs) };
    });
    // checkins：舊資料 tags 是象限 key；subs 已是子維度 key 不動
    data.checkins = (data.checkins || []).map(c => ({
date: c.date,
mood: c.mood || 0,
subs: c.subs || subsFromQuadrantKeys(c.tags),
habits: c.habits || [],
entry: c.entry || '',
    }));
    // habits / issues：舊資料可能有字串或 UUID id，而畫面用整數 id 做內聯事件參數
    let seed = Date.now();
    data.habits = (data.habits || []).map(h => {
if (typeof h.id === 'number' && Number.isFinite(h.id)) return h;
return { ...h, id: seed++ };
    });
    data.issues = (data.issues || []).map(it => {
const { experiment, ...rest } = it;
let experiments = (it.experiments || []).slice();
if (experiment && !experiments.length) {
        experiments.push({ id: 0, date: it.created || '', verdict: '', hypothesis: '', steps: experiment, result: '', conclusion: '' });
}
experiments = experiments.map(e =>
        (typeof e.id === 'number' && Number.isFinite(e.id) && e.id > 0) ? e : { ...e, id: seed++ });
const id = (typeof rest.id === 'number' && Number.isFinite(rest.id) && rest.id > 0) ? rest.id : seed++;
return { ...rest, id, experiments };
    });
    return data;
  },
  // v1 → v2：打卡加入時間戳 ts（毫秒），讓「深夜行者 / 晨型人」等彩蛋可判定。
  // 舊資料沒有時間，補 0（= 未知），不參與時間相關判定；同時建立 badges 容器。
  (data) => {
    data.checkins = (data.checkins || []).map(c => {
const ts = Number(c.ts);
return { ...c, ts: Number.isFinite(ts) && ts > 0 ? ts : 0 };
    });
    if (!data.badges || typeof data.badges !== 'object' || Array.isArray(data.badges)) data.badges = {};
    return data;
  },
];

// 把任意版本的資料包升級到 SCHEMA_VERSION（純函式，不改 localStorage）
function migrateSchema(data){
  if (!data || typeof data !== 'object') return data;
  let v = Number(data[SCHEMA_KEY]);
  if (!Number.isFinite(v) || v < 0 || v > SCHEMA_VERSION) v = 0;
  while (v < SCHEMA_VERSION) {
    const fn = MIGRATIONS[v];
    if (!fn) break;
    data = fn(data) || data;
    v++;
  }
  data[SCHEMA_KEY] = v;
  return data;
}

// App 啟動時：把 LocalStorage 裡的資料升級並寫回
// 全新使用者（沒有任何資料 key）只寫版本號，不會把所有 key 填成預設值
function migrateStorage(){
  const current = db.get(SCHEMA_KEY, null);
  if (Number(current) === SCHEMA_VERSION) return false;
  const hasData = db.DATA_KEYS.some(k => db.rawGet(k) !== null);
  if (!hasData) {
    db.set(SCHEMA_KEY, SCHEMA_VERSION);
    return false;
  }
  const raw = db.exportAll();
  raw[SCHEMA_KEY] = Number(current) || 0;
  const next = migrateSchema(raw);
  next[SCHEMA_KEY] = SCHEMA_VERSION;
  db.importAll(next);
  return true;
}
