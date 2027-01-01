// 單日頁最上面的「深夜書桌」：一疊小日曆平放在木桌上，翻頁時下緣翹起、往後捲、落到旁邊那疊。
// 平常是靜止的：只有翻頁、換封面、改大小時才畫，不會一直耗電。
import * as THREE from 'three';
import '../explore/shop3d/savings.js'; // 燈光的省電寫法，跟唱片行共用
import { reseed } from '../explore/shop3d/draw.js';
import { PAGE } from './calendarPage.js';
import { createLens } from './deskLens.js';
import { createBackMaterial, createLeaf, createTears } from './deskLeaf.js';
import { STACK, calendarBlock, coffee, contactShadow, createKit, deskWood, lampAir, pencil, recordAndSleeve, sleepingCat } from './deskProps.js';
import { DESK_VIEWS, isTall } from './deskView.js';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;

const TURN_S = 1.2;   // 平常翻一張要幾秒
const OPENING = { start: [0, 0.3, 0.56, 0.8, 1.06, 1.5], last: [0.85, 0.8, 0.78, 0.8, 0.95, 1.5] }; // 進站連翻六張：每張何時開始、翻多久
const PULL_MAX = 0.62; // 用手指推的時候最多掀到哪裡，放開才落下去

// 翻頁時的畫質，由細到粗：[每個畫面點畫幾點, 模糊取樣, 邊緣平滑]。不順就往後退
const MOVING = [[1.75, 26, 4], [1.25, 16, 4], [1, 12, 2], [0.75, 8, 0]];

/**
 * @param mount      畫布要放進哪個元素（大小跟著它）
 * @param loadCover  (record) => Promise<圖片|null>
 * @param calm       減少動態：不翻，直接換
 * @param on         { ready 第一個畫面好了, landing 進站翻完、日曆開始升上去, fail(原因) }
 */
export const createDesk = ({ mount, loadCover, calm = false, on }) => {
    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    const el = renderer.domElement;
    el.className = 'desk-canvas';
    const lens = createLens(renderer);
    const camera = new THREE.PerspectiveCamera(24, 1, 1, 90);
    const back = createBackMaterial(), tears = createTears();

    let dead = false, raf = 0, still = 0, world = null, tall = null;
    let size = { w: 0, h: 0, hero: 0 }, rise = 0; // rise：進站時日曆先放在螢幕正中間，翻完才升到上半部（0～1）
    let sheets = [], current = -1, spare = []; // sheets 照日期排：[旁邊那疊…, 現在這張, 墊在下面的]
    let held = null;
    let quality = matchMedia('(hover: none)').matches ? 1 : 0;

    const fail = (why) => { if (dead) return; api.dispose(); on.fail(why); };

    /* ── 搭景：直的畫面和橫的畫面，桌上擺的東西不一樣 ── */
    const build = () => {
        tall = isTall(size.w, size.hero);
        const view = DESK_VIEWS[tall ? 'tall' : 'wide'];
        const scene = new THREE.Scene();
        scene.background = new THREE.Color('#0b0503');
        const kit = createKit(scene);
        reseed(21);
        kit.floor(26, 20, deskWood());
        const block = calendarBlock(kit, 0, view.calendar.z, view.calendar.ry);
        contactShadow(kit, 0.2, PAGE.w * 1.5, PAGE.h * 1.5);
        if (tall) {
            sleepingCat(kit, 1.35, -3.3, 0.062, -0.3);
            coffee(kit, 1.62, 2.74);
            pencil(kit, -1.15, 2.75, 0.32);
        } else {
            sleepingCat(kit, 3.7, -1.5, 0.072, -0.3);
            coffee(kit, 2.75, 1.35);
            pencil(kit, -2.9, 2.15, 0.28);
            recordAndSleeve(kit);
        }
        lampAir(kit, !tall);
        scene.add(new THREE.HemisphereLight('#ffcfa0', '#2a1008', 0.34));
        const spot = (color, power, from, to, angle, edge, shadow) => {
            const light = new THREE.SpotLight(color, power, 0, angle, edge, 1.2);
            light.position.set(...from);
            light.target.position.set(...to);
            if (shadow) {
                light.castShadow = true;
                light.shadow.mapSize.setScalar(quality ? 1024 : 2048);
                light.shadow.bias = -0.0006;
                light.shadow.normalBias = 0.03;
            }
            scene.add(light, light.target);
        };
        spot('#ffc98a', tall ? 62 : 66, [-5.2, 7.5, -3.4], [0, 0, 0.3], 0.62, 0.75, true); // 檯燈
        spot('#ffe3bd', 26, [1.5, 11, 5.5], [0, 0, 0.2], 0.34, 0.9, true);
        spot('#5a86ff', 26, [9, 6, -7], [2, 0, 0], 0.6, 1, false); // 窗外的月光
        camera.position.set(...view.camera.at);
        camera.lookAt(...view.camera.to);
        camera.updateMatrixWorld();
        world = { scene, block, view, focus: -new THREE.Vector3(0, 0.6, 0.2).applyMatrix4(camera.matrixWorldInverse).z };
        sheets.forEach(s => block.group.add(s.leaf.group));
    };
    const tearDown = () => {
        if (!world) return;
        sheets.forEach(s => world.block.group.remove(s.leaf.group));
        world.scene.traverse(o => {
            o.geometry?.dispose();
            if (o.material && !o.isInstancedMesh) { o.material.map?.dispose(); o.material.normalMap?.dispose(); }
            o.material?.dispose();
            o.dispose?.();
        });
        world = null;
    };

    /* ── 紙 ── */
    const addSheet = (page, at, p) => {
        const leaf = spare.pop() ?? createLeaf(back, tears);
        const sheet = { page, leaf, p, goal: p, wait: 0, time: TURN_S };
        sheets.splice(at, 0, sheet);
        world.block.group.add(leaf.group);
        sheet.printed = leaf.print(page, loadCover, () => { if (!raf) polish(); });
        return sheet;
    };
    // 等封面印好，最多 2.5 秒；沒等到的之後再補
    const inked = () => Promise.race([Promise.all(sheets.map(s => s.printed)), new Promise(ok => setTimeout(ok, 2500))]);
    const drop = (sheet) => {
        sheet.leaf.group.removeFromParent();
        spare.push(sheet.leaf);
    };
    const tidy = () => { // 看不到的紙收起來重用
        const keep = sheets.filter((s, i) => i >= current - 5 && (i <= current + 1 || s.p > 0));
        const now = sheets[current];
        sheets.forEach(s => { if (!keep.includes(s)) drop(s); });
        sheets = keep;
        current = sheets.indexOf(now);
    };
    const pose = () => {
        const { pile, calendar } = world.view;
        sheets.forEach(({ page, leaf, p }, i) => {
            const before = i ? sheets[i - 1].p : 1, n = page.serial;
            const tip = page.bare ? 0 : smooth((before - 0.5) / 0.5) * (1 - smooth(p * 4)); // 最上面那張的下緣微微翹著
            const up = smooth(p / 0.5) * (1 - smooth((p - 0.5) / 0.5)), go = smooth((p - 0.3) / 0.7), air = Math.sin(go * Math.PI);
            // 落到旁邊那疊的紙要攤平：每張擺的角度不同，只要有一點彎，底下那張就會穿上來。只有最上面那張的下緣微微翹
            const above = sheets.slice(i + 1).reduce((n, s) => n + s.p, 0), loose = go * (1 - smooth(above * 2));
            leaf.shape(s => tip * 0.32 * smooth((s - 0.84) / 0.16) + up * 2.5 * smooth((s - 0.05) / 0.95) * (1 - 0.35 * s) + loose * 0.14 * smooth((s - 0.6) / 0.4));
            leaf.tear(go > 0);
            leaf.group.position.set(
                mix(0, pile.x + (n * 37 % 7 - 3) * 0.03, go),
                mix(0.1 + STACK + 0.03 + (current - i) * 0.006, 0.089 - Math.min(above, 7) * 0.011, go) + air * 1.7,
                mix(0, pile.z - calendar.z, go) - PAGE.h / 2,
            );
            leaf.group.rotation.set(air * 0.25, go * (0.42 - (n * 53 % 9) * 0.035), air * 0.2);
        });
    };

    /* ── 畫 ── */
    const setRatio = ([ratio, taps, samples]) => {
        const r = Math.min(ratio, devicePixelRatio || 1);
        renderer.setPixelRatio(r);
        renderer.setSize(size.w, size.h); // 一起改畫布的 CSS 大小：外框縮小的那一格，舊畫面才不會被壓扁
        lens.resize(el.width, el.height, { taps, samples });
    };
    const draw = () => {
        const { w, h, hero } = size, aspect = w / hero, { fov, fit } = world.view.camera;
        // 畫面比預設的還窄時拉遠一點，日曆才不會被左右切掉
        camera.fov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.max(1, fit / aspect)) * 180 / Math.PI;
        camera.aspect = aspect;
        camera.setViewOffset(w, hero, 0, Math.round(-rise * (h - hero) / 2), w, h);
        pose();
        const { year } = (sheets.find(s => s.p < 0.5) ?? sheets[current]).page; // 翻過年的那張掀過一半才換年份
        if (world.year !== year) { world.year = year; world.block.setYear(year); }
        renderer.shadowMap.needsUpdate = true;
        lens.draw(world.scene, camera, world.focus);
    };
    const guard = (work) => { if (dead) return; try { work(); } catch (err) { fail(err); } };
    // 停下來之後補一張細的
    const polish = () => {
        cancelAnimationFrame(still);
        still = requestAnimationFrame(() => guard(() => {
            if (raf || !world) return;
            setRatio([2, 56, 4]);
            draw();
        }));
    };
    const resting = () => !held && sheets.every(s => s.p === s.goal);

    let last = 0, pace = { sum: 0, n: 0 }, finished = null, lift = null, deadline = 0;
    const tick = (now) => guard(() => {
        const raw = last ? (now - last) / 1000 : 0, dt = Math.min(raw, 0.06); // 卡住時寧可慢慢翻，不要跳格
        last = now;
        for (const s of sheets) {
            if (s === held || s.p === s.goal) continue;
            if (s.wait > 0) { s.wait -= dt; continue; }
            const step = dt / s.time;
            s.p = s.goal > s.p ? Math.min(s.goal, s.p + step) : Math.max(s.goal, s.p - step);
        }
        if (lift) {
            if (lift.t < lift.from && lift.t + dt >= lift.from) on.landing?.();
            lift.t += dt;
            rise = 1 - smooth((lift.t - lift.from) / lift.time);
            if (lift.t >= lift.from + lift.time) lift = null;
        }
        draw();
        // 前幾格要編譯材質，一定慢，不算
        if (raw && ++pace.n > 4) pace.sum += raw;
        if (pace.n === 20) {
            if (pace.sum / 16 > 0.03 && quality < MOVING.length - 1) { quality++; setRatio(MOVING[quality]); }
            pace = { sum: 0, n: 4 };
        }
        if (!resting() || lift) { raf = requestAnimationFrame(tick); return; }
        raf = 0;
        tidy();
        polish();
        const done = finished;
        finished = null;
        done?.();
    });
    const run = () => {
        if (raf || dead) return;
        last = 0;
        pace = { sum: 0, n: 0 };
        guard(() => setRatio(MOVING[quality]));
        raf = requestAnimationFrame(tick);
    };

    const lost = (e) => { e.preventDefault(); fail('lost'); };
    el.addEventListener('webglcontextlost', lost);

    const ray = new THREE.Raycaster(), top = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(0.1 + STACK)), hit = new THREE.Vector3();

    const api = {
        /** hero：日曆平常所在的區塊有多高；h 比 hero 高時，多的部分是進站時的全螢幕 */
        resize(w, h, hero) {
            if (dead || !w || !h) return;
            size = { w, h, hero };
            if (!world) return;
            guard(() => {
                if (isTall(w, hero) !== tall) { tearDown(); build(); }
                if (raf) setRatio(MOVING[quality]); else polish();
            });
        },
        /** 直接擺好某一天，不翻。pile：旁邊那疊，由舊到新 */
        async open(page, pile) {
            guard(build);
            if (dead) return;
            pile.forEach((p, i) => addSheet(p, i, 1));
            addSheet(page, pile.length, 0);
            current = pile.length;
            await inked();
            if (dead) return;
            guard(() => {
                mount.append(el);
                setRatio(MOVING[quality]);
                draw(); // 材質在這裡編譯，第一次翻才不會卡
                polish();
            });
            if (!dead) on.ready?.();
        },
        /** 進站：從 pages 第一張一路翻到最後一張，最後 0.8 秒日曆升到上半部 */
        async openFrom(pages, pile, done) {
            guard(build);
            if (dead) return;
            const skip = pile.length;
            pile.forEach((p, i) => addSheet(p, i, 1));
            pages.forEach((p, i) => addSheet(p, skip + i, 0));
            current = sheets.length - 1;
            await inked();
            if (dead) return;
            rise = 1;
            const turns = pages.length - 1, base = OPENING.start.length - turns;
            for (let i = 0; i < turns; i++) {
                const s = sheets[i + skip];
                s.goal = 1;
                s.wait = 0.35 + OPENING.start[base + i] - OPENING.start[base];
                s.time = OPENING.last[base + i];
            }
            const end = turns ? 0.35 + OPENING.start[base + turns - 1] - OPENING.start[base] + OPENING.last[base + turns - 1] : 0.6;
            lift = { t: 0, from: end - 0.8, time: 0.8 };
            finished = done;
            guard(() => {
                mount.append(el);
                setRatio(MOVING[quality]);
                draw();
            });
            if (dead) return;
            on.ready?.();
            run();
            deadline = setTimeout(api.skip, end * 1000 + 2500); // 裝置太慢就不等它慢慢翻完
        },
        /** 不想等：直接停在最後一張 */
        skip() {
            if (!lift) return;
            sheets.forEach(s => { s.p = s.goal; s.wait = 0; });
            if (lift.t < lift.from) on.landing?.();
            lift.t = Math.max(lift.t, lift.from + lift.time * 0.5);
        },
        /** 翻到某一天。before 是它的前一天（墊在旁邊那疊最上面） */
        show(page, before) {
            if (dead || !world || current < 0) return;
            const now = sheets[current];
            if (now.page.key === page.key) { // 同一天：資料晚到時補印
                if (now.page.record !== page.record || now.page.blank !== page.blank) { now.page = page; now.printed = now.leaf.print(page, loadCover, () => { if (!raf) polish(); }); }
                return;
            }
            api.go(page, before);
        },
        go(page, before) {
            const now = sheets[current];
            if (page.serial > now.page.serial) {
                now.goal = 1;
                if (sheets[current + 1]?.page.key !== page.key) {
                    sheets.splice(current + 1).forEach(drop);
                    addSheet(page, current + 1, 0);
                }
                current++;
            } else {
                if (sheets[current - 1]?.page.key === page.key) current--;
                else addSheet(page, current, 1); // 插在現在這張前面，current 不變就是它
                if (before && sheets[current - 1]?.page.key !== before.key) addSheet(before, current++, 1);
                sheets[current].goal = 0;
            }
            sheets.forEach(s => { s.time = TURN_S; s.wait = 0; if (calm) s.p = s.goal; });
            run();
        },
        /** 手指開始推（或拉）：先把紙準備好，之後用 pull 掀 */
        grab(page, before) {
            if (dead || !world || raf || calm) return false;
            const now = sheets[current], forward = page.serial > now.page.serial;
            api.go(page, before);
            held = forward ? now : sheets[current];
            held.from = held.p;
            return true;
        },
        pull(k) {
            if (held) held.p = held.from ? 1 - clamp(k) * PULL_MAX : clamp(k) * PULL_MAX;
        },
        release() { held = null; },
        /** 烘平面版底圖用（scripts/bake-desk.mjs）：鏡頭和幾張紙的位置 */
        snapshot: () => ({ camera, sheets: sheets.map(s => s.leaf.group), sign: world.block.sign, block: world.block.group }),
        /** 這個點在不在日曆上（畫布裡的座標） */
        over(x, y) {
            if (!world) return false;
            ray.setFromCamera(new THREE.Vector2(x / size.w * 2 - 1, 1 - y / size.h * 2), camera);
            if (!ray.ray.intersectPlane(top, hit)) return false;
            world.block.group.worldToLocal(hit);
            return Math.abs(hit.x) < PAGE.w / 2 && Math.abs(hit.z) < PAGE.h / 2;
        },
        dispose() {
            if (dead) return;
            dead = true;
            clearTimeout(deadline);
            cancelAnimationFrame(raf);
            cancelAnimationFrame(still);
            el.removeEventListener('webglcontextlost', lost);
            tearDown();
            [...sheets.map(s => s.leaf), ...spare].forEach(leaf => leaf.dispose());
            back.map.dispose();
            back.dispose();
            tears.dispose();
            lens.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
            el.remove();
        },
    };
    return api;
};
