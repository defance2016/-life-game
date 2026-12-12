/* 05-charts — 今日頁狀態 + 雷達圖
 * 由 life-game.html 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。
 * 拆分前位置：life-game.html 第 2660-2829 行。 */

// 狀態
let currentScores = db.getLatestScores();
let currentSubs = db.getLatestSubs();
let selectedMood = 0;
let radarChart, lineChart;

// 深色模式偵測：圖表文字/網格顏色需因應深色背景提升對比
function isDark(){
  return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}
function chartTickColor(){ return isDark() ? '#94a3b8' : '#6b7280'; }
function chartGridColor(){ return isDark() ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.06)'; }
function chartAngleColor(){ return isDark() ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.10)'; }
function chartLegendColor(){ return isDark() ? '#cbd5e1' : '#374151'; }

// ============ 雷達圖 ============
// 每個方向對應的顏色（與分數卡片一致）
const DIM_COLORS = Object.fromEntries(QUADRANTS.map(q => [q.key, q.color]));

// 自訂 plugin：Chart.js 雷達圖一條線只能一個顏色，所以在每個軸方向重描一次
// 從原點到該軸頂點的線段，用該方向的顏色（包圍的多邊形仍用統一顏色）。
const coloredAxesPlugin = {
  id: 'coloredAxes',
  afterDatasetsDraw(chart){
    const scale = chart.scales.r;
    const meta = chart.getDatasetMeta(0);
    const points = meta && meta.data;
    if (!scale || !points) return;
    const ctx = chart.ctx;
    const colors = DIM_ORDER.map(d => DIM_COLORS[d]);
    const center = { x: scale.xCenter, y: scale.yCenter };
    ctx.save();
    points.forEach((pt, i)=>{
if (pt.skip || pt.hidden) return;
ctx.beginPath();
ctx.moveTo(center.x, center.y);
ctx.lineTo(pt.x, pt.y);
ctx.strokeStyle = colors[i % 4];
ctx.lineWidth = 2.5;
ctx.lineCap = 'round';
ctx.stroke();
    });
    ctx.restore();
  }
};

// 建立雷達圖（只跑一次）
// 目標線：深灰（深色主題用淺灰）——與任何象限色都不同，且比琥珀色更中性
function GOAL_COLOR(){ return isDark() ? 'rgba(226,232,240,.95)' : 'rgba(51,65,85,.95)'; }
function createRadarChart(){
  const ctx = document.getElementById('radar');
  if (!ctx) return null;
  if (!chartReady()) { showChartUnavailable(); return null; }
  if (radarChart) radarChart.destroy();
  const colors = DIM_ORDER.map(d => DIM_COLORS[d]);
  radarChart = new Chart(ctx, {
    type: 'radar',
    data: {
labels: DIM_ORDER.map(k => t('quad.short.' + k)),
datasets: [
  {
    label: t('radar.score'),
    data: DIM_ORDER.map(d => currentScores[d]),
    borderColor: '#0f766e',
    borderWidth: 2,
    backgroundColor: 'rgba(15,118,110,.10)',
    pointBackgroundColor: colors,
    pointBorderColor: isDark() ? '#1e293b' : '#fff',
    pointBorderWidth: 2,
    pointRadius: 4,
    pointHoverRadius: 6,
  },
  {
    // 未設目標的象限給 null：Chart.js 會斷開線段，避免畫出一條與現狀完全重疊的「假目標」
    label: t('radar.goal'),
    data: DIM_ORDER.map(d => db.getGoals()[d] != null ? db.getGoals()[d] : null),
    // 目標線用深灰 + 白色空心點，在任何背景上都可與現狀（象限色實心點）區分；虛線本身即「目標」語義
    borderColor: GOAL_COLOR(),
    borderDash: [6, 4], borderWidth: 2,
    backgroundColor: 'transparent',
    pointRadius: 4, pointBackgroundColor: isDark() ? '#0f172a' : '#ffffff',
    pointBorderColor: GOAL_COLOR(), pointBorderWidth: 2,
    pointHoverRadius: 6,
    fill: false,
    // 完全沒設目標時先隱藏；已有目標則直接顯示（renderRadar 會重建圖表，不能只靠 updateRadarData 補）
    hidden: !DIM_ORDER.some(d => db.getGoals()[d] != null),
  },
],
    },
    plugins: [coloredAxesPlugin],
    options: {
responsive: true,
maintainAspectRatio: false,
events: ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove'],
scales:{
  r:{
    min:0, max:10,
    ticks:{stepSize:2, color:chartTickColor(), showLabelBackdrop:false},
    pointLabels:{ color:(c)=>colors[c.index % 4], font:{ weight:'600', size:12 } },
    grid:{ color:chartGridColor() },
    angleLines:{ color:chartAngleColor() }
  }
},
plugins:{
  coloredAxes: {},
  legend:{display:true, position:'bottom', labels:{ color:chartLegendColor(), font:{ size:11 }, boxWidth:10, boxHeight:10, usePointStyle:true, pointStyle:(c)=> c.datasetIndex === 1 ? 'rectRot' : 'circle' }},
  tooltip:{ callbacks:{ label:(c)=> c.parsed.r == null ? `${c.dataset.label}·${c.chart.data.labels[c.dataIndex]}：${t('radar.noGoal')}` : `${c.dataset.label}·${c.chart.data.labels[c.dataIndex]}：${c.parsed.r}` } }
}
    }
  });
  return radarChart;
}

// 只更新資料（拖滑桿等高頻路徑）：不重建圖表、不重繪熱力圖
function updateRadarData(){
  if (!radarChart) { createRadarChart(); refreshRadarChart(); return; }
  const goals = db.getGoals();
  const line = radarChart.data.datasets[0];
  line.data = DIM_ORDER.map(d => currentScores[d]);
  line.pointBackgroundColor = DIM_ORDER.map(d => DIM_COLORS[d]);
  const goalDs = radarChart.data.datasets[1];
  // 未設的象限用 null：線段斷開，避免目標線與現狀線完全重疊而看不出差別
  goalDs.data = DIM_ORDER.map(d => goals[d] != null ? goals[d] : null);
  // 有目標才顯示目標線（否則空寫入的圖例會讓使用者以為目標與否都存在）
  goalDs.hidden = !goalDs.data.some(v => v != null);
  goalDs.borderColor = GOAL_COLOR();
  goalDs.pointBorderColor = GOAL_COLOR();
  radarChart.update('none'); // 不做動畫，拖動時更順
  syncScoreCards();
}

// 圖表剛建立時可能因容器隱藏（如分頁尚未激活）而量到 0 高度，Chart.js 會自行隱藏畫布。
// 切回該分頁後重新量測尺寸：canvasPx 保留使用者設定的預設尺寸，存在才重新判定是否需隱藏。
function refreshRadarChart(){
  if (!radarChart) return;
  try {
    radarChart.resize();
    const el = radarChart.canvas;
    if (!el) return;
    const box = el.parentElement && el.parentElement.getBoundingClientRect();
    if (box && box.width > 0 && box.height > 0) el.style.display = '';
  } catch(e){ console.error('[radar-resize]', e); }
}

// 分數卡片同步
function syncScoreCards(){
  const map = { mind:'sv-mind', body:'sv-body', spirit:'sv-spirit', voc:'sv-voc' };
  Object.keys(map).forEach(k => {
    const el = document.getElementById(map[k]);
    if (el) el.textContent = currentScores[k];
  });
}

// 全量重繪雷達區（保存評分、初始化、切換語言等低頻路徑）
function renderRadar(){
  createRadarChart();
  refreshRadarChart();
  syncScoreCards();
  renderInsight();
  renderHeatmap();
  renderRadarHint();
}

// 圖例文字下方的小提示：確保使用者知道實線是現狀、虛線是目標
// 若圖表根本沒載入，也直接說清楚，避免看到空白圖而以為壞了
function renderRadarHint(){
  const el = document.getElementById('radarHint');
  if (!el) return;
  el.textContent = chartReady() ? t('radar.hint') : t('radar.hintNoChart');
  el.classList.toggle('warn', !chartReady());
}
