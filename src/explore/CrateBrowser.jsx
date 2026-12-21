// 翻唱片：唱片斜靠在木箱裡，後面幾張露出上緣；往前翻時最前面那張倒向自己，點它可以抽出來看。
// 抽到喜歡的就放上唱盤，切到唱盤畫面播放
import { useEffect, useRef, useState } from 'react';
import { coverSrc, getYouTubeId, formatRecordDate } from './crates';

export const Cover = ({ record }) => {
    const [broken, setBroken] = useState(false);
    const src = coverSrc(record);
    return src && !broken ? (
        <img src={src} alt={`${record.artist}《${record.album}》封面`} onError={() => setBroken(true)} className="w-full h-full object-cover" />
    ) : (
        <span className="crate-cover__blank font-playfair">{record.album}</span>
    );
};

// 箱子裡畫出來的範圍：最前面這張往後數 BEHIND 張（最後一張是透明的，往前翻時才淡入），再加上剛翻過去、正在倒下的那張
const BEHIND = 7;

/** 這次要畫的唱片：[{ i, d }]，d 是離最前面幾張（0 最前面、正數在後面、-1 剛翻過去）。唱片少的櫃子不重複畫同一張 */
const digSlots = (index, n) => {
    const slots = [];
    const seen = new Set();
    const add = (d) => {
        const i = ((index + d) % n + n) % n;
        if (seen.has(i)) return;
        seen.add(i);
        slots.push({ i, d });
    };
    for (let d = 0; d <= BEHIND; d++) add(d);
    add(-1);
    return slots;
};

const digClass = (d, pulled) => {
    if (d === 0) return pulled ? 'dig-rec dig-rec--pulled' : 'dig-rec dig-rec--front';
    if (d < 0) return 'dig-rec dig-rec--flipped dig-rec--gone';
    return d >= BEHIND ? 'dig-rec dig-rec--gone' : 'dig-rec';
};

export const CrateBrowser = ({ crate, records, startIndex = 0, enabled, covered = false, nowPlayingDate, onClose, onPlay, onRead }) => {
    const [index, setIndex] = useState(startIndex);
    const [pulled, setPulled] = useState(false); // 最前面這張從箱子裡抽出來看
    const swipeRef = useRef(null);
    const swipedRef = useRef(false); // 剛滑過一次：放開手指時跟著來的 click 不算點唱片
    const closeRef = useRef(null);
    const record = records[index];
    const onDeck = nowPlayingDate === record?.date;
    // 已經在唱盤上的這張不再放一次（會重播過場、歌也從頭開始），改用底部播放器控制
    const canPlay = Boolean(getYouTubeId(record?.youtube)) && !onDeck;
    const note = record?.editorNote?.trim();
    const albumNote = record?.albumNotes?.trim();

    // 往年的櫃子一整年都在裡面，可以直接跳到某個月
    const months = crate.months;
    const month = months && Number(record?.date.slice(5, 7));
    const jumpTo = (start) => {
        if (start === index) return;
        setPulled(false);
        setIndex(start);
    };

    const flip = (step) => {
        if (records.length < 2) return;
        setPulled(false);
        setIndex(i => (i + step + records.length) % records.length);
    };

    useEffect(() => { closeRef.current?.focus(); }, []);

    useEffect(() => {
        if (!enabled) return;
        const onKey = (e) => {
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            if (e.key === 'Escape') { e.preventDefault(); onClose(); }
            else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); flip(-1); }
            else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); flip(1); }
            else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); setPulled(true); }
            else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); setPulled(false); }
            else if (e.key === 'Enter' && !e.target.closest?.('button, a') && canPlay) { e.preventDefault(); onPlay(record); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    });

    if (!record) return null;

    const onPointerDown = (e) => { swipeRef.current = e.clientX; swipedRef.current = false; };
    const onPointerUp = (e) => {
        if (swipeRef.current === null) return;
        const dx = e.clientX - swipeRef.current;
        swipeRef.current = null;
        if (Math.abs(dx) > 40) {
            swipedRef.current = true;
            flip(dx < 0 ? 1 : -1);
        }
    };
    // 點最前面那張：抽出來／放回去；點後面露出來的那張：直接翻到它
    const pickSlot = (i, d) => {
        if (swipedRef.current) { swipedRef.current = false; return; }
        if (d === 0) setPulled(v => !v);
        else if (d > 0) jumpTo(i);
    };

    return (
        // covered：唱盤畫面蓋在上面時，Tab 和螢幕報讀都跳過底下的唱片櫃
        <div className="crate-browser" role="dialog" aria-modal="true" aria-label={`翻唱片：${crate.title}`} inert={covered} aria-hidden={covered || undefined}>
            <header className="crate-browser__head">
                <div>
                    <p className="shop-pixel-text crate-browser__eyebrow">{crate.label} {crate.sub}</p>
                    <h3 className="crate-browser__title">{crate.title}</h3>
                    <p className="crate-browser__desc">{crate.desc}</p>
                </div>
                <button ref={closeRef} type="button" className="shop-btn" onClick={onClose}>✕ 放回去</button>
            </header>

            {months && (
                <div className="crate-months" role="group" aria-label="跳到月份">
                    {months.map(m => (
                        <button
                            key={m.month}
                            type="button"
                            className="shop-btn crate-months__btn"
                            aria-pressed={m.month === month}
                            onClick={() => jumpTo(m.start)}
                        >
                            {m.label}
                        </button>
                    ))}
                </div>
            )}

            <div className="crate-browser__body">
                <div className="crate-browser__stage">
                    <button type="button" className="shop-btn shop-btn--square" onClick={() => flip(-1)} disabled={records.length < 2} aria-label="上一張">‹</button>
                    <div
                        className="crate-dig"
                        onPointerDown={onPointerDown}
                        onPointerUp={onPointerUp}
                        onPointerCancel={() => { swipeRef.current = null; }}
                    >
                        <div className="crate-dig__scene">
                            {digSlots(index, records.length).map(({ i, d }) => {
                                const r = records[i];
                                return (
                                    <button
                                        key={r.date}
                                        type="button"
                                        className={digClass(d, pulled)}
                                        style={{ '--d': d }}
                                        tabIndex={d === 0 ? 0 : -1}
                                        aria-hidden={d === 0 ? undefined : true}
                                        aria-label={d === 0 ? `${pulled ? '放回去' : '抽出來看'}：${r.album}` : undefined}
                                        aria-pressed={d === 0 ? pulled : undefined}
                                        onClick={() => pickSlot(i, d)}
                                    >
                                        <Cover record={r} />
                                        {d === 0 && onDeck && <span className="shop-pixel-text crate-cover__playing">ON DECK</span>}
                                    </button>
                                );
                            })}
                            <span className="crate-dig__side crate-dig__side--l" aria-hidden="true" />
                            <span className="crate-dig__side crate-dig__side--r" aria-hidden="true" />
                            <span className="crate-dig__front" aria-hidden="true">
                                <span className="shop-pixel-text crate-dig__label">{crate.label}</span>
                                <span className="shop-pixel-text crate-dig__sub">{crate.sub}</span>
                            </span>
                        </div>
                    </div>
                    <button type="button" className="shop-btn shop-btn--square" onClick={() => flip(1)} disabled={records.length < 2} aria-label="下一張">›</button>
                </div>
                <p className="crate-browser__count">
                    <span className="shop-pixel-text">{index + 1} / {records.length}</span>
                    <span className="crate-browser__hint">{pulled ? '再點一次放回去' : '點唱片抽出來看'}</span>
                </p>

                <div className="crate-browser__info">
                    <p className="crate-browser__date">{formatRecordDate(record.date)}</p>
                    <h4 className="crate-browser__album font-playfair">{record.album}</h4>
                    <p className="crate-browser__artist">{record.artist}</p>

                    <div className="crate-browser__actions">
                        <button type="button" className="shop-btn shop-btn--primary" disabled={!canPlay} onClick={() => onPlay(record)}>
                            {onDeck ? '♪ 唱盤上' : '▶ 放上唱盤'}
                        </button>
                        <button type="button" className="shop-btn" onClick={() => onRead(record)}>閱讀這天 →</button>
                    </div>
                    {!canPlay && !onDeck && <p className="crate-browser__desc">這張沒有試聽連結，可以先看這天的文章</p>}

                    {(note || albumNote) && (
                        <div className="crate-pop">
                            <span className="crate-pop__label">{note ? '石編的話' : '專輯補充'}</span>
                            <p className="crate-pop__text">{note || albumNote}</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};
