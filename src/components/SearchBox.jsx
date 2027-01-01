// 依樂手／專輯搜尋所有年份；第一次點進來才載入其他年份的資料（onOpen），平常瀏覽不受影響。
// 電腦的搜尋框一直在頁首上；手機按放大鏡才從上面展開
import { useCallback, useEffect, useRef, useState } from 'react';
import { matchesQuery } from '../utils/searchEntries';
import { parseDateKey } from '../utils/dateUtils';
import { IconSearch, IconX } from './Icons';
import { Cover } from './Cover';

const MAX_RESULTS = 30;

export const SearchBox = ({ data, onOpen, onPick }) => {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const boxRef = useRef(null), inputRef = useRef(null);
    const searching = open && query.trim();
    const matches = searching
        ? Object.keys(data).filter(date => matchesQuery({ date, ...data[date] }, query)).sort((a, b) => b.localeCompare(a))
        : [];

    const show = () => { setOpen(true); onOpen(); };
    const close = useCallback(() => {
        setOpen(false);
        setQuery('');
        inputRef.current?.blur();
    }, []);

    useEffect(() => {
        if (!open) return;
        const onDown = (e) => { if (!boxRef.current?.contains(e.target)) setOpen(false); };
        const onKey = (e) => { if (e.key === 'Escape') close(); };
        document.addEventListener('pointerdown', onDown);
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onDown);
            window.removeEventListener('keydown', onKey);
        };
    }, [open, close]);

    return (
        <div ref={boxRef} className={`search ${open ? 'search--open' : ''}`}>
            {/* 手機要在點擊當下把焦點放進輸入框，鍵盤才會跳出來，所以輸入框一直都在，只是先藏著 */}
            <button type="button" className="search__toggle" aria-label="搜尋" aria-expanded={open} onClick={() => { show(); inputRef.current?.focus(); }}>
                <IconSearch size={18} />
            </button>
            <div className="search__box">
                <label className="search__field">
                    <IconSearch size={18} />
                    <input
                        ref={inputRef}
                        type="search"
                        value={query}
                        onChange={e => { setQuery(e.target.value); setOpen(true); }}
                        onFocus={show}
                        placeholder="樂手或專輯"
                        aria-label="搜尋樂手或專輯"
                        spellCheck={false}
                    />
                </label>
                <button type="button" className="search__close" aria-label="關閉搜尋" onClick={close}><IconX size={20} /></button>
                {searching && (
                    <div className="search__results paper">
                        <p role="status">
                            {matches.length ? `找到 ${matches.length} 張` : '找不到符合的唱片'}
                            {matches.length > MAX_RESULTS && `，先列出最近的 ${MAX_RESULTS} 張`}
                        </p>
                        <ul>
                            {matches.slice(0, MAX_RESULTS).map(date => (
                                <li key={date}>
                                    <button type="button" onClick={() => { close(); onPick(parseDateKey(date)); }}>
                                        <Cover record={{ date, ...data[date] }} />
                                        <span>
                                            <strong>{data[date].album}</strong>
                                            <span>{data[date].artist}</span>
                                            <span>{date.replaceAll('-', '.')}</span>
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>
        </div>
    );
};
