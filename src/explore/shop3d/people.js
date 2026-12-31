// 唱片行 3D 版的人物：在小格子上畫形狀，再自動補明暗和外框，變成像素圖；像紙片一樣立在店裡、面向鏡頭。
// 角色 id 和 sprites.js 的 CHARACTERS 一致（afro、gent、long、student）。
import * as THREE from 'three';
import { canvas, shade, texture } from './pixels.js';

const SW = 32, SH = 48;
const sprite = (draw, w = SW, h = SH) => {
  const px = new Array(w * h).fill(null), set = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = c; };
  const r = (x, y, a, b, c) => { for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) set(x + i, y + j, c); };
  const e = (cx, cy, rx, ry, c) => { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2 <= 1) set(x, y, c); };
  const flat = []; draw({ r, e, set, flat: (x, y, c) => flat.push([x, y, c]) });
  const [c, g] = canvas(w, h), at = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? null : px[y * w + x], dot = (x, y, k) => { g.fillStyle = k; g.fillRect(x, y, 1, 1); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = at(x, y);
    if (!k) { if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) dot(x, y, '#1d1018'); continue; }
    const rim = !at(x + 1, y) || !at(x, y + 1), rim2 = !at(x + 2, y) || !at(x + 1, y + 1), lit = !at(x - 1, y) || !at(x, y - 1), under = at(x, y - 1) && at(x, y - 1) !== k;
    dot(x, y, shade(k, rim ? .62 : rim2 ? .8 : lit ? 1.22 : under ? .82 : 1)); }
  flat.forEach(([x, y, k]) => dot(x, y, k)); return c;
};
const EYE = '#1d1018';
const hairCurls = (p, cx, cy, rx, ry, c) => { p.e(cx, cy, rx, ry, c); for (let a = 0; a < 6.28; a += .52) p.e(cx + Math.cos(a) * rx * .82, cy + Math.sin(a) * ry * .82, 2.6, 2.6, c); };
const curlDots = (p, cx, cy, rx, ry, c, limit) => { for (let i = 0; i < 26; i++) { const a = i * 2.4, q = Math.sqrt(i / 26) * .86, x = Math.round(cx + Math.cos(a) * rx * q), y = Math.round(cy + Math.sin(a) * ry * q); if (y < limit) p.flat(x, y, c); } };

// 每個角色的顏色：皮膚、頭髮、外套、外套暗部、內搭、褲子、鞋子，其餘是配件
const LOOKS = {
  afro: { sk: '#a56a45', hair: '#33202a', curl: '#46303b', jk: '#e0a030', jd: '#c07f22', sh: '#f1e4c8', pt: '#3c4a6b', bt: '#5b3222' },
  gent: { sk: '#ecc39b', hair: '#6b5444', jk: '#34425f', jd: '#273350', sh: '#efe6d4', pt: '#6e6a66', bt: '#3a2410', hat: '#4a423d', band: '#b4513a', tie: '#b4513a' },
  long: { sk: '#f0cda9', hair: '#2a1c26', curl: '#4a3444', jk: '#b4513a', jd: '#8f3d2c', sh: '#e9d9b8', pt: '#34466e', bt: '#e8e0d0' },
  student: { sk: '#e3b186', hair: '#4a2e20', jk: '#3d6b48', jd: '#2e5236', sh: '#d9c79a', pt: '#b8a07a', bt: '#f2ece3', phone: '#3a3a44', pad: '#d9a648' },
};
const LIP = '#7a4530';

const headFront = (p, id, L, y, back) => {
  const face = () => { p.e(16.5, 16 + y, 6.5, 6, L.sk); for (const x of [13, 19]) { p.flat(x, 16 + y, EYE); p.flat(x, 17 + y, EYE); } for (const x of [15, 16, 17]) p.flat(x, 20 + y, LIP); };
  if (id === 'afro') {
    hairCurls(p, 16.5, 11 + y, 11, 9, L.hair);
    if (!back) { face(); p.r(10, 8 + y, 13, 4, L.hair); curlDots(p, 16.5, 8 + y, 10, 8, L.curl, 11 + y); } else curlDots(p, 16.5, 11 + y, 10, 9, L.curl, 21 + y);
  } else if (id === 'gent') {
    p.e(16.5, 14 + y, 7.5, 7, L.hair); if (!back) { face(); p.r(9, 12 + y, 2, 5, L.hair); p.r(22, 12 + y, 2, 5, L.hair); p.r(14, 19 + y, 5, 1, L.hair); } else p.e(16.5, 16 + y, 6.5, 6, L.hair);
    p.r(10, 3 + y, 13, 7, L.hat); p.r(12, 2 + y, 9, 1, L.hat); p.r(10, 8 + y, 13, 2, L.band); p.r(6, 10 + y, 21, 2, L.hat); p.flat(16, 3 + y, shade(L.hat, .6)); p.flat(16, 4 + y, shade(L.hat, .6));
  } else if (id === 'long') {
    p.e(16.5, 12 + y, 9, 8.5, L.hair); p.r(8, 12 + y, 17, 13, L.hair);
    if (!back) { p.r(11, 20 + y, 11, 5, L.jk); face(); p.r(10, 9 + y, 13, 3, L.hair); p.r(9, 11 + y, 3, 13, L.hair); p.r(21, 11 + y, 3, 13, L.hair); p.r(10, 11 + y, 4, 2, L.hair); } else p.r(9, 22 + y, 15, 5, L.hair);
    for (const [x, a, b] of back ? [[11, 10, 24], [15, 8, 26], [20, 11, 25]] : [[10, 13, 22], [22, 14, 23], [14, 5, 8]]) for (let k = a; k < b; k += 2) p.flat(x, k + y, L.curl);
  } else {
    p.e(16.5, 12 + y, 8, 7.5, L.hair); if (!back) { face(); p.r(10, 9 + y, 13, 3, L.hair); p.r(10, 11 + y, 5, 2, L.hair); } else p.e(16.5, 15 + y, 7, 6.5, L.hair);
    p.r(9, 5 + y, 15, 1, L.phone); p.r(11, 3 + y, 11, 2, L.phone); p.r(8, 6 + y, 2, 7, L.phone); p.r(23, 6 + y, 2, 7, L.phone); p.e(8.5, 15.5 + y, 2.4, 3.4, L.pad); p.e(24.5, 15.5 + y, 2.4, 3.4, L.pad);
  }
};
const headSide = (p, id, L, y) => {
  const face = () => { p.e(18, 16 + y, 5, 6, L.sk); p.r(22, 16 + y, 2, 2, L.sk); p.flat(20, 15 + y, EYE); p.flat(20, 16 + y, EYE); p.flat(21, 20 + y, LIP); };
  if (id === 'afro') { hairCurls(p, 14, 11 + y, 10, 9, L.hair); face(); p.r(12, 4 + y, 11, 8, L.hair); p.r(10, 9 + y, 5, 9, L.hair); curlDots(p, 14, 9 + y, 9, 8, L.curl, 12 + y); }
  else if (id === 'gent') { p.e(15, 14 + y, 7, 7, L.hair); face(); p.r(11, 12 + y, 4, 6, L.hair); p.r(20, 19 + y, 3, 1, L.hair); p.r(10, 3 + y, 12, 7, L.hat); p.r(12, 2 + y, 8, 1, L.hat); p.r(10, 8 + y, 12, 2, L.band); p.r(6, 10 + y, 20, 2, L.hat); }
  else if (id === 'long') { p.e(14.5, 12 + y, 8.5, 8.5, L.hair); p.r(6, 12 + y, 10, 14, L.hair); face(); p.r(13, 7 + y, 9, 5, L.hair); p.r(10, 11 + y, 5, 12, L.hair); for (const [x, a, b] of [[8, 13, 25], [12, 9, 23]]) for (let k = a; k < b; k += 2) p.flat(x, k + y, L.curl); }
  else { p.e(15, 12 + y, 7.5, 7.5, L.hair); face(); p.r(13, 8 + y, 9, 4, L.hair); p.r(9, 11 + y, 5, 6, L.hair); p.r(11, 3 + y, 8, 2, L.phone); p.r(13, 5 + y, 3, 8, L.phone); p.e(14.5, 15.5 + y, 3, 3.6, L.pad); p.e(14.5, 15.5 + y, 1.4, 1.8, L.phone); }
};

/** 角色的一格動作：dir 是 front／back／side（side 面朝右），f 是走路的 0～3 格 */
export const guest = (id, dir, f) => sprite(p => {
  const L = LOOKS[id] ?? LOOKS.afro, y = f === 1 || f === 3 ? -1 : 0, s = f === 1 ? 1 : f === 3 ? -1 : 0;
  if (dir === 'side') {
    const a = s * 4; p.r(14 - a, 35, 5, 9 - (s ? 1 : 0), shade(L.pt, .8)); p.r(14 - a, 43 - (s ? 1 : 0), 6, 3, shade(L.bt, .8)); p.r(14 + a, 35, 5, 10, L.pt); p.r(14 + a, 44, 7, 3, L.bt);
    p.r(11, 22 + y, 10, 14, L.jk); p.r(19, 23 + y, 2, id === 'student' ? 3 : 10, L.sh); headSide(p, id, L, y);
    p.r(14 - s * 3, 24 + y, 4, 9, L.jd); p.r(14 - s * 4, 32 + y, 4, 3, L.sk);
    return;
  }
  const back = dir === 'back', l = Math.max(0, s) * 2, r = Math.max(0, -s) * 2;
  p.r(11, 35, 5, 9 - l, L.pt); p.r(10, 44 - l, 6, 3, L.bt); p.r(17, 35, 5, 9 - r, L.pt); p.r(17, 44 - r, 6, 3, L.bt);
  p.r(9, 22 + y, 15, 14, L.jk);
  if (back) p.r(16, 26 + y, 1, 9, L.jd);
  else if (id === 'student') { p.r(13, 22 + y, 7, 2, L.sh); p.r(12, 30 + y, 9, 4, L.jd); p.flat(14, 25 + y, L.sh); p.flat(14, 26 + y, L.sh); p.flat(18, 25 + y, L.sh); p.flat(18, 26 + y, L.sh); }
  else if (id === 'long') { p.r(13, 22 + y, 7, 3, L.sh); p.r(9, 33 + y, 15, 2, L.jd); p.flat(16, 27 + y, L.sh); p.flat(16, 30 + y, L.sh); }
  else { p.r(14, 22 + y, 5, 12, L.sh); p.r(13, 22 + y, 1, 9, L.jd); p.r(19, 22 + y, 1, 9, L.jd); if (L.tie) p.r(16, 22 + y, 1, 9, L.tie); }
  p.r(6, 23 + y + r / 2, 4, 10, L.jd); p.r(6, 32 + y + r / 2, 4, 3, L.sk); p.r(23, 23 + y + l / 2, 4, 10, L.jd); p.r(23, 32 + y + l / 2, 4, 3, L.sk);
  headFront(p, id, L, y, back);
});
const keeper = (nod, wipe, blink) => sprite(p => {
  const sk = '#8a5540', hair = '#ece2d0', y = nod;
  p.r(10, 34, 13, 13, '#2d2430'); p.r(8, 23, 17, 14, '#efe2c6'); p.r(10, 23, 13, 14, '#7c2438'); p.r(15, 23, 3, 4, '#efe2c6'); p.r(16, 28, 1, 8, '#54162a');
  p.r(5, 24, 4, 8, '#efe2c6'); p.r(24, 24, 4, 8, '#efe2c6'); p.e(16.5, 33, 6.5, 6.5, '#1b1820'); p.e(16.5, 33, 2.4, 2.4, '#e8a33a'); p.r(7, 31, 4, 4, sk); p.r(22 - wipe, 29 + wipe, 4, 4, sk);
  p.flat(15, 23, '#d8452e'); p.flat(14, 23, '#d8452e'); p.flat(17, 23, '#d8452e'); p.flat(18, 23, '#d8452e'); p.flat(16, 23, '#8f2418'); p.flat(16, 30, '#e8a33a'); p.flat(13, 30, '#5a5666'); p.flat(12, 31, '#5a5666');
  hairCurls(p, 16.5, 10 + y, 10, 8, hair); p.e(16.5, 15 + y, 6.5, 6.5, sk); p.r(10, 7 + y, 13, 4, hair); p.e(16.5, 20 + y, 5.5, 3, hair); p.r(11, 16 + y, 1, 4, hair); p.r(21, 16 + y, 1, 4, hair);
  for (const x of [12, 18]) { for (const [a, b] of [[0, -1], [1, -1], [2, -1], [-1, 0], [3, 0], [-1, 1], [3, 1], [0, 2], [1, 2], [2, 2]]) p.flat(x + a, 14 + b + y, '#e0b050'); if (!blink) { p.flat(x + 1, 14 + y, EYE); p.flat(x + 1, 15 + y, EYE); } else p.flat(x + 1, 15 + y, '#5a3226'); }
  p.flat(16, 17 + y, '#a86c52'); p.flat(16, 19 + y, '#5a2c24'); p.flat(17, 19 + y, '#5a2c24'); p.flat(15, 19 + y, '#5a2c24'); curlDots(p, 16.5, 7 + y, 9, 7, '#c4b59c', 10 + y);
});
const cat = (breath, tail) => sprite(p => { const o = '#d98237', d = '#a95a22', w = '#f3e3cc';
  p.e(15, 12 - breath * .5, 9, 6 + breath * .5, o); p.e(7, 12, 5, 4.4, o); p.r(3, 6, 2, 3, o); p.r(8, 6, 2, 3, o); p.e(7, 14, 3, 2, w); for (const x of [13, 17, 21]) p.r(x, 7, 1, 4, d); p.r(20, 15, 6, 3, d); p.r(25 + tail, 12 - tail, 2, 4, d); p.flat(4, 11, EYE); p.flat(5, 12, EYE); p.flat(8, 12, EYE); p.flat(9, 11, EYE); p.flat(6, 13, '#c4574a'); }, 30, 20);


export const guestFrames = id => Object.fromEntries(['front', 'back', 'side'].flatMap(d => [0, 1, 2, 3].map(f => [d + f, guest(id, d, f)])));
export const keeperFrames = () => ({ a: keeper(0, 0, false), b: keeper(1, 0, false), c: keeper(0, 2, false), d: keeper(1, 2, false), z: keeper(0, 0, true) });
export const catFrames = () => ({ a: cat(0, 0), b: cat(1, 0), c: cat(1, 1) });

const LEAN = -.14; // 往後仰一點，從上面看才不會太扁

/** 立在場景裡的紙片人。show(格名) 換動作、setFrames 換角色；seeThrough 是被擋住也看得到身影 */
export const createActor = (scene, frames, w, h, seeThrough = false) => {
  let maps = {}, now = null;
  const mat = new THREE.MeshStandardMaterial({ emissive: '#ffffff', emissiveIntensity: .22, alphaTest: .5, roughness: 1, side: THREE.DoubleSide });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: .5 });
  const geo = new THREE.PlaneGeometry(w, h); geo.translate(0, h / 2, 0); for (let i = 0; i < 4; i++) geo.attributes.normal.setXYZ(i, 0, .55, .835);
  const mesh = new THREE.Mesh(geo, mat); mesh.rotation.order = 'YXZ'; mesh.rotation.x = LEAN; mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = depth; mesh.userData.live = true; scene.add(mesh);
  // 被木箱擋住的部分畫成淡淡的身影，才不會找不到自己
  const ghost = seeThrough ? new THREE.MeshBasicMaterial({ color: '#c9a27a', transparent: true, opacity: .5, alphaTest: .2, depthFunc: THREE.GreaterDepth, depthWrite: false, side: THREE.DoubleSide }) : null;
  if (ghost) { const g = new THREE.Mesh(geo, ghost); g.renderOrder = 9; mesh.add(g); }
  const show = k => { if (now === k) return; now = k; mat.map = mat.emissiveMap = depth.map = maps[k]; if (ghost) ghost.map = maps[k]; };
  const drop = () => Object.values(maps).forEach(t => t.dispose());
  const setFrames = next => { drop(); maps = Object.fromEntries(Object.entries(next).map(([k, c]) => [k, texture(c)])); const k = now && maps[now] ? now : Object.keys(maps)[0]; now = null; show(k); };
  setFrames(frames);
  // 先把每個動作的圖交給顯示卡，第一次轉身才不會頓
  return { mesh, show, setFrames, warm: r => Object.values(maps).forEach(t => r.initTexture(t)), dispose: () => { drop(); geo.dispose(); mat.dispose(); depth.dispose(); ghost?.dispose(); } };
};
