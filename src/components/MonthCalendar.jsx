// 月曆：點有推薦的日子就翻到那一天
import { formatDateString, isAtMinMonth } from '../utils/dateUtils';

export const MonthCalendar = ({ month, onMonthChange, selectedDate, data }) => {
    const year = month.getFullYear(), m = month.getMonth(), now = new Date();
    const days = new Date(year, m + 1, 0).getDate();
    const todayKey = formatDateString(now), selectedKey = formatDateString(selectedDate);
    const atMax = year > now.getFullYear() || (year === now.getFullYear() && m >= now.getMonth());
    const go = (step) => () => onMonthChange(new Date(year, m + step, 1));

    return (
        <section aria-label="月曆" className="month">
            <div className="month__head">
                <button type="button" aria-label="上個月" disabled={isAtMinMonth(month)} onClick={go(-1)}>‹</button>
                <h2 aria-live="polite">{year} 年 {m + 1} 月</h2>
                <button type="button" aria-label="下個月" disabled={atMax} onClick={go(1)}>›</button>
            </div>
            <div className="month__grid">
                {[...'日一二三四五六'].map(w => <span key={w} className="month__week" aria-hidden="true">{w}</span>)}
                {Array.from({ length: days }, (_, i) => {
                    const date = new Date(year, m, i + 1), key = formatDateString(date);
                    const style = i === 0 ? { gridColumnStart: date.getDay() + 1 } : undefined;
                    const className = date.getDay() === 0 ? 'month__sunday' : undefined;
                    if (!data[key]) return <span key={key} className={className} style={style}>{i + 1}</span>;
                    return (
                        <a
                            key={key}
                            href={`#${key}`}
                            className={className}
                            style={style}
                            aria-current={key === selectedKey ? 'date' : undefined}
                            aria-label={`${m + 1} 月 ${i + 1} 日${key === todayKey ? '，今天' : ''}，${data[key].artist}《${data[key].album}》`}
                        >
                            {i + 1}
                        </a>
                    );
                })}
            </div>
        </section>
    );
};
