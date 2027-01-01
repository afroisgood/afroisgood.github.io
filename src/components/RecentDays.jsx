// 前幾天撕下的：選到那天的前七張，一張張小日曆紙排在桌上，手機左右滑
import { addDays, parseDateKey } from '../utils/dateUtils';
import { Cover } from './Cover';
import { TornEdge } from './TornEdge';

const WEEK = '日一二三四五六';
const DAYS = 7;

export const RecentDays = ({ dateKey, data, onWall }) => {
    const pages = Array.from({ length: DAYS }, (_, i) => addDays(dateKey, -1 - i)).filter(key => data[key]);
    if (!pages.length) return null;
    const latest = parseDateKey(pages[0]);

    return (
        <section aria-labelledby="recent-title" className="recent">
            <div className="recent__head">
                <h2 id="recent-title">前幾天撕下的</h2>
                <button type="button" onClick={() => onWall(latest)}>看整個 {latest.getMonth() + 1} 月</button>
            </div>
            <ul className="recent__row">
                {pages.map(key => {
                    const date = parseDateKey(key), { album, artist } = data[key];
                    return (
                        <li key={key}>
                            <a href={`#${key}`} className="torn" aria-label={`${date.getMonth() + 1} 月 ${date.getDate()} 日，${artist}《${album}》`}>
                                <TornEdge seed={date.getDate() * 3 + 1} />
                                <Cover record={{ date: key, ...data[key] }} />
                                <span className="torn__date">
                                    <b>{String(date.getDate()).padStart(2, '0')}</b>
                                    <span>{date.getMonth() + 1} 月<br />星期{WEEK[date.getDay()]}</span>
                                </span>
                            </a>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
};
