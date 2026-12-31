// 近看的唱盤：櫃台上一台大唱盤，左後方立著封套，角色在後面跟著音樂搖，右邊是有指針的擴大機。
// 放唱片的過場：唱片從封套裡滑出來、轉平、落到轉盤上，唱臂移過去、落針；換下一張時先把舊的收回封套，封套轉一圈換成新的。
// 時間軸和 ShopDeck.jsx 的 CUT_MS（2300）、SWAP_MS（1000）一致。
// 和店面放在同一個場景裡，用同一組燈（只是搬過來照），開啟時不用重新準備，也不會多花力氣。
import * as THREE from 'three';
import { bake } from './bake.js';
import { guestFrames } from './figures.js';
import { createActor } from './people.js';
import { canvas, clamp, coverCanvas, createMaterials, glow, lerp, plain, reseed, texture } from './pixels.js';
import { themeOf } from './themes.js';

const SWAP = 1, CUT = 2.3;
const PLATTER = { x: -.62, y: .7, z: .12, r: 1.55 }, REC = 1.46, LABEL = .52, PIVOT = { x: 1.62, y: .74, z: -1.05 }, ARM = 2.36;
const SLEEVE = { x: -3.75, y: 1.5, z: -1.5, ry: .42, size: 3 };
const OUTER = 1.36, INNER = .66, TAU = Math.PI * 2;
const DX = .85, DY = -1.75; // 角色站的位置：櫃台後面
const BEAT = 1.75; // 一秒幾拍：和店裡的喇叭、店長一致

// 針尖要落在離唱片中心 r 的地方，唱臂得轉幾度（0 是停在右邊架上）
const armAt = r => { const dx = PLATTER.x - PIVOT.x, dz = PLATTER.z - PIVOT.z, D = Math.hypot(dx, dz); return Math.atan2(dx, dz) + Math.acos((D * D + ARM * ARM - r * r) / (2 * D * ARM)); };
const REST = .06, A_OUT = armAt(OUTER), A_IN = armAt(INNER);
const ramp = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

const recordFace = () => {
  const [c, g] = canvas(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const r = Math.hypot(x - 63.5, y - 63.5); if (r > 63.8) continue; const gap = [58, 47, 37, 28].some(q => Math.abs(r - q) < .6), v = gap ? 44 : 15 + (Math.floor(r) % 3 === 0 ? 11 : 0) + (Math.floor(r) % 7 === 0 ? 5 : 0); g.fillStyle = `rgb(${v},${v - 1},${v + 5})`; g.fillRect(x, y, 1, 1); }
  g.fillStyle = '#5c5866'; g.fillRect(63, 4, 1, 5); g.fillRect(64, 119, 1, 4);
  return texture(c);
};
// 唱片上的反光：不跟著轉
const sheenFace = () => {
  const [c, g] = canvas(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const dx = x - 63.5, dy = y - 63.5, r = Math.hypot(dx, dy); if (r > 62 || r < 24) continue; const v = Math.pow(Math.abs(Math.cos(Math.atan2(dy, dx) - .75)), 18) * (.55 + .45 * (Math.floor(r) % 3 ? 1 : .4)); if (v > .03) { g.fillStyle = `rgba(255,214,160,${v * .5})`; g.fillRect(x, y, 1, 1); } }
  return texture(c, { soft: true });
};

export const createDeckStage = (scene, character) => {
  reseed(21);
  const world = new THREE.Group(), theme = themeOf('shop'), M = createMaterials(theme); world.visible = false; scene.add(world);
  const group = (x, y, z, ry = 0, parent = world) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g); return g; };
  const add = (geo, mat, x, y, z, { parent = world, cast = true, receive = true, rx = 0, ry = 0, rz = 0 } = {}) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = cast; m.receiveShadow = receive; parent.add(m); return m; };
  const box = (w, h, d, mat, x, y, z, opts) => { const g = new THREE.BoxGeometry(w, h, d), size = mat.userData.size; if (size) { const uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let i = 0; i < 24; i++) { const [a, b] = dims[i >> 2]; uv.setXY(i, uv.getX(i) * a / size[0], uv.getY(i) * b / size[1]); } } return add(g, mat, x, y + h / 2, z, opts); };
  const cyl = (a, b, h, mat, x, y, z, opts = {}) => add(new THREE.CylinderGeometry(a, b, h, opts.seg ?? 24), mat, x, y, z, opts);
  const live = o => { o.userData.live = true; return o; };

  /* ── 櫃台、後面的牆 ── */
  box(30, .5, 9.6, M.top, 0, -.5, 1.9); box(30, .16, .3, M.trim, 0, -.3, -2.8); box(30, 3, .3, M.panel, 0, -3.4, -2.6);
  { const g = new THREE.PlaneGeometry(36, 16); g.attributes.uv.array.forEach((v, i, a) => { a[i] = v * (i % 2 ? 4 : 9); }); add(g, M.floor, 0, -3.4, -10, { rx: -Math.PI / 2, cast: false }); }
  box(36, 7, .3, M.paper, 0, -.6, -12, { cast: false }); box(36, 2.8, .4, M.panel, 0, -3.4, -11.9, { cast: false }); box(36, .16, .6, M.trim, 0, -.6, -11.8, { cast: false });
  { const bulb = glow('#ffc070', 3); for (let i = 0; i < 26; i++) add(new THREE.SphereGeometry(.09, 6, 5), bulb, -15.6 + i * 1.25, 3.2 - Math.abs(Math.sin(i * .78)) * .7, -11.6, { cast: false, receive: false }); }

  /* ── 唱盤 ── */
  const plate = plain('#2b262c', .32, .45);
  box(4.7, .5, 3.7, M.trim, .22, .1, 0); box(4.52, .03, 3.52, plate, .22, .6, 0); box(4.76, .06, 3.76, M.brass, .22, .12, 0);
  for (const a of [-1.8, 2.24]) for (const b of [-1.45, 1.45]) cyl(.17, .2, .12, M.black, a, .05, b);
  cyl(PLATTER.r + .06, PLATTER.r + .06, .03, M.black, PLATTER.x, .635, PLATTER.z, { seg: 48 });
  const platter = live(group(PLATTER.x, 0, PLATTER.z)), inPlatter = { parent: platter };
  cyl(PLATTER.r, PLATTER.r, .12, M.steel, 0, .68, 0, { ...inPlatter, seg: 56 }); cyl(PLATTER.r - .06, PLATTER.r - .06, .02, plain('#1c1920', .95), 0, .745, 0, { ...inPlatter, seg: 48 });
  { const dot = plain('#4d4a55', .4); for (let i = 0; i < 48; i++) { const a = i / 48 * TAU; box(.05, .05, .03, dot, Math.sin(a) * PLATTER.r, .655, Math.cos(a) * PLATTER.r, { ...inPlatter, ry: a, cast: false }); } }
  cyl(.035, .035, .16, M.steel, 0, .82, 0, { ...inPlatter, seg: 10 });
  // 右前方：啟動鈕、轉速鈕、音高推桿；播放時亮燈
  const lamp = glow('#ff5a3c', .35), power = glow('#5aa8ff', .35); cyl(.2, .2, .05, M.steel, -1.72, .635, 1.42); add(new THREE.CylinderGeometry(.05, .05, .03, 12), lamp, -1.72, .672, 1.42, { cast: false });
  box(.3, .04, .13, M.steel, 1.35, .615, 1.42); box(.3, .04, .13, M.steel, 1.72, .615, 1.42); box(.09, .02, 1.25, M.black, 2.25, .615, .85, { cast: false }); box(.22, .07, .1, M.steel, 2.25, .625, .72); add(new THREE.SphereGeometry(.045, 10, 8), power, 2.25, .66, 1.6, { cast: false });

  /* ── 唱臂：支點、配重、管子、唱頭 ── */
  cyl(.36, .4, .1, M.steel, PIVOT.x, .68, PIVOT.z, { seg: 32 }); cyl(.2, .24, .22, M.black, PIVOT.x, .8, PIVOT.z);
  cyl(.05, .05, .34, M.steel, PIVOT.x + .42, .78, PIVOT.z + 1.15, { seg: 10 }); box(.14, .05, .12, M.black, PIVOT.x + .4, .93, PIVOT.z + 1.15);
  const swing = live(group(PIVOT.x, .98, PIVOT.z)), arm = live(group(0, 0, 0, 0, swing)), A = { parent: arm };
  cyl(.13, .13, .16, M.steel, 0, -.02, 0, A); cyl(.17, .17, .32, M.black, 0, 0, -.44, { ...A, rx: Math.PI / 2 }); cyl(.045, .045, .5, M.steel, 0, 0, -.2, { ...A, rx: Math.PI / 2, seg: 10 });
  cyl(.036, .036, ARM - .3, M.steel, 0, 0, (ARM - .3) / 2, { ...A, rx: Math.PI / 2, seg: 10 }); box(.16, .07, .4, M.black, 0, -.06, ARM - .16, A); box(.12, .07, .2, plain('#e0a030', .4), 0, -.12, ARM - .08, A); box(.02, .09, .02, M.steel, 0, -.2, ARM, { ...A, cast: false }); box(.2, .015, .03, M.steel, .16, -.03, ARM - .12, A);

  /* ── 唱片 ── */
  const disc = live(new THREE.Group()), spinner = new THREE.Group(); world.add(disc); disc.add(spinner);
  const wax = new THREE.MeshStandardMaterial({ map: recordFace(), roughness: .3, metalness: .1, alphaTest: .5 }), labelMat = new THREE.MeshStandardMaterial({ roughness: .75 });
  add(new THREE.CylinderGeometry(REC, REC, .03, 64), plain('#131016', .5), 0, 0, 0, { parent: spinner });
  add(new THREE.CircleGeometry(REC, 64), wax, 0, .017, 0, { parent: spinner, rx: -Math.PI / 2, cast: false }); add(new THREE.CircleGeometry(LABEL, 40), labelMat, 0, .021, 0, { parent: spinner, rx: -Math.PI / 2, cast: false }); cyl(.04, .04, .01, M.black, 0, .024, 0, { parent: spinner, seg: 10, cast: false });
  const sheen = live(add(new THREE.CircleGeometry(REC, 64), new THREE.MeshBasicMaterial({ map: sheenFace(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), PLATTER.x, .8, PLATTER.z, { rx: -Math.PI / 2, cast: false, receive: false })); sheen.renderOrder = 4;

  /* ── 封套：正面是像素封面 ── */
  const sleeve = live(group(SLEEVE.x, SLEEVE.y, SLEEVE.z, SLEEVE.ry)), coverMat = new THREE.MeshStandardMaterial({ roughness: .55 }), side = plain('#d8cbb0', .8), back = plain('#efe4cc', .8);
  { const m = new THREE.Mesh(new THREE.BoxGeometry(SLEEVE.size, SLEEVE.size, .12), [side, side, side, side, coverMat, back]); m.castShadow = m.receiveShadow = true; sleeve.add(m); }
  { const st = group(SLEEVE.x, 0, SLEEVE.z, SLEEVE.ry), p = { parent: st }; box(2.2, .07, .9, M.trim, 0, 0, 0, p); box(2.2, .16, .08, M.trim, 0, .05, .16, p); }

  /* ── 擴大機：兩個指針會跟著音樂動 ── */
  const amp = group(4.55, 0, -1.2, -.3), inAmp = { parent: amp }, dial = glow('#ffb24d', 1.15), needles = [];
  box(3, 1.36, 1.7, M.trim, 0, .06, 0, inAmp); box(2.84, 1.2, .06, plain('#c9b48a', .35, .55), 0, .14, .85, inAmp);
  for (const k of [-1, 1]) { box(1.16, .62, .03, dial, k * .68, .62, .885, { ...inAmp, cast: false, receive: false }); box(1.26, .06, .06, M.black, k * .68, .58, .88, inAmp); box(1.26, .06, .06, M.black, k * .68, 1.23, .88, inAmp); const n = live(group(k * .68, .64, .915, 0, amp)); box(.022, .46, .01, M.black, 0, .02, 0, { parent: n, cast: false }); needles.push(n); }
  for (let i = 0; i < 5; i++) cyl(i % 4 ? .09 : .14, i % 4 ? .09 : .14, .1, M.black, -1.08 + i * .54, .35, .92, { ...inAmp, rx: Math.PI / 2, seg: 16 });
  // 咖啡
  { const p = { parent: group(3.5, 0, 1.75) }, cup = plain('#efe4d0', .35); cyl(.52, .4, .06, cup, 0, .04, 0, p); cyl(.3, .22, .42, cup, 0, .27, 0, p); add(new THREE.CircleGeometry(.26, 24), plain('#2a130b', .15), 0, .475, 0, { ...p, rx: -Math.PI / 2, cast: false }); add(new THREE.TorusGeometry(.13, .04, 8, 16), cup, .33, .28, 0, p); }
  world.updateMatrixWorld(true);
  { const shared = new Map(); bake(world, shared); [platter, arm].forEach(g => bake(g, shared)); }

  /* ── 角色、音符 ── */
  const dancer = createActor(world, guestFrames(character), 3.1, 4.65); dancer.mesh.position.set(DX, DY, -3.5);
  const notes = Array.from({ length: 6 }, (_, i) => { const [c, g] = canvas(16, 18); g.fillStyle = i % 2 ? '#ffd27a' : '#7fe0d4'; g.fillRect(8, 2, 2, 11); g.fillRect(10, 2, 4, 3); g.fillRect(4, 11, 6, 5); g.fillRect(5, 10, 4, 7); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture(c), transparent: true, depthWrite: false })); s.scale.set(.42, .47, 1); s.visible = false; world.add(s); return s; });
  const cookie = (() => { const [c, g] = canvas(128, 128), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); g.fillStyle = 'rgb(46,40,40)'; g.fillRect(0, 0, 128, 128); r.addColorStop(0, '#fff'); r.addColorStop(.38, 'rgba(255,255,255,.86)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return texture(c, { soft: true }); })();

  /* ── 封面：標籤和封套共用一張像素圖；還沒載到或沒有的，先用第 n 種圖樣 ── */
  let art = null; const wear = (img, n) => { const next = texture(img ?? coverCanvas(n)); labelMat.map = coverMat.map = next; labelMat.needsUpdate = coverMat.needsUpdate = !art; art?.dispose(); art = next; };
  let next = { img: null, n: 0 }, changed = true; wear(null, 0);

  const S = { t: 99, settled: true, swap: false, playing: false, onRecord: false, progress: 0, spin: 0, angle: 0, arm: REST, lift: 1, needle: [0, 0], beat: 0 };
  const flat = new THREE.Quaternion(), stand = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, SLEEVE.ry, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
  const inside = new THREE.Vector3(SLEEVE.x, SLEEVE.y, SLEEVE.z), raised = inside.clone().add(new THREE.Vector3(0, 2.05, .1)), above = new THREE.Vector3(PLATTER.x, 2.5, PLATTER.z), down = new THREE.Vector3(PLATTER.x, .775, PLATTER.z), mid = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  // k：0 在封套裡、1 拉出來、2 在轉盤上方、3 放好了
  const carry = k => {
    if (k <= 1) disc.position.lerpVectors(inside, raised, k);
    else if (k <= 2) { const q = k - 1; mid.set(-2.6, 4.1, .6); a.lerpVectors(raised, mid, q); b.lerpVectors(mid, above, q); disc.position.lerpVectors(a, b, q); }
    else disc.position.lerpVectors(above, down, k - 2);
    disc.quaternion.slerpQuaternions(stand, flat, clamp(k - 1, 0, 1)); sheen.visible = k > 2.98; disc.visible = k > .01; // 完全收進封套就不畫，封套轉圈時才不會從側邊露出來
  };

  return {
    world, dancer,
    /** 把店裡的燈搬過來照：上方一盞暖光、左後方窗外的光、兩側霓虹、角色臉上一盞小燈 */
    light: ({ hemi, key, moon, neonLight, fills, follow, facing }) => {
      hemi.color.set('#8f95c8'); hemi.intensity = .7; key.map = cookie; key.angle = .5; key.position.set(2.2, 14, 4.6); key.target.position.set(-.2, 0, -.2); key.intensity = 4.4;
      moon.color.set('#86a8ff'); moon.position.set(-11, 7.5, -4); moon.target.position.set(-1.5, 0, 0); moon.intensity = 150;
      neonLight.forEach((l, i) => { l.color.set(theme.neon[i]); l.position.set(i ? 5.6 : -5.2, 2.6, -4.2); l.intensity = 16; });
      fills.forEach((l, i) => { l.position.set(...(i ? [-3.2, 2.6, 2.4] : [2.4, 3, 2.6])); l.intensity = i ? 5 : 5; });
      follow.position.set(DX + .6, 2.6, -2.2); follow.intensity = 1.5; facing.position.set(.4, 1.6, 2); facing.target.position.set(0, 0, 0); facing.intensity = .9;
    },
    /** 放一張唱片：animate 為 false 時直接放好；swap 是連續播放換下一張 */
    place: ({ img = null, n = 0, swap = false, animate = true }) => { next = { img, n }; S.swap = swap && animate; S.t = animate ? 0 : 99; S.settled = !animate; changed = !S.swap; if (changed) wear(img, n); if (animate && !swap) S.arm = REST; },
    /** 封面晚一點才載到 */
    cover: (img, n = 0) => { next = { img, n }; if (changed) wear(img, n); },
    settle: () => { if (!changed) { wear(next.img, next.n); changed = true; } S.t = 99; S.settled = true; },
    set: v => Object.assign(S, v),
    tick: (dt, time, calm) => {
      S.t += dt; const t = S.t, u = t - (S.swap ? SWAP : 0), moving = u < CUT;
      if (S.swap && !changed && t > .84) { wear(next.img, next.n); changed = true; }
      if (moving) carry(u < 0 ? 3 - ramp(t, .12, .3) - ramp(t, .3, .62) - ramp(t, .6, .78) : ramp(u, .15, .55) + ramp(u, .5, 1.05) + ramp(u, 1.05, 1.32)); else carry(3);
      sleeve.rotation.y = SLEEVE.ry + (S.swap && t < SWAP ? ramp(t, .76, SWAP) * TAU : 0); sleeve.position.y = SLEEVE.y + (S.swap ? Math.sin(ramp(t, .74, 1.02) * Math.PI) * .25 : 0);
      // 唱臂：過場時移到最外圈再落針；之後跟著播放進度往內圈走
      const ease = k => 1 - Math.exp(-dt * k), on = moving ? u > 1.42 : S.onRecord || !S.settled, // 演完到外面說「放好了」之前，唱臂先留在唱片上
        to = on ? A_OUT + (A_IN - A_OUT) * (moving ? 0 : S.progress) : REST, near = Math.abs(S.arm - to) < .05;
      S.arm = lerp(S.arm, to, calm ? 1 : ease(moving ? 9 : 5)); S.lift = lerp(S.lift, on && near && (!moving || u > 1.95) ? 0 : 1, ease(11)); swing.rotation.y = S.arm; arm.rotation.x = -.075 * S.lift + .058 * (1 - S.lift);
      const turn = moving ? u > 1.2 : S.playing || !S.settled; S.spin = lerp(S.spin, turn ? 3.49 : 0, ease(turn ? 3.2 : 1.6)); S.angle = (S.angle + S.spin * dt * (calm ? .35 : 1)) % TAU; platter.rotation.y = -S.angle; spinner.rotation.y = disc.position.y < .8 ? -S.angle : 0;
      const live = S.playing && !moving, beat = live ? time * BEAT % 1 : 1, hit = live ? Math.exp(-beat * 5) : 0; lamp.color.set('#ff5a3c').multiplyScalar(turn ? 3 : .35); power.color.set('#5aa8ff').multiplyScalar(turn ? 2.4 : .4); dial.color.set('#ffb24d').multiplyScalar(turn ? 1.5 + hit * .3 : .5);
      needles.forEach((g, i) => { const v = live ? .42 + hit * .42 + Math.sin(time * (7 + i * 2.3)) * .1 : 0; S.needle[i] = lerp(S.needle[i], v, ease(14)); g.rotation.z = .72 - S.needle[i] * 1.44; });
      // 角色：播放時跟著節奏左右換腳，每四拍轉個身
      const step = Math.floor(time * BEAT * 2), dance = live && !calm; dancer.show(dance ? (Math.floor(step / 8) % 4 === 3 ? 'side' : 'front') + step % 4 : 'front0'); dancer.mesh.scale.x = Math.floor(step / 16) % 2 && dance ? -1 : 1; dancer.mesh.position.y = DY + (dance ? hit * .12 : 0); dancer.mesh.position.x = DX + (dance ? Math.sin(time * BEAT * Math.PI) * .12 : 0);
      notes.forEach((s, i) => { const k = (time * .3 + i / notes.length) % 1; s.visible = live && !calm; s.position.set(PLATTER.x + (i % 2 ? -.55 : -1.35) + Math.sin(k * 6 + i * 2) * .22, .95 + k * 2.3, PLATTER.z - .7); s.material.opacity = Math.min(1, k * 5) * (1 - k); });
      return moving || turn || S.spin > .05;
    },
    dispose: () => { art?.dispose(); cookie.dispose(); dancer.dispose(); },
  };
};
