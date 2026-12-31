// 唱片行 3D 版畫圖的小工具，不需要 three：固定亂數（每次開店長得一樣）、畫布、像素字、沒有封面時的圖樣。
let seed = 7;
export const reseed = (n = 7) => { seed = n; };
export const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const between = (a, b) => a + rnd() * (b - a);
export const pick = list => list[Math.floor(rnd() * list.length)];
export const lerp = (a, b, k) => a + (b - a) * k;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
export const shade = (c, k) => '#' + hex(c).map(v => clamp(Math.round(v * k), 0, 255).toString(16).padStart(2, '0')).join('');
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };

/** 木頭木箱的紋路，給翻唱片畫面當背景用：一片片橫板，回傳圖片網址 */
export const plankImage = (base, w = 96, h = 48, plank = 16) => {
  const [c, g] = canvas(w, h), r = (x, y, a, b, k) => { g.fillStyle = k; g.fillRect(x, y, a, b); };
  reseed(11);
  for (let y = 0; y < h; y += plank) {
    const tone = between(.86, 1.1); r(0, y, w, plank, shade(base, tone));
    for (let i = 0; i < plank * 3; i++) r(Math.floor(rnd() * w), y + 1 + Math.floor(rnd() * (plank - 2)), Math.floor(between(6, w * .5)), 1, shade(base, tone * (rnd() < .65 ? between(.76, .93) : between(1.05, 1.18))));
    r(0, y, w, 1, shade(base, 1.28)); r(0, y + plank - 1, w, 1, shade(base, .4));
  }
  return c.toDataURL();
};

// 沒有封面（還沒載到、或抓不到）時用的幾何圖樣
export const INKS = [['#d8452e', '#f3e3bf', '#17212f'], ['#1f5f74', '#f0b23d', '#f3e3bf'], ['#e8a33a', '#5b1f2a', '#f7ecd2'], ['#26392f', '#c9d7a2', '#e36a3a'], ['#3b2d5c', '#ee8f6b', '#f5dca8'], ['#efe2c4', '#1d2433', '#c23b2c'], ['#7c2438', '#f2c56b', '#e9d8c0'], ['#14363f', '#6fc1b2', '#f4e6c6']];
export const coverCanvas = i => {
  const [c, g] = canvas(32, 32), [a, b, d] = INKS[i % INKS.length], r = (x, y, w, h, k) => { g.fillStyle = k; g.fillRect(x, y, w, h); };
  const disc = (cx, cy, rad, k) => { for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (Math.hypot(x + .5 - cx, y + .5 - cy) < rad) r(x, y, 1, 1, k); };
  r(0, 0, 32, 32, a);
  switch (i % 8) {
    case 0: disc(20, 18, 10, b); disc(20, 18, 6, a); disc(20, 18, 2, d); r(3, 4, 12, 2, b); r(3, 8, 8, 1, b); break;
    case 1: for (let k = 0; k < 6; k++) r(3 + k * 4, 28 - k * 4, 3, k * 4 + 1, k % 2 ? b : d); r(3, 3, 14, 2, d); break;
    case 2: disc(16, 26, 12, b); disc(16, 26, 8, a); for (let k = 0; k < 5; k++) r(4 + k * 6, 4, 2, 8 + (k % 2) * 4, d); break;
    case 3: r(14, 3, 4, 20, b); disc(16, 24, 6, b); disc(14, 23, 2, d); r(4, 26, 5, 2, d); break;
    case 4: for (let y = 0; y < 32; y += 4) r(0, y, 32, 2, y > 14 ? shade(a, .7) : a); disc(16, 14, 8, b); r(0, 20, 32, 1, d); r(0, 24, 32, 1, d); break;
    case 5: for (let k = 0; k < 8; k++) { r(k * 4, 14, 3, 15, k % 3 === 2 ? d : b); } r(3, 4, 20, 3, b); r(3, 9, 12, 1, d); break;
    case 6: for (let k = 0; k < 4; k++) disc(8 + (k % 2) * 16, 8 + (k >> 1) * 16, 7 - k, k % 2 ? b : d); break;
    default: for (let k = 0; k < 32; k += 1) { r(k, 16 + Math.round(Math.sin(k * .45) * 5), 1, 3, b); r(k, 22 + Math.round(Math.sin(k * .45 + 1) * 4), 1, 2, d); } r(3, 3, 9, 2, d);
  }
  g.globalAlpha = .12; for (let k = 0; k < 60; k++) r(Math.floor(rnd() * 32), Math.floor(rnd() * 32), 1, 1, '#fff'); g.globalAlpha = 1;
  return c;
};

// 5×7 像素字：一個字五欄，每欄一個位元組，最低位元在最上面
const FONT = { A: '7e1111117e', B: '7f49494936', C: '3e41414122', D: '7f4141221c', E: '7f49494941', F: '7f09090901', G: '3e4149497a', H: '7f0808087f', I: '00417f4100', J: '2040413f01', K: '7f08142241', L: '7f40404040', M: '7f020c027f', N: '7f0408107f', O: '3e4141413e', P: '7f09090906', Q: '3e4151215e', R: '7f09192946', S: '4649494931', T: '01017f0101', U: '3f4040403f', V: '1f2040201f', W: '3f4038403f', X: '6314081463', Y: '0708700807', Z: '6151494543', 0: '3e5149453e', 1: '00427f4000', 2: '4261514946', 3: '2141454b31', 4: '1814127f10', 5: '2745454539', 6: '3c4a494930', 7: '0171090503', 8: '3649494936', 9: '064949291e', '?': '0201510906', '-': '0808080808', '.': '0060600000' };
export const textCells = text => [...text].flatMap((ch, k) => !FONT[ch] ? [] : [0, 1, 2, 3, 4].flatMap(x => { const col = parseInt(FONT[ch].slice(x * 2, x * 2 + 2), 16); return [0, 1, 2, 3, 4, 5, 6].filter(y => col >> y & 1).map(y => [k * 6 + x, y]); }));
export const textWidth = text => text.length * 6 - 1;
export const drawText = (g, text, x, y, color, k = 1) => { g.fillStyle = color; textCells(text).forEach(([a, b]) => g.fillRect(x + a * k, y + b * k, k, k)); };
/** 沒有封面的唱片用哪一種圖樣：同一張永遠一樣 */
export const patternOf = record => Number(record.date.slice(8)) % 8;
