// 單日頁：上面是桌上的小日曆（DeskHero），下面是從底下滑上來的一張紙——
// 專輯、放上唱盤、串流、石編的話、專輯補充、（登入後）日曆原文、去年的今天、月曆，最後是前幾天撕下的
import { useEffect, useRef, useState } from 'react';
import { formatDateString, formatLongDate, isDateVisible } from '../utils/dateUtils';
import { getYouTubeId } from '../utils/youtube';
import { parseAlbumNotes } from '../utils/albumNotes';
import { DeskHero } from '../desk/DeskHero';
import { ArticleBody } from './ArticleBody';
import { StudyNotes } from './StudyNotes';
import { MonthCalendar } from './MonthCalendar';
import { RecentDays } from './RecentDays';
import { Cover } from './Cover';
import { SheetEdge } from './TornEdge';
import { IconArrowRight, IconShareUp, IconTurntable, StoneEditorIcon } from './Icons';

const STREAMS = [['youtube', 'YouTube'], ['spotify', 'Spotify'], ['appleMusic', 'Apple Music'], ['other', '其他平台']];

// Windows 的分享面板把文字和連結分開交給接收的程式，很多程式只收連結，專輯和歌手就不見了；
// 所以 Windows 不開分享面板，直接把文字和連結一起複製
const isWindows = /Windows/i.test(navigator.userAgent);

const ShareButton = ({ record, date }) => {
    const [copied, setCopied] = useState(false);
    const timerRef = useRef(0);
    useEffect(() => () => clearTimeout(timerRef.current), []);

    const share = async () => {
        // 分享出去的訊息常在隔天以後才被點開，日期一律寫明、網址帶上日期，對方才會看到同一張專輯；
        // 網址用每日分享頁（scripts/build-share-pages.mjs 產生），LINE／FB 預覽才會是當天的封面
        const dateText = `${date.getMonth() + 1}月${date.getDate()}日`;
        const shareData = {
            title: `JAZZ 365 | ${dateText}`,
            text: `${dateText}的爵士推薦是 ${record.artist} 的《${record.album}》，來聽看看吧`,
            url: `${window.location.origin}/${formatDateString(date).replaceAll('-', '/')}/`,
        };
        if (navigator.share && !isWindows) {
            try { await navigator.share(shareData); } catch { /* 取消分享 */ }
            return;
        }
        try {
            await navigator.clipboard.writeText(`${shareData.text}\n${shareData.url}`);
            setCopied(true);
            clearTimeout(timerRef.current);
            timerRef.current = setTimeout(() => setCopied(false), 2000);
        } catch (err) { console.error('複製失敗', err); }
    };

    return (
        <button type="button" className="btn-line listen__share" aria-label={copied ? '已複製連結' : '分享'} onClick={share}>
            {copied ? '已複製' : <><span className="listen__share-text">分享</span><IconShareUp size={16} /></>}
        </button>
    );
};

const Listen = ({ record, date, onTurntable, onPlay }) => {
    const [open, setOpen] = useState(false);
    const links = STREAMS.filter(([key]) => record[key]);
    const playable = Boolean(getYouTubeId(record.youtube));
    const expanded = open || !playable; // 不能放上唱盤的日子，串流連結直接攤開

    return (
        <div className={`listen ${expanded ? 'listen--open' : ''} ${playable ? '' : 'listen--links'}`}>
            {playable && (
                <button type="button" className="btn-main listen__play" onClick={onPlay}>
                    <IconTurntable size={22} />{onTurntable ? '回到唱盤' : '放上唱盤'}
                </button>
            )}
            {playable && links.length > 0 && (
                <button type="button" className="btn-line listen__more" aria-expanded={open} aria-controls="listen-links" onClick={() => setOpen(v => !v)}>串流</button>
            )}
            <div id="listen-links" className="listen__links">
                {links.map(([key, label]) => <a key={key} href={record[key]} target="_blank" rel="noreferrer" className="btn-line">{label}</a>)}
            </div>
            <ShareButton record={record} date={date} />
        </div>
    );
};

const AlbumNotes = ({ text }) => {
    const sections = parseAlbumNotes(text);
    return (
        <section aria-label="專輯補充" className={`notes ${sections.length > 1 ? 'notes--many' : ''}`}>
            {sections.map(({ heading, paragraphs }, i) => (
                <article key={i}>
                    {sections.length > 1 && <span className="notes__n" aria-hidden="true">{i + 1}</span>}
                    {heading && <h2>{heading}</h2>}
                    {paragraphs.map((p, n) => <p key={n}>{p}</p>)}
                </article>
            ))}
        </section>
    );
};

// 標題越長字越小，才不會變成好幾行巨字
const titleSize = (album) => (album.length > 34 ? 'day__title--long' : album.length > 18 ? 'day__title--mid' : '');

// 這天沒有東西可以看的時候說明原因
const emptyText = (dateKey) => {
    const today = formatDateString(new Date());
    if (dateKey === today && !isDateVisible(dateKey)) return ['早上 7 點翻開', '每天早上 7 點（臺灣時間）會翻到新的一頁，先看看前一天的唱片吧。'];
    if (dateKey > today) return ['這天還沒到', '日曆只翻到今天，到了那天早上 7 點再來看。'];
    return ['這天沒有推薦', '翻到別天看看，或是用上面的「隨機一聽」抽一張。'];
};

export const DayPage = ({
    date, data, ready, intro, onIntroDone,
    onTurn, canPrev, canNext, onToday,
    month, onMonthChange, lastYear, onWall,
    onTurntable, onPlay,
    privateText, privateFailed, privateToken,
}) => {
    const dateKey = formatDateString(date);
    const record = data[dateKey];
    const isToday = dateKey === formatDateString(new Date());
    // 進站動畫走到哪裡：dark 還在載入、turning 正在翻、landing 日曆升上去而紙滑上來、idle 結束
    const [phase, setPhase] = useState(intro ? 'dark' : 'idle');
    const advance = (next) => {
        setPhase(next);
        if (next === 'idle') onIntroDone();
    };

    const empty = ready && !record ? emptyText(dateKey) : null;
    const hasText = Boolean(record?.albumNotes?.trim() || privateText || privateFailed);

    return (
        <main className={`day day--${phase}`}>
            <DeskHero
                dateKey={dateKey}
                data={data}
                ready={ready}
                phase={phase}
                onPhase={advance}
                onTurn={onTurn}
                canPrev={canPrev}
                canNext={canNext}
                blank={empty?.[0] ?? ''}
            />

            <div className="day__body wood">
                <div className="sheet day__sheet">
                    <SheetEdge />
                    <div className="sheet__paper paper">
                        <div className="day__flip">
                            <button type="button" disabled={!canPrev} onClick={() => onTurn(-1)}>‹ 前一天</button>
                            <p>
                                <time dateTime={dateKey} aria-live="polite">{formatLongDate(date)}</time>
                                {!isToday && <button type="button" onClick={onToday}>回到今天</button>}
                            </p>
                            <button type="button" disabled={!canNext} onClick={() => onTurn(1)}>後一天 ›</button>
                        </div>

                        {record && (
                            <div key={dateKey} className="day__top">
                                <div className="day__name">
                                    <h1 className={titleSize(record.album)}>{record.album}</h1>
                                    <p>{record.artist}</p>
                                </div>
                                <Listen record={record} date={date} onTurntable={onTurntable} onPlay={onPlay} />
                                {record.editorNote?.trim() && (
                                    <section aria-label="石編的話" className="day__editor">
                                        <h2><StoneEditorIcon />石編的話</h2>
                                        <p>{record.editorNote}</p>
                                    </section>
                                )}
                            </div>
                        )}
                        {empty && (
                            <div key={dateKey} className="day__top day__top--empty">
                                <div className="day__name"><h1>{empty[0]}</h1><p>{empty[1]}</p></div>
                            </div>
                        )}

                        <div className={`day__more ${hasText ? 'day__more--text' : ''}`}>
                            {hasText && (
                                <div key={dateKey} className="day__text">
                                    {record?.albumNotes?.trim() && <AlbumNotes text={record.albumNotes} />}
                                    {privateText && (
                                        <section aria-labelledby="private-title" className="day__private">
                                            <h2 id="private-title">日曆原文<span>只有受邀讀者看得到</span></h2>
                                            {privateText.content.trim() && <ArticleBody content={privateText.content} noteIdPrefix={dateKey} />}
                                            <StudyNotes vocab={privateText.vocab} grammar={privateText.grammar} date={dateKey} token={privateToken} />
                                        </section>
                                    )}
                                    {!privateText && privateFailed && <p role="status">日曆原文讀取失敗，請重新整理再試一次。</p>}
                                </div>
                            )}
                            <aside className="day__aside">
                                {lastYear && (
                                    <section aria-labelledby="last-year-title" className="last-year">
                                        <h2 id="last-year-title">去年的今天</h2>
                                        <a href={`#${lastYear.date}`}>
                                            <Cover record={lastYear} />
                                            <span><strong>{lastYear.album}</strong><span>{lastYear.artist}</span></span>
                                            <IconArrowRight size={16} />
                                        </a>
                                    </section>
                                )}
                                <MonthCalendar month={month} onMonthChange={onMonthChange} selectedDate={date} data={data} />
                            </aside>
                        </div>
                    </div>
                </div>

                <RecentDays dateKey={dateKey} data={data} onWall={onWall} />
            </div>
        </main>
    );
};
