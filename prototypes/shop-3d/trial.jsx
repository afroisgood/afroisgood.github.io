/* eslint-disable react-refresh/only-export-components -- 這是進入點，不需要熱更新 */
// 唱片行 3D 版的試作頁：用網站正式的唱片行（src/explore/ShopMode.jsx），只有資料、封面和播放器是試作用的。
// 試作頁的框架連不到 YouTube，播放器是假的：唱盤、進度、連續播放都照走，只是沒有聲音。
/* global boot */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import ShopMode from '../../src/explore/ShopMode.jsx';
import { IconPause, IconPlay } from '../../src/components/Icons.jsx';
import list from './trial-data.json';
import coversUrl from './trial-covers.webp'; // 直接包進程式：試作頁的框架會擋掉另外載入的圖

const CELL = 60, COLS = 20; // 封面一格、一排幾張
const SONG = Number(new URLSearchParams(location.search).get('song')) || 75; // 每張假裝播幾秒
const DAYS = [['now', '今天'], ['jan', '明年一月'], ['later', '2029 年']];

/* ── 封面：從一張大圖切出來 ── */
const sheet = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const cellOf = new Map(list.map((r, i) => [r.date, r.cover ? i : -1]));
const at = (i) => [(i % COLS) * CELL, Math.floor(i / COLS) * CELL, CELL, CELL];
const borrowed = new Map(); // 之後的日期 → 借哪一天的唱片
const cellFor = (date) => cellOf.get(borrowed.get(date) ?? date) ?? -1;
const urls = new Map();
const coverUrl = (i) => {
    if (!urls.has(i)) {
        const c = document.createElement('canvas');
        c.width = c.height = CELL;
        c.getContext('2d').putImageData(sheet.getImageData(...at(i)), 0, 0);
        urls.set(i, c.toDataURL());
    }
    return urls.get(i);
};
// 網站的像素封面是 /cover-px/<日期>.json，這裡改成從大圖讀
const realFetch = window.fetch.bind(window);
window.fetch = (url, ...rest) => {
    if (/^\/cover-px\/.+\.webp$/.test(url)) return Promise.resolve(new Response(null, { status: 404 })); // 沒有年度縮圖，會改成一張一張要
    const date = /^\/cover-px\/(.+)\.json$/.exec(url)?.[1];
    if (!date) return realFetch(url, ...rest);
    const i = cellFor(date);
    if (i < 0) return Promise.resolve(new Response('null'));
    const { data } = sheet.getImageData(...at(i));
    let px = '';
    for (let k = 0; k < data.length; k += 4) px += ((1 << 24) | (data[k] << 16) | (data[k + 1] << 8) | data[k + 2]).toString(16).slice(1);
    return Promise.resolve(new Response(JSON.stringify({ size: CELL, px })));
};

/* ── 唱片資料：之後的日子還沒有唱片，先借今年的來示範，月份錯開，每間房的封面才不會都一樣 ── */
const withCover = (r) => {
    const i = cellFor(r.date);
    return i < 0 ? r : Object.defineProperty({ ...r }, 'imageUrl', { get: () => coverUrl(i), enumerable: true });
};
const dataUntil = (end) => {
    const byDate = new Map(list.map(r => [r.date, r]));
    const data = Object.fromEntries(list.map(r => [r.date, withCover(r)]));
    if (!end) return data;
    for (let t = new Date(Date.UTC(2027, 0, 1)); t <= end; t.setUTCDate(t.getUTCDate() + 1)) {
        const date = t.toISOString().slice(0, 10);
        const m = (t.getUTCMonth() + (t.getUTCFullYear() - 2026) * 5) % 12 + 1;
        const source = byDate.get(`2026-${String(m).padStart(2, '0')}-${date.slice(8)}`);
        if (!source) continue;
        borrowed.set(date, source.date);
        data[date] = withCover({ ...source, date });
    }
    return data;
};
const END = { now: null, jan: new Date(Date.UTC(2027, 0, 5)), later: new Date(Date.UTC(2029, 4, 20)) };

/* ── 假的播放器：狀態和 YouTube 的一樣（1 播放、2 暫停、3 準備中、0 播完） ── */
const usePretendPlayer = () => {
    const [playerState, setPlayerState] = useState(-1);
    const clock = useRef({ at: 0, since: 0, on: false });
    const timer = useRef(0);
    const player = useMemo(() => {
        const now = () => Math.min(SONG, clock.current.at + (clock.current.on ? (performance.now() - clock.current.since) / 1000 : 0));
        const run = (from) => {
            clearTimeout(timer.current);
            clock.current = { at: from, since: performance.now(), on: true };
            setPlayerState(1);
            timer.current = setTimeout(() => { clock.current = { at: SONG, since: 0, on: false }; setPlayerState(0); }, (SONG - from) * 1000);
        };
        return {
            getCurrentTime: now,
            getDuration: () => SONG,
            start: () => { clearTimeout(timer.current); clock.current = { at: 0, since: 0, on: false }; setPlayerState(3); timer.current = setTimeout(() => run(0), 700); },
            playVideo: () => run(now() >= SONG ? 0 : now()),
            pauseVideo: () => { clearTimeout(timer.current); clock.current = { at: now(), since: 0, on: false }; setPlayerState(2); },
            seekTo: (s) => { if (clock.current.on) run(s); else clock.current.at = s; },
        };
    }, []);
    useEffect(() => () => clearTimeout(timer.current), []);
    return { player, playerState };
};

const Trial = () => {
    const [day, setDay] = useState('jan');
    const data = useMemo(() => dataUntil(END[day] && new Date(END[day])), [day]);
    const { player, playerState } = usePretendPlayer();
    const [nowPlaying, setNowPlaying] = useState(null);
    const [deckOpen, setDeckOpen] = useState(false);
    const [note, setNote] = useState('');
    const spinning = playerState === 1 || playerState === 3;
    useEffect(() => { boot.done = true; document.getElementById('load').remove(); }, []);
    useEffect(() => {
        if (!note) return;
        const t = setTimeout(() => setNote(''), 4200);
        return () => clearTimeout(t);
    }, [note]);
    const toggle = useCallback(() => (spinning ? player.pauseVideo() : player.playVideo()), [spinning, player]);
    // 網站上空白鍵播放／暫停由 App 處理
    useEffect(() => {
        const onKey = (e) => {
            if (e.key !== ' ' || !nowPlaying || e.target.closest?.('button, a, input')) return;
            e.preventDefault();
            toggle();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [toggle, nowPlaying]);
    const told = useRef(false);
    const onFlat = useCallback((why) => setNote(why === 'slow' ? '這台裝置跑 3D 太慢，已經自動換成平面版。' : '這台裝置畫不出 3D，已經自動換成平面版。'), []);
    return (
        <>
            <header className="trial-head">
                <h1>唱片行試作</h1>
                <Pace />
                <div role="group" aria-label="看哪一天的店" className="trial-days">
                    {DAYS.map(([id, name]) => <button key={id} type="button" className="shop-btn" aria-pressed={day === id} onClick={() => setDay(id)}>{name}</button>)}
                </div>
            </header>
            <main className="shop-body">
                <ShopMode
                    view={new URLSearchParams(location.search).get('view') ?? '3d'}
                    data={data}
                    active
                    interactive
                    nowPlaying={nowPlaying}
                    isVinylSpinning={spinning}
                    player={player}
                    playerState={playerState}
                    playerError={null}
                    onTogglePlay={toggle}
                    onStartPlay={() => { player.start(); if (!told.current) { told.current = true; setNote('試作頁連不到 YouTube：唱盤會照樣轉，但沒有聲音。正式網站才會播歌。'); } }}
                    onPlay={(record) => setNowPlaying(record)}
                    onRead={(record) => setNote(`正式網站會打開 ${record.date.replaceAll('-', '.')} 的文章，試作頁沒有這一頁`)}
                    onDeckOpenChange={setDeckOpen}
                    onFlat={onFlat}
                />
            </main>
            {nowPlaying && !deckOpen && (
                <div className="trial-mini">
                    <button type="button" className="shop-btn shop-btn--square" onClick={toggle} aria-label={spinning ? '暫停' : '播放'}>{spinning ? <IconPause size={16} /> : <IconPlay size={16} />}</button>
                    <p><b>{nowPlaying.album}</b>{nowPlaying.artist}</p>
                </div>
            )}
            {note && <p className="trial-note" role="status">{note}</p>}
        </>
    );
};

// 右上角的小字：每秒幾格、畫質第幾級、哪一張顯示卡。卡的時候看這行就知道原因
const Pace = () => {
    const [text, setText] = useState('');
    useEffect(() => {
        let gpu = '';
        const onPace = ({ target, detail: d }) => {
            if (!gpu) {
                const gl = target.getContext('webgl2'), info = gl.getExtension('WEBGL_debug_renderer_info');
                gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).replace(/^ANGLE \((?:[^,]*, )?/, '').replace(/ \(0x.*| Direct3D.*|, .*|\)$/, '').replace(/^ANGLE \w+ Renderer: /, '');
            }
            setText(`每秒 ${d.fps} 格・畫質 ${d.level}/${d.of}・${d.w}×${d.h}${d.gpu ? `・${d.gpu.toFixed(1)} 毫秒` : ''}・${gpu}`);
        };
        window.addEventListener('shop-pace', onPace);
        return () => window.removeEventListener('shop-pace', onPace);
    }, []);
    return <p className="trial-pace">{text}</p>;
};

const image = new Image();
image.onload = () => {
    sheet.canvas.width = image.width;
    sheet.canvas.height = image.height;
    sheet.drawImage(image, 0, 0);
    createRoot(document.getElementById('root')).render(<Trial />);
};
image.onerror = () => boot.fail('封面圖沒有載入成功，請重新整理一次。');
image.src = coversUrl;
