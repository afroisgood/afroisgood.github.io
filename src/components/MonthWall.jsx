// src/components/MonthWall.jsx
// 月份唱片牆：把一整個月的封面照星期排成牆，點封面跳到那天的單日頁

import { formatDateString, isAtMinMonth } from '../utils/dateUtils';
import { Cover } from './Cover';
import { SheetEdge } from './TornEdge';

const WallTile = ({ date, record, isSelected, onPick }) => (
    <button
        type="button"
        onClick={() => onPick(date)}
        aria-label={`${date.getMonth() + 1}月${date.getDate()}日：${record.artist}《${record.album}》`}
        aria-current={isSelected ? 'date' : undefined}
        className="wall__tile"
    >
        <Cover record={record} />
        <span className="wall__day">{date.getDate()}</span>
        {/* 桌機滑過或鍵盤聚焦時浮出專輯資訊；手機直接點就跳到那天 */}
        <span className="wall__info"><strong>{record.album}</strong><span>{record.artist}</span></span>
    </button>
);

export const MonthWall = ({ month, data, selectedDate, onPick, onMonthChange }) => {
    const year = month.getFullYear();
    const m = month.getMonth();
    const daysInMonth = new Date(year, m + 1, 0).getDate();
    const leadingBlanks = new Date(year, m, 1).getDay();
    const selectedKey = formatDateString(selectedDate);
    const days = Array.from({ length: daysInMonth }, (_, i) => new Date(year, m, i + 1));
    const filled = days.filter(d => data[formatDateString(d)]).length;
    const now = new Date();
    const atMax = year > now.getFullYear() || (year === now.getFullYear() && m >= now.getMonth());
    const go = (step) => () => onMonthChange(new Date(year, m + step, 1));

    return (
        <main className="wall wood">
            <div className="sheet">
                <SheetEdge />
                <div className="sheet__paper paper">
                    <header className="wall__head">
                        <div>
                            <h1 aria-live="polite">{year} 年 {m + 1} 月</h1>
                            <p>{filled ? `${filled} 張唱片` : '這個月還沒有唱片'}</p>
                        </div>
                        <div>
                            <button type="button" className="btn-line" aria-label="上個月" disabled={isAtMinMonth(month)} onClick={go(-1)}>‹</button>
                            <button type="button" className="btn-line" aria-label="下個月" disabled={atMax} onClick={go(1)}>›</button>
                        </div>
                    </header>
                    <div className="wall__week" aria-hidden="true">{[...'日一二三四五六'].map(w => <span key={w}>{w}</span>)}</div>
                    <div className="wall__grid">
                        {Array.from({ length: leadingBlanks }, (_, i) => <span key={'blank' + i} className="wall__blank" aria-hidden="true" />)}
                        {days.map(date => {
                            const key = formatDateString(date);
                            return data[key] ? (
                                <WallTile key={key} date={date} record={{ date: key, ...data[key] }} isSelected={key === selectedKey} onPick={onPick} />
                            ) : (
                                <span key={key} className="wall__empty" aria-hidden="true">{date.getDate()}</span>
                            );
                        })}
                    </div>
                </div>
            </div>
        </main>
    );
};
