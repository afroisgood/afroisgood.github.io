// 立體唱片行的房間配置、鏡頭換算、找路。座標單位是「世界單位」：角色的一格像素 = 4 單位。
// 房間是 x（左右）× z（前後）的地板，y 往下為正，牆和木箱往 -y 長高。
// 後牆一排是門口精選（新進唱片、店長精選、盲抽箱）和櫃台；往前一排一排是各年份的木箱，一排最多 PER_ROW 箱，
// 再往前是門口。木箱都面朝 +z（門口那一側），一進門就看得到每一箱的正面。

export const CRATE = { w: 110, h: 60, d: 80 };
export const COUNTER = { w: 240, h: 86, d: 84 };
export const DOOR = { w: 110, half: 30 }; // 通往別間的門：洞口寬、走進去時中心可以偏多少（3D 版用）
export const WALL_H = 230;
export const STUB_H = 26;     // 朝鏡頭那兩面牆放低後的高度
export const TILT = 36;       // 鏡頭往下看的角度
export const PERSPECTIVE = 1700;
export const PX = 4;          // 角色一格像素 = 幾個世界單位

const GAP = 18;               // 同一排木箱之間的空隙
const PER_ROW = 6;
const AISLE = 170;            // 兩排之間的走道
const SIDE = 110;             // 木箱排到牆邊留的空間
const ENTRY = 210;            // 最前面一排到門口牆之間
const BACK_GAP = 8;
const KEEPER_SPACE = 84;      // 櫃台後面站店長的空間
const KEEPER_Z = 48;          // 店長離後牆多遠：紙片人往後仰、又會轉向鏡頭，太近頭會插進牆裡
const BODY_R = 32;            // 角色離木箱、櫃台至少多遠；紙片人往後仰，太近上半身會插進去
const WALL_PAD = 46;          // 角色離牆至少多遠，一樣是為了不讓頭插進牆裡
const NAV_CELL = 20;

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/**
 * 依唱片櫃排出整間店。
 * minRows：至少留幾排的深度，不夠的排空著（3D 版拿來擺家具）；side、entry：靠牆的走道、門口留多寬（3D 版寬一點）。
 * 回傳 { w, d, crates: [{ x, z, stand }], counter, keeper, rows: [{ x, z, label, title }], start, solids }，
 * x／z 以房間中心為原點，stand 是站在這一箱前面的位置。
 */
export const layoutRoom = (crates, sections, { minRows = 0, side = SIDE, entry = ENTRY } = {}) => {
    const step = CRATE.w + GAP;
    const rowLen = (n) => n * step - GAP;
    const front = sections.find(sec => sec.id === 'front');
    const frontIdx = front ? range(front.first, front.last) : [];
    const rows = [];
    sections.forEach(sec => {
        if (sec.id === 'front') return;
        for (let i = sec.first; i <= sec.last; i += PER_ROW) {
            rows.push({ sec, indices: range(i, Math.min(sec.last, i + PER_ROW - 1)) });
        }
    });

    while (rows.length < minRows) rows.push({ sec: {}, indices: [] });

    const backLen = rowLen(frontIdx.length) + 90 + COUNTER.w;
    const w = Math.max(backLen, ...rows.map(r => rowLen(r.indices.length))) + side * 2;
    let zEdge = BACK_GAP + Math.max(CRATE.d, KEEPER_SPACE + COUNTER.d - BACK_GAP);
    const rowZ = rows.map(() => {
        zEdge += AISLE + CRATE.d;
        return zEdge - CRATE.d / 2;
    });
    const d = zEdge + entry;
    const ox = -w / 2, oz = -d / 2;

    const standOf = (x, z, depth) => ({ x, z: z + depth / 2 + 40 });
    const spots = new Array(crates.length);
    frontIdx.forEach((ci, j) => {
        const x = ox + side + j * step + CRATE.w / 2;
        const z = oz + BACK_GAP + CRATE.d / 2;
        spots[ci] = { x, z, stand: standOf(x, z, CRATE.d) };
    });
    const out = { w, d, rows: [] };
    rows.forEach((row, r) => {
        const len = Math.max(0, rowLen(row.indices.length));
        const z = oz + rowZ[r];
        row.indices.forEach((ci, j) => {
            const x = -len / 2 + j * step + CRATE.w / 2;
            spots[ci] = { x, z, stand: standOf(x, z, CRATE.d) };
        });
        // 同一年跨兩排時，兩排都掛年份吊牌
        out.rows.push({ x: 0, z: z - CRATE.d / 2, len, label: row.sec.label, title: row.sec.title });
    });

    const counter = { x: ox + w - side - COUNTER.w / 2 + 40, z: oz + KEEPER_SPACE + COUNTER.d / 2 };
    counter.stand = { x: counter.x - 40, z: counter.z + COUNTER.d / 2 + 42 };
    const keeper = { x: counter.x - 10, z: oz + KEEPER_Z };

    out.crates = spots;
    out.counter = counter;
    out.keeper = keeper;
    out.start = { x: ox + w - side, z: oz + d - 80 };
    out.solids = [
        ...spots.map(s => ({ x: s.x, z: s.z, hw: CRATE.w / 2, hd: CRATE.d / 2 })),
        { x: counter.x, z: (oz + counter.z + COUNTER.d / 2) / 2, hw: COUNTER.w / 2, hd: (counter.z + COUNTER.d / 2 - oz) / 2 },
    ];
    out.nav = buildNav(out);
    return out;
};

/** 多擺幾件會擋路的家具、在左右牆開門（3D 版用）：回傳新的房間，找路跟著重算。doors 是 [{ side: -1 | 1, z }] */
export const withSolids = (room, extra, doors = []) => {
    const out = { ...room, solids: [...room.solids, ...extra], doors, round: true };
    out.nav = buildNav(out);
    return out;
};

const inDoorway = (room, x, z) => room.doors?.some(d => x * d.side > 0 && Math.abs(z - d.z) < DOOR.half && Math.abs(x) < room.w / 2 + 20);

/** 這個位置角色站不站得下（撞到牆或木箱就不行） */
export const blockedAt = (room, x, z) => {
    if (Math.abs(z) > room.d / 2 - WALL_PAD) return true;
    if (Math.abs(x) > room.w / 2 - WALL_PAD && !inDoorway(room, x, z)) return true;
    // round（3D 版）：轉角是圓的，從家具邊邊擦過去不會卡住
    return room.solids.some(s => {
        const dx = Math.abs(x - s.x) - s.hw, dz = Math.abs(z - s.z) - s.hd;
        return dx < BODY_R && dz < BODY_R && !(room.round && dx > 0 && dz > 0 && Math.hypot(dx, dz) >= BODY_R);
    });
};

/**
 * 往 (dx, dz) 走 step 這麼遠會到哪裡：撞到就沿著邊滑；正面頂住時，旁邊不遠有路（例如門口、家具的縫）就往那邊讓一點。
 * (dx, dz) 是單位向量。
 */
export const slide = (room, at, dx, dz, step) => {
    const x = at.x + dx * step, z = at.z + dz * step;
    if (!blockedAt(room, x, z)) return { x, z };
    const alongX = Math.abs(dx) > 0.25 && !blockedAt(room, x, at.z), alongZ = Math.abs(dz) > 0.25 && !blockedAt(room, at.x, z);
    if (alongX) return { x, z: at.z };
    if (alongZ) return { x: at.x, z };
    for (let far = 8; far <= 72; far += 8) {
        for (const side of [-1, 1]) {
            const sx = -dz * side, sz = dx * side;
            let open = true;
            for (let k = 4; open && k <= far; k += 4) open = !blockedAt(room, at.x + sx * k, at.z + sz * k);
            for (let k = 4; open && k <= 28; k += 4) open = !blockedAt(room, at.x + sx * far + dx * k, at.z + sz * far + dz * k);
            const n = Math.min(step, far);
            if (open && !blockedAt(room, at.x + sx * n, at.z + sz * n)) return { x: at.x + sx * n, z: at.z + sz * n };
        }
    }
    return { x: at.x, z: at.z };
};

const buildNav = (room) => {
    const nx = Math.ceil(room.w / NAV_CELL);
    const nz = Math.ceil(room.d / NAV_CELL);
    const free = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
            const { x, z } = cellCenter(room, i, j);
            free[j * nx + i] = blockedAt(room, x, z) ? 0 : 1;
        }
    }
    return { nx, nz, free };
};

const cellCenter = (room, i, j) => ({ x: -room.w / 2 + (i + 0.5) * NAV_CELL, z: -room.d / 2 + (j + 0.5) * NAV_CELL });
const cellOf = (room, x, z) => ({
    i: Math.max(0, Math.min(room.nav.nx - 1, Math.floor((x + room.w / 2) / NAV_CELL))),
    j: Math.max(0, Math.min(room.nav.nz - 1, Math.floor((z + room.d / 2) / NAV_CELL))),
});

/** 離 (x, z) 最近、站得下的位置（點到木箱上、牆外時用） */
export const nearestFree = (room, x, z) => {
    if (!blockedAt(room, x, z)) return { x, z };
    const { nx, nz, free } = room.nav;
    let best = null, bestD = Infinity;
    for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
            if (!free[j * nx + i]) continue;
            const c = cellCenter(room, i, j);
            const dd = (c.x - x) ** 2 + (c.z - z) ** 2;
            if (dd < bestD) { bestD = dd; best = c; }
        }
    }
    return best || { x: room.start.x, z: room.start.z };
};

const clearLine = (room, a, b) => {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.ceil(len / 8);
    for (let k = 1; k < n; k++) {
        if (blockedAt(room, a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n)) return false;
    }
    return true;
};

/** 從 from 走到 to 的路線（不含起點的轉折點）；到不了就回傳 null */
export const findPath = (room, from, to) => {
    const goal = nearestFree(room, to.x, to.z);
    if (clearLine(room, from, goal)) return [goal];
    const { nx, nz, free } = room.nav;
    const s = cellOf(room, from.x, from.z);
    const g = cellOf(room, goal.x, goal.z);
    const start = s.j * nx + s.i, end = g.j * nx + g.i;
    const cost = new Float32Array(nx * nz).fill(Infinity);
    const prev = new Int32Array(nx * nz).fill(-1);
    const open = [start];
    cost[start] = 0;
    const h = (c) => Math.hypot((c % nx) - g.i, Math.floor(c / nx) - g.j);
    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (open.length) {
        let bi = 0;
        for (let k = 1; k < open.length; k++) if (cost[open[k]] + h(open[k]) < cost[open[bi]] + h(open[bi])) bi = k;
        const cur = open.splice(bi, 1)[0];
        if (cur === end) break;
        const ci = cur % nx, cj = Math.floor(cur / nx);
        for (const [di, dj] of DIRS) {
            const ni = ci + di, nj = cj + dj;
            if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
            const nb = nj * nx + ni;
            // 起點那格可能貼著木箱，算它可以走
            if (!free[nb] && nb !== end) continue;
            if (di && dj && (!free[cj * nx + ni] || !free[nj * nx + ci])) continue; // 不切牆角
            const c = cost[cur] + (di && dj ? Math.SQRT2 : 1);
            if (c < cost[nb]) {
                if (cost[nb] === Infinity) open.push(nb);
                cost[nb] = c;
                prev[nb] = cur;
            }
        }
    }
    if (start !== end && prev[end] < 0) return null;
    const cells = [];
    for (let c = end; c !== start && c >= 0; c = prev[c]) cells.unshift(c);
    const pts = cells.map(c => cellCenter(room, c % nx, Math.floor(c / nx)));
    pts[pts.length - 1] = goal;
    if (!pts.length) pts.push(goal);
    // 拉直：看得到的轉折點就直接走過去
    const path = [];
    let from0 = from;
    let k = 0;
    while (k < pts.length) {
        let far = k;
        for (let m = pts.length - 1; m > k; m--) {
            if (clearLine(room, from0, pts[m])) { far = m; break; }
        }
        path.push(pts[far]);
        from0 = pts[far];
        k = far + 1;
    }
    return path;
};

/** view 是第幾個視角（整數，可以一直往同方向轉），換成鏡頭繞 y 軸轉的角度 */
export const viewAngle = (view) => -45 + view * 90;

/** 螢幕上的「往裡面」「往右」對應到地板上的方向 */
export const viewAxes = (deg) => {
    const t = deg * Math.PI / 180;
    return { away: [Math.sin(t), -Math.cos(t)], right: [Math.cos(t), Math.sin(t)] };
};

/** 四面牆（後、左、右、前）哪幾面背對鏡頭、要立起來；朝鏡頭的放低才看得到店裡 */
export const tallWalls = (deg) => {
    const t = deg * Math.PI / 180;
    const cam = [-Math.sin(t), Math.cos(t)];
    return [[0, 1], [1, 0], [-1, 0], [0, -1]].map(n => n[0] * cam[0] + n[1] * cam[1] > 0.02);
};

/** 鏡頭：{ x, y, z, rot, k }，對應 CSS 的 scale3d(k) rotateX(-TILT) rotateY(rot) translate3d(-x, -y, -z) */
export const cameraTransform = (cam) =>
    `scale3d(${cam.k}, ${cam.k}, ${cam.k}) rotateX(${-TILT}deg) rotateY(${cam.rot.toFixed(2)}deg) translate3d(${(-cam.x).toFixed(2)}px, ${(-cam.y).toFixed(2)}px, ${(-cam.z).toFixed(2)}px)`;

const rad = (deg) => deg * Math.PI / 180;

/** 世界座標 → 畫面座標（以鏡頭中心為原點） */
export const project = (cam, p) => {
    let x = p.x - cam.x, y = p.y - cam.y, z = p.z - cam.z;
    const a = rad(cam.rot);
    [x, z] = [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
    const b = rad(-TILT);
    [y, z] = [y * Math.cos(b) - z * Math.sin(b), y * Math.sin(b) + z * Math.cos(b)];
    x *= cam.k; y *= cam.k; z *= cam.k;
    const f = PERSPECTIVE / (PERSPECTIVE - z);
    return { x: x * f, y: y * f };
};

// 鏡頭座標的點換回世界座標（project 的反向，不含透視）
const unview = (cam, [x, y, z]) => {
    x /= cam.k; y /= cam.k; z /= cam.k;
    const b = rad(TILT);
    [y, z] = [y * Math.cos(b) - z * Math.sin(b), y * Math.sin(b) + z * Math.cos(b)];
    const a = rad(-cam.rot);
    [x, z] = [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
    return { x: x + cam.x, y: y + cam.y, z: z + cam.z };
};

/** 畫面上的一點（以鏡頭中心為原點）點到地板的哪裡 */
export const floorAt = (cam, sx, sy) => {
    const eye = unview(cam, [0, 0, PERSPECTIVE]);
    const onScreen = unview(cam, [sx, sy, 0]);
    const dy = onScreen.y - eye.y;
    if (Math.abs(dy) < 1e-6) return null;
    const t = -eye.y / dy;
    if (t <= 0) return null;
    return { x: eye.x + (onScreen.x - eye.x) * t, z: eye.z + (onScreen.z - eye.z) * t };
};

/** 鏡頭對準房間中心、縮放 k 時，整間店在畫面上佔的範圍（以畫面中心為原點） */
export const roomExtent = (room, rot, camY, k = 1) => {
    const cam = { x: 0, y: camY, z: 0, rot, k };
    const tall = tallWalls(rot); // 後、左、右、前
    const xs = [], ys = [];
    [-1, 1].forEach(sx => [-1, 1].forEach(sz => {
        // 牆角的高度：相鄰兩面牆有一面立著就算高牆
        const high = tall[sx < 0 ? 1 : 2] || tall[sz < 0 ? 0 : 3];
        [0, -(high ? WALL_H : STUB_H)].forEach(y => {
            const p = project(cam, { x: sx * room.w / 2, y, z: sz * room.d / 2 });
            xs.push(p.x); ys.push(p.y);
        });
    }));
    return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};
