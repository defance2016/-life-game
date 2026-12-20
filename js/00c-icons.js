/* 00c-icons — 自繪 SVG 圖示：同步內聯版
 * 圖檔來源 images/icons/ui/*.svg（自繪圖示，MIT；生成方式見 docs/SVG-ICONS-PLAN.md）。
 * 為什麼要內嵌：本專案大量用同步 innerHTML 模板字串渲染，fetch+DOMParser 的非同步
 * 版在重繪時會閃動或競態；直接把 path 內嵌成字串，模板可同步插入 <svg>。
 * 顏色一律 stroke=currentColor，外層用 CSS color/--qc 控制；找不到圖示回退 emoji。
 * 改圖：改 images/icons/ui/*.svg 後重跑 node scripts/gen-ui-icons.mjs 同步本檔。 */
const UI_ICON_INNER = {
  "badge-all4": "<path d=\"M2 18h20M4 18a8 8 0 0 1 16 0\"/><path d=\"M6 18a6 6 0 0 1 12 0\"/><path d=\"M8 18a4 4 0 0 1 8 0\"/><path d=\"M10 18a2 2 0 0 1 4 0\"/>",
  "badge-balance": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"12\" cy=\"12\" r=\"6\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/>",
  "badge-ch-all4": "<path d=\"M2 18h20M4 18a8 8 0 0 1 16 0\"/><path d=\"M6 18a6 6 0 0 1 12 0\"/><path d=\"M8 18a4 4 0 0 1 8 0\"/><path d=\"M10 18a2 2 0 0 1 4 0\"/>",
  "badge-ch-diary5": "<path d=\"m12 19 7-7 3 3-7 7z\"/><path d=\"m18 13-1.5-7.5L2 2l3.5 14.5L13 18zM2 2l7.59 7.59\"/><circle cx=\"11\" cy=\"11\" r=\"2\"/>",
  "badge-ch-levelup": "<path d=\"M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.2 2.2 0 0 0-2.91-.09M12 15l-3-3a22 22 0 0 1 2-3.95A12.9 12.9 0 0 1 22 2c0 2.72-.78 7.5-6 11a22 22 0 0 1-4 2\"/><path d=\"M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0m1 7v5s3.03-.55 4-2c1.08-1.62 0-5 0-5\"/>",
  "badge-ch-streak7": "<path d=\"M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a7 7 0 1 1-14 0 5 5 0 0 1 1-3 2.5 2.5 0 0 0 2.5 2.5\"/>",
  "badge-ch-xp100": "<path d=\"M13 2 4 14h7l-1 8 9-12h-7z\"/>",
  "badge-combo": "<path d=\"M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5\"/><path d=\"M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19\"/>",
  "badge-comeback": "<path d=\"m12 3 1.5 3.5L17 5l-1 3.5 4 1.5-3 1.5 3 1.5-4 1.5 4 1.5-3 2-2 1-1-3.5L8 19l-1-3.5L4 17l1.5-3.5L2 12l3-1.5L2 9l3.5-1L4 5l3.5 1L9 3l1 3.5Z\"/>",
  "badge-days1": "<path d=\"M12 21v-8m0 0c-3 0-5-2-5-5 3 0 5 2 5 5\"/>",
  "badge-days100": "<path d=\"M12 22V12m0 0c-5 0-8-4-8-7 4 0 8 4 8 7m0 0c5 0 8-4 8-7-4 0-8 4-8 7\"/><path d=\"M12 15c-3 0-5-2-5-4 3 0 5 2 5 4m0 0c3 0 5-2 5-4-3 0-5 2-5 4\"/>",
  "badge-days30": "<path d=\"M12 22V10m0 0c-4 0-7-3-7-6 3 0 7 3 7 6m0 0c4 0 7-3 7-6-3 0-7 3-7 6m0 0c-2 2-2 5 0 8\"/>",
  "badge-days365": "<path d=\"M12 22V10m0 0c-6 0-9-5-9-8 5 0 9 5 9 8m0 0c6 0 9-5 9-8-5 0-9 5-9 8\"/><path d=\"M12 14c-4 0-6-3-6-5 3 0 6 3 6 5m0 0c4 0 6-3 6-5-3 0-6 3-6 5m-3 8c1-2 2-3 3-4m3 4c-1-2-2-3-3-4\"/>",
  "badge-days7": "<path d=\"M12 21V11m0 0c-4 0-6-3-6-6 3 0 6 3 6 6m0 0c4 0 6-3 6-6-3 0-6 3-6 6\"/>",
  "badge-diary": "<path d=\"m12 19 7-7 3 3-7 7z\"/><path d=\"m18 13-1.5-7.5L2 2l3.5 14.5L13 18zM2 2l7.59 7.59\"/><circle cx=\"11\" cy=\"11\" r=\"2\"/>",
  "badge-diet": "<rect width=\"18\" height=\"16\" x=\"3\" y=\"4\" rx=\"2\"/><path d=\"M3 10h18M8 4v6m8-6v6m-9 6h10m-8-3-2-3\"/>",
  "badge-early": "<path d=\"M3 18h18M5 18c0-4 3-7 7-7s7 3 7 7\"/><path d=\"M5 18c0-5 4-9 7-9s7 4 7 9M7 9c1-1.5 2.5-2 4-1\"/>",
  "badge-exp": "<path d=\"M9 3h6m-5 0v6L5 19a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3L14 9V3M7 15h10\"/>",
  "badge-fullweek": "<ellipse cx=\"8\" cy=\"7\" rx=\"2.5\" ry=\"2\"/><ellipse cx=\"16\" cy=\"7\" rx=\"2.5\" ry=\"2\"/><ellipse cx=\"10\" cy=\"17\" rx=\"3\" ry=\"2.5\"/><ellipse cx=\"17\" cy=\"16\" rx=\"2.5\" ry=\"2\"/><path d=\"M8 9c0 2 1 3 2 4m6-4c-1 2-2 3-3 4m7-9c-1 1-2 2-2 3m4-1c-1 0-2 .5-3 1\"/>",
  "badge-habit1": "<path d=\"M12 22V8m0 0c-2-3-5-4-7-2-1 2 1 4 3 5m4-3c2-3 5-4 7-2 1 2-1 4-3 5m-8 3c-2-1-4-1-5 0 1 2 3 2 5 1m8-1c2-1 4-1 5 0-1 2-3 2-5 1m-7 3c-1.5-.5-3-.5-4 0 .5 1.5 2 1.5 4 0m6 0c1.5-.5 3-.5 4 0-.5 1.5-2 1.5-4 0\"/>",
  "badge-habit5": "<path d=\"M12 22V12m-7 2C5 9 8 4 12 4s7 5 7 10\"/><path d=\"M8 11c-1.5-2-4-2-6 0q3 1.5 6 0m8 0c1.5-2 4-2 6 0q-3 1.5-6 0\"/>",
  "badge-issue": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M9.1 9a3 3 0 1 1 5.8 1c0 2-3 2-3 4m.1 3z\"/>",
  "badge-jump": "<path d=\"M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.2 2.2 0 0 0-2.91-.09M12 15l-3-3a22 22 0 0 1 2-3.95A12.9 12.9 0 0 1 22 2c0 2.72-.78 7.5-6 11a22 22 0 0 1-4 2\"/><path d=\"M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0m1 7v5s3.03-.55 4-2c1.08-1.62 0-5 0-5\"/>",
  "badge-lucky7": "<path d=\"M12 8c-2-3-5-3-5 0 0 2 2 3 5 4m0-4c2-3 5-3 5 0 0 2-2 3-5 4\"/><path d=\"M12 12c-2-1-4-1-4 1s2 3 4 3m0-4c2-1 4-1 4 1s-2 3-4 3m0 0c-2 0-4 1-4 3 1 0 2.5-1 4-3\"/>",
  "badge-medit": "<circle cx=\"12\" cy=\"6\" r=\"2\"/><path d=\"M12 8v4m-5 2c0 2 2 3 5 3s5-1 5-3m-8 7 3-2 3 2\"/><path d=\"m9 17 3-2 3 2\"/>",
  "badge-microscope": "<path d=\"M6 3h7l3 4h2M6 3v9a4 4 0 0 0 4 4h2m2-5-1 10m5-10-3 10m-3-4h5\"/>",
  "badge-mission": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"m15 9-2 6-6 2 2-6z\"/>",
  "badge-night": "<path d=\"M12 2c-1 2-2 4-2 6a2 2 0 0 0 4 0c0-2-1-4-2-6M9 9h6\"/><rect width=\"8\" height=\"9\" x=\"8\" y=\"11\" rx=\"1\"/><path d=\"M11 20h2\"/>",
  "badge-quad-body-10": "<ellipse cx=\"5\" cy=\"12\" rx=\"2.5\" ry=\"6\"/><ellipse cx=\"19\" cy=\"12\" rx=\"2.5\" ry=\"6\"/><path d=\"M7.5 12h9\"/>",
  "badge-quad-body-6": "<ellipse cx=\"5\" cy=\"12\" rx=\"2.5\" ry=\"6\"/><ellipse cx=\"19\" cy=\"12\" rx=\"2.5\" ry=\"6\"/><path d=\"M7.5 12h9\"/>",
  "badge-quad-body-8": "<ellipse cx=\"5\" cy=\"12\" rx=\"2.5\" ry=\"6\"/><ellipse cx=\"19\" cy=\"12\" rx=\"2.5\" ry=\"6\"/><path d=\"M7.5 12h9\"/>",
  "badge-quad-mind-10": "<path d=\"M9 18h6m-5 4h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2\"/>",
  "badge-quad-mind-6": "<path d=\"M9 18h6m-5 4h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2\"/>",
  "badge-quad-mind-8": "<path d=\"M9 18h6m-5 4h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2\"/>",
  "badge-quad-spirit-10": "<path d=\"M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78\"/>",
  "badge-quad-spirit-6": "<path d=\"M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78\"/>",
  "badge-quad-spirit-8": "<path d=\"M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78\"/>",
  "badge-quad-voc-10": "<rect width=\"20\" height=\"14\" x=\"2\" y=\"7\" rx=\"2\" ry=\"2\"/><path d=\"M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16\"/>",
  "badge-quad-voc-6": "<rect width=\"20\" height=\"14\" x=\"2\" y=\"7\" rx=\"2\" ry=\"2\"/><path d=\"M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16\"/>",
  "badge-quad-voc-8": "<rect width=\"20\" height=\"14\" x=\"2\" y=\"7\" rx=\"2\" ry=\"2\"/><path d=\"M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16\"/>",
  "badge-read": "<path d=\"M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2Zm20 0h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7Z\"/>",
  "badge-scientist": "<path d=\"M22 10 12 5 2 10l10 5z\"/><path d=\"M6 12v5c0 1.5 3 3 6 3s6-1.5 6-3v-5\"/>",
  "badge-sleep": "<path d=\"M5 12a7 7 0 0 1 14 0M7 12h10\"/><circle cx=\"10\" cy=\"10\" r=\".8\" fill=\"currentColor\"/><circle cx=\"14\" cy=\"10\" r=\".8\" fill=\"currentColor\"/><path d=\"M5 19h14M18 4l.5 1 1 .5-1 .5-.5 1-.5-1-1-.5 1-.5z\"/>",
  "badge-sport": "<circle cx=\"13\" cy=\"5\" r=\"2\"/><path d=\"m4 20 4-6 3 1-1 5m0-8 4-1 6 3-3 5m0-4 3-1\"/>",
  "badge-streak100": "<circle cx=\"12\" cy=\"14\" r=\"6\"/><path d=\"m8 17 2-3 2 2 2-4 2 4 2-3M9 8V5h6v3\"/>",
  "badge-streak14": "<path d=\"M13 2 4 14h7l-1 8 9-12h-7z\"/>",
  "badge-streak3": "<path d=\"M12 2c-1 2-2 4-2 6a2 2 0 0 0 4 0c0-2-1-4-2-6M9 9h6\"/><rect width=\"8\" height=\"9\" x=\"8\" y=\"11\" rx=\"1\"/><path d=\"M11 20h2\"/>",
  "badge-streak30": "<path d=\"M9 18h6m-7 4h8m5-9.21A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79\"/>",
  "badge-streak60": "<path d=\"m12 3 1.9 5.6L20 10l-4.5 3.3L17 19l-5-3-5 3 1.5-5.7L4 10l6.1-1.4z\"/>",
  "badge-streak7": "<path d=\"M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a7 7 0 1 1-14 0 5 5 0 0 1 1-3 2.5 2.5 0 0 0 2.5 2.5\"/>",
  "badge-vision": "<path d=\"m12 3 1.9 5.6L20 10l-4.5 3.3L17 19l-5-3-5 3 1.5-5.7L4 10l6.1-1.4z\"/>",
  "badge-weekend": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\" ry=\"2\"/><path d=\"M16 2v4M8 2v4m-5 4h18\"/>",
  "ch-all4": "<path d=\"M2 18h20M4 18a8 8 0 0 1 16 0\"/><path d=\"M6 18a6 6 0 0 1 12 0\"/><path d=\"M8 18a4 4 0 0 1 8 0\"/><path d=\"M10 18a2 2 0 0 1 4 0\"/>",
  "ch-body": "<ellipse cx=\"5\" cy=\"12\" rx=\"2.5\" ry=\"6\"/><ellipse cx=\"19\" cy=\"12\" rx=\"2.5\" ry=\"6\"/><path d=\"M7.5 12h9\"/>",
  "ch-custom": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"12\" cy=\"12\" r=\"6\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/>",
  "ch-days": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\" ry=\"2\"/><path d=\"M16 2v4M8 2v4m-5 4h18\"/>",
  "ch-diary": "<path d=\"m12 19 7-7 3 3-7 7z\"/><path d=\"m18 13-1.5-7.5L2 2l3.5 14.5L13 18zM2 2l7.59 7.59\"/><circle cx=\"11\" cy=\"11\" r=\"2\"/>",
  "ch-habit": "<path d=\"M12 22V8m0 0c-2-3-5-4-7-2-1 2 1 4 3 5m4-3c2-3 5-4 7-2 1 2-1 4-3 5m-8 3c-2-1-4-1-5 0 1 2 3 2 5 1m8-1c2-1 4-1 5 0-1 2-3 2-5 1m-7 3c-1.5-.5-3-.5-4 0 .5 1.5 2 1.5 4 0m6 0c1.5-.5 3-.5 4 0-.5 1.5-2 1.5-4 0\"/>",
  "ch-levelup": "<path d=\"M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.2 2.2 0 0 0-2.91-.09M12 15l-3-3a22 22 0 0 1 2-3.95A12.9 12.9 0 0 1 22 2c0 2.72-.78 7.5-6 11a22 22 0 0 1-4 2\"/><path d=\"M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0m1 7v5s3.03-.55 4-2c1.08-1.62 0-5 0-5\"/>",
  "ch-streak": "<path d=\"M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a7 7 0 1 1-14 0 5 5 0 0 1 1-3 2.5 2.5 0 0 0 2.5 2.5\"/>",
  "ch-xp": "<path d=\"M13 2 4 14h7l-1 8 9-12h-7z\"/>",
  "mood-1": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"9\" cy=\"10\" r=\".7\"/><circle cx=\"15\" cy=\"10\" r=\".7\"/><path d=\"M8 15c1 1 2.5 1.5 4 1.5s3-.5 4-1.5m-7 2.5c0 1-1.5 2-1.5 2\"/>",
  "mood-2": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"9\" cy=\"10\" r=\".7\"/><circle cx=\"15\" cy=\"10\" r=\".7\"/><path d=\"M8.5 15c.5-.75 1.75-1.25 3.5-1.25s3 .5 3.5 1.25\"/>",
  "mood-3": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"9\" cy=\"10\" r=\".7\"/><circle cx=\"15\" cy=\"10\" r=\".7\"/><path d=\"M8 15h8\"/>",
  "mood-4": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"9\" cy=\"10\" r=\".7\"/><circle cx=\"15\" cy=\"10\" r=\".7\"/><path d=\"M8 14.5c1 1.25 2.5 2 4 2s3-.75 4-2\"/>",
  "mood-5": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M8.5 10c.5 0 .75.5 1.5.5s1-.5 1.5-.5m1 0c.5 0 .75.5 1.5.5s1-.5 1.5-.5M7 14.5c1 2 2.5 3 5 3s4-1 5-3\"/><circle cx=\"6\" cy=\"13\" r=\".7\" fill=\"currentColor\"/><circle cx=\"18\" cy=\"13\" r=\".7\" fill=\"currentColor\"/>",
  "quad-body": "<ellipse cx=\"5\" cy=\"12\" rx=\"2.5\" ry=\"6\"/><ellipse cx=\"19\" cy=\"12\" rx=\"2.5\" ry=\"6\"/><path d=\"M7.5 12h9\"/>",
  "quad-mind": "<path d=\"M9 18h6m-5 4h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2\"/>",
  "quad-spirit": "<path d=\"M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78\"/>",
  "quad-voc": "<rect width=\"20\" height=\"14\" x=\"2\" y=\"7\" rx=\"2\" ry=\"2\"/><path d=\"M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16\"/>",
  "status-done": "<path d=\"M7 12.5l3.2 3.2L17 8\"/>",
  "status-hourglass": "<path d=\"M6 3h12M6 21h12M7 3v3c0 2 5 4 5 6s-5 4-5 6v3m10-18v3c0 2-5 4-5 6s5 4 5 6v3\"/>",
  "tab-growth": "<path d=\"M12 22V8m-7 4c0-5 4-8 7-8s7 3 7 8\"/><path d=\"M5 17c0-4 3.5-7 7-7s7 3 7 7\"/>",
  "tab-log": "<path d=\"M4 19.5A2.5 2.5 0 0 1 6.5 17H20\"/><path d=\"M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2\"/>",
  "tab-review": "<path d=\"M3 3v18h18\"/><path d=\"M7 12h3v6H7zm5-4h3v10h-3zm5-4h3v14h-3z\"/>",
  "tab-settings": "<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M12 2v3m0 14v3M2 12h3m14 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m-12.8 0 2.1-2.1m8.6-8.6 2.1-2.1\"/>",
  "tab-today": "<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41\"/>",
  "tier-bronze": "<path d=\"M7 4V2h10v2M7 4l2 6m8-6-2 6\"/><circle cx=\"12\" cy=\"14\" r=\"6\"/>",
  "tier-gold": "<path d=\"M7 4V2h10v2M7 4l2 6m8-6-2 6\"/><circle cx=\"12\" cy=\"14\" r=\"6\"/><path d=\"m12 10 1.5 3 3.5.5-2.5 2.5.5 3.5-3-1.5-3 1.5.5-3.5L7 13.5l3.5-.5z\"/>",
  "tier-silver": "<path d=\"M7 4V2h10v2M7 4l2 6m8-6-2 6\"/><circle cx=\"12\" cy=\"14\" r=\"6\"/><path d=\"M12 11v6m-2.5-3.5L12 16m2.5-2.5L12 16\"/>",
  "verdict-effective": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M8 12.5l2.8 2.8L16.5 9.5\"/>",
  "verdict-ineffective": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M9 9l6 6m0-6l-6 6\"/>",
  "verdict-pending": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 2\"/>",
};

// 象限 key → 圖示名
const QUAD_ICON = { mind:"quad-mind", body:"quad-body", spirit:"quad-spirit", voc:"quad-voc" };
// 挑戰 key → 圖示名
const CH_ICON = { streak7:"ch-streak", all4:"ch-all4", diary5:"ch-diary", xp100:"ch-xp", levelup:"ch-levelup", days10:"ch-days", body15:"ch-body", habit7:"ch-habit" };
// 心情值 1..5 → 圖示名 + 顏色
const MOOD_ICON = ["", "mood-1", "mood-2", "mood-3", "mood-4", "mood-5"];
const MOOD_COLOR = ["", "#ef4444", "#f97316", "#a8a29e", "#22c55e", "#16a34a"];

// 找不到 SVG 時的 emoji 回退（與 docs/EMOJI.md 對應）
const UI_ICON_FALLBACK = {
  "quad-mind": "🧠", "quad-body": "💪", "quad-spirit": "🙏", "quad-voc": "💼",
  "ch-streak": "🔥", "ch-all4": "🌈", "ch-diary": "✍", "ch-xp": "⚡", "ch-levelup": "🚀",
  "ch-days": "📅", "ch-body": "💪", "ch-habit": "🌾", "ch-custom": "🎯",
  "tier-bronze": "🥉", "tier-silver": "🥈", "tier-gold": "🥇",
  "tab-today": "☀️", "tab-review": "📊", "tab-log": "📓", "tab-growth": "🌱", "tab-settings": "⚙️",
};

// 圖示名 → <svg> 字串；size 為像素（預設 20，跟原本 emoji 大小相當）
// color 省略時吃外層 color（currentColor）；有給就寫在 svg 的 style 上覆蓋。
function uiIcon(name, size, color){
  const inner = UI_ICON_INNER[name];
  if(!inner) return UI_ICON_FALLBACK[name] || '';
  const s = size == null ? 20 : size;
  const st = color ? ' style="color:' + color + '"' : '';
  return '<svg class="ui-ico ui-ico-' + name + '" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"' + st + '>' + inner + '</svg>';
}

// 象限用：帶顏色（吃象限色，不靠外層 --qc）的 icon；size 預設 16（行內文尺寸）
function quadIcon(q, size){
  if(!q) return '';
  return uiIcon(QUAD_ICON[q.key] || '', size == null ? 16 : size, q.color);
}
// 徽章 code → SVG 檔名。不能用 'badge-' + code 直拼：多數 BADGE_DEFS code 和交付的
// 圖檔名不一致（sport10/read50 共用一張、fullWeek 是小寫、exp15 叫 scientist…），
// 直拼會讓徽章牆一半卡片變空白。象限成長徽章另外由 quadKey 組名。
const BADGE_ICON = {
  days1:'badge-days1', days7:'badge-days7', days30:'badge-days30', days100:'badge-days100', days365:'badge-days365',
  streak3:'badge-streak3', streak7:'badge-streak7', streak14:'badge-streak14', streak30:'badge-streak30',
  streak60:'badge-streak60', streak100:'badge-streak100',
  sport10:'badge-sport', sport50:'badge-sport', read10:'badge-read', read50:'badge-read',
  medit10:'badge-medit', medit50:'badge-medit', sleep10:'badge-sleep', diet10:'badge-diet', diary30:'badge-diary',
  all4:'badge-all4', balance:'badge-balance', jump3:'badge-jump', comeback:'badge-comeback', lucky7:'badge-lucky7',
  fullWeek:'badge-fullweek', firstExp:'badge-exp', exp5:'badge-exp', exp15:'badge-scientist',
  habit1:'badge-habit1', habit5:'badge-habit5', nightOwl:'badge-night', earlyBird:'badge-early', weekend:'badge-weekend',
  vision:'badge-vision', mission:'badge-mission', issue:'badge-issue', combo10:'badge-combo',
  ch_streak7:'badge-ch-streak7', ch_all4:'badge-ch-all4', ch_diary5:'badge-ch-diary5',
  ch_xp100:'badge-ch-xp100', ch_levelup:'badge-ch-levelup',
};
// 徽章用：象限成長徽章用 badge-quad-<q>-<target>，其餘查 BADGE_ICON（查不到才退回直拼）
function badgeIcon(d, size){
  if(!d) return '';
  const name = d.quadKey ? ('badge-quad-' + d.quadKey + '-' + d.target) : (BADGE_ICON[d.code] || ('badge-' + d.code));
  return uiIcon(name, size == null ? 24 : size);
}

// 挑戰圖示顏色（與自繪圖示的配色表一致）
const UI_CH_COLOR = {
  'ch-streak':'#ef4444', 'ch-all4':'#ef4444', 'ch-diary':'#6366f1', 'ch-xp':'#eab308',
  'ch-levelup':'#ef4444', 'ch-days':'#06b6d4', 'ch-body':'#22c55e', 'ch-habit':'#10b981', 'ch-custom':'#ec4899',
};
const UI_TIER_COLOR = { bronze:'#cd7f32', silver:'#a8b0bd', gold:'#ffd700' };
// 挑戰難度圖示（獎牌）
function challengeTierSvg(tier, size){
  return uiIcon('tier-' + tier, size == null ? 12 : size, UI_TIER_COLOR[tier] || '');
}
// 挑戰的 icon：內建挑戰用 CH_ICON 對應；自訂挑戰沿用使用者輸入的 emoji（是使用者資料，不能換掉）
// 自訂挑戰沒有輸入 emoji 時用 ch-custom 當預設。
function challengeIcon(def, size){
  if(!def) return '';
  const name = CH_ICON[def.key];
  if(name) return uiIcon(name, size == null ? 18 : size, UI_CH_COLOR[name] || '');
  const emoji = String(def.ico || '').trim();
  return emoji || uiIcon('ch-custom', size == null ? 18 : size, UI_CH_COLOR['ch-custom'] || '');
}
// 心情圖示（值 1..5）：顏色跟 emoji 心情分級一致
function moodIcon(v, size){
  const name = MOOD_ICON[v];
  if(!name) return '';
  return uiIcon(name, size == null ? 14 : size, MOOD_COLOR[v] || '');
}
