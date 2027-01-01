// 單日頁最上面：木桌上的小日曆。有顯示卡的裝置用 3D（deskScene），其他用平面版（DeskFlat）。
// 進站時日曆先滿版，從六天前一路翻到當天，再升到上半部、讓下面的紙滑上來。
import { useCallback, useEffect, useRef, useState } from 'react';
import { addDays, FIRST_DATE, formatLongDate, parseDateKey } from '../utils/dateUtils';
import { can3D } from '../explore/can3D';
import { loadPageFonts, pageOf } from './calendarPage';
import { loadDeskCover } from './covers';
import { DeskFlat } from './DeskFlat';
import { useCalendarDrag } from './useCalendarDrag';

const INTRO_DAYS = 6;       // 進站翻幾張
const PILE = 3;             // 不播進站動畫時，旁邊那疊先擺幾張
const PATIENCE_MS = 6000;   // 3D 載太久就不等了，先看內容
const FLAT_TURN_MS = 340;   // 平面版進站時一張翻多久

const loadScene = () => import('./deskScene');
const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const DeskHero = ({ dateKey, data, ready, phase, onPhase, onTurn, canPrev, canNext, blank }) => {
    const heroRef = useRef(null), stageRef = useRef(null), deskRef = useRef(null);
    const [solid, setSolid] = useState(can3D);   // 用 3D 版
    const [lit, setLit] = useState(false);       // 3D 的第一個畫面已經畫好
    const [covered, setCovered] = useState(false); // 3D 完全蓋住平面版，平面版可以收起來
    const [flatBack, setFlatBack] = useState(phase === 'dark' ? INTRO_DAYS : 0); // 平面版進站時還差幾張翻到當天

    const pageAt = (key) => pageOf(key, data[key], key === dateKey ? blank : '');
    const before = (key) => (key > FIRST_DATE ? pageAt(addDays(key, -1)) : null);
    // 從 from 往前數 n 天，由舊到新，超過第一天的不算
    const daysBefore = (key, n) => Array.from({ length: n }, (_, i) => addDays(key, i - n)).filter(k => k >= FIRST_DATE).map(pageAt);

    // 3D 引擎從頭到尾只有一個，要用到的最新資料放在這裡
    const latest = useRef({});
    useEffect(() => { latest.current = { dateKey, phase, onPhase, pageAt, daysBefore }; });

    const measure = useCallback(() => {
        const stage = stageRef.current, hero = heroRef.current;
        if (stage && hero) deskRef.current?.resize(stage.clientWidth, stage.clientHeight, hero.clientHeight);
    }, []);
    const goFlat = useCallback((why) => {
        console.warn('桌上的日曆改用平面版：', why);
        deskRef.current = null;
        setLit(false);
        setCovered(false);
        setSolid(false);
        setFlatBack(0);
        if (latest.current.phase !== 'idle') latest.current.onPhase('idle');
    }, []);

    // 程式和字型先載，不用等資料
    useEffect(() => { if (solid) loadScene().catch(() => {}); loadPageFonts(); }, [solid]);

    useEffect(() => {
        if (!solid || !ready) return;
        let desk = null, cancelled = false;
        Promise.all([loadScene(), loadPageFonts()]).then(([{ createDesk }]) => {
            if (cancelled) return;
            desk = createDesk({
                mount: stageRef.current,
                loadCover: loadDeskCover,
                calm: isCalm(),
                on: {
                    ready: () => {
                        setLit(true);
                        if (latest.current.phase === 'dark') latest.current.onPhase('turning');
                    },
                    landing: () => { if (latest.current.phase === 'turning') latest.current.onPhase('landing'); },
                    fail: goFlat,
                },
            });
            deskRef.current = desk;
            measure();
            const now = latest.current, page = now.pageAt(now.dateKey);
            if (now.phase === 'dark') {
                const [first, ...rest] = now.daysBefore(now.dateKey, INTRO_DAYS + 1);
                const pages = first ? [...rest, page] : [page];
                desk.openFrom(pages, first ? [first] : [], () => { if (!cancelled) latest.current.onPhase('idle'); });
            } else {
                desk.open(page, now.daysBefore(now.dateKey, PILE));
            }
        }).catch(err => { if (!cancelled) goFlat(err); });
        return () => {
            cancelled = true;
            desk?.dispose();
            deskRef.current = null;
        };
    }, [solid, ready, measure, goFlat]);

    // 等太久：不播進站動畫了，先讓人看內容
    useEffect(() => {
        if (phase !== 'dark' || !solid) return;
        const timer = setTimeout(() => latest.current.onPhase('idle'), PATIENCE_MS);
        return () => clearTimeout(timer);
    }, [phase, solid]);

    // 平面版的進站：在原地一張一張翻到當天，不滿版
    useEffect(() => {
        if (solid || !ready || !flatBack) return;
        if (latest.current.phase !== 'idle') latest.current.onPhase('idle');
        const timer = setTimeout(() => setFlatBack(n => n - 1), FLAT_TURN_MS);
        return () => clearTimeout(timer);
    }, [solid, ready, flatBack]);

    useEffect(() => {
        const watch = new ResizeObserver(measure);
        watch.observe(stageRef.current);
        watch.observe(heroRef.current);
        return () => watch.disconnect();
    }, [measure]);

    // 換日期、或這天的資料晚到：交給 3D 版翻
    const record = data[dateKey];
    useEffect(() => {
        const now = latest.current;
        deskRef.current?.show(now.pageAt(dateKey), dateKey > FIRST_DATE ? now.pageAt(addDays(dateKey, -1)) : null);
    }, [dateKey, record, blank]);

    // 進站動畫播放中：頁面不能捲，點一下、滑一下或按任何鍵就跳過
    const full = phase !== 'idle';
    useEffect(() => {
        if (!full) return;
        const root = document.documentElement;
        root.classList.add('is-opening');
        const skip = (e) => {
            if (e.type === 'keydown' && (e.metaKey || e.ctrlKey || e.altKey || e.key === 'Tab')) return;
            if (e.type === 'keydown') { e.preventDefault(); e.stopPropagation(); }
            if (latest.current.phase === 'dark') latest.current.onPhase('idle');
            else deskRef.current?.skip();
        };
        const types = ['pointerdown', 'wheel', 'touchmove', 'keydown'];
        types.forEach(t => window.addEventListener(t, skip, { capture: true }));
        return () => {
            root.classList.remove('is-opening');
            types.forEach(t => window.removeEventListener(t, skip, { capture: true }));
        };
    }, [full]);

    // 手指推著紙走。畫面還在翻上一張時接不住，就等放開再翻
    const heldRef = useRef(false);
    useCalendarDrag(heroRef, {
        over: (x, y) => {
            if (full) return false;
            if (deskRef.current && lit) return deskRef.current.over(x, y);
            const { clientWidth: w, clientHeight: h } = heroRef.current;
            return Math.abs(x - w / 2) < Math.min(w * 0.42, h * 0.27) && y > h * 0.22 && y < h * 0.82;
        },
        can: (step) => (step > 0 ? canNext : canPrev),
        begin: (step) => {
            const key = addDays(dateKey, step);
            heldRef.current = Boolean(deskRef.current?.grab(pageAt(key), before(key)));
        },
        move: (k) => { if (heldRef.current) deskRef.current?.pull(k); },
        end: (commit, step) => {
            if (heldRef.current) {
                heldRef.current = false;
                deskRef.current?.release();
                if (!commit) deskRef.current?.show(pageAt(dateKey), before(dateKey));
            }
            if (commit) onTurn(step);
        },
    });

    const flatKey = flatBack && !solid ? addDays(dateKey, -flatBack) : dateKey;
    const shownKey = flatKey < FIRST_DATE ? FIRST_DATE : flatKey;
    return (
        <section ref={heroRef} className="hero" role="img" aria-label={`桌上的小日曆：${formatLongDate(parseDateKey(dateKey))}${record ? `，${record.artist}《${record.album}》的封面` : ''}`}>
            {ready && !covered && (!full || !solid) && <DeskFlat page={pageAt(shownKey)} before={before(shownKey)} />}
            {/* 3D 淡入完才把底下的平面版收起來 */}
            <div ref={stageRef} className={`hero__stage ${lit ? 'hero__stage--lit' : ''}`} onTransitionEnd={() => { if (lit) setCovered(true); }} />
            <div className="hero__shade" />
            {phase === 'turning' && <p className="hero__skip" aria-hidden="true">點一下跳過</p>}
        </section>
    );
};
