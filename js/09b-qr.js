/* 09b-qr — QR Code 產生器（純 JS，無外部依賴）
 * 用途：分享圖角落嵌 QR 碼，看到圖片的人掃碼就能打開網站。
 * 為什麼自己寫：離線 PWA 不能依賴外部 API（圖會失效）或 CDN（離線斷）。
 * 範圍：Model 2 / Byte 模式 / ECC level M；version 1..10。
 * 演算法參考 ISO/IEC 18004 與公開實作（Nayuki QR Code generator 的結構）。 */
(function(){
  'use strict';

  // ---- GF(256)：本原多項式 0x11D ----
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  let x = 1;
  for(let i = 0; i < 255; i++){
    EXP[i] = x; LOG[x] = i;
    x <<= 1; if(x & 0x100) x ^= 0x11D;
  }
  for(let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];

  // ---- RS 除式 ----
  function rsDivisor(degree){
    const result = new Int32Array(degree);
    result[degree - 1] = 1;
    let root = 1;
    for(let i = 0; i < degree; i++){
      for(let j = 0; j < degree; j++){
        result[j] = mul(result[j], root);
        if(j + 1 < degree) result[j] ^= result[j + 1];
      }
      root = mul(root, 2);
    }
    return result;
  }
  function rsRemainder(data, divisor){
    const res = new Int32Array(divisor.length);
    for(const b of data){
      const factor = b ^ res[0];
      res.copyWithin(0, 1);
      res[res.length - 1] = 0;
      for(let i = 0; i < divisor.length; i++) res[i] ^= mul(divisor[i], factor);
    }
    return res;
  }

  // ---- 版本參數（ECC level M）----
  // [version] = {totalDataCodewords, ecPerBlock, blocks:[{count, data}]}
  const VER = {
    1:  { data: 16,  ec: 10, blocks: [{n:1, d:16}] },
    2:  { data: 28,  ec: 16, blocks: [{n:1, d:28}] },
    3:  { data: 44,  ec: 26, blocks: [{n:1, d:44}] },
    4:  { data: 64,  ec: 18, blocks: [{n:2, d:32}] },
    5:  { data: 86,  ec: 24, blocks: [{n:2, d:43}] },
    6:  { data: 108, ec: 16, blocks: [{n:4, d:27}] },
    7:  { data: 124, ec: 18, blocks: [{n:4, d:31}] },
    8:  { data: 154, ec: 22, blocks: [{n:2, d:38}, {n:2, d:39}] },
    9:  { data: 182, ec: 22, blocks: [{n:3, d:36}, {n:2, d:37}] },
    10: { data: 216, ec: 26, blocks: [{n:4, d:43}, {n:1, d:44}] },
  };
  const ALIGN = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
    6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
  };
  const ECC_M = 0; // 2-bit format indicator for level M

  // ---- 編碼資料碼字（Byte 模式）----
  function makeDataCodewords(bytes, version){
    const cap = VER[version].data;
    const bits = [];
    const push = (val, n) => { for(let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    push(0b0100, 4);
    push(bytes.length, 8);
    for(const b of bytes) push(b, 8);
    // terminator + 對齊到 byte + pad
    const maxBits = cap * 8;
    push(0, Math.min(4, maxBits - bits.length));
    push(0, (8 - (bits.length % 8)) % 8);
    for(let pad = 0xEC; bits.length < maxBits; pad ^= 0xEC ^ 0x11) push(pad, 8);
    const out = [];
    for(let i = 0; i < bits.length; i += 8){
      let b = 0;
      for(let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      out.push(b);
    }
    return out;
  }
  function addEcc(data, version){
    const spec = VER[version];
    const div = rsDivisor(spec.ec);
    const dataBlocks = [], ecBlocks = [];
    let off = 0;
    for(const grp of spec.blocks){
      for(let i = 0; i < grp.n; i++){
        const blk = data.slice(off, off + grp.d);
        off += grp.d;
        dataBlocks.push(blk);
        ecBlocks.push(Array.from(rsRemainder(blk, div)));
      }
    }
    // 交錯
    const out = [];
    const maxD = Math.max(...dataBlocks.map(b => b.length));
    for(let i = 0; i < maxD; i++)
      for(const b of dataBlocks) if(i < b.length) out.push(b[i]);
    for(let i = 0; i < spec.ec; i++)
      for(const b of ecBlocks) out.push(b[i]);
    return out;
  }

  // ---- 模組矩陣 ----
  function Matrix(size){
    return {
      size,
      modules: Array.from({ length: size }, () => new Uint8Array(size)),
      isFunc: Array.from({ length: size }, () => new Uint8Array(size)),
    };
  }
  function setFunc(m, r, c, dark){
    if(r < 0 || r >= m.size || c < 0 || c >= m.size) return;
    m.modules[r][c] = dark ? 1 : 0;
    m.isFunc[r][c] = 1;
  }
  function drawFinder(m, row, col){
    for(let dr = -1; dr <= 7; dr++){
      for(let dc = -1; dc <= 7; dc++){
        const r = row + dr, c = col + dc;
        if(r < 0 || r >= m.size || c < 0 || c >= m.size) continue;
        const inner = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const ring = (dr === 0 || dr === 6 || dc === 0 || dc === 6);
        const core = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(m, r, c, inner && (ring || core));
      }
    }
  }
  function drawAlignment(m, row, col){
    for(let dr = -2; dr <= 2; dr++)
      for(let dc = -2; dc <= 2; dc++)
        setFunc(m, row + dr, col + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
  }
  function drawFunctionPatterns(m, version){
    const n = m.size;
    // timing
    for(let i = 8; i < n - 8; i++){
      setFunc(m, 6, i, i % 2 === 0);
      setFunc(m, i, 6, i % 2 === 0);
    }
    // finders + separators
    drawFinder(m, 0, 0);
    drawFinder(m, 0, n - 7);
    drawFinder(m, n - 7, 0);
    // alignment
    const pos = ALIGN[version];
    for(let i = 0; i < pos.length; i++){
      for(let j = 0; j < pos.length; j++){
        // 略過與 finder 重疊的三個角
        if((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) continue;
        drawAlignment(m, pos[i], pos[j]);
      }
    }
    // 固定暗模組
    setFunc(m, n - 8, 8, true);
    // 保留格式資訊區（先填 0，稍後覆蓋）
    for(let i = 0; i < 9; i++){
      if(i !== 6){ setFunc(m, 8, i, false); setFunc(m, i, 8, false); }
    }
    for(let i = 0; i < 8; i++){
      setFunc(m, 8, n - 1 - i, false);
      setFunc(m, n - 1 - i, 8, false);
    }
    // 版本資訊（version >= 7）
    if(version >= 7){
      let rem = version;
      for(let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      const bits = (version << 12) | rem;
      for(let i = 0; i < 18; i++){
        const bit = (bits >>> i) & 1;
        const a = n - 11 + (i % 3), b = Math.floor(i / 3);
        setFunc(m, b, a, bit);
        setFunc(m, a, b, bit);
      }
    }
  }
  function drawFormatBits(m, mask){
    const data = (ECC_M << 3) | mask;
    let rem = data;
    for(let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const n = m.size;
    // 第一份（左上）
    for(let i = 0; i <= 5; i++) setFunc(m, i, 8, (bits >>> i) & 1);
    setFunc(m, 7, 8, (bits >>> 6) & 1);
    setFunc(m, 8, 8, (bits >>> 7) & 1);
    setFunc(m, 8, 7, (bits >>> 8) & 1);
    for(let i = 9; i < 15; i++) setFunc(m, 8, 14 - i, (bits >>> i) & 1);
    // 第二份（右下 + 左下）
    for(let i = 0; i < 8; i++) setFunc(m, 8, n - 1 - i, (bits >>> i) & 1);
    for(let i = 8; i < 15; i++) setFunc(m, n - 15 + i, 8, (bits >>> i) & 1);
    setFunc(m, n - 8, 8, true);
  }
  function drawCodewords(m, codewords){
    const n = m.size;
    let i = 0; // bit index
    for(let right = n - 1; right >= 1; right -= 2){
      if(right === 6) right = 5; // 跳過 timing 欄
      for(let vert = 0; vert < n; vert++){
        for(let j = 0; j < 2; j++){
          const c = right - j;
          const upward = ((right + 1) & 2) === 0;
          const r = upward ? n - 1 - vert : vert;
          if(!m.isFunc[r][c]){
            let bit = 0;
            if(i < codewords.length * 8) bit = (codewords[i >>> 3] >>> (7 - (i & 7))) & 1;
            m.modules[r][c] = bit;
            i++;
          }
        }
      }
    }
  }
  function maskFn(mask, r, c){
    switch(mask){
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
    return false;
  }
  function applyMask(m, mask){
    const n = m.size;
    for(let r = 0; r < n; r++)
      for(let c = 0; c < n; c++)
        if(!m.isFunc[r][c] && maskFn(mask, r, c)) m.modules[r][c] ^= 1;
  }
  function penalty(m){
    const n = m.size, mod = m.modules;
    let p = 0;
    // 規則 1：同色連續
    for(let r = 0; r < n; r++){
      let run = 1;
      for(let c = 1; c < n; c++){
        if(mod[r][c] === mod[r][c-1]) { run++; if(run === 5) p += 3; else if(run > 5) p++; }
        else run = 1;
      }
    }
    for(let c = 0; c < n; c++){
      let run = 1;
      for(let r = 1; r < n; r++){
        if(mod[r][c] === mod[r-1][c]) { run++; if(run === 5) p += 3; else if(run > 5) p++; }
        else run = 1;
      }
    }
    // 規則 2：2x2 同色
    for(let r = 0; r < n - 1; r++)
      for(let c = 0; c < n - 1; c++){
        const v = mod[r][c];
        if(v === mod[r][c+1] && v === mod[r+1][c] && v === mod[r+1][c+1]) p += 3;
      }
    // 規則 3：1:1:3:1:1 圖樣（finder-like）
    const pat = [1,0,1,1,1,0,1];
    const check = (arr, start) => {
      for(let i = 0; i < 7; i++) if(arr[start + i] !== pat[i]) return false;
      // 前後 4 個需要是 0
      for(let i = 1; i <= 4; i++){
        if(start - i >= 0 && arr[start - i] !== 0) return false;
      }
      for(let i = 7; i <= 10; i++){
        if(start + i < arr.length && arr[start + i] !== 0) return false;
      }
      return true;
    };
    for(let r = 0; r < n; r++){
      const row = Array.from(mod[r]);
      for(let c = 0; c <= n - 7; c++) if(check(row, c)) p += 40;
    }
    for(let c = 0; c < n; c++){
      const col = [];
      for(let r = 0; r < n; r++) col.push(mod[r][c]);
      for(let r = 0; r <= n - 7; r++) if(check(col, r)) p += 40;
    }
    // 規則 4：暗色比例
    let dark = 0;
    for(let r = 0; r < n; r++) for(let c = 0; c < n; c++) dark += mod[r][c];
    const k = Math.floor(Math.abs(dark * 20 / (n * n) - 10));
    p += k * 10;
    return p;
  }

  function qrMatrix(text){
    const bytes = new TextEncoder().encode(String(text));
    let version = 0;
    for(let v = 1; v <= 10; v++){
      // Byte 模式需 4+8 bits 標頭
      if(4 + 8 + bytes.length * 8 <= VER[v].data * 8){ version = v; break; }
    }
    if(!version) return null;
    const size = version * 4 + 17;
    const m = Matrix(size);
    drawFunctionPatterns(m, version);
    const data = makeDataCodewords(bytes, version);
    const codewords = addEcc(data, version);
    drawCodewords(m, codewords);
    // 8 種遮罩，取罰分最低
    let best = null, bestPenalty = Infinity;
    for(let mask = 0; mask < 8; mask++){
      applyMask(m, mask);
      drawFormatBits(m, mask);
      const pen = penalty(m);
      if(pen < bestPenalty){ bestPenalty = pen; best = m.modules.map(row => Uint8Array.from(row)); }
      applyMask(m, mask); // 還原
    }
    return best;
  }

  // ---- 繪製到 canvas ----
  function qrDraw(g, text, x, y, size, fg, bg){
    const mod = qrMatrix(text);
    if(!mod) return false;
    const n = mod.length;
    const quiet = 2;
    const total = n + quiet * 2;
    const cell = size / total;
    if(bg){ g.fillStyle = bg; g.fillRect(x, y, size, size); }
    g.fillStyle = fg;
    for(let r = 0; r < n; r++){
      for(let c = 0; c < n; c++){
        if(mod[r][c]) g.fillRect(x + (c + quiet) * cell, y + (r + quiet) * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
    return true;
  }

  window.qrMatrix = qrMatrix;
  window.qrDraw = qrDraw;
})();
