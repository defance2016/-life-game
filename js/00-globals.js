/* 00-globals — 全域錯誤兜底
 * 由 life-game.html 拆出；與其他 js/*.js 共用全域作用域，載入順序不可調換。
 * 拆分前位置：life-game.html 第 1129-1136 行。 */
// 全域錯誤兜底：渲染出錯時不要白屏，並提示使用者資料還在
window.addEventListener('error', (e) => {
  console.error('未捕捉錯誤：', e.error || e.message);
  try { log(t('log.error')); } catch(_){}
});
window.addEventListener('unhandledrejection', (e) => {
  console.error('未處理的 Promise 錯誤：', e.reason);
});
