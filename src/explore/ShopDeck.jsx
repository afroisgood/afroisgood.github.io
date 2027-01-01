// 唱片行的唱盤畫面：從斜上方看的立體唱盤（唱盤整片用 CSS 3D 往後倒），放上唱盤時播過場
// （手把唱片放上轉盤、拉唱臂落針），之後停在這裡播放，唱片在透視平面上轉。唱片中間的標籤是這張專輯的像素封面。
// 3D 版（有 engine）時，左邊的唱盤由 shop3d/deckStage.js 畫，這裡只負責時間軸、按鈕和右邊的資訊；沒有 engine 就用下面的 SVG。
// 畫在 160×112 格的座標裡（畫面取 118×104 格）。分三層：背景（桌面、地板、角色，不傾斜）、唱盤平面（傾斜）、音符。
// 過場動畫用 CSS（index.css 的 .deck-cut-*），時間軸對照 CUT_MS。連續播放換下一張時，前面先加一段手把舊唱片拿走（.deck-swap-*，SWAP_MS）。
// 播放中唱片轉、唱臂隨進度由外圈往內圈移，角色跟著音樂搖擺；暫停時唱片停住、角色站著，播完或無法播放時唱臂抬起。
// 旁邊是唱片資訊、進度條、播放／上一張／下一張（同一櫃）、連續播放開關，以及回到店裡、閱讀這天。
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { IconPause, IconPlay, IconSkipBack, IconSkipForward } from '../components/Icons';
import { formatTime, usePlaybackTime } from '../hooks/usePlaybackTime';
import { formatRecordDate } from './crates';
import { spriteRuns } from './sprites';
import { useWalkCycle } from './useWalkCycle';
import { useCoverPixels, labelImage, LABEL_R } from './coverPixels';

const CUT_MS = 2300; // 與 index.css 的 .deck-cut-* 動畫總長一致
const SWAP_MS = 1000; // 與 index.css 的 .deck-swap-* 動畫總長、--cut-delay 一致
const LONG_NOTE = 120; // 超過這個字數的便條紙擺正、在電腦上改成紙裡捲動；短的照原本整張斜斜貼著

const OUTLINE = '#1c1410';

// 唱臂角度：架上、唱片最外圈、最內圈（依下面的唱盤幾何換算）
const ARM_REST_DEG = 0;
const ARM_OUTER_DEG = 37;
const ARM_INNER_DEG = 53;

// 畫面取的範圍（背景層）與唱盤平面的範圍（格）；兩層疊在同一個固定比例的畫框裡才對得齊
const VIEW = { x: 22, y: 4, w: 118, h: 104 };
const PLANE = { x: 28, y: 8, w: 104, h: 68 };
const DECK_FRONT_Y = 72; // 唱盤底座前緣，傾斜時以這裡為軸
const pct = (v) => `${v * 100}%`;

const STREAM_LINKS = [
    { key: 'youtube', label: 'YouTube' },
    { key: 'spotify', label: 'Spotify' },
    { key: 'appleMusic', label: 'Apple Music' },
    { key: 'other', label: '其他' },
];

// 以列為單位畫實心圓，回傳 <rect> 陣列
const disk = (cx, cy, r, fill, key) => {
    const rows = [];
    for (let y = Math.floor(cy - r); y < Math.ceil(cy + r); y++) {
        const dy = y + 0.5 - cy;
        const half = Math.sqrt(Math.max(0, r * r - dy * dy));
        const x0 = Math.round(cx - half);
        const x1 = Math.round(cx + half);
        if (x1 > x0) rows.push(<rect key={`${key}-${y}`} x={x0} y={y} width={x1 - x0} height={1} fill={fill} />);
    }
    return rows;
};

// 唱盤中心、唱臂支點（格）
const CX = 68;
const CY = 42;
const PIVOT_X = 112;
const PIVOT_Y = 22;

// 手：22×14 格，面朝右；flip 時面朝左。袖口用角色上衣的顏色
const Hand = ({ x, y, palette, flip = false }) => {
    const parts = [
        [0, 2, 8, 10, palette.T], [0, 2, 8, 1, OUTLINE], [0, 11, 8, 1, OUTLINE], [1, 3, 1, 8, palette.t],
        [8, 3, 9, 8, palette.S], [8, 3, 9, 1, OUTLINE], [8, 10, 9, 1, OUTLINE],
        [17, 4, 4, 2, palette.S], [17, 3, 4, 1, OUTLINE], [21, 4, 1, 2, OUTLINE],
        [17, 7, 5, 2, palette.S], [17, 9, 5, 1, OUTLINE],
        [12, 11, 5, 2, palette.S], [12, 13, 5, 1, OUTLINE],
    ];
    return parts.map(([px, py, w, h, fill], i) => (
        <rect key={i} x={x + (flip ? 22 - px - w : px)} y={y + py} width={w} height={h} fill={fill} />
    ));
};

const Runs = ({ runs, x = 0, y = 0 }) => runs.map((r, i) => (
    <rect key={i} x={x + r.x} y={y + r.y} width={r.w} height={1} fill={r.fill} />
));

// 細格子畫成的圖片放進 SVG：保持像素邊緣，不要平滑
const PixelImage = ({ href, x, y, width, height }) => (
    <image href={href} x={x} y={y} width={width} height={height} imageRendering="optimizeSpeed" style={{ imageRendering: 'pixelated' }} />
);

// 俯視的標籤：像素封面裁成圓形；換唱片才重畫
const CoverLabel = memo(({ px }) => {
    const href = useMemo(() => labelImage(px), [px]);
    return <PixelImage href={href} x={CX - LABEL_R} y={CY - LABEL_R} width={LABEL_R * 2} height={LABEL_R * 2} />;
});
CoverLabel.displayName = 'CoverLabel';

// 俯視的唱片；px 是像素封面（沒有就用金色標籤）
const Disc = ({ px }) => (
    <>
        {disk(CX, CY, 24, '#151010', 'd')}
        {[21, 18, 15, 12].flatMap(r => [...disk(CX, CY, r + 0.6, '#2e2622', `g${r}`), ...disk(CX, CY, r, '#151010', `h${r}`)])}
        {px ? (
            <CoverLabel px={px} />
        ) : (
            <>
                {disk(CX, CY, 8, '#c8a048', 'l')}
                <rect x={CX - 6} y={CY - 4} width={12} height={1} fill="#7a3b2e" />
                <rect x={CX - 4} y={CY + 2} width={8} height={1} fill="#7a3b2e" />
            </>
        )}
        {disk(CX, CY, 1.5, OUTLINE, 'hole')}
        <rect x={CX - 16} y={CY - 10} width={5} height={1} fill="#4a4440" />
        <rect x={CX - 14} y={CY - 12} width={3} height={1} fill="#4a4440" />
    </>
);

const Note = ({ x, y }) => (
    <>
        <rect x={x + 4} y={y} width={1} height={7} fill="#e0bc68" />
        <rect x={x + 5} y={y} width={2} height={1} fill="#e0bc68" />
        <rect x={x + 6} y={y + 1} width={1} height={2} fill="#e0bc68" />
        <rect x={x + 1} y={y + 6} width={4} height={3} fill="#e0bc68" />
        <rect x={x} y={y + 7} width={1} height={1} fill="#e0bc68" />
    </>
);

// 角色站的位置（格）：唱盤下方的地板上
const DANCER_X = 60;
const DANCER_Y = 82;

const prefersReducedMotion = () => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

export const ShopDeck = ({
    engine = null, character, record, take, placing, swapFrom, enabled, onPlaced, onDeck,
    player, playerState, playerError,
    autoNext, onToggleAutoNext, skipping, stalled,
    onTogglePlay, onReplay, onPrev, onNext, onBack, onRead,
}) => {
    const settled = !placing;
    const [time, setTime] = usePlaybackTime(player, settled && onDeck);
    const placedRef = useRef(false);
    const [reduceMotion] = useState(prefersReducedMotion);
    const coverPx = useCoverPixels(record.date);
    const swapPx = useCoverPixels(swapFrom?.date);
    const swapping = placing && Boolean(swapFrom);
    const cutMs = CUT_MS + (swapping ? SWAP_MS : 0);
    const stageRef = useRef(null);
    const handlersRef = useRef({});

    useEffect(() => { handlersRef.current = { onPlaced, onPrev, onNext, onBack }; });

    // 過場：時間到或按任意鍵／點畫面就落定
    useEffect(() => {
        if (!placing) return;
        placedRef.current = false;
        const finish = () => {
            if (placedRef.current) return;
            placedRef.current = true;
            handlersRef.current.onPlaced();
        };
        const timer = setTimeout(finish, cutMs);
        const onKey = (e) => {
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            e.preventDefault();
            finish();
        };
        window.addEventListener('keydown', onKey);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('keydown', onKey);
        };
    }, [placing, record.date, cutMs]);

    // 落定後：Esc 回到店裡，← → 換同一櫃的上一張／下一張（Space 播放／暫停由 App 處理）。
    // 唱片行被切走（閱讀這天）或沉浸模式全螢幕時不搶按鍵
    useEffect(() => {
        if (placing || !enabled) return;
        const onKey = (e) => {
            if (isTyping(document.activeElement) || e.metaKey || e.ctrlKey || e.altKey) return;
            const h = handlersRef.current;
            if (e.key === 'Escape') { e.preventDefault(); h.onBack(); }
            else if (e.key === 'ArrowLeft' && h.onPrev) { e.preventDefault(); h.onPrev(); }
            else if (e.key === 'ArrowRight' && h.onNext) { e.preventDefault(); h.onNext(); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [placing, enabled]);

    const skip = () => {
        if (placedRef.current) return;
        placedRef.current = true;
        onPlaced();
    };

    const playing = onDeck && (playerState === 1 || playerState === 3);
    // 播放中角色跟著音樂換腳；上下擺動和轉身交給 CSS（.deck-stage--spinning .deck-dancer-*）
    const dancing = settled && playing && !reduceMotion;
    const danceFrame = useWalkCycle(dancing, 4);
    const unavailable = onDeck && Boolean(playerError);
    const progress = time.duration > 0 ? Math.min(1, Math.max(0, time.current / time.duration)) : 0;
    const armOnRecord = settled && onDeck && !playerError && [1, 2, 3].includes(playerState);
    const armAngle = armOnRecord ? ARM_OUTER_DEG + (ARM_INNER_DEG - ARM_OUTER_DEG) * progress : ARM_REST_DEG;

    // 3D 版：店裡的畫布搬過來畫近看的唱盤，離開時還回去
    useLayoutEffect(() => {
        if (!engine) return;
        engine.deck.open(stageRef.current);
        return () => engine.deck.close();
    }, [engine]);
    const placeRef = useRef(null);
    useLayoutEffect(() => { placeRef.current = { record, swap: Boolean(swapFrom), animate: placing }; });
    useLayoutEffect(() => { engine?.deck.place(placeRef.current); }, [engine, take]);
    useEffect(() => { if (!placing) engine?.deck.settle(); }, [engine, placing]);
    useEffect(() => {
        engine?.deck.set({ playing: settled && playing, onRecord: armOnRecord, progress });
    }, [engine, settled, playing, armOnRecord, progress]);

    const status = swapping ? 'CHANGING…'
        : placing ? 'PLACING…'
        : unavailable ? 'UNAVAILABLE'
        : !onDeck ? 'STOPPED'
        : playerState === 1 ? 'NOW SPINNING'
        : playerState === 3 ? 'CUEING…'
        : playerState === 2 ? 'PAUSED'
        : playerState === 0 ? 'SIDE ENDED'
        : 'LOADING…';

    const canSeek = settled && onDeck && !unavailable && time.duration > 0;
    const handleSeek = (e) => {
        const target = Number(e.target.value);
        try { player.seekTo(target, true); } catch { /* 播放器尚未就緒 */ }
        setTime(prev => ({ ...prev, current: target }));
    };

    const note = record.editorNote?.trim();
    const noteText = note || record.albumNotes?.trim();
    const noteLabel = note ? '石編的話' : '專輯補充';
    const streamLinks = STREAM_LINKS.filter(l => record[l.key]);

    // 平面版的背景：木板牆
    const planks = [];
    for (let y = 11; y < 76; y += 12) planks.push(<rect key={y} x={0} y={y} width={160} height={1} fill="#24160f" />);
    // 唱盤桌前面的地板，跟店裡一樣的格子
    const tiles = [];
    for (let row = 0; row * 7 < 30; row++) {
        for (let col = 0; col * 8 < 160; col++) {
            if ((row + col) % 2) tiles.push(<rect key={row + '-' + col} x={col * 8} y={82 + row * 7} width={8} height={7} fill="#b39c78" />);
        }
    }

    const stageClass = 'shop-deck__stage '
        + (placing ? 'deck-stage--placing' : 'deck-stage--settled')
        + (swapping ? ' deck-stage--swap' : '')
        + (settled && playing ? ' deck-stage--spinning' : '');

    return (
        <div className="shop-deck" role="dialog" aria-label={`唱盤：${record.artist}《${record.album}》`}>
            {/* take 每放一次唱片就換，整個舞台重掛，過場動畫從頭播（3D 版的動畫由 engine 播，不用重掛） */}
            <div key={engine ? 'solid' : take} ref={stageRef} className={engine ? 'shop-deck__stage shop-deck__stage--3d' : stageClass}>
                {!engine && (
                    <>
                        {/* 固定比例的畫框：背景、唱盤平面、音符三層用同一套座標 */}
                        <div className="deck-frame">
                            {/* 背景：桌面、地板、角色（不跟著傾斜） */}
                            <svg className="deck-layer" viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} shapeRendering="crispEdges" aria-hidden="true">
                                <rect x={0} y={0} width={160} height={112} fill="#2a1a12" />
                                {planks}
                                <rect x={0} y={76} width={160} height={3} fill="#6b4630" />
                                <rect x={0} y={79} width={160} height={3} fill="#4a2f22" />
                                <rect x={0} y={82} width={160} height={30} fill="#d9c7a5" />
                                {tiles}
                                <ellipse cx={DANCER_X + 8} cy={DANCER_Y + 24} rx={7} ry={1.5} fill="#000" opacity={0.25} />
                                <g className="deck-dancer-turn" style={{ transformOrigin: `${DANCER_X + 8}px ${DANCER_Y + 24}px` }}>
                                    <g className="deck-dancer-bob" style={{ transformOrigin: `${DANCER_X + 8}px ${DANCER_Y + 24}px` }}>
                                        <Runs runs={spriteRuns(character, dancing ? danceFrame : 'idle')} x={DANCER_X} y={DANCER_Y} />
                                    </g>
                                </g>
                            </svg>

                            {/* 唱盤平面：整片往後倒成斜上方的視角（.deck-plane） */}
                            <div className="deck-plane-wrap">
                                <div
                                    className="deck-plane"
                                    style={{
                                        left: pct((PLANE.x - VIEW.x) / VIEW.w), top: pct((PLANE.y - VIEW.y) / VIEW.h),
                                        width: pct(PLANE.w / VIEW.w), height: pct(PLANE.h / VIEW.h),
                                        transformOrigin: `50% ${pct((DECK_FRONT_Y - PLANE.y) / PLANE.h)}`,
                                    }}
                                >
                                    <svg className="deck-layer" viewBox={`${PLANE.x} ${PLANE.y} ${PLANE.w} ${PLANE.h}`} shapeRendering="crispEdges" aria-hidden="true">
                                        <rect x={32} y={12} width={96} height={60} fill={OUTLINE} />
                                        <rect x={33} y={13} width={94} height={58} fill="#6b4630" />
                                        <rect x={33} y={13} width={94} height={2} fill="#8a5a3a" />
                                        <rect x={33} y={68} width={94} height={3} fill="#4a2f22" />
                                        {disk(CX, CY, 27, OUTLINE, 'p0')}
                                        {disk(CX, CY, 26, '#3a3430', 'p1')}
                                        {disk(CX, CY, 24, '#2a2420', 'p2')}
                                        {disk(CX, CY, 2, '#9a948c', 'spindle')}
                                        <rect x={106} y={52} width={14} height={10} fill="#2a1a12" />
                                        <rect x={108} y={54} width={4} height={2} fill={playing ? '#e0bc68' : '#b4513a'} />
                                        <rect x={114} y={54} width={4} height={2} fill="#c8a048" />
                                        {disk(PIVOT_X, PIVOT_Y, 5, OUTLINE, 'b0')}
                                        {disk(PIVOT_X, PIVOT_Y, 4, '#9a948c', 'b1')}

                                        {/* 唱片放下前的影子 */}
                                        <ellipse className="deck-cut-shadow" cx={CX + 2} cy={CY + 4} rx={22} ry={21} fill="#000" />

                                        {/* 換下一張：手從左邊伸進來，拿起舊唱片往左收走 */}
                                        {swapping && (
                                            <g className="deck-swap-carry">
                                                <g className="deck-swap-lift"><Disc px={swapPx} /></g>
                                                <g className="deck-swap-hand">
                                                    <Hand x={CX - 24 - 14} y={CY - 7} palette={character.palette} />
                                                </g>
                                            </g>
                                        )}

                                        {/* 手拿著唱片從左邊進來，放下後手退出去 */}
                                        <g className="deck-cut-carry">
                                            <g className="deck-cut-lift">
                                                <g className="deck-cut-spin">
                                                    <Disc px={coverPx} />
                                                </g>
                                            </g>
                                            <g className="deck-cut-hand-out">
                                                <Hand x={CX - 24 - 14} y={CY - 7} palette={character.palette} />
                                            </g>
                                        </g>

                                        {/* 唱臂：過場時另一隻手把它推到唱片外圈；之後隨播放進度往內圈移 */}
                                        <g className="deck-cut-arm" style={settled ? { transform: `rotate(${armAngle}deg)` } : undefined}>
                                            <rect x={PIVOT_X - 1} y={PIVOT_Y} width={2} height={38} fill="#c9c3b8" />
                                            <rect x={PIVOT_X} y={PIVOT_Y} width={1} height={38} fill="#9a948c" />
                                            <rect x={PIVOT_X - 3} y={PIVOT_Y + 37} width={6} height={7} fill="#2a2420" />
                                            <rect x={PIVOT_X - 2} y={PIVOT_Y + 38} width={4} height={2} fill="#c8a048" />
                                            <rect x={PIVOT_X - 1} y={PIVOT_Y + 44} width={2} height={2} fill="#9a948c" />
                                            <g className="deck-cut-hand2">
                                                <Hand x={PIVOT_X + 1} y={PIVOT_Y + 34} palette={character.palette} flip />
                                            </g>
                                        </g>
                                        {disk(PIVOT_X, PIVOT_Y, 2, '#4a4440', 'cap')}

                                        <g className="deck-cut-note deck-cut-note--1"><Note x={CX - 10} y={CY - 16} /></g>
                                        <g className="deck-cut-note deck-cut-note--2"><Note x={CX + 4} y={CY - 14} /></g>
                                    </svg>
                                    {/* 底座前側面：傾斜後露出來的厚度 */}
                                    <div
                                        className="deck-plane__front"
                                        style={{ left: pct((32 - PLANE.x) / PLANE.w), width: pct(96 / PLANE.w), top: pct((DECK_FRONT_Y - PLANE.y) / PLANE.h) }}
                                    />
                                </div>
                            </div>

                            {/* 播放中的音符：不跟著傾斜，從傾斜後的唱片上方冒出來 */}
                            <svg className="deck-layer deck-layer--notes" viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} shapeRendering="crispEdges" aria-hidden="true">
                                <g className="deck-pnote deck-pnote--1"><Note x={CX - 12} y={CY + 2} /></g>
                                <g className="deck-pnote deck-pnote--2"><Note x={CX + 4} y={CY + 4} /></g>
                            </svg>
                        </div>
                    </>
                )}
                {settled && stalled && onDeck && !playing && !unavailable && (
                    <button type="button" className="shop-btn shop-btn--primary shop-deck__resume" onClick={onTogglePlay}>
                        <IconPlay size={16} /> 繼續播放
                    </button>
                )}
                {placing ? (
                    <button type="button" className="shop-deck__skip" onClick={skip} aria-label={swapping ? '換唱片中，點一下跳過' : '放上唱盤中，點一下跳過'}>
                        <span className="deck-cut__hint">點一下跳過</span>
                    </button>
                ) : (
                    <button type="button" className="shop-btn shop-deck__back" onClick={onBack}>← 回到店裡</button>
                )}
            </div>

            <aside className="shop-deck__panel">
                <p className="shop-pixel-text shop-deck__status">{status}</p>
                <p className="crate-browser__date">{formatRecordDate(record.date)}</p>
                <h3 className="crate-browser__album font-playfair">{record.album}</h3>
                <p className="crate-browser__artist">{record.artist}</p>

                {unavailable ? (
                    <div className="shop-deck__error">
                        {skipping && <p className="shop-deck__skipping">這張放不出來，馬上換下一張…</p>}
                        <p>{playerError === 101 || playerError === 150
                            ? '這張唱片的版權方不允許在網站內播放，請到串流平台收聽：'
                            : `影片無法播放（錯誤 ${playerError}），請到串流平台收聽：`}</p>
                        <div className="crate-browser__actions">
                            {streamLinks.map(l => (
                                <a key={l.key} href={record[l.key]} target="_blank" rel="noopener noreferrer" className="shop-btn shop-deck__link">{l.label} ↗</a>
                            ))}
                        </div>
                    </div>
                ) : (
                    <div className="shop-deck__progress">
                        <input
                            type="range"
                            min={0}
                            max={canSeek ? Math.floor(time.duration) : 0}
                            step={1}
                            value={canSeek ? Math.floor(Math.min(time.current, time.duration)) : 0}
                            onChange={handleSeek}
                            disabled={!canSeek}
                            aria-label="播放進度"
                            aria-valuetext={`${formatTime(time.current)} / ${formatTime(time.duration)}`}
                            className="turntable-range"
                            style={{ '--progress': `${canSeek ? progress * 100 : 0}%` }}
                        />
                        <div className="shop-deck__times">
                            <span>{canSeek ? formatTime(time.current) : '00:00'}</span>
                            <span>{canSeek ? formatTime(time.duration) : '--:--'}</span>
                        </div>
                    </div>
                )}

                <div className="shop-deck__controls">
                    <button type="button" className="shop-btn shop-btn--square" onClick={onPrev} disabled={!onPrev} aria-label="同一櫃的上一張">
                        <IconSkipBack size={16} />
                    </button>
                    <button
                        type="button"
                        className="shop-btn shop-btn--primary shop-deck__play"
                        onClick={onDeck ? onTogglePlay : onReplay}
                        disabled={placing || unavailable}
                        aria-label={playing ? '暫停' : '播放'}
                    >
                        {playing ? <IconPause size={18} /> : <IconPlay size={18} />}
                    </button>
                    <button type="button" className="shop-btn shop-btn--square" onClick={onNext} disabled={!onNext} aria-label="同一櫃的下一張">
                        <IconSkipForward size={16} />
                    </button>
                    <button type="button" className="shop-btn shop-deck__auto" aria-pressed={autoNext} onClick={onToggleAutoNext}>
                        連續播放 {autoNext ? 'ON' : 'OFF'}
                    </button>
                </div>

                <div className="shop-deck__nav">
                    <button type="button" className="shop-btn" onClick={onRead}>閱讀這天 →</button>
                </div>
                <p className="shop-hud__keys shop-deck__keys">Space 播放／暫停 · ← → 換唱片 · Esc 回到店裡</p>

                {/* 唱盤畫面是坐下來聽的地方，顯示全文：電腦上長文在便條紙裡捲動，播放鍵留在原位；手機和矮視窗整張展開 */}
                {noteText && (
                    <div className={`crate-pop shop-deck__note${noteText.length > LONG_NOTE ? ' shop-deck__note--long' : ''}`}>
                        <span className="crate-pop__label">{noteLabel}</span>
                        {/* 換唱片時重掛，從頭開始讀 */}
                        <div key={record.date} className="shop-deck__note-scroll" role="region" aria-label={noteLabel} tabIndex={0}>
                            <p className="crate-pop__text">{noteText}</p>
                        </div>
                    </div>
                )}
            </aside>
        </div>
    );
};
