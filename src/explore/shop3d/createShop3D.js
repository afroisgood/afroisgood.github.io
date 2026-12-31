// 唱片行 3D 版的主程式：燈光、鏡頭、走路、點擊、進出房間、畫質控制。不含任何介面文字，按鈕和對話由外面負責。
// 一次只搭一間房：走進門就把畫面變暗、換成隔壁那間，房間再多也不會變慢。
// 走路的座標跟 roomLayout.js 一樣（版面單位），畫的時候除以 UNIT。
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CRATE, DOOR, blockedAt, findPath, nearestFree, tallWalls } from '../roomLayout.js';
import { UNIT, buildRoom } from './buildRoom.js';
import { createCovers } from './covers.js';
import { createDeckStage } from './deckStage.js';
import { catFrames, guestFrames, keeperFrames } from './figures.js';
import { createActor } from './people.js';
import { canvas, clamp, lerp, patternOf, texture } from './pixels.js';
import { planRoom } from './planRoom.js';

const SPEED = 165;         // 每秒走幾個版面單位
const RUSH_SECONDS = 1.1;  // 店內導覽：再遠也大約這麼久跑到
const REACH = 62;          // 離木箱前的站位多近，算站在木箱前
const FADE = 240;          // 換房間時畫面變暗要幾毫秒
const BODY = [32 / 28, 48 / 28];
const QUARTER = Math.PI / 2;
const DIRS = { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] };

/**
 * mount：放畫布的元素；rooms：crates.js 的 buildRooms 排好的房間，每間再加上 posters（牆上要放的唱片）和 featured（櫃台上立著的那張）；
 * character：角色 id；start：{ room, x, z }，沒有就從店門口開始；loadCover(record) 回傳畫得進畫布的封面圖；
 * inPage：放在會捲動的頁面裡，滾輪和手指上下滑留給頁面捲動；
 * on：{ frame(info), crate(i), keeper(), room(id), ready(), pace(info), fail(原因) }。fail 是這台裝置畫不出來（或慢到不能玩），外面要改用平面版
 */
export const createShop3D = ({ mount, rooms, character, loadCover, calm = false, touch = false, inPage = false, start = null, on = {} }) => {
  let byId = new Map(rooms.map(r => [r.id, r])), home = mount, who = character;
  // 現在這間房：進門時由 enter 整組換掉
  let spec, room, world = null, covers, R, HW, HD, boxes, gates;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#0c0a10');
  const lift = v => v / UNIT;

  /* ── 人物 ── */
  const you = createActor(scene, guestFrames(character), ...BODY, true), boss = createActor(scene, keeperFrames(), ...BODY), cat = createActor(scene, catFrames(), .8, .53), actors = [you, boss, cat];
  const blob = (() => { const [c, g] = canvas(64, 64), r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.8)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); const m = new THREE.Mesh(new THREE.PlaneGeometry(1, .62), new THREE.MeshBasicMaterial({ map: texture(c, { soft: true }), transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = .034; scene.add(m); return m; })();

  /* ── 燈光 ── */
  const hemi = new THREE.HemisphereLight('#8f9cd0', '#6a4028', .8); scene.add(hemi);
  // 所有吊燈的光圈畫在一張圖上，由一盞高處的燈投下來：只算一次光、一次影子
  const key = new THREE.SpotLight('#ffb468', 1, 40, .8, .1, 0);
  key.position.set(0, 15, 1.2); key.target.position.set(0, 0, 0); key.castShadow = true; key.shadow.mapSize.set(touch ? 1024 : 2048, touch ? 1024 : 2048); key.shadow.bias = -.0005; key.shadow.normalBias = .03; key.shadow.camera.near = 9; scene.add(key, key.target);
  // 窗外照進來的光：把窗格的影子投在地板和人身上
  const moon = new THREE.SpotLight('#86a8ff', 200, 26, .3, .25, 1.4);
  { const [c, g] = canvas(128, 128); g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#fff'; g.filter = 'blur(1.5px)'; for (const [x, y, w, h] of [[20, 26, 42, 30], [66, 26, 42, 30], [20, 60, 42, 42], [66, 60, 42, 42]]) g.fillRect(x, y, w, h);
    moon.map = texture(c, { soft: true }); moon.castShadow = true; moon.shadow.mapSize.set(1024, 1024); moon.shadow.bias = -.0008; moon.shadow.normalBias = .02; scene.add(moon, moon.target); }
  const neonLight = [new THREE.PointLight('#ff5a3c', 6, 6, 1.6), new THREE.PointLight('#4fd8cc', 4.5, 6, 1.6)]; scene.add(...neonLight);
  // 補光只有兩盞，跟著離鏡頭最近的吊燈走，照亮木箱和人物的正面
  const fills = [0, 1].map(() => { const l = new THREE.PointLight('#ffb06a', 0, 8, 1.5); l.userData.at = -1; scene.add(l); return l; });
  const FILL = 13;
  // 跟著角色走的一點柔光，走到哪裡臉都看得清楚
  const follow = new THREE.PointLight('#ffd9a8', 5, 5, 1.4); scene.add(follow);
  // 從鏡頭這邊來的弱光：沒被吊燈照到的唱片也看得出封面
  const facing3 = new THREE.DirectionalLight('#ffcf9a', 1); scene.add(facing3, facing3.target);

  /* ── 音符、灰塵 ── */
  const notes = Array.from({ length: 5 }, (_, i) => { const [c, g] = canvas(16, 18); g.fillStyle = i % 2 ? '#ffd27a' : '#7fe0d4'; g.fillRect(8, 2, 2, 11); g.fillRect(10, 2, 4, 3); g.fillRect(4, 11, 6, 5); g.fillRect(5, 10, 4, 7); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture(c), transparent: true, depthWrite: false })); s.scale.set(.3, .34, 1); s.visible = false; scene.add(s); return s; });
  const DUST = 240, dustPos = new Float32Array(DUST * 3), dustSeed = Array.from({ length: DUST }, (_, i) => { const f = n => (Math.sin(i * n) * 43758.5 % 1 + 1) % 1; return [f(12.9) * 2 - 1, .2 + f(78.2) * 3.4, f(37.7) * 2 - 1, f(4.1) * 6.28]; }), dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3)); const dustMat = new THREE.PointsMaterial({ color: '#ffcf90', size: .024, transparent: true, opacity: .5, depthWrite: false, blending: THREE.AdditiveBlending }), dust = new THREE.Points(dustGeo, dustMat); dust.frustumCulled = false; scene.add(dust);

  /* ── 畫布與後製 ── */
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }), el = renderer.domElement;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:' + (inPage ? 'pan-y' : 'none'); mount.prepend(el);
  const camera = new THREE.PerspectiveCamera(24, 1, 1, 90);
  // 只有畫店面的這張需要抗鋸齒，後面的光暈和模糊用普通的就好
  const shop = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: touch ? 2 : 4 }), composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
  renderer.info.autoReset = false;
  const flat = 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
  // 有些顯示卡會在個別像素算出 NaN 或無限大，光暈會把它暈成一整片黑：先用旁邊的像素補起來，太亮的也壓住
  const clean = new ShaderPass({ uniforms: { shop: { value: null } }, vertexShader: flat, fragmentShader: `uniform sampler2D shop;
    bool broken(float v){return (floatBitsToUint(v)&0x7f800000u)==0x7f800000u||abs(v)>1000.;}
    vec4 get(ivec2 p){vec3 c=texelFetch(shop,clamp(p,ivec2(0),textureSize(shop,0)-1),0).rgb;if(broken(c.r)||broken(c.g)||broken(c.b))return vec4(0.);return vec4(clamp(c,0.,48.),1.);}
    void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 c=get(p);for(int r=1;r<=4&&c.a<.5;r++)c=get(p+ivec2(r,0))+get(p-ivec2(r,0))+get(p+ivec2(0,r))+get(p-ivec2(0,r));gl_FragColor=vec4(c.a>0.?c.rgb/c.a:vec3(0.),1.);}` });
  clean.uniforms.shop.value = shop.texture;
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .4, .55, .95);
  // 移軸模糊：上下兩端失焦，看起來像小模型
  const tilt = new ShaderPass({ uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2() } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;uniform sampler2D tDiffuse;uniform vec2 res;
    void main(){float r=smoothstep(.24,.66,abs(u.y-.5))*res.y*.010;vec3 c=texture2D(tDiffuse,u).rgb;
    if(r>.4){vec3 s=c;float n=1.;for(int i=1;i<20;i++){float a=float(i)*2.39996,q=sqrt(float(i)/20.)*r;s+=min(texture2D(tDiffuse,u+vec2(cos(a),sin(a))*q/res).rgb,vec3(6.));n+=1.;}c=s/n;}
    vec2 v=(u-.5)*vec2(1.05,1.);c*=1.-smoothstep(.36,.9,length(v))*.7;gl_FragColor=vec4(c,1.);}` });
  [clean, bloom, tilt, new OutputPass()].forEach(p => composer.addPass(p));
  const draw = dt => { renderer.info.reset(); renderer.setRenderTarget(shop); renderer.clear(); renderer.render(scene, camera); composer.render(dt); };

  /* ── 鏡頭與畫質 ── */
  // 畫質分四級：解析度倍率、抗鋸齒、走動時每格更新幾張影子
  const LEVELS = [[1, touch ? 2 : 4, 2], [.85, touch ? 2 : 4, 1], [.72, 2, 1], [.6, 2, 1]], sharp = Math.min(devicePixelRatio || 1, touch ? 1.25 : 1.5);
  let level = 0, ratio = sharp, W = 1, V = 1, near = 14, far = 30;
  const view = { az: Math.PI / 4, el: .5, dist: 0 }, want = { az: Math.PI / 4, el: .5, zoom: 0 }, target = new THREE.Vector3(), tan = Math.tan(camera.fov * Math.PI / 360);
  // 平常的鏡頭距離和看得到整間房的距離，跟畫面比例、房間大小有關
  const fit = () => { const across = W / V > 1 ? 13 : lerp(6, 13, clamp((W / V - .45) / .55, 0, 1)), all = (HW + HD) * 1.3; near = Math.max(across / (2 * tan * camera.aspect), 8.4 / (2 * tan)); far = Math.max(near, all / (2 * tan * camera.aspect), all * .6 / (2 * tan)); };
  const resize = () => { if (!home.clientWidth || !home.clientHeight) return; W = home.clientWidth; V = home.clientHeight; renderer.setPixelRatio(ratio); renderer.setSize(W, V, false); composer.setPixelRatio(ratio); composer.setSize(W, V); shop.setSize(Math.floor(W * ratio), Math.floor(V * ratio)); camera.aspect = W / V; camera.updateProjectionMatrix(); tilt.uniforms.res.value.set(W * ratio, V * ratio);
    if (world) fit(); if (world && !raf && seen) paint(0); };
  const setLevel = n => { level = n; ratio = Math.max(Math.min(sharp, .65), sharp * LEVELS[n][0]); if (shop.samples !== LEVELS[n][1]) { shop.samples = LEVELS[n][1]; shop.dispose(); } resize(); };
  // 每 40 格（或 1.5 秒）算一次平均；一路調到底也沒變快，代表不是畫質的問題（例如省電模式鎖在 30 格），就調回最漂亮的
  const pace = { sum: 0, n: 0, first: 0, slow: 0, done: false };
  const watchPace = raw => { if (raw > 1.5) { pace.sum = pace.n = 0; return; } pace.sum += raw; if (++pace.n < 40 && (pace.n < 6 || pace.sum < 1.5)) return; const avg = pace.sum / pace.n; pace.sum = pace.n = 0;
    on.pace?.({ fps: Math.round(1 / avg), level: 4 - level, w: el.width, h: el.height, calls, ...renderer.info.memory });
    // 畫質已經調到底還是每秒不到 9 格，連續三次：這台裝置跑不動
    if ((level === 3 || pace.done) && avg > .11) { if (++pace.slow >= 3) return fail('slow'); } else pace.slow = 0;
    if (pace.done || avg < .021) return; if (!level) pace.first = avg; if (level < 3) setLevel(level + 1); else { pace.done = true; if (avg > pace.first * .9) setLevel(0); } };
  let shown = 0, calls = 0; // shown：這間房畫了幾格
  // 影子：走動時每格更新，站著時輪流慢慢更新
  const shaded = [key, moon]; shaded.forEach(l => { l.shadow.autoUpdate = false; });
  const castShadows = busy => { const all = shown < 3; shaded.forEach((l, i) => { if (all || (busy ? LEVELS[level][2] > 1 || shown % 2 === i : shown % 12 === i * 6)) l.shadow.needsUpdate = true; }); };
  // 開場時看一眼自己畫出來的東西：中間幾乎全黑就關掉光暈和模糊，至少看得到店
  const [, peek] = canvas(24, 24), looksBlack = () => { peek.drawImage(el, el.width * .25, el.height * .25, el.width * .5, el.height * .5, 0, 0, 24, 24); const d = peek.getImageData(0, 0, 24, 24).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 12) dark++; return dark > 24 * 24 * .8; };

  /* ── 走路 ── */
  const pos = { x: 0, z: 0 }, hold = {}, state = { playing: false, dusk: false, enabled: true };
  let path = null, stride = 0, walkT = 0, dir = 'side', facing = -1, walking = false, nearCrate = -1, atCounter = false, leaving = false;
  const face = (gx, gz) => { const s = Math.sin(view.az), c = Math.cos(view.az), right = gx * c - gz * s, away = -gx * s - gz * c; if (Math.abs(right) > Math.abs(away) * 1.15) { dir = 'side'; facing = right > 0 ? 1 : -1; } else dir = away > 0 ? 'back' : 'front'; };
  const step = dt => {
    if (leaving) { walking = false; return; }
    let f = 0, r = 0; if (state.enabled) for (const k in hold) if (hold[k]) { r += DIRS[k][0]; f += DIRS[k][1]; }
    if (!f && !r && !path) { stride = 0; walking = false; return; }
    stride = lerp(stride, 1, 1 - Math.exp(-dt * 14)); const x0 = pos.x, z0 = pos.z; let done = null, budget;
    if (f || r) {
      path = null; const s = Math.sin(view.az), c = Math.cos(view.az), mx = -s * f + c * r, mz = -c * f - s * r, len = Math.hypot(mx, mz); budget = SPEED * stride * dt; const nx = pos.x + mx / len * budget, nz = pos.z + mz / len * budget;
      if (!blockedAt(room, nx, nz)) { pos.x = nx; pos.z = nz; } else if (!blockedAt(room, nx, pos.z)) pos.x = nx; else if (!blockedAt(room, pos.x, nz)) pos.z = nz;
    } else {
      budget = path.speed === Infinity ? Infinity : path.speed * stride * dt;
      while (budget > 0 && path.pts.length) { const t = path.pts[0], d = Math.hypot(t.x - pos.x, t.z - pos.z); if (d <= budget) { pos.x = t.x; pos.z = t.z; budget -= d; path.pts.shift(); } else { pos.x += (t.x - pos.x) / d * budget; pos.z += (t.z - pos.z) / d * budget; budget = 0; } }
      if (!path.pts.length) { done = path; path = null; }
    }
    const gx = pos.x - x0, gz = pos.z - z0, moved = Math.hypot(gx, gz); walking = moved > .02; if (walking) { face(gx, gz); walkT += Math.min(moved, 12) / UNIT * 4.2; }
    if (done) { if (done.look) face(0, -1); done.then?.(); }
    const gate = !leaving && room.doors.find(d => pos.x * d.side > room.w / 2 - 10 && Math.abs(pos.z - d.z) < DOOR.half + 4); if (gate) leave(gate.to);
  };
  const walkTo = (to, then = null, { rush = false, look = false } = {}) => { const pts = findPath(room, pos, to); if (!pts) return; let len = 0; pts.reduce((a, b) => { len += Math.hypot(b.x - a.x, b.z - a.z); return b; }, pos); path = { pts, then, look, speed: rush && calm ? Infinity : rush ? Math.max(SPEED, len / RUSH_SECONDS) : SPEED * 1.25 }; };
  const toCrate = (i, how = {}) => walkTo(room.crates[i].stand, () => on.crate?.(i), { look: true, ...how }), toKeeper = (how = {}) => room.counter && walkTo(room.counter.stand, () => on.keeper?.(), { look: true, ...how });
  const toDoor = d => walkTo({ x: d.side * (room.w / 2 - 6), z: d.z });

  /* ── 進出房間 ── */
  const tearDown = old => { old.covers.dispose(); old.world.traverse(o => { o.geometry?.dispose(); [].concat(o.material ?? []).forEach(m => { m.map?.dispose(); m.normalMap?.dispose(); m.dispose(); }); }); old.world.removeFromParent(); };
  // 照這間房的大小和吊燈位置重新打光
  const relight = () => {
    key.position.set(0, 15, 1.2); key.target.position.set(0, 0, 0); key.angle = Math.atan(Math.max(HW, HD) * 1.45 / 15); key.updateMatrixWorld(); key.target.updateMatrixWorld(); key.shadow.updateMatrices(key); const [c, g] = canvas(256, 256), cam = key.shadow.camera, v = new THREE.Vector3(); g.fillStyle = 'rgb(66,60,58)'; g.fillRect(0, 0, 256, 256); g.globalCompositeOperation = 'lighter';
    const spot = (x, y, z) => { v.set(x, y, z).project(cam); return [(v.x * .5 + .5) * 256, (.5 - v.y * .5) * 256]; };
    for (const [x, , z] of R.lamps) { const [a, b] = spot(x, .4, z), [e] = spot(x + 2.7, .4, z), rad = Math.abs(e - a), r = g.createRadialGradient(a, b, 0, a, b, rad); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(.35, 'rgba(255,255,255,.62)'); r.addColorStop(.75, 'rgba(255,255,255,.16)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(a - rad, b - rad, rad * 2, rad * 2); }
    key.map?.dispose(); key.map = texture(c, { soft: true });
    moon.position.set(-HW - 6.4, 6.8, R.window.z - .6); moon.target.position.set(-HW + 3, 0, R.window.z + 1.4);
    neonLight.forEach((l, i) => { l.color.set(R.theme.neon[i]); l.position.set(R.signX + (i ? 1.2 : -1), 3, -HD + .7); }); fills.forEach(l => { l.userData.at = -1; l.intensity = 0; });
  };
  /** 換到 id 這間房。from 是從哪一間走過來的，會從那扇門進來；at 是指定的位置 */
  const enter = (id, { from = null, at = null } = {}) => {
    const old = world && { world, covers }; spec = byId.get(id); const plan = planRoom(spec); ({ room } = plan);
    world = new THREE.Group(); scene.add(world); covers = createCovers(loadCover);
    R = buildRoom({ ...spec, room, pieces: plan.pieces, covers, links: room.doors.map(d => byId.get(d.to)), scene: world }); ({ HW, HD } = R);
    boxes = room.crates.map(s => new THREE.Box3(new THREE.Vector3(lift(s.x - CRATE.w / 2), 0, lift(s.z - CRATE.d / 2)), new THREE.Vector3(lift(s.x + CRATE.w / 2), 1.65, lift(s.z + CRATE.d / 2))));
    gates = room.doors.map(d => new THREE.Box3().setFromPoints([new THREE.Vector3(d.side * (HW - .5), 0, lift(d.z) - .95), new THREE.Vector3(d.side * (HW + 1), 2.9, lift(d.z) + .95)]));
    if (old) tearDown(old); // 新的搭好才拆舊的，顯示卡編好的程式可以接著用
    if (R.keeper) boss.mesh.position.copy(R.keeper); if (R.cat) cat.mesh.position.copy(R.cat); R.now?.(now, nowArt); dress();
    // 從走過來的那扇門進來；用導覽直接跳過來的，就從右邊的門進來
    const door = room.doors.find(d => d.to === from) ?? (id === 'shop' ? null : room.doors.find(d => d.side > 0)), spot = at && !blockedAt(room, at.x, at.z) ? at : door ? { x: door.side * (room.w / 2 - 54), z: door.z } : room.start;
    pos.x = spot.x; pos.z = spot.z; path = null; shown = 0; nearCrate = -1; atCounter = false; pace.sum = pace.n = 0;
    if (door && !at) { face(-door.side, 0); walkTo({ x: door.side * (room.w / 2 - 104), z: door.z }); }
    fit(); place(true); target.copy(v3);
  };
  // 店裡和近看的唱盤用同一個場景、同一組燈：看哪一邊就只留哪一邊
  const dress = () => { const room = !deckOn; world.visible = you.mesh.visible = blob.visible = dust.visible = room; boss.mesh.visible = room && !!R.keeper; cat.mesh.visible = room && !!R.cat; if (stage) stage.world.visible = deckOn; if (deckOn) { notes.forEach(n => { n.visible = false; }); stage.light(lights); } else relight(); };
  const leave = (to, then = null, from = spec.id) => {
    if (leaving) return; leaving = true; path = null; el.style.transition = `opacity ${FADE}ms`; el.style.opacity = 0;
    setTimeout(() => { if (dead) return; enter(to, { from }); leaving = false; last = performance.now(); on.room?.(to); then?.(); }, FADE + 30);
  };
  /** 去某一間房的某個地方：what 是 'counter'、第幾箱、或 null（只是過去看看） */
  // 換了資料（往年的唱片晚一點才載到）：現在這間有變才重搭，人留在原地
  const shape = r => [r.newer, r.older, ...r.crates.map(c => c.id + c.records.length)].join();
  const setRooms = next => { const old = byId.get(spec.id); byId = new Map(next.map(r => [r.id, r])); const same = byId.get(spec.id); if (!same) { if (!leaving) leave(next[0].id); } else if (shape(same) !== shape(old)) enter(spec.id, { at: { x: pos.x, z: pos.z } }); else spec = same; };
  const visit = (id, what = null) => { const go = () => { if (what === 'counter') walkTo(room.counter.stand, null, { rush: true, look: true }); else if (what !== null) walkTo(room.crates[what].stand, null, { rush: true, look: true }); }; if (id === spec.id) go(); else leave(id, go, null); };

  /* ── 點擊、拖曳、縮放 ── */
  const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v3 = new THREE.Vector3(), mouse = new THREE.Vector2(), fingers = new Map(); let drag = null, pinch = 0;
  const aim = e => { const b = el.getBoundingClientRect(); ray.setFromCamera(mouse.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), camera); let hit = -1, best = Infinity; boxes.forEach((b3, i) => { if (ray.ray.intersectBox(b3, v3)) { const d = v3.distanceTo(ray.ray.origin); if (d < best) { best = d; hit = i; } } }); gates.forEach((b3, i) => { if (ray.ray.intersectBox(b3, v3)) { const d = v3.distanceTo(ray.ray.origin); if (d < best) { best = d; hit = room.doors[i]; } } }); const k = boss.mesh.visible && ray.intersectObject(boss.mesh)[0]; return k && k.distance < best ? 'keeper' : hit; };
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const down = e => { fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { el.setPointerCapture(e.pointerId); } catch { /* 指標已經放開 */ } if (fingers.size === 2) { drag = null; pinch = spread(); return; } drag = { x: e.clientX, y: e.clientY, az: want.az, el: want.el, moved: false }; };
  const slide = e => { if (!fingers.has(e.pointerId)) { if (!touch) el.style.cursor = aim(e) === -1 ? 'grab' : 'pointer'; return; } fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (fingers.size === 2) { const d = spread(); want.zoom = clamp(want.zoom - (d - pinch) / 260, 0, 1); pinch = d; return; } if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 8) drag.moved = true; if (drag.moved) { want.az = drag.az - dx * .005; want.el = clamp(drag.el + dy * .003, .36, .95); } };
  const drop = e => { fingers.delete(e.pointerId); drag = null; };
  const up = e => { const d = drag; drop(e); if (!d || d.moved || !state.enabled) return; const hit = aim(e); if (hit === 'keeper') return toKeeper(); if (hit.to) return toDoor(hit); if (hit >= 0) return toCrate(hit); const p = ray.ray.intersectPlane(ground, v3); if (p) walkTo(nearestFree(room, p.x * UNIT, p.z * UNIT)); };
  const wheel = e => { if (inPage && !e.ctrlKey) return; e.preventDefault(); want.zoom = clamp(want.zoom + e.deltaY * .0012, 0, 1); };
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', slide); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', drop); el.addEventListener('wheel', wheel, { passive: false });

  /* ── 每一格 ── */
  const cA = new THREE.Color(), cB = new THREE.Color(), rise = [1, 1, 1, 1]; let last = performance.now(), T = 0, duskK = 0, spin = 0, raf = 0, dead = false, failed = false, seen = false, stage = null, deckOn = false, now = null, nowArt = null; const look = new THREE.Vector3(), lights = { hemi, key, moon, neonLight, fills, follow, facing: facing3 };
  const place = snap => { view.az = snap ? want.az : view.az; view.dist = snap ? lerp(near, far, want.zoom) : view.dist; const k = 1 - want.zoom, lim = (v, half) => clamp(v, -half, half); v3.set(lim(lift(pos.x), HW - 3) * .84 * k, lerp(1.25, .5, want.zoom), lim(lift(pos.z) - .7, HD - 3) * .84 * k); };
  const roomFrame = dt => {
    const ease = k => 1 - Math.exp(-dt * k), t = calm ? 0 : T; step(dt); const beat = state.playing ? (T * 1.75) % 1 : 1; duskK = lerp(duskK, state.dusk ? 1 : 0, ease(2.2));
    place(false); target.lerp(v3, calm ? 1 : ease(3.2)); view.az = lerp(view.az, want.az, calm ? 1 : ease(5)); view.el = lerp(view.el, want.el, ease(5)); view.dist = lerp(view.dist, lerp(near, far, want.zoom), calm ? 1 : ease(4));
    const az = view.az + Math.sin(t * .22) * .012; camera.position.set(target.x + Math.sin(az) * Math.cos(view.el) * view.dist, target.y + Math.sin(view.el) * view.dist, target.z + Math.cos(az) * Math.cos(view.el) * view.dist); camera.lookAt(target);
    // 朝鏡頭的牆降下去
    const tall = tallWalls(-az * 180 / Math.PI); R.walls.forEach((g, i) => { const to = tall[i] ? 1 : 0; rise[i] = shown < 3 || calm ? to : clamp(rise[i] + Math.sign(to - rise[i]) * dt * 3.4, Math.min(rise[i], to), Math.max(rise[i], to)); const k = rise[i]; g.scale.y = Math.max(.001, k * k * (3 - 2 * k)); g.visible = k > .02; });
    // 站在哪一箱前面、是不是在櫃台前
    nearCrate = -1; let best = REACH; room.crates.forEach((s, i) => { const d = Math.hypot(pos.x - s.stand.x, pos.z - s.stand.z); if (d < best) { best = d; nearCrate = i; } });
    atCounter = nearCrate < 0 && !!room.counter && Math.hypot(pos.x - room.counter.stand.x, pos.z - room.counter.stand.z) < REACH + 10;
    R.heroes.forEach((h, i) => { h.up = lerp(h.up, i === nearCrate && !walking ? 1 : 0, ease(9)); h.hero.forEach(({ mesh, y }, j) => { mesh.position.y = y + h.up * (.2 + (j ? .06 : 0)); }); });
    // 人物
    you.mesh.position.set(lift(pos.x), 0, lift(pos.z)); blob.position.x = lift(pos.x); blob.position.z = lift(pos.z); actors.forEach(a => { a.mesh.rotation.y = az; }); follow.intensity = 5; follow.position.set(lift(pos.x) + Math.sin(az) * 1.9 + Math.cos(az) * .7, 2.5, lift(pos.z) + Math.cos(az) * 1.9 - Math.sin(az) * .7); facing3.position.set(target.x + Math.sin(az - .5), target.y + .75, target.z + Math.cos(az - .5)); facing3.target.position.copy(target); facing3.intensity = lerp(1.15, 1.5, duskK); blob.rotation.z = az; you.mesh.scale.x = dir === 'side' ? facing : 1; you.show(dir + (walking ? Math.floor(walkT) % 4 : 0));
    const nod = state.playing ? beat < .45 : t % 3.4 > 3.1, wipe = Math.floor(t * (state.playing ? 1.75 : 2.4)) % 2; boss.show(!state.playing && t % 4.7 < .14 ? 'z' : ['a', 'b', 'c', 'd'][(nod ? 1 : 0) + wipe * 2]); cat.show(t % 7 > 6.4 ? 'c' : t % 3 < 1.5 ? 'a' : 'b');
    // 唱盤、喇叭、音符、熱氣、吊牌
    spin = lerp(spin, state.playing ? 3.5 : 0, ease(1.8)); if (R.platter) { R.platter.rotation.y -= spin * dt; R.arm.rotation.y = lerp(R.arm.rotation.y, state.playing ? -.62 : .05, ease(2.6)); } const kick = state.playing ? Math.exp(-beat * 6) : 0; R.cones.forEach(c => { c.scale.setScalar(1 + kick * .08); });
    notes.forEach((n, i) => { const k = (T * .32 + i / notes.length) % 1; n.visible = !!R.deck && spin > 1 && !calm; if (R.deck) n.position.set(R.deck.x + Math.sin(k * 7 + i) * .22 + (i % 2 ? -.2 : .2), R.deck.y + .35 + k * 1.3, R.deck.z); n.material.opacity = Math.min(1, k * 6) * (1 - k) * 1.1; });
    R.steamU.time.value = t; if (R.steam) R.steam.rotation.y = az; R.signs.forEach(g => { g.rotation.y = az; });
    // 燈光
    const flick = !calm && T % 9 > 8.7 && Math.sin(T * 90) > .1 ? .35 : 1, wallK = rise[0]; R.neon.jazz.color.set(R.theme.neon[0]).multiplyScalar(3.4 * flick); neonLight[0].intensity = (6 + kick * 2.5) * flick * lerp(1, .5, duskK) * wallK; neonLight[1].intensity = (4.5 + kick * 1.5) * lerp(1, .5, duskK) * wallK;
    moon.color.copy(cA.set('#86a8ff')).lerp(cB.set('#ff9a4c'), duskK); moon.intensity = lerp(150, 400, duskK); hemi.color.copy(cA.set('#7f8fc4')).lerp(cB.set('#ffc193'), duskK); hemi.intensity = lerp(.8, 1.25, duskK); key.intensity = lerp(4.6, 3.4, duskK); R.lampLook.coneU.k.value = lerp(1, .55, duskK); R.skyU.dusk.value = duskK; R.skyU.time.value = t;
    // 補光挑離角色最近的兩盞吊燈；要換到別盞時先暗下去再換，才不會跳一下
    const order = R.lamps.map(([x, , z], i) => [Math.hypot(x - target.x, z - target.z), i]).sort((a, b) => a[0] - b[0]).slice(0, 2).map(a => a[1]), free = order.filter(i => !fills.some(l => l.userData.at === i));
    fills.forEach(l => { const keep = order.includes(l.userData.at); l.intensity = lerp(l.intensity, keep ? FILL * lerp(1, .7, duskK) : 0, shown < 3 ? 1 : ease(5)); if (!keep && l.intensity < .4 && free.length) { l.userData.at = free.shift(); const [x, y, z] = R.lamps[l.userData.at]; l.position.set(x, y - .45, z); l.intensity = shown < 3 ? FILL : 0; } });
    dustSeed.forEach(([x, y, z, p], i) => { dustPos[i * 3] = x * (HW - .4) + Math.sin(t * .16 + p) * .35; dustPos[i * 3 + 1] = (y + t * .018 + Math.sin(t * .3 + p * 2) * .1) % 3.6; dustPos[i * 3 + 2] = z * (HD - .4) + Math.cos(t * .13 + p) * .35; }); dustGeo.attributes.position.needsUpdate = true;
    covers.refresh(shown);
    castShadows(walking || rise.some(k => k > 0 && k < 1) || R.heroes.some(h => h.up > .02 && h.up < .98)); draw(dt);
    v3.set(lift(pos.x), 1.95, lift(pos.z)).project(camera); on.frame?.({ room: spec.id, crate: nearCrate, counter: atCounter, walking, x: (v3.x * .5 + .5) * W, y: (.5 - v3.y * .5) * V, atDoor: spec.id === 'shop' && pos.z > room.d / 2 - 210, pos });
  };
  // 近看的唱盤：直的畫面看唱盤，寬的畫面連封套和擴大機都看得到
  const deckFrame = dt => {
    const across = lerp(5.6, 10.6, clamp((camera.aspect - .8) / .9, 0, 1)), dist = Math.max(across / (2 * tan * camera.aspect), 7.3 / (2 * tan)), az = calm ? .1 : .1 + Math.sin(T * .2) * .03, up = .56;
    look.set(.1, 1.02, -.6); camera.position.set(look.x + Math.sin(az) * Math.cos(up) * dist, look.y + Math.sin(up) * dist, look.z + Math.cos(az) * Math.cos(up) * dist); camera.lookAt(look);
    castShadows(stage.tick(dt, T, calm)); draw(dt);
  };
  const paint = dt => (deckOn ? deckFrame : roomFrame)(dt);
  const fail = why => { if (dead || failed) return; failed = true; cancelAnimationFrame(raf); raf = 0; on.fail?.(why); };
  const tick = now => {
    raf = requestAnimationFrame(tick); if (document.hidden) { last = now; return; }
    const raw = (now - last) / 1000; last = now; const dt = Math.min(deckOn ? .25 : .05, raw); T += dt; shown++; // 放唱片的過場照真實時間走，慢的裝置才對得上 ShopDeck 的時間軸
    try {
      if (shown > 12) watchPace(raw); if (failed) return;
      paint(dt); calls = renderer.info.render.calls;
      if ((shown === 2 || shown === 20) && bloom.enabled && looksBlack()) { bloom.enabled = tilt.enabled = false; draw(dt); }
      if (shown === 2) { el.style.opacity = 1; if (!seen) { seen = true; on.ready?.(); } }
      if (shown === 40 && !stage) { stage = createDeckStage(scene, who); stage.dancer.warm(renderer); renderer.setRenderTarget(shop); renderer.compile(stage.world, camera, scene); } // 趁還沒有人放唱片，先把唱盤準備好
    } catch (e) { fail(e); }
  };
  const lost = e => { e.preventDefault(); fail('lost'); }; el.addEventListener('webglcontextlost', lost);

  /* ── 唱盤畫面 ── */
  // 把畫布搬到另一個元素裡：不用開第二個 3D 畫面
  const dock = to => { watch.unobserve(home); home = to; el.style.transition = 'none'; el.style.opacity = 1; to.prepend(el); watch.observe(to); resize(); shown = 0; pace.sum = pace.n = 0; if (raf) try { paint(0); } catch (e) { fail(e); } };
  let turnNo = 0; const deck = {
    open: to => { stage ??= createDeckStage(scene, who); deckOn = true; el.style.cursor = 'default'; key.map?.dispose(); dress(); dock(to); },
    close: () => { if (dead || !deckOn) return; deckOn = false; dress(); dock(mount); },
    /** 放一張上去。swap：連續播放，先把舊的收起來；animate 為 false 就直接放好 */
    place: ({ record, swap = false, animate = true }) => { const mine = ++turnNo, n = patternOf(record); stage.place({ n, swap, animate }); Promise.resolve(loadCover?.(record)).catch(() => null).then(img => { if (img && !dead && mine === turnNo) stage.cover(img, n); }); },
    settle: () => stage?.settle(), set: v => stage?.set(v),
  };
  const watch = new ResizeObserver(resize); watch.observe(mount); resize(); { const id = byId.has(start?.room) ? start.room : rooms[0].id; enter(id, { at: start && start.room === id ? start : null }); } actors.forEach(a => a.warm(renderer)); raf = requestAnimationFrame(tick);

  return {
    el, get room() { return room; }, get spec() { return spec; },
    hold: (k, down) => { hold[k] = down; }, releaseAll: () => { for (const k in hold) hold[k] = false; },
    walkTo, toCrate, toKeeper, toDoor, visit,
    turn: n => { want.az = (Math.round((want.az - Math.PI / 4) / QUARTER) + n) * QUARTER + Math.PI / 4; },
    zoom: z => { want.zoom = z; }, get zoomed() { return want.zoom; }, get at() { return { room: spec.id, ...pos }; },
    deck, setRooms,
    /** 現在放的是哪一張（沒有就 null）：吊牌、唱盤標籤、立著的封套跟著換 */
    setNow: record => { if (record?.date === now?.date) return; now = record; nowArt = null; R.now?.(now, null); if (record) Promise.resolve(loadCover?.(record)).catch(() => null).then(img => { if (img && !dead && now === record) { nowArt = img; R.now?.(now, img); } }); },
    /** 看不到的時候停下來不畫，省電 */
    setActive: v => { if (dead || failed || v === !!raf) return; if (v) { last = performance.now(); pace.sum = pace.n = 0; raf = requestAnimationFrame(tick); } else { cancelAnimationFrame(raf); raf = 0; for (const k in hold) hold[k] = false; } },
    setPlaying: v => { state.playing = v; }, setDusk: v => { state.dusk = v; }, setEnabled: v => { state.enabled = v; if (!v) { path = null; for (const k in hold) hold[k] = false; } },
    setCharacter: id => { who = id; you.setFrames(guestFrames(id)); stage?.dancer.setFrames(guestFrames(id)); },
    dispose: () => { if (dead) return; dead = true; cancelAnimationFrame(raf); el.removeEventListener('webglcontextlost', lost); watch.disconnect(); tearDown({ world, covers }); actors.forEach(a => a.dispose()); stage?.dispose(); scene.traverse(o => { o.geometry?.dispose(); [].concat(o.material ?? []).forEach(m => { m.map?.dispose(); m.normalMap?.dispose(); m.dispose(); }); o.shadow?.map?.dispose(); }); shop.dispose(); composer.dispose(); renderer.dispose(); if (!failed) renderer.forceContextLoss(); el.remove(); },
  };
};
