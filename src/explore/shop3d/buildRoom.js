// 唱片行 3D 版的場景：照 roomLayout.js 排好的位置，把地板、四面牆、木箱、櫃台、家具和燈光搭出來。
// 店面和往年的房間都由這裡搭：有櫃台的是店面，沒有的是往年房間（後牆是大大的年份霓虹和那年的封面）。
// 3D 裡 1 單位 = 60 個版面單位；房間中心是原點，y 往上。牆分成四面各自一組，朝鏡頭的會降下去。
import * as THREE from 'three';
import { CRATE, COUNTER, DOOR } from '../roomLayout.js';
import { bake } from './bake.js';
import { between, canvas, clamp, coverCanvas, createMaterials, drawText, glow, lerp, patternOf, pick, plain, rnd, reseed, shade, textCells, textWidth, texture } from './pixels.js';
import { themeOf } from './themes.js';

export const UNIT = 60;
const H = 4.1, STUB = .42, T = .3; // 牆高、降下去後剩的高度、牆厚
const DW = DOOR.w / UNIT, DH = 2.7; // 通往別間的門洞
const NIGHT = `
  float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
  void main(){
    vec2 g=floor(size*32.),p=floor(u*g),q=p/g;
    vec3 night=mix(vec3(.05,.10,.26),vec3(.015,.03,.10),q.y),sun=mix(vec3(1.5,.55,.16),vec3(.62,.26,.34),smoothstep(.45,1.05,q.y)),c=mix(night,sun,dusk);
    float b1=floor(p.x/11.),top1=.42+.34*h(vec2(b1,1.));
    if(q.y<top1){c=mix(vec3(.02,.04,.11),vec3(.36,.16,.18),dusk);vec2 w=floor(p/vec2(3.,4.));if(mod(p.x,3.)<2.&&mod(p.y,4.)<2.&&h(w+3.)>.66)c=mix(vec3(.95,.60,.22),vec3(1.1,.62,.25),dusk)*(.5+.6*h(w));}
    float b2=floor((p.x+5.)/15.),top2=.16+.26*h(vec2(b2,7.));
    if(q.y<top2){c=mix(vec3(.008,.015,.045),vec3(.17,.07,.11),dusk);vec2 w=floor(p/vec2(4.,5.));if(mod(p.x,4.)<2.&&mod(p.y,5.)<3.&&h(w+9.)>.72)c=vec3(1.2,.72,.3)*(.4+.7*h(w));}
    float col=p.x+floor(p.y*.12),s=h(vec2(col,2.)),y=fract(q.y*1.3+time*(1.1+s*.8)+s*9.);
    c+=step(.955,y)*step(.45,s)*vec3(.20,.30,.48)*(1.-dusk);
    gl_FragColor=vec4(c,1.);}`;

// 從門洞看到的隔壁房間：那間房的壁紙、地板、一盞燈和一箱唱片
const glimpse = theme => {
  const [c, g] = canvas(44, 66), r = (x, y, w, h, k) => { g.fillStyle = k; g.fillRect(x, y, w, h); }, [, base, thin, line] = theme.paper, [, f1, f2 = shade(theme.floor[1], .8)] = theme.floor;
  for (let y = 0; y < 44; y++) for (let x = 0; x < 44; x++) { const near = Math.max(0, 1 - Math.hypot(x - 22, (y - 16) * .9) / 30), d = Math.abs(x % 12 - 6) + Math.abs(y % 12 - 6); r(x, y, 1, 1, shade(d === 6 ? line : d === 3 ? thin : base, .35 + near * .9)); }
  r(0, 34, 44, 10, shade('#5a3323', .7)); r(0, 34, 44, 1, '#8a5534');
  for (let y = 44; y < 66; y++) for (let x = 0; x < 44; x++) r(x, y, 1, 1, shade((Math.floor((x - 22) / (3 + (y - 44) * .28)) + Math.floor((y - 44) / 5)) % 2 ? f1 : f2, .5 + (y - 44) * .02));
  r(21, 0, 1, 9, '#17141a'); r(17, 9, 10, 3, theme.shade); r(15, 12, 14, 2, theme.shade); r(18, 14, 8, 2, '#ffe2a8');
  r(11, 41, 22, 10, '#7d5230'); r(11, 41, 22, 1, '#b07a48'); r(11, 46, 22, 1, '#5b3a20'); ['#d8452e', '#e8a33a', '#1f5f74', '#efe2c4', '#7c2438', '#557a63'].forEach((k, i) => r(12 + i * 3.5, 36 + i % 2, 3, 6, k)); r(13, 51, 2, 5, '#4b2a1d'); r(29, 51, 2, 5, '#4b2a1d');
  return new THREE.MeshBasicMaterial({ map: texture(c), color: '#e8d6c2' });
};

/** links 是 room.doors 各扇門通往的房間：{ id, label } */
export const buildRoom = ({ id, label: roomLabel, count, room, pieces, crates, covers, posters, featured, links, scene }) => {
  reseed();
  const theme = themeOf(id), M = createMaterials(theme), shared = new Map(), HW = room.w / 2 / UNIT, HD = room.d / 2 / UNIT, X = u => u / UNIT;
  const live = o => { o.userData.live = true; return o; };
  const group = (x, y, z, ry = 0, parent = scene) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g); return g; };
  const add = (geo, mat, x, y, z, { parent = scene, cast = true, receive = true, rx = 0, ry = 0, rz = 0 } = {}) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = cast; m.receiveShadow = receive; parent.add(m); return m; };
  // 長方體：貼圖密度固定，不會因為大小不同被拉長；x、z 是中心，y 是底；from 是貼圖從哪裡開始（牆切成幾塊時花紋才接得起來）
  const box = (w, h, d, mat, x, y, z, opts) => {
    const g = new THREE.BoxGeometry(w, h, d), size = mat.userData.size;
    if (size) { const uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let i = 0; i < 24; i++) { const [a, b] = dims[i >> 2]; uv.setXY(i, (uv.getX(i) * a + (opts?.from?.[0] ?? 0)) / size[0], (uv.getY(i) * b + (opts?.from?.[1] ?? 0)) / size[1]); } }
    return add(g, mat, x, y + h / 2, z, opts);
  };
  const cyl = (a, b, h, mat, x, y, z, opts = {}) => add(new THREE.CylinderGeometry(a, b, h, opts.seg ?? 16), mat, x, y, z, opts);
  const sleeve = (n, size, x, y, z, { parent = scene, rx = 0, ry = 0, rz = 0 } = {}) => { const m = covers.sleeve(n, size); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const floorPiece = (w, d, mat, x, y, z, parent = scene) => add(new THREE.PlaneGeometry(w, d), mat, x, y, z, { rx: -Math.PI / 2, cast: false, parent });
  // 貼地的柔影
  const soft = (() => { const [c, g] = canvas(64, 64), r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.85)'); r.addColorStop(.55, 'rgba(0,0,0,.45)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.MeshBasicMaterial({ map: texture(c, { soft: true }), transparent: true, depthWrite: false }); })();
  let layer = 0;
  const contact = (x, z, w, d, parent = scene) => add(new THREE.PlaneGeometry(w, d), soft, x, .014 + (layer++ % 40) * .0004, z, { rx: -Math.PI / 2, cast: false, receive: false, parent });

  /* ── 地板、地毯 ── */
  box(HW * 2 + T * 2, .34, HD * 2 + T * 2, M.trim, 0, -.35, 0);
  { const g = new THREE.PlaneGeometry(HW * 2, HD * 2); g.attributes.uv.array.forEach((v, i, a) => { a[i] = v * (i % 2 ? HD : HW) / 2; }); add(g, M.floor, 0, .002, 0, { rx: -Math.PI / 2, cast: false }); }
  contact(0, -HD + .1, HW * 2.1, 1.6); contact(-HW + .1, 0, 1.6, HD * 2.1); contact(HW - .1, 0, 1.4, HD * 2.1);

  /* ── 四面牆 ── */
  const skyU = { time: { value: 0 }, dusk: { value: 0 } };
  const sky = (w, h) => new THREE.ShaderMaterial({ uniforms: { ...skyU, size: { value: new THREE.Vector2(w, h) } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float time,dusk;uniform vec2 size;' + NIGHT });
  // 每面牆用自己的座標：x 沿著牆（以中心為 0）、z 往店裡
  // hole：在 at 的位置開一個門洞，通往 link 那間房
  const wall = (len, x, z, ry, skin, hole = null) => {
    const g = group(x, 0, z, ry), stub = group(x, 0, z, ry), no = { parent: g, cast: false }, end = len / 2 + T, parts = hole ? [[-end, hole.at - DW / 2], [hole.at + DW / 2, end]] : [[-end, end]];
    live(g); box(len + T * 2 + .04, .14, .44, M.trim, 0, H, -.12, no);
    for (const [a, b] of parts) { const w = b - a, m = (a + b) / 2; box(w, H, T, skin, m, 0, -T / 2, { ...no, from: [a, 0] }); box(w, STUB, T - .06, M.panel, m, 0, -T / 2, { parent: stub }); box(w, .07, T, M.trim, m, STUB - .02, -T / 2, { parent: stub }); if (skin === M.brick) box(w, .16, .1, M.trim, m, 0, .05, no); }
    if (hole) { const { at, link } = hole, deep = 1.15, next = themeOf(link.id), dark = plain(shade(next.paper[1], .55), .9);
      box(DW, H - DH, T, skin, at, DH, -T / 2, { ...no, from: [at - DW / 2, DH] });
      for (const k of [-1, 1]) { box(.16, DH + .1, T + .14, M.trim, at + k * (DW / 2 + .06), 0, -T / 2 + .03, no); box(.05, DH, deep, dark, at + k * (DW / 2 + .02), 0, -T - deep / 2, no); box(.2, STUB + .16, T + .12, M.trim, at + k * (DW / 2 + .06), 0, -T / 2, { parent: stub }); }
      box(DW + .44, .18, T + .2, M.trim, at, DH, -T / 2 + .05, no); box(DW + .1, .05, deep, dark, at, DH, -T - deep / 2, no);
      add(new THREE.PlaneGeometry(DW, DH), glimpse(next), at, DH / 2, -T - deep, { ...no, receive: false });
      const plank = next.floor[0] === 'plank' ? next.floor[1] : next.floor[2]; box(DW + .1, .3, deep + T, M.trim, at, -.33, -(deep + T) / 2, { parent: stub }); for (let i = 0; i < 5; i++) box(DW, .02, .26, plain(shade(plank, i % 2 ? .62 : .72), .6), at, -.02, -.16 - i * .28, { parent: stub }); }
    return g;
  };
  const wains = (g, len) => { const no = { parent: g, cast: false }; box(len, 1.15, .06, M.panel, 0, 0, .03, no); box(len, .09, .14, M.trim, 0, 1.15, .07, no); box(len, .16, .1, M.trim, 0, 0, .05, no); };
  const shop = !!room.counter, doorAt = side => { const i = room.doors.findIndex(d => d.side === side); return i < 0 ? null : { at: side * X(room.doors[i].z), link: links[i] }; }, west = doorAt(-1), east = doorAt(1);
  const back = wall(HW * 2, 0, -HD, 0, M.paper), left = wall(HD * 2, -HW, 0, Math.PI / 2, M.brick, west), right = wall(HD * 2, HW, 0, -Math.PI / 2, M.brick, east), front = wall(HW * 2, 0, HD, Math.PI, M.paper);
  wains(back, HW * 2); wains(front, HW * 2);
  const pane = (g, x, y, w, h, cols, rows) => { // 窗：夜景＋木框＋窗台
    const no = { parent: g, cast: false }; add(new THREE.PlaneGeometry(w, h), sky(w, h), x, y + h / 2, .012, { ...no, receive: false });
    for (const s of [-1, 1]) box(.12, h + .2, .14, M.trim, x + s * (w / 2 + .03), y - .1, .06, no);
    box(w + .3, .12, .16, M.trim, x, y + h, .07, no); box(w + .44, .09, .34, M.trim, x, y - .1, .16, no);
    for (let i = 1; i < cols; i++) box(.06, h, .07, M.trim, x - w / 2 + w * i / cols, y, .035, no);
    for (let i = 1; i < rows; i++) box(w, .06, .07, M.trim, x, y + h * i / rows, .035, no);
  };
  const poster = (g, x, y, s, n) => { box(s + .1, s + .1, .04, plain('#1d1512', .5), x, y - s / 2 - .05, .02, { parent: g }); const m = covers.face(n, s); m.position.set(x, y, .046); m.receiveShadow = true; g.add(m); };
  let shown = 0; const art = () => covers.slot(posters[shown], shown++);
  // 一排排的展示架：真的封面正面朝外
  const ledge = (g, x, y, count, s) => { const w = count * (s + .12) + .1; box(w, .04, .17, M.shelf, x, y, .085, { parent: g }); box(w, .07, .025, M.shelf, x, y + .02, .165, { parent: g }); for (let i = 0; i < count; i++) sleeve(art(), s, x - w / 2 + .11 + s / 2 + i * (s + .12), y + .04 + s / 2, .09, { parent: g, rx: -.1 }); };
  // a 到 b 之間放得下幾張就放幾張，上下兩層
  const shelves = (g, a, b, low = 1.2, high = 2.15) => { const n = Math.floor((b - a - .1) / .84); if (n > 0) for (const y of [low, high]) ledge(g, (a + b) / 2, y, n, .72); };
  // 左牆（自己的座標：x 正的那邊是店裡面）：店面有兩扇窗，中間是展示架和通往去年的門；往年的房間是一扇窗、一扇門
  const winX = shop ? HD - 3.7 : -1.2, win2 = -HD + (west ? 3.7 : 3.9);
  pane(left, winX, 1.25, 2.3, 1.8, 2, 2);
  if (shop) { pane(left, win2, 1.25, 2.3, 1.8, 2, 2); shelves(left, west ? west.at + DW / 2 + .2 : win2 + 1.5, winX - 1.5); poster(left, HD - 1.3, 2.4, .9, art()); }
  else { shelves(left, winX + 1.45, west ? west.at - DW / 2 - .2 : HD - .7); if (west) poster(left, HD - .95, 2.3, .8, art()); poster(left, -HD + 1.5, 2.6, 1, art()); poster(left, -HD + 2.7, 2.35, .8, art()); }
  // 右牆：門、OPEN 燈牌、展示架
  const doorX = HD - 3.34, openMat = glow('#ff5a3c', 2.6);
  if (!shop) { const a = east ? east.at + DW / 2 + .3 : -HD + .7; shelves(right, a, HD - 2.6); poster(right, HD - 1.4, 2.4, 1, art()); }
  else { const no = { parent: right, cast: false }; box(1.72, 2.9, .06, M.trim, doorX, 0, .03, no); box(1.5, 2.76, .08, M.panel, doorX, .02, .05, no); add(new THREE.PlaneGeometry(1.12, 1.5), sky(1.12, 1.5), doorX, 1.72, .096, { ...no, receive: false }); box(.05, 1.5, .03, M.trim, doorX, .97, .1, no); box(1.12, .05, .03, M.trim, doorX, 1.7, .1, no); add(new THREE.SphereGeometry(.05, 10, 8), M.brass, doorX - .6, 1.15, .14, no);
    box(1.0, .4, .05, plain('#141016', .4), doorX, 3.08, .05, no); textCells('OPEN').forEach(([a, b]) => box(.034, .034, .03, openMat, doorX + (a - 11) * .036, 3.4 - b * .036, .08, no));
    const from = -HD + 1.2, n = Math.floor((doorX - 1.4 - from) / .84 / 2), w = n * .84; ledge(right, from + w / 2, 1.2, n, .72); ledge(right, from + w / 2, 2.15, n, .72); poster(right, from + w + .9, 2.35, 1.0, art()); poster(right, from + w + 2.2, 2.05, .8, art()); }
  // 前牆：面街的大窗
  { const w = Math.min(4.6, HW - 2); for (const s of [-1, 1]) pane(front, s * HW * .48, 1.32, w, 1.9, 4, 1); }
  // 一串小燈泡
  const bulb = glow('#ffc070', 3);
  for (const [g, len] of [[back, HW * 2], [left, HD * 2], [right, HD * 2], [front, HW * 2]]) { const spans = Math.round(len / 2.05), pts = []; for (let s = 0; s < spans; s++) for (let i = 0; i <= 12; i++) pts.push(new THREE.Vector3(-len / 2 + .1 + (s + i / 12) * (len - .2) / spans, H - .1 - Math.sin(i / 12 * Math.PI) * .22, .12)); add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), spans * 24, .008, 4), M.black, 0, 0, 0, { parent: g, cast: false }); pts.forEach((p, i) => { if (i % 13 % 3 === 1) add(new THREE.SphereGeometry(.032, 6, 5), bulb, p.x, p.y - .04, p.z, { parent: g, cast: false, receive: false }); }); }

  /* ── 後牆：霓虹招牌、櫃台後的唱片架 ── */
  const CX = X(room.counter?.x ?? 0), CZ = X(room.counter?.z ?? 0), frontSpots = room.crates.filter((_, i) => crates[i].section === 'front');
  const signX = !shop ? 0 : frontSpots.length ? X((Math.min(...frontSpots.map(s => s.x)) + Math.max(...frontSpots.map(s => s.x))) / 2) : -HW / 2;
  const neon = { jazz: glow(theme.neon[0], 3.4), num: glow(theme.neon[1], 2.2), word: glow('#ffc46a', 1.6) };
  if (!shop) { // 往年的房間：大大的年份，兩邊是那一年的封面
    const no = { parent: back, cast: false }, s = .115, w = textWidth(roomLabel) * s, small = `${count} RECORDS`, s2 = .036, w2 = textWidth(small) * s2;
    box(w + .4, 1.5, .03, plain('#141016', .4), 0, 2.18, .03, no);
    textCells(roomLabel).forEach(([a, b]) => box(s * 1.02, s * 1.02, .04, neon.jazz, -w / 2 + (a + .5) * s, 3.42 - b * s, .09, no));
    textCells(small).forEach(([a, b]) => box(s2, s2, .03, neon.num, -w2 / 2 + (a + .5) * s2, 2.48 - b * s2, .08, no));
    for (const k of [-1, 1]) { const a = w / 2 + .4, b = HW - (k > 0 ? 1.9 : .6); shelves(back, k > 0 ? a : -b, k > 0 ? b : -a, 1.75, 2.7); }
  } else { const no = { parent: back, cast: false }, s = .075, w1 = textWidth('JAZZ 365') * s, s2 = .036, w2 = textWidth('RECORDS') * s2;
    box(w1 + .3, 1.12, .03, plain('#141016', .4), signX, 2.42, .03, no);
    textCells('JAZZ 365').forEach(([a, b]) => box(s * 1.02, s * 1.02, .04, a < 24 ? neon.jazz : neon.num, signX - w1 / 2 + (a + .5) * s, 3.38 - b * s, .09, no));
    textCells('RECORDS').forEach(([a, b]) => box(s2, s2, .03, neon.word, signX - w2 / 2 + (a + .5) * s2, 2.72 - b * s2, .08, no)); }
  if (shop) { const len = X(COUNTER.w) + .3, p = { parent: back }, tints = ['#d8452e', '#1f5f74', '#e8a33a', '#26392f', '#3b2d5c', '#efe2c4', '#7c2438', '#14363f', '#c77b46', '#f3e3bf', '#20202a', '#557a63'];
    for (const y of [1.42, 2.02, 2.62]) box(len, .05, .42, M.shelf, CX, y, .24, p);
    for (const x of [-len / 2, 0, len / 2]) box(.06, 1.25, .42, M.shelf, CX + x, 1.42, .24, p);
    for (const y of [1.47, 2.07]) for (const [a, b] of [[-len / 2 + .05, -.05], [.05, len / 2 - .05]]) for (let x = a; x < b - .05;) {
      if (rnd() < .04 && x < b - .6) { sleeve(art(), .46, CX + x + .26, y + .235, .37, { ...p, rx: -.12 }); x += .54; continue; }
      const t = between(.022, .042), h = between(.43, .48); add(new THREE.BoxGeometry(t, h, .34), plain(pick(tints), .6), CX + x + t / 2, y + h / 2, .25, { ...p, rz: rnd() < .06 ? -.07 : 0 }); x += t + .003;
    }
    poster(back, CX - .9, 3.75, .72, art()); poster(back, CX + .9, 3.75, .72, art()); }

  /* ── 櫃台（只有店面有） ── */
  const top = 1.1, steamU = { time: { value: 0 } };
  const buildCounter = () => {
    const desk = group(CX, 0, CZ), cw = X(COUNTER.w) + .02, cd = 1.1, D = { parent: desk };
    box(cw, 1.02, cd, M.counter, 0, 0, 0, D); box(cw + .16, .08, cd + .18, M.top, 0, 1.02, 0, D); box(cw + .06, .12, cd + .06, M.trim, 0, 0, 0, D); box(cw + .05, .05, cd + .05, M.trim, 0, .92, 0, D);
    for (let i = 0; i < 4; i++) { const px = -cw / 2 + .52 + i * (cw - 1.04) / 3; box(.82, .62, .04, M.trim, px, .22, cd / 2, D); box(.7, .5, .05, M.panel, px, .28, cd / 2 + .005, D); }
    cyl(.025, .025, cw, M.brass, 0, .2, cd / 2 + .16, { ...D, rz: Math.PI / 2, seg: 10 }); for (const k of [-1.8, 0, 1.8]) box(.03, .03, .16, M.brass, k, .185, cd / 2 + .08, D);
    contact(CX, CZ + .1, cw + 1, 2.2);
    // 唱盤
    const deck = group(-1.12, top, 0, 0, desk), platter = live(group(-.07, .15, 0, 0, deck)), arm = live(group(.27, .2, -.2, 0, deck));
    { const p = { parent: deck }, q = { parent: platter }, r = { parent: arm }; box(.84, .12, .62, M.trim, 0, .02, 0, p); box(.8, .012, .58, plain('#2a2428', .35, .3), 0, .14, 0, p);
      for (const a of [-.36, .36]) for (const b of [-.25, .25]) cyl(.035, .04, .03, M.black, a, .01, b, { ...p, seg: 8 });
      cyl(.27, .27, .03, M.steel, 0, .015, 0, { ...q, seg: 36 }); cyl(.255, .255, .012, M.black, 0, .036, 0, { ...q, seg: 36 });
      const [c, g] = canvas(64, 64); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const dx = x - 31.5, dy = y - 31.5, rr = Math.hypot(dx, dy), a = Math.atan2(dy, dx); if (rr > 31.6) continue; const v = 16 + (Math.floor(rr) % 3 ? 0 : 12) + Math.pow(Math.abs(Math.cos(a - .8)), 14) * 60; let k = `rgb(${v},${v},${v + 6})`; if (rr < 11) k = '#d8452e'; if (rr < 11 && dy < -3 && dy > -6 && Math.abs(dx) < 6) k = '#f3e3bf'; if (rr < 1.5) k = '#d8d8e0'; g.fillStyle = k; g.fillRect(x, y, 1, 1); }
      add(new THREE.PlaneGeometry(.52, .52), new THREE.MeshStandardMaterial({ map: texture(c), roughness: .28, alphaTest: .5 }), 0, .0435, 0, { ...q, rx: -Math.PI / 2, cast: false });
      cyl(.045, .05, .07, M.steel, 0, 0, 0, { ...r, seg: 14 }); cyl(.009, .009, .4, M.steel, 0, .03, .19, { ...r, rx: Math.PI / 2, seg: 6 }); box(.035, .02, .06, M.black, 0, .012, .39, r); cyl(.028, .028, .05, M.black, 0, .03, -.05, { ...r, rx: Math.PI / 2, seg: 10 }); cyl(.02, .02, .03, M.steel, .33, .16, .23, { ...p, seg: 10 }); }
    // 今天的唱片、收銀機、檯燈、咖啡、唱片堆
    { const st = group(-.42, top, .08, .12, desk); sleeve(covers.slot(featured, 0), .56, 0, .3, 0, { parent: st, rx: -.2 }); box(.44, .025, .16, M.brass, 0, 0, .04, { parent: st }); }
    { const p = { parent: group(1.5, top, 0, -.05, desk) }, body = plain('#7a2230', .35, .25); box(.66, .2, .56, body, 0, 0, 0, p); box(.62, .04, .5, M.brass, 0, .2, 0, p); box(.56, .26, .3, body, 0, .24, -.1, p); box(.5, .16, .16, body, 0, .5, -.13, p); box(.42, .1, .02, glow('#ffb347', 1.1), 0, .53, -.045, { ...p, cast: false }); box(.5, .025, .2, M.brass, 0, .66, -.13, p);
      for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) cyl(.024, .024, .03, plain(k === 5 ? '#d8452e' : '#f3e3bf', .4), -.2 + k * .08, .28 + r * .065, .08 - r * .012, { ...p, rx: 1.1, seg: 8 }); }
    { const p = { parent: group(.86, top, .1, 0, desk) }; cyl(.1, .12, .03, M.brass, 0, .015, 0, p); cyl(.013, .013, .36, M.brass, 0, .2, 0, { ...p, seg: 8 }); add(new THREE.CylinderGeometry(.1, .1, .4, 20, 1, true, 0, Math.PI), new THREE.MeshStandardMaterial({ color: '#1e7a55', emissive: '#1a8a58', emissiveIntensity: .7, roughness: .25, side: THREE.DoubleSide }), 0, .36, 0, { ...p, rz: Math.PI / 2, cast: false }); cyl(.022, .022, .34, glow('#ffd9a0', 2.4), 0, .39, 0, { ...p, rz: Math.PI / 2, cast: false, seg: 8 }); }
    { const p = { parent: group(.2, top, .28, 0, desk) }, cup = plain('#efe4d0', .35); cyl(.1, .08, .015, cup, 0, .01, 0, p); cyl(.058, .045, .09, cup, 0, .06, 0, p); add(new THREE.CircleGeometry(.05, 16), plain('#2a130b', .15), 0, .106, 0, { ...p, rx: -Math.PI / 2, cast: false }); add(new THREE.TorusGeometry(.028, .009, 6, 12), cup, .066, .06, 0, p); }
    for (let i = 0; i < 6; i++) sleeve(i + 1, .5, -1.76 + between(-.015, .015), top + .012 + i * .022, between(-.02, .02), { parent: desk, rx: -Math.PI / 2, rz: between(-.14, .14) });
    const steam = live(add(new THREE.PlaneGeometry(.22, .5), new THREE.ShaderMaterial({ uniforms: steamU, transparent: true, depthWrite: false, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float time;void main(){vec2 p=floor(u*vec2(9.,20.))/vec2(9.,20.);float s=sin(p.y*9.-time*2.)*.16*p.y+sin(p.y*17.-time*3.1)*.07*p.y;float a=(1.-smoothstep(0.,.17,abs(p.x-.5-s)))*clamp(1.-p.y,0.,1.)*smoothstep(0.,.12,p.y);gl_FragColor=vec4(1.,.93,.84,a*.34);}' }), CX + .2, top + .36, CZ + .28, { cast: false, receive: false }));
    // 現在放的這張：唱盤中間的標籤、立著的封套、櫃台上方的燈箱吊牌，都由 now(record, 封面) 換上去
    const face = new THREE.MeshStandardMaterial({ roughness: .6 }), tagDisc = live(add(new THREE.CircleGeometry(.093, 24), face, 0, .0445, 0, { parent: platter, rx: -Math.PI / 2, cast: false })), front = live(group(-.42, top, .08, .12, desk));
    { const m = add(new THREE.PlaneGeometry(.56, .56), face, 0, .3, 0, { parent: front, rx: -.2, cast: false }); m.translateZ(.0115); }
    const [board, bg] = canvas(272, 88), lit = texture(board, { soft: true }), sign = live(group(CX - .15, 2.78, CZ + .1)), S = { parent: sign, cast: false };
    box(2.52, .92, .1, M.trim, 0, 0, 0, S); add(new THREE.PlaneGeometry(2.38, .77), new THREE.MeshBasicMaterial({ map: lit }), 0, .46, .056, { ...S, receive: false }); for (const k of [-1, 1]) cyl(.01, .01, H + .6 - 3.7, M.black, k * 1.05, .92 + (H + .6 - 3.7) / 2, 0, { ...S, seg: 5 });
    const fitText = (text, w) => { if (bg.measureText(text).width <= w) return text; let t = text; while (t && bg.measureText(t + '…').width > w) t = t.slice(0, -1); return t.trimEnd() + '…'; };
    let worn = null; const now = (record, img) => {
      const cover = record ? img ?? coverCanvas(patternOf(record)) : null; tagDisc.visible = front.visible = !!record; if (cover) { worn?.dispose(); face.needsUpdate = !worn; face.map = worn = texture(cover); }
      bg.fillStyle = '#1b1210'; bg.fillRect(0, 0, 272, 88); bg.fillStyle = '#2c1c16'; bg.fillRect(4, 4, 264, 80); bg.imageSmoothingEnabled = false;
      if (cover) { bg.fillStyle = '#f3e3bf'; bg.fillRect(10, 10, 68, 68); bg.drawImage(cover, 12, 12, 64, 64); } else { bg.fillStyle = '#0d0a0c'; bg.beginPath(); bg.arc(44, 44, 32, 0, 7); bg.fill(); bg.strokeStyle = '#3b3138'; for (const r of [27, 22, 17]) { bg.beginPath(); bg.arc(44, 44, r, 0, 7); bg.stroke(); } bg.fillStyle = '#e8a33a'; bg.beginPath(); bg.arc(44, 44, 11, 0, 7); bg.fill(); bg.fillStyle = '#1b1210'; bg.fillRect(42, 42, 4, 4); }
      drawText(bg, record ? 'NOW PLAYING' : 'ON THE DECK', 90, 14, '#ffb24d', 2); bg.textBaseline = 'alphabetic'; bg.fillStyle = '#fff2d8';
      if (record) { bg.font = "700 21px 'Playfair Display','Noto Serif TC',serif"; bg.fillText(fitText(record.album, 172), 90, 55); bg.font = "700 14px 'Noto Serif TC',serif"; bg.fillStyle = '#d9bf95'; bg.fillText(fitText(record.artist, 172), 90, 75); } else { bg.font = "700 20px 'Noto Serif TC',serif"; bg.fillText('挑一張放上唱盤', 90, 60); }
      lit.needsUpdate = true;
    };
    now(null);
    const keeper = { x: X(room.keeper.x), y: .32, z: X(room.keeper.z) }; box(1.5, .3, .7, M.shelf, keeper.x, 0, keeper.z);
    return { platter, arm, steam, keeper, sign, now };
  };
  const desk = shop ? buildCounter() : null;

  /* ── 木箱：桌腳、箱子、兩排唱片、前面的牌子 ── */
  const w = X(CRATE.w), d = X(CRATE.d), plaque = {};
  const label = crate => { const key = crate.label + crate.sub; if (!plaque[key]) { const [c, g] = canvas(64, 30); g.fillStyle = '#c79a55'; g.fillRect(0, 0, 64, 30); g.fillStyle = '#f7ead0'; g.fillRect(2, 2, 60, 26); drawText(g, crate.label, Math.round((64 - textWidth(crate.label) * 2) / 2), 4, '#4a1822', 2); drawText(g, crate.sub, Math.round((64 - textWidth(crate.sub)) / 2), 20, '#8a4a2a'); plaque[key] = new THREE.MeshStandardMaterial({ map: texture(c), roughness: .6 }); } return plaque[key]; };
  const heroes = room.crates.map((spot, ci) => {
    const crate = crates[ci], g = group(X(spot.x), 0, X(spot.z)), p = { parent: g }, base = .42, bh = .5, by = base + .05;
    box(w, .05, d, M.shelf, 0, base, 0, p); for (const a of [-1, 1]) for (const b of [-1, 1]) box(.08, base, .08, M.shelf, a * (w / 2 - .06), 0, b * (d / 2 - .06), p); box(w - .1, .04, d - .1, M.shelf, 0, .12, 0, p);
    box(w, .03, d, M.crate, 0, by, 0, p); for (const k of [-1, 1]) for (const y of [.03, .2, .37]) { box(w, .13, .03, M.crate, 0, by + y, k * (d / 2 - .015), p); box(.03, .13, d, M.crate, k * (w / 2 - .015), by + y, 0, p); }
    for (const a of [-1, 0, 1]) box(.05, bh + .02, a ? .05 : d - .06, M.crate, a * (w / 2 - .045), by + .01, a ? d / 2 - .045 : 0, p);
    add(new THREE.PlaneGeometry(1.08, .506), label(crate), 0, by + .26, d / 2 + .012, { ...p, cast: false }); box(1.12, .54, .012, M.brass, 0, by - .01, d / 2 + .003, { ...p, cast: false });
    for (let i = 0; i < 5; i++) sleeve(Math.floor(rnd() * 8), .3, -.68 + i * .34, .32, .12, { ...p, rx: -.25 });
    contact(0, .1, w + .9, d + .9, g);
    const s = .76, n = 7, hero = [];
    for (let i = n - 1; i >= 0; i--) for (const c of [0, 1]) {
      const k = i * 2 + c, slot = crate.shuffle ? covers.MYSTERY : covers.slot(i < 2 ? crate.records[k] : null, Math.floor(rnd() * 8)), x = (c ? .42 : -.42) + between(-.02, .02), y = by + .42 + (i ? between(0, .05) : .06), z = d / 2 - .2 - i * .145, rx = -.2 - i * .015;
      if (i) { sleeve(slot, s, x, y, z, { ...p, rx }); continue; }
      const mesh = live(covers.single(slot, s)); mesh.position.set(x, y, z); mesh.rotation.x = rx; mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); hero.push({ mesh, y });
    }
    return { x: X(spot.x), z: X(spot.z), hero, up: 0 };
  });
  // 吊牌：每排上方的年份、每扇門通往哪裡；會轉向鏡頭
  const tag = (text, x, z, ink) => { const g = live(group(x, 3.02, z)), p = { parent: g, cast: false }, s = .058, tw = textWidth(text) * s; box(tw + .44, .62, .07, M.trim, 0, -.31, 0, p); box(tw + .32, .5, .08, plain('#1b1318', .5), 0, -.25, 0, p); textCells(text).forEach(([a, b]) => { for (const k of [1, -1]) box(s, s, .012, ink, k * (-tw / 2 + (a + .5) * s), .16 - b * s, k * .046, p); }); for (const k of [-1, 1]) cyl(.008, .008, H - 3.3, M.black, k * tw / 2, .3 + (H - 3.3) / 2, 0, { ...p, seg: 5 }); return g; };
  const signs = [...room.rows.filter(row => row.label).map(row => tag(row.label, X(row.x), X(row.z) + d / 2, neon.word)), ...room.doors.map((door, i) => tag(links[i].label, door.side * (HW - .95), X(door.z), glow(themeOf(links[i].id).neon[0], 2.4)))];

  /* ── 家具 ── */
  const cones = [], cushion = plain(theme.cushion[0], .55), cushion2 = plain(theme.cushion[1], .6);
  const speaker = (g, k = 1) => { const p = { parent: g }; box(.62 * k, 1.3 * k, .5 * k, M.shelf, 0, .06, 0, p); box(.54 * k, 1.2 * k, .02, plain('#151217', .9), 0, .11, .25 * k, p);
    for (const [y, r] of [[.42, .2], [.88, .14]]) { add(new THREE.TorusGeometry(r * k, .022 * k, 8, 24), plain('#4a4650', .35, .5), 0, y * k + .05, .265 * k, p); cones.push(live(add(new THREE.ConeGeometry(r * .92 * k, .1 * k, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#38302f', roughness: .7, side: THREE.DoubleSide }), 0, y * k + .05, .225 * k, { ...p, rx: -Math.PI / 2, cast: false }))); add(new THREE.SphereGeometry(r * .32 * k, 12, 8), M.brass, 0, y * k + .05, .215 * k, p); } contact(0, .05, 1.1 * k, 1 * k, g); };
  const leafMat = (() => { const [c, g] = canvas(16, 40); for (let y = 0; y < 40; y++) { const a = Math.sin(Math.pow(y / 39, .7) * Math.PI) * 7; for (let x = 0; x < 16; x++) if (Math.abs(x - 7.5) <= a) { g.fillStyle = Math.abs(x - 7.5) < 1 ? '#a9cf7a' : (y + Math.abs(x - 8)) % 7 === 0 ? '#2c5c3c' : x < 8 ? '#4f9457' : '#3a7a4a'; g.fillRect(x, y, 1, 1); } } return new THREE.MeshStandardMaterial({ map: texture(c), alphaTest: .5, side: THREE.DoubleSide, roughness: .55 }); })();
  const leafGeo = () => { const geo = new THREE.PlaneGeometry(.34, .95, 1, 6); geo.translate(0, .48, 0); const q = geo.attributes.position; for (let i = 0; i < q.count; i++) { const y = q.getY(i); q.setZ(i, y * y * .5); } geo.computeVertexNormals(); return geo; };
  const plant = (g, k = 1) => { const p = { parent: g }; cyl(.27 * k, .2 * k, .4 * k, plain('#b5583a', .8), 0, .2 * k, 0, p); cyl(.29 * k, .29 * k, .07 * k, plain('#c4663f', .8), 0, .4 * k, 0, p); cyl(.25 * k, .25 * k, .02, plain('#2a1a14', 1), 0, .43 * k, 0, p); contact(0, 0, 1.1 * k, 1.1 * k, g);
    for (let i = 0; i < 17; i++) { const t = i / 17, m = add(leafGeo(), leafMat, 0, .42 * k, 0, p); m.rotation.order = 'YXZ'; m.rotation.set(lerp(1, .02, t), i * 2.4, 0); m.scale.setScalar(lerp(.95, 1.35, t) * k); } };
  const lampOn = (g, x, y, z) => { const p = { parent: g }; cyl(.1, .13, .04, M.brass, x, y + .02, z, p); cyl(.014, .014, .4, M.brass, x, y + .22, z, { ...p, seg: 8 }); add(new THREE.CylinderGeometry(.12, .22, .26, 18, 1, true), new THREE.MeshStandardMaterial({ color: '#e9b766', emissive: '#e08a34', emissiveIntensity: .9, side: THREE.DoubleSide, roughness: .8 }), x, y + .5, z, { ...p, cast: false }); add(new THREE.SphereGeometry(.06, 10, 8), glow('#ffd9a0', 3), x, y + .48, z, { ...p, cast: false }); };
  const sofa = (g, len) => { const p = { parent: g }, seats = len > 1.6 ? 2 : 1, inner = len - .4; box(len, .2, .86, M.shelf, 0, .08, 0, p); box(len, .74, .2, cushion2, 0, .22, -.36, p); for (const s of [-1, 1]) box(.2, .48, .86, cushion2, s * (len / 2 - .1), .2, 0, p); for (let i = 0; i < seats; i++) { const x = (i - (seats - 1) / 2) * inner / seats; box(inner / seats - .03, .2, .66, cushion, x, .28, .09, p); box(inner / seats - .05, .42, .14, cushion, x, .5, -.2, { ...p, rx: -.14 }); } box(.36, .34, .12, plain('#c79a55', .9), -len / 2 + .42, .5, -.04, { ...p, rx: -.3, rz: .16 }); contact(0, .05, len + .7, 1.7, g); };
  let rowArt = 1;
  const MAKE = {
    plant: g => plant(g, 1.05), pot: g => plant(g, 1.15), speaker: g => speaker(g),
    table: g => { const p = { parent: g }; box(2.4, .07, 1.1, M.top, 0, .72, 0, p); box(2.2, .1, .9, M.trim, 0, .62, 0, p); for (const a of [-1, 1]) for (const b of [-1, 1]) box(.1, .64, .1, M.trim, a * 1.05, 0, b * .4, p); for (let i = 0; i < 3; i++) { const q = group(-.78 + i * .68, .79, .06, (1 - i) * .12, g); sleeve(art(), .6, 0, .31, 0, { parent: q, rx: -.24 }); box(.4, .025, .16, M.brass, 0, 0, .06, { parent: q }); } lampOn(g, .98, .79, -.28); for (let i = 0; i < 4; i++) sleeve(rowArt++, .5, .72, .805 + i * .022, .3, { ...p, rx: -Math.PI / 2, rz: between(-.2, .2) }); contact(0, .05, 3, 1.8, g); },
    listen: g => { const p = { parent: g }; box(1.0, .82, .62, M.panel, -.22, 0, -.1, p); box(1.06, .06, .68, M.top, -.22, .82, -.1, p); box(.6, .1, .46, M.trim, -.26, .88, -.1, p); cyl(.2, .2, .03, M.steel, -.3, .99, -.1, { ...p, seg: 28 }); cyl(.19, .19, .012, M.black, -.3, 1.01, -.1, { ...p, seg: 28 }); cyl(.06, .06, .014, plain('#e8a33a', .5), -.3, 1.012, -.1, p); add(new THREE.TorusGeometry(.13, .018, 8, 20, Math.PI), M.black, .2, 1.02, -.08, p); for (const s of [-1, 1]) cyl(.055, .055, .05, plain('#d9a648', .5), .2 + s * .13, 1.0, -.08, { ...p, rz: Math.PI / 2 }); sleeve(rowArt++, .5, -.34, 1.36, -.34, { ...p, rx: -.12 }); cyl(.2, .19, .1, cushion, .58, .6, .18, { ...p, seg: 22 }); cyl(.03, .03, .56, M.trim, .58, .28, .18, { ...p, seg: 10 }); cyl(.16, .19, .03, M.trim, .58, .016, .18, { ...p, seg: 22 }); contact(0, .05, 2.1, 1.5, g); },
    sofa: g => { sofa(g, 1.72); const q = group(1.08, 0, -.06, 0, g), p = { parent: q }; cyl(.26, .26, .05, M.top, 0, .56, 0, { ...p, seg: 24 }); cyl(.035, .035, .54, M.brass, 0, .27, 0, p); cyl(.17, .2, .03, M.brass, 0, .015, 0, p); lampOn(q, 0, .585, 0); },
    // 點唱機：拱形的燈管、中間看得到唱片
    jukebox: g => { const p = { parent: g }, no = { ...p, cast: false, receive: false }, tube = [glow(theme.neon[0], 2.4), glow('#ffc46a', 2), glow(theme.neon[1], 2)], body = plain(shade(theme.cushion[1], .8), .3, .2);
      box(1.16, .12, .74, M.black, 0, 0, 0, p); box(1.1, 1.3, .66, body, 0, .12, 0, p); add(new THREE.CylinderGeometry(.55, .55, .66, 28, 1, false, -Math.PI / 2, Math.PI), body, 0, 1.42, 0, { ...p, rx: -Math.PI / 2 });
      tube.forEach((m, i) => { const r = .5 - i * .075; add(new THREE.TorusGeometry(r, .024, 6, 28, Math.PI), m, 0, 1.42, .34, no); for (const k of [-1, 1]) cyl(.024, .024, i ? .42 : 1.18, m, k * r, i ? 1.21 : .83, .34, { ...no, seg: 6 }); });
      box(.62, .5, .02, plain('#1b1318', .4), 0, 1.02, .325, p); for (let i = 0; i < 5; i++) sleeve(rowArt++, .2, -.22 + i * .11, 1.34, .33, { ...p, ry: -.5 }); cyl(.17, .17, .012, M.black, 0, 1.62, .335, { ...p, rx: Math.PI / 2, seg: 24 }); cyl(.055, .055, .016, glow(theme.neon[1], 1.2), 0, 1.62, .336, { ...no, rx: Math.PI / 2, seg: 14 });
      box(.8, .06, .16, M.brass, 0, .92, .38, p); for (let i = 0; i < 8; i++) box(.06, .03, .07, plain(i % 3 ? '#f3e3bf' : '#d8452e', .4), -.31 + i * .089, .975, .39, { ...p, cast: false });
      box(.8, .62, .03, plain('#17141a', .8), 0, .2, .33, p); for (let i = 0; i < 9; i++) box(.03, .58, .03, M.brass, -.36 + i * .09, .22, .35, { ...p, cast: false }); contact(0, .1, 1.9, 1.5, g); },
    corner: g => { g.rotation.y = Math.PI / 2; sofa(g, 1.9); const q = group(1.16, 0, -.1, 0, g), p = { parent: q }; cyl(.2, .22, .04, M.brass, 0, .02, 0, p); cyl(.02, .02, 1.7, M.brass, 0, .87, 0, { ...p, seg: 8 }); lampOn(q, 0, 1.5, 0); },
  };
  pieces.forEach(piece => MAKE[piece.kind](group(X(piece.x), 0, X(piece.z))));

  /* ── 地毯 ── */
  if (shop) floorPiece(3.7, 2.4, M.rug, X(room.counter.stand.x) - .1, .008, X(room.counter.stand.z) + .55);
  else for (const k of [-1, 1]) floorPiece(4.6, 2.5, M.rug, k * 2.6, .008, X(room.lounge.z) + .25);
  // 門口的踏墊：寫著這扇門通往哪裡
  const mat = (text, x, z, w, h, [edge, base, ink]) => { const W = w * 32, V = h * 32, [c, g] = canvas(W, V); g.fillStyle = edge; g.fillRect(0, 0, W, V); g.fillStyle = base; g.fillRect(2, 2, W - 4, V - 4); g.fillStyle = shade(base, .76); for (let i = 0; i < W * V / 4.5; i++) g.fillRect(2 + Math.floor(rnd() * (W - 4)), 2 + Math.floor(rnd() * (V - 4)), 1, 1); drawText(g, text, Math.round((W - textWidth(text)) / 2), Math.round(V / 2) - 3, ink); floorPiece(w, h, new THREE.MeshStandardMaterial({ map: texture(c), roughness: 1 }), x, .01, z); };
  room.doors.forEach((door, i) => { const c = themeOf(links[i].id).rug; mat(links[i].label, door.side * (HW - .8), X(door.z), 1.25, 1.5, [c[1], c[2], '#f3e3bf']); });
  { const m = floorPiece(3.2, 2.1, M.rug, -HW + 3, .008, HD - 1.6); m.rotation.z = Math.PI / 2; }
  if (shop) mat('WELCOME', X(room.start.x) - .3, Math.min(HD - 1.1, Math.max(...room.rows.map(r => r.z + CRATE.d)) / UNIT + 1.9), 2.5, 1.25, ['#3a2a20', '#8a5a3a', '#f3e3bf']);

  /* ── 吊燈：店面是櫃台兩盞、每條走道兩盞；往年的房間照 planRoom 排的 ── */
  const shadeM = new THREE.MeshStandardMaterial({ color: theme.shade, roughness: .3, metalness: .2, side: THREE.BackSide }), inner = new THREE.MeshBasicMaterial({ color: '#ffb866' }), bulbM = glow('#ffd9a0', 5), coneU = { k: { value: 1 } };
  const coneM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: coneU, vertexShader: 'varying vec2 u;varying vec3 n,v;void main(){u=uv;vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}', fragmentShader: 'varying vec2 u;varying vec3 n,v;uniform float k;void main(){float e=pow(clamp(abs(dot(normalize(n+vec3(1e-5)),normalize(v))),1e-4,1.),2.2);gl_FragColor=vec4(vec3(1.,.66,.32)*e*pow(clamp(u.y,1e-4,1.),2.2)*.15*k,1.);}' });
  const prof = [[.03, .3], [.06, .28], [.09, .2], [.2, .13], [.31, 0], [.33, 0]].map(p => new THREE.Vector2(...p));
  const lamps = !shop ? room.lamps.map(l => [X(l.x), 3.0, X(l.z)]) : [[CX - 1.8, 2.8, CZ + .35], [CX + 1.75, 2.8, CZ + .35], [signX, 3.0, X(room.counter.stand.z) + .3], ...room.rows.flatMap(row => [-1, 1].map(s => [s * HW * .46, 3.0, X(row.z + CRATE.d + 70)]))];
  lamps.forEach(([x, y, z]) => { const no = { cast: false, receive: false }; cyl(.01, .01, H + .6 - y, M.black, x, (H + .6 + y) / 2, z, { ...no, seg: 5 }); const g = new THREE.LatheGeometry(prof, 28); g.normalizeNormals(); add(g, shadeM, x, y, z, no); add(g.clone(), inner, x, y - .004, z, no); add(new THREE.SphereGeometry(.075, 12, 8), bulbM, x, y + .05, z, no); add(new THREE.CylinderGeometry(.3, 1.5, y - .1, 36, 1, true), coneM, x, y - (y - .1) / 2, z, no).renderOrder = 5; });

  /* ── 合併：整間店、四面牆、每塊吊牌、唱盤各自併成幾塊 ── */
  scene.updateMatrixWorld(true);
  if (desk) signs.push(desk.sign);
  bake(scene, shared); [back, left, right, front, ...signs, ...(desk ? [desk.platter, desk.arm] : [])].forEach(g => bake(g, shared));

  // 貓睡在靠左牆的沙發上：跟著鏡頭轉，但不會轉到插進椅背或扶手
  const catTurn = az => { const r = Math.atan2(Math.sin(az - Math.PI / 2), Math.cos(az - Math.PI / 2)), back = Math.abs(r) > Math.PI / 2; return Math.PI / 2 + clamp(back ? r - Math.sign(r) * Math.PI : r, -.5, .5) + (back ? Math.PI : 0); };

  // 只有店面有的（店長、唱盤、熱氣、貓），往年的房間是 null
  return { HW, HD, theme, walls: [back, left, right, front], heroes, signs, lamps, cones, steamU, skyU, neon, openMat, lampLook: { inner, bulbM, coneU }, window: { z: -winX }, signX,
    platter: null, arm: null, steam: null, keeper: null, now: null, ...desk, deck: shop ? { x: CX - 1.12, y: top, z: CZ } : null, cat: shop ? { x: -HW + .99, y: .49, z: HD - 1.8, turn: catTurn } : null };
};
