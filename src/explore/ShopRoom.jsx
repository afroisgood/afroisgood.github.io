// 唱片行店內（立體版）：像掀開屋頂的娃娃屋，斜斜往下看整間店。
// 後牆是門口精選的木箱和櫃台（店長、唱盤），往前一排一排是各年份的木箱，最前面是門口。
// 角色和店長是像素圖，像紙片一樣立在 3D 場景裡、一直面向鏡頭；視角可以轉 90 度，朝鏡頭那兩面牆會放低。
// 方向鍵照畫面方向走路；點地板、點木箱，角色會自己繞過障礙走過去；「店內導覽」選一個地方就跑過去。
// 版面、找路、鏡頭換算在 roomLayout.js；這裡只管畫和操作。
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PixelSprite } from './PixelSprite';
import { PixelCover } from './PixelCover';
import { SHOPKEEPER, SPRITE_W as SPRITE_COLS, SPRITE_H as SPRITE_ROWS } from './sprites';
import { coverSrc, crateSections } from './crates';
import { useWalkCycle } from './useWalkCycle';
import {
    CRATE, COUNTER, WALL_H, STUB_H, PERSPECTIVE, PX,
    layoutRoom, blockedAt, nearestFree, findPath, viewAngle, viewAxes, tallWalls,
    cameraTransform, project, floorAt, roomExtent,
} from './roomLayout';

const SPEED = 340;          // 每秒走幾個世界單位
const RUSH_SECONDS = 0.9;   // 用店內導覽時，再遠也大約這麼久跑到
const CAM_Y = -60;          // 鏡頭對準離地多高的地方
const REACH = 62;           // 離木箱前的站位多近，算站在木箱前
const LEAN = 18;            // 紙片人往後仰一點，從上面看才不會太扁
const KEEPER_LIFT = 40;     // 店長站在櫃台後面的踏台上
const SPRITE_W = SPRITE_COLS * PX;
const SPRITE_H = SPRITE_ROWS * PX;
const REC = 92;             // 木箱裡唱片的大小

const SLEEVES = ['#2f4a5c', '#c8a048', '#7a3b2e', '#d9cbb4', '#3d5a40', '#b4513a', '#5b4a6e'];
const WOOD = { front: '#8a5a3a', side: '#6b4630', back: '#4a2f22', top: '#8a5a3a' };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const prefersReducedMotion = () => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

// 視窗多大、從哪個視角看 → 縮放多少，和這時整間店在畫面上的範圍（鏡頭一直對著房間中心，移動畫面只靠平移）
const fitCamera = (room, view, vw, vh) => {
    const rot = viewAngle(view);
    let k = 1;
    for (let i = 0; i < 3; i++) {
        const e = roomExtent(room, rot, CAM_Y, k);
        k *= Math.min((vw * 0.92) / e.w, (vh * 0.9) / e.h);
    }
    k = clamp(k, vw < 560 ? 0.58 : 0.6, 0.95);
    return { rot, k, e: roomExtent(room, rot, CAM_Y, k), vw, vh };
};

// 畫面要對準哪裡：這個方向放得下整間店就置中不動；放不下就跟著角色，但不讓店外的空地露出來
const PAN_PAD = 16;
const panAxis = (p, lo, hi, size) => {
    if (hi - lo + PAN_PAD * 2 <= size) return (lo + hi) / 2;
    return clamp(p, lo - PAN_PAD + size / 2, hi + PAN_PAD - size / 2);
};

const CAM_EPS = { rot: 0.02, k: 0.0005, ox: 0.1, oy: 0.1 };

// 走一格時間 dt：先移動角色（按著方向鍵就照畫面方向走，撞到東西沿邊滑；不然照路線走），再讓鏡頭追上去。
// 回傳這一格有沒有走到目的地（走到了就回傳要接著做的事）
const stepSim = (s, dt) => {
    const { room } = s;
    let { x, z } = s.pos;
    let arrived = null;
    const h = s.hold;
    const f = (h.up ? 1 : 0) - (h.down ? 1 : 0);
    const r = (h.right ? 1 : 0) - (h.left ? 1 : 0);
    const axes = viewAxes(viewAngle(s.view));
    const holding = s.enabled && (f || r);
    if (holding) {
        s.path = null;
        const mx = axes.away[0] * f + axes.right[0] * r;
        const mz = axes.away[1] * f + axes.right[1] * r;
        const len = Math.hypot(mx, mz);
        const nx = x + (mx / len) * SPEED * dt;
        const nz = z + (mz / len) * SPEED * dt;
        if (!blockedAt(room, nx, nz)) { x = nx; z = nz; }
        else if (!blockedAt(room, nx, z)) x = nx;
        else if (!blockedAt(room, x, nz)) z = nz;
    } else if (s.path) {
        const { pts } = s.path;
        let budget = s.path.speed * dt;
        while (budget > 0 && pts.length) {
            const t = pts[0];
            const dd = Math.hypot(t.x - x, t.z - z);
            if (dd <= budget) { x = t.x; z = t.z; budget -= dd; pts.shift(); }
            else { x += ((t.x - x) / dd) * budget; z += ((t.z - z) / dd) * budget; budget = 0; }
        }
        if (!pts.length) { arrived = s.path.then || (() => {}); s.path = null; }
    }
    const dx = x - s.pos.x, dz = z - s.pos.z;
    s.moving = Math.abs(dx) + Math.abs(dz) > 0.01;
    if (s.moving) {
        // 往畫面裡面走就看到背影；左右決定臉朝哪邊
        const away = dx * axes.away[0] + dz * axes.away[1];
        const right = dx * axes.right[0] + dz * axes.right[1];
        s.back = away > Math.abs(right) * 0.7;
        if (Math.abs(right) > 0.01) s.facing = right > 0 ? 1 : -1;
        s.pos = { x, z };
    }

    let settled = true;
    if (s.fit) {
        const { fit } = s;
        const p = project({ x: 0, y: CAM_Y, z: 0, rot: fit.rot, k: fit.k }, { x: s.pos.x, y: -SPRITE_H / 2, z: s.pos.z });
        const tgt = { rot: fit.rot, k: fit.k, ox: -panAxis(p.x, fit.e.left, fit.e.right, fit.vw), oy: -panAxis(p.y, fit.e.top, fit.e.bottom, fit.vh) };
        const a = s.reduced || s.snapCam ? 1 : 1 - Math.exp(-dt * 6);
        s.snapCam = false;
        const cam = { ...s.cam };
        Object.keys(tgt).forEach(key => {
            const d = tgt[key] - cam[key];
            if (Math.abs(d) > CAM_EPS[key]) { cam[key] += d * a; settled = false; }
            else cam[key] = tgt[key];
        });
        s.cam = cam;
    }
    s.active = holding || Boolean(s.path) || s.moving || !settled;
    return arrived;
};

// 角色和鏡頭：只有在動的時候才跑 requestAnimationFrame
const useRoomMotion = (room, enabled, size) => {
    const [view, setView] = useState(0);
    const [snap, setSnap] = useState(() => ({
        pos: { x: room.start.x, z: room.start.z },
        facing: -1,
        back: false,
        moving: false,
        cam: { x: 0, y: CAM_Y, z: 0, rot: viewAngle(0), k: 0.6, ox: 0, oy: 0 },
    }));
    const sim = useRef({
        room, view: 0, enabled,
        pos: { x: room.start.x, z: room.start.z }, facing: -1, back: false, moving: false,
        cam: { x: 0, y: CAM_Y, z: 0, rot: viewAngle(0), k: 0.6, ox: 0, oy: 0 },
        fit: null, snapCam: false, reduced: false,
        hold: {}, path: null, active: false, raf: 0,
    });

    const kick = useCallback(() => {
        const s = sim.current;
        if (s.raf) return;
        let last = performance.now();
        const frame = (now) => {
            const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
            last = now;
            const arrived = stepSim(s, dt);
            setSnap({ pos: s.pos, facing: s.facing, back: s.back, moving: s.moving, cam: s.cam });
            s.raf = s.active ? requestAnimationFrame(frame) : 0;
            arrived?.();
        };
        s.raf = requestAnimationFrame(frame);
    }, []);

    useEffect(() => {
        const s = sim.current;
        return () => { cancelAnimationFrame(s.raf); s.raf = 0; };
    }, []);

    // 打開唱片櫃、跟店長說話、進沉浸模式時停下來，免得放開按鍵的事件沒收到而一直走
    useEffect(() => {
        const s = sim.current;
        s.enabled = enabled;
        if (!enabled) { s.hold = {}; s.path = null; }
    }, [enabled]);

    // 換視角、視窗大小變了、唱片櫃變多了：重算鏡頭；第一次直接到位，之後慢慢轉過去
    useEffect(() => {
        const s = sim.current;
        s.room = room;
        s.view = view;
        if (blockedAt(room, s.pos.x, s.pos.z)) s.pos = nearestFree(room, s.pos.x, s.pos.z);
        if (!size.w || !size.h) return;
        if (!s.fit) s.snapCam = true;
        s.fit = fitCamera(room, view, size.w, size.h);
        s.reduced = prefersReducedMotion();
        kick();
    }, [room, view, size.w, size.h, kick]);

    const hold = useCallback((dir, on) => {
        const s = sim.current;
        s.hold = { ...s.hold, [dir]: on };
        if (on) kick();
    }, [kick]);

    const releaseAll = useCallback(() => { sim.current.hold = {}; }, []);

    // rush：店內導覽用，路再遠也差不多 RUSH_SECONDS 秒跑到；減少動態效果時直接到
    const walkTo = useCallback((to, then = null, { rush = false } = {}) => {
        const s = sim.current;
        const pts = findPath(s.room, s.pos, to);
        if (!pts) return;
        let len = 0;
        pts.reduce((a, b) => { len += Math.hypot(b.x - a.x, b.z - a.z); return b; }, s.pos);
        const speed = !rush ? SPEED
            : prefersReducedMotion() ? Infinity
            : Math.max(SPEED, len / RUSH_SECONDS);
        s.path = { pts, then, speed };
        kick();
    }, [kick]);

    const turn = useCallback((d) => setView(v => v + d), []);

    return { ...snap, view, hold, releaseAll, walkTo, turn };
};

// 畫成方格的圓：黑膠唱片
const PixelDisc = ({ size, label }) => {
    const r = size / 2;
    const rows = [];
    for (let y = 0; y < size; y++) {
        const dy = y + 0.5 - r;
        const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
        if (half > 0) rows.push(<rect key={y} x={r - half} y={y} width={half * 2} height={1} fill="#1c1410" />);
    }
    return (
        <svg width="100%" height="100%" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" aria-hidden="true">
            {rows}
            <rect x={r - 6} y={r - 1} width={3} height={1} fill="#3a3430" />
            <rect x={r + 3} y={r} width={3} height={1} fill="#3a3430" />
            <rect x={r - 2} y={r - 2} width={4} height={4} fill={label} />
            <rect x={r - 0.5} y={r - 0.5} width={1} height={1} fill="#1c1410" />
        </svg>
    );
};

// 一片平面：左上角放在 transform 指定的位置
const Plane = ({ w, h, t, className = '', style, children }) => (
    <div className={'room-plane ' + className} style={{ width: w, height: h, transform: t, ...style }}>{children}</div>
);

// 長方體：底面中心在 (x, z)、離地 lift，正面朝 +z（門口那一側）；front 可以換成按鈕
const Box = ({ x, z, w, h, d, lift = 0, colors, top = false, front }) => {
    const y0 = -lift - h, x0 = x - w / 2, z0 = z - d / 2;
    const T = (px, pz, r = '') => `translate3d(${px}px, ${y0}px, ${pz}px)${r}`;
    return (
        <>
            <Plane w={w} h={h} t={T(x0, z0)} style={{ background: colors.back }} />
            <Plane w={d} h={h} t={T(x0, z0 + d, ' rotateY(90deg)')} style={{ background: colors.side }} />
            <Plane w={d} h={h} t={T(x0 + w, z0 + d, ' rotateY(90deg)')} style={{ background: colors.side }} />
            {top && <Plane w={w} h={d} t={T(x0, z0, ' rotateX(90deg)')} style={{ background: colors.top }} />}
            {front ? front(T(x0, z0 + d)) : <Plane w={w} h={h} t={T(x0, z0 + d)} style={{ background: colors.front }} />}
        </>
    );
};

// 牆、地板、木箱、櫃台、店長、吊牌：角色走動時不用重畫，所以包成 memo。
// rot 是目標視角：紙片和吊牌靠 CSS 補間轉過去，牆的高低用透明度切換
const RoomScenery = memo(({ room, crates, rot, nearIdx, onCrateClick, onCrateFocus, onKeeperClick, nowPlaying, isVinylSpinning }) => {
    const { w, d, counter, keeper } = room;
    const hw = w / 2, hd = d / 2;
    const tall = tallWalls(rot); // 後、左、右、前
    const show = (i) => ({ opacity: tall[i] ? 1 : 0 });
    // 面向鏡頭的紙片：以中心（或腳底）為軸轉
    const bill = (x, y, z, extra = '') => `translate3d(${x}px, ${y}px, ${z}px) rotateY(${-rot}deg)${extra}`;

    const walls = [
        { len: w, t: (h) => `translate3d(${-hw}px, ${-h}px, ${-hd}px)` },
        { len: d, t: (h) => `translate3d(${-hw}px, ${-h}px, ${hd}px) rotateY(90deg)` },
        { len: d, t: (h) => `translate3d(${hw}px, ${-h}px, ${hd}px) rotateY(90deg)` },
        { len: w, t: (h) => `translate3d(${-hw}px, ${-h}px, ${hd}px)` },
    ];

    // 門口精選那幾箱的左右範圍：霓虹招牌掛在它們正上方的後牆
    const frontSpots = room.crates.filter((_, i) => crates[i].section === 'front');
    const signL = frontSpots.length ? Math.min(...frontSpots.map(s => s.x)) - CRATE.w / 2 : -hw + 110;
    const signR = frontSpots.length ? Math.max(...frontSpots.map(s => s.x)) + CRATE.w / 2 : signL + 360;
    const lastZ = Math.max(counter.z, ...room.crates.map(s => s.z));
    // 吊燈照在地板上的光：每條走道中間一圈
    const pools = [counter.z + COUNTER.d / 2 + 70, ...room.rows.map(row => row.z + CRATE.d + 85)].filter(z => z < hd - 40);
    const winZ = -hd + 300;     // 左牆窗戶（往 -z 延伸 150）
    const posterZ = Math.min(hd - 40, -hd + 470);
    const posters = (crates[0]?.records || []).slice(0, 2);
    const tableX = counter.x - 52;
    const deckTop = -COUNTER.h - 14;

    return (
        <>
            <Plane w={w} h={d} className="room-floor" t={`translate3d(${-hw}px, 0px, ${-hd}px) rotateX(90deg)`} />
            {pools.map(z => (
                <Plane key={'pool' + z} w={Math.min(560, w - 120)} h={220} className="room-pool" t={`translate3d(${-Math.min(560, w - 120) / 2}px, -1px, ${z - 110}px) rotateX(90deg)`} />
            ))}
            <Plane w={150} h={60} className="room-mat shop-pixel-text" t={`translate3d(${room.start.x - 75}px, -1px, ${Math.min(hd - 70, lastZ + CRATE.d / 2 + 100)}px) rotateX(90deg)`}>WELCOME</Plane>
            <Plane w={260} h={190} className="room-sunlight" style={show(1)} t={`translate3d(${-hw}px, -1.5px, ${winZ - 140}px) rotateX(90deg)`} />

            {walls.map((wall, i) => (
                <Fragment key={'wall' + i}>
                    <Plane w={wall.len} h={WALL_H} className="room-wall" style={show(i)} t={wall.t(WALL_H)} />
                    <Plane w={wall.len} h={STUB_H} className="room-wall-stub" style={{ opacity: tall[i] ? 0 : 1 }} t={wall.t(STUB_H)} />
                </Fragment>
            ))}

            {/* 後牆：門口精選上方的霓虹招牌 */}
            <Plane w={signR - signL} h={54} className="room-neon shop-pixel-text" style={show(0)} t={`translate3d(${signL}px, -206px, ${-hd + 2}px)`}>JAZZ 365 RECORDS</Plane>
            {/* 左牆：窗戶、斜斜灑進來的光、兩張唱片海報 */}
            <Plane w={150} h={96} className="room-window" style={show(1)} t={`translate3d(${-hw + 2}px, -200px, ${winZ}px) rotateY(90deg)`} />
            <Plane w={150} h={240} className="room-sunbeam" style={{ opacity: tall[1] ? 0.85 : 0 }} t={`translate3d(${-hw + 3}px, -104px, ${winZ}px) rotateY(90deg) rotateX(52deg)`} />
            {posters.map((rec, j) => (
                <PixelCover
                    key={'poster' + j}
                    src={coverSrc(rec)}
                    res={16}
                    size={84}
                    fallback={SLEEVES[j + 2]}
                    className="room-plane room-poster"
                    style={{ ...show(1), transform: `translate3d(${-hw + 2}px, ${-190 + j * 12}px, ${posterZ + j * 120}px) rotateY(90deg)` }}
                />
            ))}
            {/* 右牆靠門口：店門和 OPEN 牌 */}
            <Plane w={100} h={170} className="room-door" style={show(2)} t={`translate3d(${hw - 2}px, -170px, ${hd - 250}px) rotateY(-90deg)`}>
                <span className="room-door__open shop-pixel-text">OPEN</span>
            </Plane>

            {/* 木箱：每箱插三張，最前面那張是箱子裡第一張的像素封面（盲抽箱是問號） */}
            {room.crates.map((spot, i) => {
                const crate = crates[i];
                const near = nearIdx === i;
                return (
                    <Fragment key={crate.id}>
                        {[2, 1, 0].map(slot => {
                            const zc = spot.z + CRATE.d / 2 - 18 - slot * 17;
                            const t = `translate3d(${spot.x - REC / 2 + [0, -7, 6][slot]}px, -12px, ${zc}px) rotateX(${14 + slot * 3}deg) translateY(${-REC}px)`;
                            if (slot === 0 && !crate.shuffle) {
                                return (
                                    <PixelCover
                                        key={slot}
                                        src={coverSrc(crate.records[0])}
                                        res={12}
                                        size={REC}
                                        fallback={SLEEVES[(i + 1) % SLEEVES.length]}
                                        className="room-plane room-rec"
                                        style={{ transform: t }}
                                    />
                                );
                            }
                            return slot === 0 ? (
                                <Plane key={slot} w={REC} h={REC} className="room-rec room-rec--mystery shop-pixel-text" t={t}>?</Plane>
                            ) : (
                                <Plane key={slot} w={REC} h={REC} className="room-rec room-rec--sleeve" t={t} style={{ background: SLEEVES[(i + slot * 3) % SLEEVES.length] }} />
                            );
                        })}
                        <Box
                            x={spot.x} z={spot.z} w={CRATE.w} h={CRATE.h} d={CRATE.d} colors={WOOD}
                            front={(t) => (
                                <button
                                    type="button"
                                    className={'room-plane room-crate' + (near ? ' room-crate--near' : '')}
                                    style={{ width: CRATE.w, height: CRATE.h, transform: t }}
                                    onClick={(e) => { e.stopPropagation(); onCrateClick(i); }}
                                    onFocus={() => onCrateFocus(i)}
                                    aria-label={`${crate.title}，${crate.records.length} 張`}
                                >
                                    <span className="shop-pixel-text room-crate__label">{crate.label}</span>
                                    <span className="shop-pixel-text room-crate__sub">{crate.sub}</span>
                                </button>
                            )}
                        />
                    </Fragment>
                );
            })}

            {/* 每排木箱上方吊一塊年份牌 */}
            {room.rows.map((row, j) => (
                <Plane
                    key={'row' + j}
                    w={140} h={46}
                    className="room-bill room-plaque shop-pixel-text"
                    style={{ transformOrigin: '50% 50%' }}
                    t={bill(row.x - 70, -196, row.z + CRATE.d / 2)}
                >
                    {row.label}
                </Plane>
            ))}

            {/* 櫃台：唱盤、喇叭；店長站在後面的踏台上 */}
            <Box x={keeper.x} z={keeper.z} w={64} h={KEEPER_LIFT} d={40} colors={{ front: '#3a2619', side: '#2a1a12', back: '#2a1a12', top: '#4a2f22' }} top />
            <button
                type="button"
                className="room-plane room-bill room-keeper"
                style={{
                    width: SPRITE_W, height: SPRITE_H, transformOrigin: '50% 100%',
                    transform: bill(keeper.x - SPRITE_W / 2, -SPRITE_H - KEEPER_LIFT, keeper.z, ` rotateX(${LEAN}deg)`),
                }}
                onClick={(e) => { e.stopPropagation(); onKeeperClick(); }}
                aria-label="跟店長說話"
            >
                <PixelSprite character={SHOPKEEPER} scale={PX} />
            </button>
            <Box
                x={counter.x} z={counter.z} w={COUNTER.w} h={COUNTER.h} d={COUNTER.d} top
                colors={{ front: '', side: '#4a2f22', back: '#3a2619', top: '#8a5a3a' }}
                front={(t) => <Plane w={COUNTER.w} h={COUNTER.h} className="room-counter" t={t} />}
            />
            <Box x={tableX} z={counter.z - 4} w={96} h={14} d={70} lift={COUNTER.h} top colors={{ front: '#2a2420', side: '#1c1816', back: '#1c1816', top: '#3a3430' }} />
            <Plane
                w={60} h={60}
                className={'room-disc' + (isVinylSpinning ? ' shop-turntable--spinning' : '')}
                t={`translate3d(${tableX - 40}px, ${deckTop - 1}px, ${counter.z - 34}px) rotateX(90deg)`}
            >
                <PixelDisc size={20} label={isVinylSpinning ? '#c8a048' : '#7a3b2e'} />
            </Plane>
            <Plane w={5} h={46} className="room-arm" t={`translate3d(${tableX + 34}px, ${deckTop - 3}px, ${counter.z - 30}px) rotateX(90deg) rotateZ(14deg)`} />
            <Box x={counter.x + 82} z={counter.z - 8} w={46} h={62} d={40} lift={COUNTER.h} top colors={{ front: '#2a2420', side: '#1c1816', back: '#1c1816', top: '#3a3430' }}
                front={(t) => <Plane w={46} h={62} className="room-speaker" t={t} />}
            />

            {/* 櫃台上方吊著的 NOW PLAYING 牌：要離後牆超過半塊牌子寬，轉向鏡頭時才不會插進牆裡 */}
            <div
                className="room-plane room-bill room-nowplaying"
                style={{ width: 230, height: 84, transformOrigin: '50% 50%', transform: bill(counter.x - 125, -276, counter.z) }}
            >
                <span className="shop-pixel-text room-nowplaying__label">{nowPlaying ? 'NOW PLAYING' : 'ON THE DECK'}</span>
                {nowPlaying ? (
                    <span className="shop-nowplaying__row">
                        <PixelCover src={coverSrc(nowPlaying)} res={10} size={40} />
                        <span className="shop-nowplaying__text room-nowplaying__text">{nowPlaying.album}</span>
                    </span>
                ) : (
                    <span className="shop-nowplaying__text room-nowplaying__text">挑一張放上唱盤</span>
                )}
            </div>
        </>
    );
});
RoomScenery.displayName = 'RoomScenery';

export const ShopRoom = ({ character, crates, enabled, onOpenCrate, onTalk, onChangeCharacter, nowPlaying, isVinylSpinning }) => {
    const viewportRef = useRef(null);
    const [size, setSize] = useState({ w: 0, h: 0 });
    const sections = useMemo(() => crateSections(crates), [crates]);
    const room = useMemo(() => layoutRoom(crates, sections), [crates, sections]);
    const [guideWanted, setGuideOpen] = useState(false);
    const guideOpen = guideWanted && enabled; // 打開唱片櫃、進沉浸模式時先收起來
    const guideRef = useRef(null);
    const walking = enabled && !guideOpen;

    const { pos, facing, back, moving, cam, view, hold, releaseAll, walkTo, turn } = useRoomMotion(room, walking, size);
    const frame = useWalkCycle(moving);
    const rot = viewAngle(view);

    useEffect(() => {
        const el = viewportRef.current;
        if (!el) return;
        const ro = new ResizeObserver(([entry]) => {
            const { width, height } = entry.contentRect;
            setSize(prev => (prev.w === width && prev.h === height ? prev : { w: width, h: height }));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // 站在哪一箱前面、是不是在櫃台前
    let nearIdx = -1;
    let best = REACH;
    room.crates.forEach((spot, i) => {
        const dd = Math.hypot(pos.x - spot.stand.x, pos.z - spot.stand.z);
        if (dd < best) { best = dd; nearIdx = i; }
    });
    const nearCrate = nearIdx >= 0 ? crates[nearIdx] : null;
    const atCounter = !nearCrate && Math.hypot(pos.x - room.counter.stand.x, pos.z - room.counter.stand.z) < REACH + 10;
    let closest = 0;
    room.crates.forEach((spot, i) => {
        const c = room.crates[closest];
        if (Math.hypot(pos.x - spot.x, pos.z - spot.z) < Math.hypot(pos.x - c.x, pos.z - c.z)) closest = i;
    });
    const hereSection = sections.find(sec => closest >= sec.first && closest <= sec.last);
    const atDoor = pos.z > Math.max(...room.crates.map(s => s.z)) + CRATE.d / 2 + 70;

    // Enter 要做的事放在 ref 裡，鍵盤的監聽就不用一直重掛
    const actRef = useRef(null);
    useEffect(() => {
        actRef.current = nearCrate ? () => onOpenCrate(nearCrate) : atCounter ? onTalk : null;
    });

    // 用滑鼠按過的按鈕（切換到唱片行、轉視角…）會留著焦點，這時 Enter 要留給眼前的木箱或店長；
    // 只有用 Tab 移到按鈕上，Enter 才是按那顆按鈕。點滑鼠或開始走路就重新算
    const tabbedRef = useRef(false);
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Tab') tabbedRef.current = true; };
        const onPointerDown = () => { tabbedRef.current = false; };
        window.addEventListener('keydown', onKey);
        window.addEventListener('pointerdown', onPointerDown);
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('pointerdown', onPointerDown);
        };
    }, []);

    // 店內導覽：點選單外面或按 Esc 收起來
    useEffect(() => {
        if (!guideOpen) return;
        const onPointerDown = (e) => { if (!guideRef.current?.contains(e.target)) setGuideOpen(false); };
        const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); setGuideOpen(false); } };
        document.addEventListener('pointerdown', onPointerDown);
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            window.removeEventListener('keydown', onKey);
        };
    }, [guideOpen]);

    const rushTo = (to) => {
        setGuideOpen(false);
        walkTo(to, null, { rush: true });
    };
    const guidePlaces = [
        { key: 'counter', title: '櫃台', sub: '店長、唱盤', to: room.counter.stand },
        ...sections.flatMap(sec => sec.id === 'front'
            ? crates.slice(sec.first, sec.last + 1).map((crate, j) => ({ key: crate.id, title: crate.title, sub: `${crate.records.length} 張`, to: room.crates[sec.first + j].stand }))
            : [{
                key: 'sec-' + sec.id,
                title: sec.title,
                sub: `${sec.last - sec.first + 1} 箱 · ${crates.slice(sec.first, sec.last + 1).reduce((n, c) => n + c.records.length, 0)} 張`,
                to: room.crates[sec.first].stand,
            }]),
    ];

    // 鍵盤：方向鍵／WASD 照畫面方向走，Enter 翻眼前的木箱（在櫃台前就是跟店長說話），Q／E 轉視角
    useEffect(() => {
        if (!walking) return;
        const DIRS = {
            ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down',
            ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right',
        };
        const onDown = (e) => {
            if (isTyping(document.activeElement) || e.metaKey || e.ctrlKey || e.altKey) return;
            const dir = DIRS[e.key];
            if (dir) { e.preventDefault(); tabbedRef.current = false; hold(dir, true); return; }
            if (e.key === 'Enter') {
                if (tabbedRef.current && e.target.closest?.('button, a')) return;
                const act = actRef.current;
                if (act) { e.preventDefault(); act(); }
            } else if (!e.repeat && (e.key === 'q' || e.key === 'Q')) turn(-1);
            else if (!e.repeat && (e.key === 'e' || e.key === 'E')) turn(1);
        };
        const onUp = (e) => {
            const dir = DIRS[e.key];
            if (dir) hold(dir, false);
        };
        window.addEventListener('keydown', onDown);
        window.addEventListener('keyup', onUp);
        window.addEventListener('blur', releaseAll);
        return () => {
            window.removeEventListener('keydown', onDown);
            window.removeEventListener('keyup', onUp);
            window.removeEventListener('blur', releaseAll);
            releaseAll();
        };
    }, [walking, hold, releaseAll, turn]);

    const handleCrateClick = useCallback((i) => walkTo(room.crates[i].stand, () => onOpenCrate(crates[i])), [walkTo, room, crates, onOpenCrate]);
    // 用 Tab 移到木箱時，角色走過去
    const handleCrateFocus = useCallback((i) => walkTo(room.crates[i].stand), [walkTo, room]);
    const handleKeeperClick = useCallback(() => walkTo(room.counter.stand, onTalk), [walkTo, room, onTalk]);

    // 房間中心在畫面上的位置
    const originX = size.w / 2 + cam.ox;
    const originY = size.h / 2 + cam.oy;

    const handleFloorClick = (e) => {
        if (!walking) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const p = floorAt(cam, e.clientX - rect.left - originX, e.clientY - rect.top - originY);
        if (p) walkTo(p);
    };

    // 對話框跟著角色頭頂，靠近畫面邊緣時往內收
    const head = project(cam, { x: pos.x, y: -SPRITE_H - 18, z: pos.z });
    const bubbleLeft = clamp(originX + head.x, 120, Math.max(120, size.w - 120));
    const bubbleTop = Math.max(48, originY + head.y);
    const showBubble = walking && !moving && (nearCrate || atCounter);

    return (
        <div className="shop-floor">
            {/* 鏡頭只用 transform 移動；瀏覽器為了露出焦點元素去捲這層時，捲回來 */}
            <div
                ref={viewportRef}
                className="shop-room"
                onScroll={(e) => { e.currentTarget.scrollLeft = 0; e.currentTarget.scrollTop = 0; }}
                onClick={handleFloorClick}
            >
                <div className="shop-room__stage" style={{ perspective: PERSPECTIVE, perspectiveOrigin: `${originX}px ${originY}px` }}>
                    <div className="shop-room__cam" style={{ left: originX, top: originY, transform: cameraTransform(cam) }}>
                        <RoomScenery
                            room={room}
                            crates={crates}
                            rot={rot}
                            nearIdx={nearIdx}
                            onCrateClick={handleCrateClick}
                            onCrateFocus={handleCrateFocus}
                            onKeeperClick={handleKeeperClick}
                            nowPlaying={nowPlaying}
                            isVinylSpinning={isVinylSpinning}
                        />
                        <Plane w={50} h={26} className="room-shadow" t={`translate3d(${pos.x - 25}px, -1px, ${pos.z - 13}px) rotateX(90deg)`} />
                        <Plane
                            w={SPRITE_W} h={SPRITE_H}
                            className="room-sprite"
                            style={{ transformOrigin: '50% 100%' }}
                            t={`translate3d(${pos.x - SPRITE_W / 2}px, ${-SPRITE_H}px, ${pos.z}px) rotateY(${-cam.rot}deg) rotateX(${LEAN}deg)`}
                        >
                            <PixelSprite character={character} frame={frame} scale={PX} flip={!back && facing < 0} back={back} />
                        </Plane>
                    </div>
                </div>
                <div className="shop-room__blur shop-room__blur--top" />
                <div className="shop-room__blur shop-room__blur--bottom" />
                <div className="shop-room__vignette" />

                {showBubble && (
                    <button
                        type="button"
                        className="shop-bubble"
                        style={{ left: bubbleLeft, top: bubbleTop }}
                        onClick={(e) => { e.stopPropagation(); if (nearCrate) onOpenCrate(nearCrate); else onTalk(); }}
                    >
                        {nearCrate ? <>翻「{nearCrate.title}」</> : '跟店長聊聊'}
                        <span className="shop-bubble__key">Enter</span>
                    </button>
                )}
            </div>

            <div className="shop-hud">
                <div className="shop-hud__pad">
                    <button type="button" className="shop-btn shop-btn--square" aria-label="視角往左轉" disabled={!enabled} onClick={() => turn(-1)}>⟲</button>
                    <button type="button" className="shop-btn shop-btn--square" aria-label="視角往右轉" disabled={!enabled} onClick={() => turn(1)}>⟳</button>
                </div>
                <p className="shop-hud__where">
                    {nearCrate ? `${nearCrate.title} · ${nearCrate.records.length} 張`
                        : atCounter ? '櫃台'
                        : atDoor ? '門口'
                        : hereSection ? `走道 · ${hereSection.title}` : '走道'}
                    <span className="shop-hud__keys">{`方向鍵走路 · Enter ${atCounter ? '跟店長聊聊' : '翻唱片'} · Q／E 轉視角`}</span>
                    <span className="shop-hud__tap">點地板走過去 · 點木箱直接翻</span>
                </p>
                <div className="shop-hud__actions">
                    {atCounter ? (
                        <button type="button" className="shop-btn shop-btn--primary" onClick={onTalk}>跟店長聊聊</button>
                    ) : (
                        <button type="button" className="shop-btn shop-btn--primary" disabled={!nearCrate} onClick={() => nearCrate && onOpenCrate(nearCrate)}>
                            翻唱片
                        </button>
                    )}
                    <div ref={guideRef} className="shop-guide">
                        <button
                            type="button"
                            className="shop-btn"
                            aria-haspopup="menu"
                            aria-expanded={guideOpen}
                            disabled={!enabled}
                            onClick={() => setGuideOpen(v => !v)}
                        >
                            店內導覽
                        </button>
                        {guideOpen && (
                            <div role="menu" aria-label="店內導覽" className="shop-guide__menu">
                                {guidePlaces.map(place => (
                                    <button key={place.key} type="button" role="menuitem" className="shop-guide__item" onClick={() => rushTo(place.to)}>
                                        <span>{place.title}</span>
                                        <span className="shop-guide__sub">{place.sub}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                    <button type="button" className="shop-btn" onClick={onChangeCharacter}>換角色</button>
                </div>
            </div>
        </div>
    );
};
