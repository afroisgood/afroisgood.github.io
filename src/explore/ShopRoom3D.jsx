// 唱片行店面（3D 版）：場景、走路、鏡頭都在 shop3d/createShop3D.js，這裡是疊在上面的介面——
// 對話框、按鈕、店內導覽、鍵盤。操作和文字跟平面版（ShopRoom.jsx）一致。
// 店面放今年的唱片，往年一年一間房，從牆上的門走進去。
import { useEffect, useMemo, useRef, useState } from 'react';
import { todayRecord } from './shopkeeper';
import { loadCoverCanvas, loadCoverThumb } from './coverPixels';
import { formatDateString } from '../utils/dateUtils';
import { createShop3D } from './shop3d/createShop3D';

const DIRS = { ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right' };
const dirOf = (e) => DIRS[e.key] ?? DIRS[e.key.toLowerCase()];
const POSTERS = 64; // 牆上最多放幾張封面
const TITLE_MS = 1900;

const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const matches = (query) => { try { return window.matchMedia(query).matches; } catch { return false; } };

// 從清單裡平均挑幾張，前後錯開才不會照日期排在牆上
const spread = (list, n) => {
    const step = Math.max(1, list.length / n);
    const picked = Array.from({ length: Math.min(n, list.length) }, (_, i) => list[Math.floor(i * step)]);
    return picked.map((_, i) => picked[(i * 23) % picked.length]).filter((r, i, all) => all.indexOf(r) === i);
};

// 店面的牆放全部唱片裡挑出來的，往年的房間只放那一年的；櫃台上立著今天的唱片
const dressRooms = (rooms, records) => rooms.map(room => ({
    ...room,
    posters: spread(room.id === 'shop' ? records : room.crates.flatMap(c => c.records), POSTERS),
    featured: room.id === 'shop' ? todayRecord(records, formatDateString(new Date())) ?? records[0] : null,
}));

export const ShopRoom3D = ({
    rooms, records, character, active, enabled, onOpenCrate, onTalk, onChangeCharacter,
    nowPlaying, isVinylSpinning, onEngine, onFail,
}) => {
    const mountRef = useRef(null);
    const bubbleRef = useRef(null);
    const guideRef = useRef(null);
    const [engine, setEngine] = useState(null);
    const [ready, setReady] = useState(false);
    // 角色在哪裡：每格都會更新，有變才重畫介面
    const [spot, setSpot] = useState({ room: 'shop', crate: -1, counter: false, walking: false, atDoor: true });
    const [title, setTitle] = useState(null); // 走進一間房時，畫面上方出現的房間名字
    const [zoomed, setZoomed] = useState(false);
    const [dusk, setDusk] = useState(false);
    const [guideWanted, setGuideOpen] = useState(false);
    const guideOpen = guideWanted && enabled;
    const walking = enabled && !guideOpen;

    const dressed = useMemo(() => dressRooms(rooms, records), [rooms, records]);
    const here = rooms.find(r => r.id === spot.room) ?? rooms[0];
    const nearCrate = here.crates[spot.crate] ?? null;

    // 引擎從頭到尾只有一個，要用到的最新資料放在這裡
    const latest = useRef({});
    useEffect(() => { latest.current = { rooms: dressed, character, onOpenCrate, onTalk, onEngine, onFail }; });

    useEffect(() => {
        const mount = mountRef.current;
        let shop = null;
        const fail = (why) => latest.current.onFail(why);
        const crateIn = (i) => latest.current.rooms.find(r => r.id === shop.spec.id)?.crates[i];
        // 先讓「開燈中」畫出來，再開始搭店
        const timer = setTimeout(() => {
            let shown = '';
            try {
                shop = createShop3D({
                    mount,
                    rooms: latest.current.rooms,
                    character: latest.current.character.id,
                    loadCover: loadCoverCanvas,
                    loadThumb: loadCoverThumb,
                    calm: matches('(prefers-reduced-motion: reduce)'),
                    touch: matches('(hover: none)'),
                    inPage: true,
                    on: {
                        ready: () => setReady(true),
                        room: (id) => setTitle({ id }),
                        crate: (i) => { const crate = crateIn(i); if (crate) latest.current.onOpenCrate(crate); },
                        keeper: () => latest.current.onTalk(),
                        fail,
                        frame: (f) => {
                            // 對話框跟著角色頭頂，靠近畫面邊緣時往內收
                            const bubble = bubbleRef.current;
                            if (bubble) {
                                bubble.style.left = `${clamp(f.x, 120, Math.max(120, mount.clientWidth - 120))}px`;
                                bubble.style.top = `${Math.max(48, f.y)}px`;
                            }
                            const key = [f.room, f.crate, f.counter, f.walking, f.atDoor].join();
                            if (key === shown) return;
                            shown = key;
                            setSpot({ room: f.room, crate: f.crate, counter: f.counter, walking: f.walking, atDoor: f.atDoor });
                        },
                    },
                });
                setEngine(shop);
                latest.current.onEngine(shop);
            } catch (err) {
                fail(err);
            }
        }, 30);
        return () => {
            clearTimeout(timer);
            shop?.dispose();
            latest.current.onEngine(null);
            setEngine(null);
        };
    }, []);

    useEffect(() => { engine?.setRooms(dressed); }, [engine, dressed]);
    useEffect(() => { engine?.setCharacter(character.id); }, [engine, character.id]);
    useEffect(() => { engine?.setNow(nowPlaying); }, [engine, nowPlaying]);
    useEffect(() => { engine?.setPlaying(isVinylSpinning); }, [engine, isVinylSpinning]);
    useEffect(() => { engine?.setEnabled(walking); }, [engine, walking]);
    useEffect(() => { engine?.setDusk(dusk); }, [engine, dusk]);
    useEffect(() => { engine?.zoom(zoomed ? 1 : 0); }, [engine, zoomed]);
    useEffect(() => { engine?.setActive(active); }, [engine, active]);

    useEffect(() => {
        if (!title) return;
        const timer = setTimeout(() => setTitle(null), TITLE_MS);
        return () => clearTimeout(timer);
    }, [title]);

    // Enter 要做的事放在 ref 裡，鍵盤的監聽就不用一直重掛
    const actRef = useRef(null);
    useEffect(() => {
        actRef.current = nearCrate ? () => onOpenCrate(nearCrate) : spot.counter ? onTalk : null;
    });

    // 用滑鼠按過的按鈕會留著焦點，這時 Enter 要留給眼前的木箱或店長；只有用 Tab 移到按鈕上，Enter 才是按那顆按鈕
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

    // 鍵盤：方向鍵／WASD 照畫面方向走，Enter 翻眼前的木箱（在櫃台前就是跟店長說話），Q／E 轉視角
    useEffect(() => {
        if (!walking || !engine) return;
        const onDown = (e) => {
            if (isTyping(document.activeElement) || e.metaKey || e.ctrlKey || e.altKey) return;
            const dir = dirOf(e);
            if (dir) { e.preventDefault(); tabbedRef.current = false; engine.hold(dir, true); return; }
            if (e.key === 'Enter') {
                if (e.repeat || (tabbedRef.current && e.target.closest?.('button, a'))) return;
                const act = actRef.current;
                if (act) { e.preventDefault(); act(); }
            } else if (!e.repeat && e.key.toLowerCase() === 'q') engine.turn(-1);
            else if (!e.repeat && e.key.toLowerCase() === 'e') engine.turn(1);
        };
        const onUp = (e) => { const dir = dirOf(e); if (dir) engine.hold(dir, false); };
        const release = () => engine.releaseAll();
        window.addEventListener('keydown', onDown);
        window.addEventListener('keyup', onUp);
        window.addEventListener('blur', release);
        return () => {
            window.removeEventListener('keydown', onDown);
            window.removeEventListener('keyup', onUp);
            window.removeEventListener('blur', release);
            release();
        };
    }, [walking, engine]);

    const [shop, ...past] = rooms;
    const thisYear = shop.sections.find(s => s.id !== 'front');
    const guidePlaces = [
        { key: 'counter', title: '櫃台', sub: '店長、唱盤', room: 'shop', what: 'counter' },
        ...shop.crates.flatMap((crate, i) => crate.section === 'front'
            ? [{ key: crate.id, title: crate.title, sub: `${crate.records.length} 張`, room: 'shop', what: i }]
            : []),
        ...(thisYear ? [{ key: 'this-year', title: thisYear.title, sub: `店面 · ${thisYear.last - thisYear.first + 1} 箱`, room: 'shop', what: thisYear.first }] : []),
        ...past.map(r => ({ key: 'room-' + r.id, title: r.title, sub: `另一間 · ${r.count} 張`, room: r.id, what: null })),
    ];

    const titled = title && rooms.find(r => r.id === title.id);
    const showBubble = ready && walking && !spot.walking && (nearCrate || spot.counter);
    const act = () => { if (nearCrate) onOpenCrate(nearCrate); else if (spot.counter) onTalk(); };

    return (
        <div className="shop-floor">
            <div className="shop-room shop-room--3d">
                <div ref={mountRef} className="shop-room__view" role="img" aria-label={here.id === 'shop' ? '唱片行店面' : `${here.title}的房間`} />
                {!ready && <p className="shop-room__loading">店裡正在開燈…</p>}
                <p className={'shop-room__title ' + (titled ? 'shop-room__title--on' : '')} aria-live="polite">
                    {titled && <><b>{titled.title}</b>{titled.id === 'shop' ? '今年的唱片和櫃台' : `${titled.count} 張唱片`}</>}
                </p>
                {showBubble && (
                    <button ref={bubbleRef} type="button" className="shop-bubble" onClick={act}>
                        {nearCrate ? <>翻「{nearCrate.title}」</> : '跟店長聊聊'}
                        <span className="shop-bubble__key">Enter</span>
                    </button>
                )}
            </div>

            <div className="shop-hud">
                <div className="shop-hud__pad">
                    <button type="button" className="shop-btn shop-btn--square" aria-label="視角往左轉" disabled={!enabled} onClick={() => engine?.turn(-1)}>⟲</button>
                    <button type="button" className="shop-btn shop-btn--square" aria-label="視角往右轉" disabled={!enabled} onClick={() => engine?.turn(1)}>⟳</button>
                </div>
                <p className="shop-hud__where">
                    {nearCrate ? `${nearCrate.title} · ${nearCrate.records.length} 張`
                        : spot.counter ? '櫃台'
                        : spot.atDoor ? '門口'
                        : here.id === 'shop' ? '走道' : `${here.title}的房間`}
                    <span className="shop-hud__keys">{`方向鍵走路 · Enter ${spot.counter ? '跟店長聊聊' : '翻唱片'} · 拖曳或 Q／E 轉視角`}</span>
                    <span className="shop-hud__tap">點地板走過去 · 點木箱直接翻</span>
                </p>
                <div className="shop-hud__actions">
                    <button type="button" className="shop-btn shop-btn--primary" disabled={!nearCrate && !spot.counter} onClick={act}>
                        {spot.counter ? '跟店長聊聊' : '翻唱片'}
                    </button>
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
                                    <button
                                        key={place.key}
                                        type="button"
                                        role="menuitem"
                                        className="shop-guide__item"
                                        onClick={() => { setGuideOpen(false); engine?.visit(place.room, place.what); }}
                                    >
                                        <span>{place.title}</span>
                                        <span className="shop-guide__sub">{place.sub}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                    <button type="button" className="shop-btn" aria-pressed={zoomed} disabled={!enabled} onClick={() => setZoomed(v => !v)}>看全店</button>
                    <button type="button" className="shop-btn" disabled={!enabled} onClick={() => setDusk(v => !v)}>{dusk ? '換成雨夜' : '換成黃昏'}</button>
                    <button type="button" className="shop-btn" onClick={onChangeCharacter}>換角色</button>
                </div>
            </div>
        </div>
    );
};
