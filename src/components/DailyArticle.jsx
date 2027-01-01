// src/components/DailyArticle.jsx
import { useState, useEffect, useRef } from 'react';
import { EditorNote } from './EditorNote';
import { IconDisc, IconArrowRight, IconShare, IconCheck } from './Icons';
import { VintageJazzText } from './VintageJazzText';
import { ArticleBody } from './ArticleBody';
import { StudyNotes } from './StudyNotes';
import { formatDateString } from '../utils/dateUtils';

// Windows 的分享面板把文字和連結分開交給接收的程式，很多程式只收連結，專輯和歌手就不見了；
// 所以 Windows 不開分享面板，直接把文字和連結一起複製
const isWindows = /Windows/i.test(navigator.userAgent);

export const DailyArticle = ({
    currentData,
    selectedDate,
    youtubeId,
    lastYear,
    setIsImmersive,
    privateText,           // 日曆原文、單字、文法：管理者或受邀讀者登入後才有
    privateFailed = false, // 已登入但讀取失敗
    privateToken = '',     // 聽單字和例句的語音要用的登入憑證
    className = '',
}) => {
    const [isCopied, setIsCopied] = useState(false);
    const copyTimerRef = useRef(null);

    useEffect(() => {
        return () => { if (copyTimerRef.current) clearTimeout(copyTimerRef.current); };
    }, []);

    const dateKey = formatDateString(selectedDate);

    const handleShare = async () => {
        // 分享出去的訊息常在隔天以後才被點開，日期一律寫明、網址帶上日期，對方才會看到同一張專輯；
        // 網址用每日分享頁（scripts/build-share-pages.mjs 產生），LINE／FB 預覽才會是當天的封面
        const dateText = `${selectedDate.getMonth() + 1}月${selectedDate.getDate()}日`;

        const shareData = {
            title: `JAZZ 365 | ${dateText}`,
            text: `${dateText}的爵士推薦是 ${currentData.artist} 的《${currentData.album}》，來聽看看吧`,
            url: `${window.location.origin}/${dateKey.replaceAll('-', '/')}/`,
        };

        if (navigator.share && !isWindows) {
            try { await navigator.share(shareData); } catch (err) { console.log('分享取消', err); }
        } else {
            try {
                await navigator.clipboard.writeText(`${shareData.text}\n${shareData.url}`);
                setIsCopied(true);
                if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                copyTimerRef.current = setTimeout(() => setIsCopied(false), 2000);
            } catch (err) { console.error('複製失敗', err); }
        }
    };

    const monthName = selectedDate.toLocaleDateString('en-US', { month: 'long' });

    // 專輯名長短差很多（多數 ≤18 字，少數超過 30 字），大標字級跟著長度往下調，避免長標題變成好幾行巨字
    const headline = currentData?.album || '';
    const isLongHeadline = headline.length > 30;
    const headlineSize = isLongHeadline
        ? 'text-xl lg:text-3xl'
        : headline.length > 18
            ? 'text-2xl lg:text-4xl'
            : 'text-3xl lg:text-5xl';

    if (!currentData) {
        return (
            <div className={`relative w-full max-w-5xl mx-auto ${className}`}>
                <div className="relative flex flex-col items-center justify-center min-h-[65vh] text-center overflow-hidden px-6">

                    {/* 大日期水印背景 */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none">
                        <span className="font-playfair text-[16rem] lg:text-[22rem] font-black text-stone-900 leading-none opacity-[0.04]">
                            {String(selectedDate.getDate()).padStart(2, '0')}
                        </span>
                    </div>

                    {/* 頂部裝飾線 */}
                    <div className="relative z-10 w-full max-w-xs mb-12">
                        <div className="flex items-center gap-4">
                            <div className="flex-1 h-[1px] bg-stone-900/20"></div>
                            <span className="text-[11px] tracking-[0.4em] text-stone-500/60 font-bold uppercase">
                                {String(selectedDate.getDate()).padStart(2, '0')} {monthName.toUpperCase()}
                            </span>
                            <div className="flex-1 h-[1px] bg-stone-900/20"></div>
                        </div>
                    </div>

                    {/* 旋轉黑膠 */}
                    <div className="relative z-10 mb-10">
                        <IconDisc size={88} className="text-stone-500/30 animate-spin-slow" />
                    </div>

                    {/* 主標題 */}
                    <div className="relative z-10 mb-6">
                        <h2 className="font-playfair text-4xl lg:text-5xl font-black tracking-tight uppercase text-stone-500/50 mb-3">
                            Rest & Listen
                        </h2>
                        <p className="font-tc text-xs tracking-[0.3em] text-stone-500/40">
                            本日無推薦曲目
                        </p>
                    </div>

                    {/* 爵士引言 */}
                    <div className="relative z-10 max-w-xs mt-4">
                        <p className="font-serif text-stone-500/40 text-base italic leading-relaxed">
                            "Music is the silence between the notes."
                        </p>
                        <p className="text-[11px] tracking-[0.3em] text-stone-500/30 mt-3 uppercase">
                            — Claude Debussy
                        </p>
                    </div>

                    {/* 底部裝飾點 */}
                    <div className="relative z-10 mt-14 flex items-center gap-2">
                        <span className="w-1 h-1 rounded-full bg-stone-500/20"></span>
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500/30"></span>
                        <span className="w-1 h-1 rounded-full bg-stone-500/20"></span>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className={`relative w-full max-w-5xl mx-auto ${className}`}>
            {/* 封面在左、所有資訊收在右側 —— 日期／專輯／藝人只出現一次；封面靠上對齊，專輯補充再長也不會把封面往下推；日文原文與翻譯只有管理者登入後才顯示 */}
            <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
                {/* 復古爵士海報文字裝飾：散落在右半邊，只在桌機＋短標題時顯示 */}
                {!isLongHeadline && (
                    <div className="hidden lg:block absolute inset-0 pointer-events-none">
                        <VintageJazzText />
                    </div>
                )}

                {/* 左側：專輯封面 */}
                <div className="lg:col-span-5 relative z-10 w-full max-w-sm mx-auto lg:max-w-none">
                    <div className="aspect-square w-full relative bg-stone-200 overflow-hidden group retro-album-frame">
                        {currentData.imageUrl ? (
                            <img
                                src={currentData.imageUrl}
                                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                                alt={currentData.album}
                            />
                        ) : youtubeId ? (
                            <img
                                src={`https://img.youtube.com/vi/${youtubeId}/maxresdefault.jpg`}
                                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                                alt={currentData.album}
                                onError={(e) => {
                                    if (e.target.src.includes('maxresdefault.jpg')) e.target.src = `https://img.youtube.com/vi/${youtubeId}/hqdefault.jpg`;
                                    else if (e.target.src.includes('hqdefault.jpg')) e.target.src = `https://img.youtube.com/vi/${youtubeId}/mqdefault.jpg`;
                                    else if (e.target.src.includes('mqdefault.jpg')) e.target.src = `https://img.youtube.com/vi/${youtubeId}/default.jpg`;
                                }}
                            />
                        ) : (
                            <div className="absolute inset-0 flex flex-col items-center justify-center text-stone-400 bg-[#EFECE5]">
                                <IconDisc size={64} className="opacity-20 mb-4" />
                                <span className="text-xs font-bold tracking-widest uppercase opacity-50">No Image Source</span>
                            </div>
                        )}
                    </div>
                </div>

                {/* 右側：日期、專輯、藝人、石編的話、聆聽入口 */}
                <div className="lg:col-span-7 relative z-10 flex flex-col gap-5">
                    <header className="flex flex-col gap-3">
                        <div className="flex items-baseline gap-3">
                            <span className="font-playfair text-6xl lg:text-7xl font-black text-stone-900 tracking-tighter leading-none [font-variant-numeric:lining-nums]">
                                {String(selectedDate.getDate()).padStart(2, '0')}
                            </span>
                            <span className="text-2xl lg:text-3xl font-playfair italic transition-colors duration-1000" style={{ color: 'var(--mood-accent)' }}>
                                {monthName}
                            </span>
                        </div>
                        <h2 className={`${headlineSize} font-black tracking-tight text-stone-900 font-playfair leading-[1.1] uppercase [overflow-wrap:anywhere] [text-wrap:balance]`}>
                            {headline}
                        </h2>
                        <p className="text-sm lg:text-base font-bold tracking-widest text-stone-800 uppercase leading-relaxed">
                            {currentData.artist}
                        </p>
                    </header>

                    {currentData?.editorNote?.trim() && (
                        <EditorNote note={currentData.editorNote} />
                    )}

                    <div className="h-[2px] bg-stone-900/80 mt-1"></div>

                    {youtubeId && (
                        <button
                            onClick={() => setIsImmersive(true)}
                            className="w-full flex items-center justify-center gap-3"
                            style={{
                                minHeight: '56px',
                                fontSize: '12px',
                                letterSpacing: '0.25em',
                                fontFamily: "'Courier New', Courier, monospace",
                                fontWeight: 'bold',
                                background: '#fde8cc',
                                color: '#9a4a10',
                                border: '2px solid #f5c49a',
                                cursor: 'pointer',
                                transition: 'background 0.2s',
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = '#fbd9a8'}
                            onMouseLeave={e => e.currentTarget.style.background = '#fde8cc'}
                        >
                            <IconDisc className="animate-spin-slow" size={18} />
                            VINYL LISTENING
                        </button>
                    )}

                    {/* 串流按鈕 — retro OS style */}
                    <div>
                                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {currentData.youtube && (
                                <a href={currentData.youtube} target="_blank" rel="noreferrer" className="retro-stream retro-stream-yt">
                                    YOUTUBE <IconArrowRight size={12}/>
                                </a>
                            )}
                            {currentData.spotify && (
                                <a href={currentData.spotify} target="_blank" rel="noreferrer" className="retro-stream retro-stream-sp">
                                    SPOTIFY <IconArrowRight size={12}/>
                                </a>
                            )}
                            {currentData.appleMusic && (
                                <a href={currentData.appleMusic} target="_blank" rel="noreferrer" className="retro-stream retro-stream-am">
                                    APPLE MUSIC <IconArrowRight size={12}/>
                                </a>
                            )}
                            {currentData.other && (
                                <a href={currentData.other} target="_blank" rel="noreferrer" className="retro-stream">
                                    OTHER <IconArrowRight size={12}/>
                                </a>
                            )}
                            <button
                                onClick={handleShare}
                                className={`retro-stream ${isCopied ? 'retro-stream-copied' : ''} ${(!currentData.youtube && !currentData.spotify && !currentData.appleMusic && !currentData.other) ? 'col-span-2 sm:col-span-3' : ''}`}
                            >
                                {isCopied ? 'COPIED!' : 'SHARE'}
                                {isCopied ? <IconCheck size={12}/> : <IconShare size={12}/>}
                            </button>
                        </div>
                    </div>

                    {currentData?.albumNotes?.trim() && (
                        <section aria-labelledby={`album-notes-${dateKey}`} className="mt-3 pt-4 border-t-2 border-stone-900/70">
                            <h3 id={`album-notes-${dateKey}`} className="font-mono text-[11px] tracking-[0.3em] text-stone-600 uppercase mb-2">Album Notes</h3>
                            <p className="font-tc text-sm leading-relaxed text-stone-800 tracking-wide whitespace-pre-line">{currentData.albumNotes}</p>
                        </section>
                    )}

                    {lastYear && (
                        <section aria-labelledby={`last-year-${dateKey}`} className="mt-3 pt-4 border-t-2 border-stone-900/70">
                            <h3 id={`last-year-${dateKey}`} className="font-mono text-[11px] tracking-[0.3em] text-stone-600 uppercase mb-2">
                                One Year Ago · 去年的今天
                            </h3>
                            <a href={`#${lastYear.date}`} className="group flex items-center gap-3">
                                {lastYear.imageUrl ? (
                                    <img src={lastYear.imageUrl} alt="" loading="lazy" className="w-12 h-12 object-cover border border-stone-900/40 flex-shrink-0" />
                                ) : (
                                    <span className="w-12 h-12 flex items-center justify-center bg-stone-800 flex-shrink-0">
                                        <IconDisc size={20} className="text-stone-500" />
                                    </span>
                                )}
                                <span className="min-w-0 flex-1">
                                    <span className="block font-playfair font-bold text-stone-900 uppercase truncate group-hover:underline">{lastYear.album}</span>
                                    <span className="block text-xs tracking-widest text-stone-600 uppercase truncate">{lastYear.artist} · {lastYear.date.replaceAll('-', '.')}</span>
                                </span>
                                <IconArrowRight size={14} className="text-stone-600 flex-shrink-0" />
                            </a>
                        </section>
                    )}
                </div>
            </div>

            {privateText && (
                <section aria-labelledby={`calendar-text-${dateKey}`} className="relative z-10 mt-12 pt-6 border-t-2 border-dashed border-stone-900/40 max-w-3xl mx-auto">
                    <h3 id={`calendar-text-${dateKey}`} className="font-mono text-[11px] tracking-[0.3em] text-stone-600 uppercase mb-5">
                        Calendar Text · 日曆原文
                        <span className="ml-2 normal-case tracking-normal font-tc text-[#9a4a10]">（僅受邀讀者可見）</span>
                    </h3>
                    {privateText.content.trim() && <ArticleBody content={privateText.content} noteIdPrefix={dateKey} />}
                    <StudyNotes vocab={privateText.vocab} grammar={privateText.grammar} date={dateKey} token={privateToken} />
                </section>
            )}
            {!privateText && privateFailed && (
                <p role="status" className="relative z-10 mt-12 max-w-3xl mx-auto font-tc text-sm text-stone-600">
                    日曆原文讀取失敗，請重新整理再試一次。
                </p>
            )}
        </div>
    );
};
