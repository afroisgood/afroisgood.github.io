// 唱片行 3D 版的小工具：固定亂數（每次開店長得一樣）、畫布、像素貼圖、材質、像素字。
// 貼圖都是程式當場畫的：同時畫「顏色」和「高低」，高低換成法線，燈光打上去才有凹凸。
import * as THREE from 'three';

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
export const texture = (c, { srgb = true, repeat = false, soft = false } = {}) => {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = soft ? THREE.LinearFilter : THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

const PPU = 32; // 一個單位長 32 格像素
export const surface = (w, h, strength, paint, opts = {}) => {
  const [c, g] = canvas(w, h), [, k] = canvas(w, h);
  k.fillStyle = '#808080'; k.fillRect(0, 0, w, h);
  paint((x, y, rw, rh, color, height) => {
    if (color) { g.fillStyle = color; g.fillRect(x, y, rw, rh); }
    if (height != null) { k.fillStyle = `rgb(${height},${height},${height})`; k.fillRect(x, y, rw, rh); }
  });
  const src = k.getImageData(0, 0, w, h).data, [n, ng] = canvas(w, h), out = ng.createImageData(w, h);
  const at = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const nx = (at(x - 1, y) - at(x + 1, y)) * strength, ny = (at(x, y + 1) - at(x, y - 1)) * strength, l = Math.hypot(nx, ny, 1), i = (y * w + x) * 4;
    out.data.set([(nx / l * .5 + .5) * 255, (ny / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255, 255], i);
  }
  ng.putImageData(out, 0, 0);
  const m = new THREE.MeshStandardMaterial({ map: texture(c, { repeat: true }), normalMap: texture(n, { srgb: false, repeat: true }), roughness: .8, ...opts });
  m.userData.size = [w / PPU, h / PPU];
  return m;
};
export const plain = (color, roughness = .7, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
export const glow = (color, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });

// 木板：vertical 為 true 時一片片直的
export const wood = (base, { w = 64, h = 64, plank = 16, vertical = false, gap = 40, ...opts } = {}) => surface(w, h, 2.2, rect => {
  const R = (x, y, a, b, c, d) => vertical ? rect(y, x, b, a, c, d) : rect(x, y, a, b, c, d);
  const L = vertical ? h : w, S = vertical ? w : h;
  for (let y = 0; y < S; y += plank) {
    const tone = between(.84, 1.12);
    R(0, y, L, plank, shade(base, tone), 150);
    for (let i = 0; i < plank * 3; i++) {
      const dark = rnd() < .65;
      R(Math.floor(rnd() * L), y + 1 + Math.floor(rnd() * (plank - 1)), Math.floor(between(4, L * .5)), 1, shade(base, tone * (dark ? between(.72, .92) : between(1.05, 1.2))), dark ? 128 : 158);
    }
    if (rnd() < .5) { const kx = Math.floor(rnd() * (L - 6)), ky = y + Math.floor(plank / 2); R(kx, ky - 1, 5, 3, shade(base, tone * .62), 120); R(kx + 1, ky, 3, 1, shade(base, tone * .45), 105); }
    R(0, y, L, 1, shade(base, .42), gap);
    R(0, y + 1, L, 1, shade(base, tone * 1.22), 175);
  }
}, opts);

// 壁紙圖樣，48×48 一塊；base 底色、thin 細線、line 描金
const PAPERS = {
  fan: (rect, base, thin, line) => { // 一片疊一片的扇形
    for (let row = 0; row <= 6; row++) for (let k = -1; k <= 2; k++) {
      const cx = k * 24 + (row % 2 ? 12 : 0), cy = row * 12;
      for (let y = -12; y <= 0; y++) for (let x = -12; x < 12; x++) { const r = Math.hypot(x + .5, y); if (r > 12 || cy + y < 0 || cy + y >= 48 || cx + x < 0 || cx + x >= 48) continue; const edge = r > 10.9 || r < 2.2; rect(cx + x, cy + y, 1, 1, edge ? line : Math.abs(r - 7.5) < .55 ? thin : shade(base, between(.92, 1.06)), edge ? 180 : 140); }
    }
  },
  star: (rect, base, thin, line) => { // 菱格，中間一顆星
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { const u = Math.abs(x % 24 - 12), v = Math.abs(y % 24 - 12), d = u + v, gold = d === 12 || (u * v === 0 && d < 4); rect(x, y, 1, 1, gold ? line : d === 7 ? thin : shade(d > 12 ? shade(base, .82) : base, between(.93, 1.06)), gold ? 180 : 140); }
  },
  stripe: (rect, base, thin, line) => { // 直條，條紋上綴小菱形
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { const u = x % 16, gold = u === 0 || Math.abs(u - 8) + Math.abs(y % 24 - 12) < 4; rect(x, y, 1, 1, gold ? line : shade(u > 3 && u < 13 ? thin : base, between(.94, 1.05)), gold ? 178 : 140); }
  },
  disc: (rect, base, thin, line) => { // 一張張黑膠
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { const half = Math.floor(y / 24) % 2 * 12, r = Math.hypot((x + half) % 24 - 11.5, y % 24 - 11.5); rect(x, y, 1, 1, r < 1.2 ? base : r < 4 ? line : r < 10.5 ? (Math.floor(r) % 3 ? '#3d2415' : '#54331d') : r < 11.4 ? thin : shade(base, between(.93, 1.06)), r < 10.5 ? 165 : 140); }
  },
};

/** theme 是 themes.js 的一套配色 */
export const createMaterials = ({ paper, brick, floor, rug }) => ({
  floor: floor[0] === 'plank' ? wood(floor[1], { w: 128, h: 128, plank: 16, gap: 100, roughness: .4 }) : surface(128, 128, 1.5, rect => {
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const base = floor[1 + (i + j + 1) % 2], t = between(.9, 1.06), x = i * 16, y = j * 16;
      rect(x, y, 16, 16, shade(base, t), 150);
      for (let n = 0; n < 22; n++) rect(x + 1 + Math.floor(rnd() * 14), y + 1 + Math.floor(rnd() * 14), pick([1, 1, 2]), 1, shade(base, t * between(.86, 1.08)), between(138, 158) | 0);
      if (rnd() < .22) { let cx = x + 3 + Math.floor(rnd() * 9), cy = y + 2; for (let n = 0; n < 9; n++) { rect(cx, cy, 1, 1, shade(base, .62), 90); cy++; cx = clamp(cx + pick([-1, 0, 1]), x + 1, x + 14); } }
      rect(x, y, 16, 1, shade(base, .55), 70); rect(x, y, 1, 16, shade(base, .55), 70);
    }
  }, { roughness: .42 }),
  brick: surface(128, 128, 3.2, rect => {
    rect(0, 0, 128, 128, brick[0], 60);
    for (let r = 0; r < 16; r++) for (let i = -1; i < 8; i++) {
      const x = i * 16 + (r % 2 ? 8 : 0), y = r * 8, base = pick(brick.slice(1)), t = between(.85, 1.1), ht = between(140, 200) | 0;
      for (const ox of [0, 128]) {
        rect(x + 1 + ox - (x < 0 ? 0 : 128 * (ox ? 1 : 0)) , y + 1, 15, 7, shade(base, t), ht);
        rect(x + 1 + ox - (x < 0 ? 0 : 128 * (ox ? 1 : 0)), y + 1, 15, 1, shade(base, t * 1.2), ht + 20);
        rect(x + 1 + ox - (x < 0 ? 0 : 128 * (ox ? 1 : 0)), y + 7, 15, 1, shade(base, t * .75), ht - 30);
      }
      for (let n = 0; n < 9; n++) rect(((x + 2 + Math.floor(rnd() * 13)) + 128) % 128, y + 2 + Math.floor(rnd() * 5), pick([1, 2]), 1, shade(base, t * between(.72, 1.18)), ht - 25 + Math.floor(rnd() * 30));
    }
  }, { roughness: .92 }),
  paper: surface(48, 48, .9, rect => PAPERS[paper[0]](rect, ...paper.slice(1)), { roughness: .75 }),
  counter: wood('#8a4f30', { vertical: true, plank: 16, roughness: .55 }),
  top: wood('#5d2f20', { plank: 32, gap: 120, roughness: .22 }),
  trim: wood('#6d3f27', { plank: 32, gap: 110, roughness: .5 }),
  panel: wood('#5a3323', { vertical: true, plank: 16, roughness: .6 }),
  crate: wood('#b07a48', { plank: 32, gap: 120, roughness: .8 }),
  shelf: wood('#4b2a1d', { plank: 32, gap: 120, roughness: .6 }),
  brass: plain('#d9a441', .3, .9),
  black: plain('#17141a', .5),
  steel: plain('#c9ccd6', .25, .9),
  rug: surface(112, 80, .7, rect => {
  const W1 = 112, H1 = 80, ring = (n, c) => { rect(n, n, W1 - 2 * n, H1 - 2 * n, c, 150); };
  ring(0, rug[0]); ring(2, rug[1]); ring(3, rug[2]); ring(9, rug[3]); ring(10, rug[1]); ring(11, rug[4]);
  for (let x = 5; x < W1 - 5; x += 6) for (const y of [5, H1 - 7]) { rect(x, y, 2, 2, rug[5]); rect(x + 3, y, 1, 1, rug[3]); }
  for (let y = 8; y < H1 - 8; y += 6) for (const x of [5, W1 - 7]) { rect(x, y, 2, 2, rug[5]); }
  for (let y = 11; y < H1 - 11; y++) for (let x = 11; x < W1 - 11; x++) {
    const a = Math.abs(x - 55.5) / 34 + Math.abs(y - 39.5) / 24, b = Math.abs(((x - 11) % 15) - 7) + Math.abs(((y - 11) % 14) - 6);
    if (a < 1) { const band = Math.floor(a * 9); rect(x, y, 1, 1, [rug[5], rug[4], rug[3], rug[3], rug[1], rug[2], rug[2], rug[5], rug[3]][band]); }
    else if (b === 3) rect(x, y, 1, 1, rug[1]); else if (b < 1) rect(x, y, 1, 1, rug[3]);
  }
  for (let i = 0; i < 2600; i++) rect(Math.floor(rnd() * W1), Math.floor(rnd() * H1), 1, 1, null, between(120, 180) | 0);
}, { roughness: 1 }),
});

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
