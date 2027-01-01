// src/App.jsx
import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';

import { useYouTubePlayer } from './hooks/useYouTubePlayer';
import { addDays, FIRST_DATE, FIRST_YEAR, formatDateString, isDateVisible, lastYearDateString, parseDateKey } from './utils/dateUtils';
import { getYouTubeId } from './utils/youtube';
import { SiteHeader, SiteNav } from './components/SiteHeader';
import { SiteFooter } from './components/SiteFooter';
import { DayPage } from './components/DayPage';
import { MonthWall } from './components/MonthWall';
import { MiniPlayer } from './components/MiniPlayer';
import { ChangelogModal } from './components/ChangelogModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { LoginModal } from './components/LoginModal';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { AdminPanel } from './components/AdminPanel';
import { useAdminSession } from './hooks/useAdminSession';
import { useReaderAccess } from './hooks/useReaderAccess';
import { usePrivateTexts } from './hooks/usePrivateTexts';
import { clearSession, requestLogin, storeSession } from './utils/adminSession';

// 唱片行（探索模式）用到才載入，只看每日推薦的人不必多下載
const loadShop = () => import('./explore/ShopMode');
const ShopMode = lazy(loadShop);

const WARM_MS = 1500; // 單日頁停在同一天這麼久，才先把試聽載好

const parseHashDate = () => {
    const key = window.location.hash.replace('#', '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
    const date = parseDateKey(key);
    return isNaN(date) ? null : date;
};

// 進站動畫：每個分頁第一次進站播（從六天前翻到當天），之後直接看到當天；減少動態效果者一律略過
const INTRO_SEEN_KEY = 'jazz365_intro_seen';
const wantsIntro = () => {
    try {
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
        if (sessionStorage.getItem(INTRO_SEEN_KEY)) return false;
    } catch { /* 無痕模式等無法存取 sessionStorage 時，照常播開場 */ }
    return true;
};

const isTyping = (el) => ['INPUT', 'TEXTAREA'].includes(el?.tagName) || el?.isContentEditable;

// ── 主應用（所有 hooks 都在此，無條件式 early return）──
const MainApp = () => {
    const [selectedDate, setSelectedDate] = useState(() => parseHashDate() || new Date());
    const [currentMonth, setCurrentMonth] = useState(() => new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
    const [jazzData, setJazzData] = useState({});
    const [changelogData, setChangelogData] = useState([]);
    const [dataReady, setDataReady] = useState(false);
    const [firstKey] = useState(() => formatDateString(selectedDate));
    const [intro, setIntro] = useState(wantsIntro);
    const [dialog, setDialog] = useState(null); // 'changelog'、'shortcuts'、'login'，或修改密碼 { initialPassword }
    const adminToken = useAdminSession();
    const isAdmin = Boolean(adminToken);
    const { reader, storeReader, logoutReader, changePassword } = useReaderAccess();
    const [deckDate, setDeckDate] = useState(null); // 唱盤上放的是哪一天的唱片（播放或暫停中）；翻到別天，音樂照常播
    const [viewMode, setViewMode] = useState('day'); // 'day' 單日頁 | 'wall' 月份唱片牆 | 'shop' 唱片行
    const [shopOpened, setShopOpened] = useState(false); // 進過唱片行就一直掛著，切回來時角色位置和翻到的唱片都還在
    const [shopRequest, setShopRequest] = useState(null); // 從單日頁「放上唱盤」：請唱片行把這張放上去
    const [shopDeckOpen, setShopDeckOpen] = useState(false); // 唱片行的唱盤畫面開著（播放控制在那裡，迷你播放器先藏起來）

    const dateKey = formatDateString(selectedDate);

    // 管理者或受邀讀者登入後，單日頁多顯示日曆原文、翻譯、單字和文法
    const privateToken = adminToken || reader?.token || '';
    const { texts: privateTexts, failed: privateFailed } = usePrivateTexts(
        privateToken,
        dateKey.slice(0, 7),
        isAdmin ? clearSession : logoutReader,
    );

    const visibleJazzData = useMemo(() => {
        const result = {};
        Object.keys(jazzData).forEach(k => {
            if (isDateVisible(k)) result[k] = jazzData[k];
        });
        return result;
    }, [jazzData]);

    const currentData = visibleJazzData[dateKey];
    const lastYearKey = lastYearDateString(selectedDate);
    const lastYear = visibleJazzData[lastYearKey] && { date: lastYearKey, ...visibleJazzData[lastYearKey] };

    const youtubeId = useMemo(() => getYouTubeId(currentData?.youtube), [currentData]);
    const deckRecord = useMemo(() => (visibleJazzData[deckDate] ? { ...visibleJazzData[deckDate], date: deckDate } : null), [visibleJazzData, deckDate]);
    const playing = Boolean(deckRecord);

    useEffect(() => {
        const siteBase = 'https://jazzcalender365.com';
        const defaultTitle = 'JAZZ 365 | Daily Jazz Almanac';
        const defaultDesc = '每天一張爵士唱片推薦，365 天不間斷。Daily Jazz Almanac。';
        const defaultImage = siteBase + '/og-image.png';

        const setMeta = (title, desc, image, url) => {
            document.title = title;
            const set = (sel, val) => { const el = document.querySelector(sel); if (el) el.setAttribute('content', val); };
            set('meta[property="og:title"]', title);
            set('meta[property="og:description"]', desc);
            set('meta[property="og:image"]', image);
            set('meta[property="og:url"]', url);
            set('meta[name="twitter:title"]', title);
            set('meta[name="twitter:description"]', desc);
            set('meta[name="twitter:image"]', image);
            set('meta[name="twitter:url"]', url);
            set('meta[name="description"]', desc);
        };

        if (currentData && currentData.album && currentData.artist) {
            const month = selectedDate.getMonth() + 1;
            const day = selectedDate.getDate();
            const title = month + '月' + day + '日 | ' + currentData.album + ' - ' + currentData.artist;
            const desc = month + '月' + day + '日的爵士推薦：' + currentData.artist + '《' + currentData.album + '》';
            const image = currentData.imageUrl
                ? currentData.imageUrl
                : youtubeId ? 'https://img.youtube.com/vi/' + youtubeId + '/maxresdefault.jpg'
                : defaultImage;
            setMeta(title, desc, image, siteBase + '/' + dateKey.replaceAll('-', '/') + '/');
        } else {
            setMeta(defaultTitle, defaultDesc, defaultImage, siteBase + '/');
        }
    }, [selectedDate, dateKey, currentData, youtubeId]);

    // 先把播放器建好、載入影片但不播放：按「放上唱盤」時要在點擊當下開始播放，iPhone Safari 才會出聲。
    // 單日頁停下來一陣子才載當天的，一路翻過去的不載；唱片行暖機用當天的影片，當天沒有就用最新一張有試聽的。
    const [warmId, setWarmId] = useState(null);
    const settled = dataReady && !intro;
    useEffect(() => {
        if (viewMode !== 'day' || !settled || !youtubeId || navigator.connection?.saveData) return;
        const timer = setTimeout(() => setWarmId(youtubeId), WARM_MS);
        return () => clearTimeout(timer);
    }, [viewMode, settled, youtubeId]);
    const shopWarmId = useMemo(() => {
        if (viewMode !== 'shop') return null;
        if (youtubeId) return youtubeId;
        const latest = Object.keys(visibleJazzData).sort().reverse().find(k => getYouTubeId(visibleJazzData[k].youtube));
        return latest ? getYouTubeId(visibleJazzData[latest].youtube) : null;
    }, [viewMode, youtubeId, visibleJazzData]);
    const playerVideoId = playing ? getYouTubeId(deckRecord.youtube) : shopWarmId ?? warmId;
    const { player, playerState, playerError, playNow } = useYouTubePlayer(playerVideoId, { autoplay: playing });
    const isVinylSpinning = playerState === 1 || playerState === 3;

    // Refs：讓只註冊一次的事件監聽器永遠讀到最新值
    const selectedDateRef = useRef(selectedDate);
    const latestRef = useRef({});

    const togglePlay = useCallback(() => {
        if (typeof player?.playVideo !== 'function') return;
        // 緩衝中（3）按鈕顯示的也是「暫停」，所以兩種狀態都要當成播放中處理
        if (playerState === 1 || playerState === 3) player.pauseVideo();
        else player.playVideo();
    }, [player, playerState]);

    const closePlayer = () => {
        if (typeof player?.pauseVideo === 'function') player.pauseVideo();
        setDeckDate(null);
    };

    const goToDate = (date) => {
        // 先更新 ref：接著改網址觸發的 hashchange 若比重新渲染早到，才不會把同一天再換一次
        selectedDateRef.current = date;
        // 讀到文章下方再換日期時捲回頂部，看得到日曆翻頁，新的一天從標題開始讀
        if (window.scrollY > 0) window.scrollTo(0, 0);
        setSelectedDate(date);
        setCurrentMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    };

    const handleDateChange = (date) => {
        window.location.hash = formatDateString(date);
    };

    // 日曆只能翻到今天：還沒公開的日子不先看
    const canPrev = dateKey > FIRST_DATE;
    const canNext = dateKey < formatDateString(new Date());
    const turn = (step) => {
        if (step > 0 ? canNext : canPrev) handleDateChange(parseDateKey(addDays(dateKey, step)));
    };

    const changeViewMode = (mode) => {
        if (mode === 'shop') setShopOpened(true);
        if (mode !== viewMode) window.scrollTo(0, 0);
        setViewMode(mode);
    };
    const openDay = (date) => {
        changeViewMode('day');
        handleDateChange(date);
        window.scrollTo(0, 0);
    };

    useEffect(() => { latestRef.current = { goToDate, turn, togglePlay, closePlayer, playing, viewMode, blocked: Boolean(dialog) }; });

    useEffect(() => {
        const handleHashChange = () => {
            const date = parseHashDate();
            if (date && formatDateString(date) !== formatDateString(selectedDateRef.current)) latestRef.current.goToDate(date);
        };
        window.addEventListener('hashchange', handleHashChange);
        return () => window.removeEventListener('hashchange', handleHashChange);
    }, []);

    useEffect(() => {
        const handleKeyDown = (e) => {
            const now = latestRef.current;
            if (isTyping(document.activeElement) || now.blocked || e.metaKey || e.ctrlKey || e.altKey) return;
            // 唱片行裡方向鍵用來走路、Esc 留給「把唱片放回去」
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                if (now.viewMode !== 'day') return;
                e.preventDefault();
                now.turn(e.key === 'ArrowRight' ? 1 : -1);
            } else if (e.key === 'Escape') {
                if (now.playing && now.viewMode !== 'shop') now.closePlayer();
            } else if (e.key === ' ' && now.playing) {
                e.preventDefault();
                now.togglePlay();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    // 唱片行按下「放上唱盤」的當下（還在點擊事件裡）：用預先建好的播放器直接開始播這張
    const handleShopStart = (record) => {
        playNow(getYouTubeId(record.youtube));
    };

    // 唱片行過場播完：換到這張的日期，畫面停在唱片行的唱盤上，回到店裡時底部是迷你播放器；
    // 播放器已經在播這張的話就接著播，不會重來
    const handleShopPlay = (record) => {
        if (record.date !== dateKey) goToDate(parseDateKey(record.date));
        window.location.hash = record.date;
        setDeckDate(record.date);
    };

    // 單日頁的「放上唱盤」：在點擊當下開始播，同時走進唱片行，把這張放上那邊的唱盤。
    // 已經在唱盤上的就直接回到唱盤，不重頭播
    const handleTurntable = (record) => {
        if (record.date !== deckDate) playNow(getYouTubeId(record.youtube));
        setShopRequest(prev => ({ n: (prev?.n ?? 0) + 1, record }));
        changeViewMode('shop');
    };

    // 資料每年一個檔案（public/data/2026.json…），看到哪一年才載入哪一年；
    // 同一年只抓一次，回傳同一個 promise。還沒有資料的年份（404）就當作空的。
    const yearLoadsRef = useRef({});
    const loadYear = useCallback((year) => {
        if (year < FIRST_YEAR) return Promise.resolve();
        yearLoadsRef.current[year] ??= fetch(`/data/${year}.json`)
            .then(res => (res.ok ? res.json() : []))
            .then(rows => setJazzData(prev => {
                const next = { ...prev };
                rows.forEach(row => { if (row.date) next[row.date.trim()] = row; });
                return next;
            }))
            .catch(() => {});
        return yearLoadsRef.current[year];
    }, []);

    // 進站動畫從六天前翻起，跨年時前一年的資料也要先到
    useEffect(() => {
        fetch('/data/changelog.json')
            .then(res => res.json())
            .then(cl => setChangelogData(cl.slice().sort((a, b) => b.date.localeCompare(a.date))))
            .catch(() => {});
        const years = new Set([firstKey, addDays(firstKey, -7)].map(key => Number(key.slice(0, 4))));
        Promise.all([...years].map(loadYear)).then(() => setDataReady(true));
    }, [loadYear, firstKey]);

    // 搜尋、隨機一聽要涵蓋所有年份：用到時才把其餘年份補齊
    const loadAllYears = useCallback(() => {
        const years = Array.from({ length: new Date().getFullYear() - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
        return Promise.all(years.map(loadYear));
    }, [loadYear]);

    // 唱片行的櫃子要擺滿所有年份
    useEffect(() => {
        if (viewMode === 'shop') loadAllYears();
    }, [viewMode, loadAllYears]);

    // 選到的日期、翻到的月份屬於哪一年就載入哪一年；前一年也一起載，「去年的今天」才查得到
    const selectedYear = selectedDate.getFullYear();
    const monthYear = currentMonth.getFullYear();
    useEffect(() => {
        [selectedYear, selectedYear - 1, monthYear].forEach(loadYear);
    }, [selectedYear, monthYear, loadYear]);

    useEffect(() => {
        if (!intro) return;
        try { sessionStorage.setItem(INTRO_SEEN_KEY, '1'); } catch { /* 寫不進去就下次再播一次，無妨 */ }
    }, [intro]);

    const dataRef = useRef(visibleJazzData);
    useEffect(() => { dataRef.current = visibleJazzData; });
    const handleRandom = async () => {
        await loadAllYears();
        const keys = Object.keys(dataRef.current).filter(key => key !== dateKey);
        if (keys.length) openDay(parseDateKey(keys[Math.floor(Math.random() * keys.length)]));
    };

    const closeDialog = useCallback(() => setDialog(null), []);

    // 網站主人和受邀讀者用同一個登入視窗；讀者還在用初始密碼的話，接著請他換成自己的
    const handleLogin = async (username, password) => {
        const result = await requestLogin(username, password);
        if (result.role === 'reader') {
            storeReader(result);
            setDialog(result.initialPassword ? { initialPassword: password } : null);
        } else {
            storeSession(result);
            setDialog(null);
        }
    };

    // 頁首顯示的登入狀態與動作
    const account = {
        name: isAdmin ? '管理者' : reader?.username,
        onLogin: () => setDialog('login'),
        onLogout: isAdmin ? clearSession : logoutReader,
        onChangePassword: reader && !isAdmin ? () => setDialog({}) : null,
    };

    // 底部的迷你播放器：唱片行的唱盤畫面開著時由那邊控制，先藏起來
    const miniPlayerShown = playing && !(viewMode === 'shop' && shopDeckOpen);

    return (
        <div className={`site site--${viewMode}`} style={miniPlayerShown ? { '--player-h': '60px' } : undefined}>
            <SiteHeader
                view={viewMode}
                onView={changeViewMode}
                onHome={() => openDay(new Date())}
                account={account}
                data={visibleJazzData}
                onSearchOpen={loadAllYears}
                onPick={openDay}
                onRandom={handleRandom}
            />

            {playerVideoId && (
                <div style={{ position: 'fixed', width: 1, height: 1, opacity: 0, pointerEvents: 'none', bottom: 0, left: 0, overflow: 'hidden' }}>
                    <div id="yt-player-mount" style={{ width: '100%', height: '100%' }}></div>
                </div>
            )}

            {viewMode === 'day' && (
                <DayPage
                    date={selectedDate}
                    data={visibleJazzData}
                    ready={dataReady}
                    intro={intro}
                    onIntroDone={() => setIntro(false)}
                    onTurn={turn}
                    canPrev={canPrev}
                    canNext={canNext}
                    onToday={() => handleDateChange(new Date())}
                    month={currentMonth}
                    onMonthChange={setCurrentMonth}
                    lastYear={lastYear}
                    onWall={(month) => { changeViewMode('wall'); setCurrentMonth(new Date(month.getFullYear(), month.getMonth(), 1)); }}
                    onTurntable={deckDate === dateKey}
                    onPlay={() => handleTurntable({ ...currentData, date: dateKey })}
                    privateText={currentData && privateTexts[dateKey]}
                    privateFailed={Boolean(currentData) && privateFailed}
                    privateToken={privateToken}
                />
            )}

            {viewMode === 'wall' && (
                <MonthWall month={currentMonth} data={visibleJazzData} selectedDate={selectedDate} onMonthChange={setCurrentMonth} onPick={openDay} />
            )}

            {shopOpened && (
                <main className="shop-body" style={{ display: viewMode === 'shop' ? undefined : 'none' }}>
                    <Suspense fallback={<div className="shop-root shop-root--loading"><p className="shop-pixel-text">LOADING...</p></div>}>
                        <ShopMode
                            data={visibleJazzData}
                            active={viewMode === 'shop'}
                            interactive={viewMode === 'shop' && !dialog}
                            request={shopRequest}
                            nowPlaying={deckRecord}
                            isVinylSpinning={isVinylSpinning}
                            player={player}
                            playerState={playerState}
                            playerError={playerError}
                            onTogglePlay={togglePlay}
                            onStartPlay={handleShopStart}
                            onPlay={handleShopPlay}
                            onRead={(record) => openDay(parseDateKey(record.date))}
                            onDeckOpenChange={setShopDeckOpen}
                        />
                    </Suspense>
                </main>
            )}

            {viewMode !== 'shop' && (
                <SiteFooter version={changelogData[0]?.version} onShowChangelog={() => setDialog('changelog')} onShowShortcuts={() => setDialog('shortcuts')} />
            )}

            {miniPlayerShown && (
                <MiniPlayer record={deckRecord} playing={isVinylSpinning} onToggle={togglePlay} onOpen={() => handleTurntable(deckRecord)} onClose={closePlayer} />
            )}
            <SiteNav view={viewMode} onView={changeViewMode} />

            {dialog === 'changelog' && <ChangelogModal entries={changelogData} onClose={closeDialog} />}
            {dialog === 'shortcuts' && <ShortcutsModal onClose={closeDialog} />}
            {dialog === 'login' && <LoginModal onClose={closeDialog} onLogin={handleLogin} />}
            {typeof dialog === 'object' && dialog && reader && (
                <ChangePasswordModal
                    username={reader.username}
                    initialPassword={dialog.initialPassword}
                    onClose={closeDialog}
                    onChangePassword={changePassword}
                />
            )}
        </div>
    );
};

// ── App：只負責 admin 路由，不含任何 hooks 在 early return 之後 ──
const App = () => {
    const [isAdmin, setIsAdmin] = useState(window.location.hash === '#admin');

    useEffect(() => {
        const onHash = () => setIsAdmin(window.location.hash === '#admin');
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, []);

    return isAdmin ? <AdminPanel /> : <MainApp />;
};

export default App;
