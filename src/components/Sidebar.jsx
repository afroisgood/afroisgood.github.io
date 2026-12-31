// src/components/Sidebar.jsx
import { RandomExplore } from './RandomExplore';
import { SearchExplore } from './SearchExplore';
import { CalendarGrid } from './CalendarGrid';
import { RetroTitleBar } from './RetroTitleBar';
import { CopyrightFooter } from './CopyrightFooter';
import { useMonthNav } from '../hooks/useMonthNav';

export const Sidebar = ({
    isVinylSpinning,
    currentMonth,
    setCurrentMonth,
    selectedDate,
    handleDateChange,
    jazzData,
    onSearchOpen,
    setShowChangelog,
    latestVersion
}) => {

    const { year, month, atMinMonth, handlePrevMonth, handleNextMonth } = useMonthNav(currentMonth, setCurrentMonth);

    return (
        <aside
            className="hidden lg:flex lg:col-span-3 flex-col retro-win z-20 overflow-hidden"
            style={{
                position: 'sticky',
                top: '26px',
                height: 'calc(100vh - 40px - var(--player-h, 0px))', // 播放列出現時讓出它的高度
                alignSelf: 'flex-start',
            }}
        >
            {/* ── Window title bar ── */}
            <RetroTitleBar
                title="DAILY JAZZ ALMANAC"
                className="flex-shrink-0"
                showDisc
                isPlaying={isVinylSpinning}
            />

            {/* ── Window body ── */}
            <div
                className="retro-body flex-1 overflow-y-auto hidden-scrollbar flex flex-col justify-between"
                style={{ padding: '20px 24px 16px' }}
            >
                <div style={{ flex: 1 }}>

                    {/* 回到今天（品牌名已在標題列，這裡不再重複） */}
                    <button
                        type="button"
                        onClick={() => handleDateChange(new Date())}
                        style={{
                            marginBottom: '24px',
                            fontFamily: "'Courier New', Courier, monospace",
                            fontSize: '11px',
                            letterSpacing: '0.24em',
                            color: '#7a5840',
                            fontWeight: 'bold',
                            textTransform: 'uppercase',
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            cursor: 'pointer',
                        }}
                        onMouseEnter={e => e.currentTarget.style.color = '#2a1808'}
                        onMouseLeave={e => e.currentTarget.style.color = '#7a5840'}
                    >
                        ↩ Today
                    </button>

                    {/* Calendar */}
                    <div style={{ marginBottom: '16px' }}>
                        {/* Month nav */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                            <button
                                onClick={handlePrevMonth}
                                className="retro-nav"
                                disabled={atMinMonth}
                                style={{ opacity: atMinMonth ? 0.2 : 1, cursor: atMinMonth ? 'default' : 'pointer' }}
                            >&lt;</button>
                            <h2 style={{
                                fontFamily: "'Courier New', Courier, monospace",
                                fontSize: '13px',
                                fontWeight: 'bold',
                                letterSpacing: '0.18em',
                                textTransform: 'uppercase',
                                color: '#2a1808',
                            }}>
                                {currentMonth.toLocaleString('default', { month: 'short' }).toUpperCase()} {year}
                            </h2>
                            <button onClick={handleNextMonth} className="retro-nav">&gt;</button>
                        </div>

                        {/* Day grid */}
                        <CalendarGrid
                            year={year}
                            month={month}
                            selectedDate={selectedDate}
                            jazzData={jazzData}
                            onDayClick={handleDateChange}
                            theme="light"
                        />
                    </div>

                    {/* Search */}
                    <div style={{ marginTop: '20px' }}>
                        <SearchExplore jazzData={jazzData} onOpen={onSearchOpen} onNavigate={handleDateChange} />
                    </div>

                    {/* Random Explore */}
                    <div style={{ marginTop: '16px', marginBottom: '16px' }}>
                        <RandomExplore jazzData={jazzData} onNavigate={handleDateChange} />
                    </div>
                </div>

                {/* Footer */}
                <div style={{ paddingTop: '12px', borderTop: '1px solid #c8b4a4' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                        <button
                            onClick={() => setShowChangelog(true)}
                            style={{
                                fontFamily: "'Courier New', Courier, monospace",
                                fontSize: '11px',
                                letterSpacing: '0.2em',
                                textTransform: 'uppercase',
                                fontWeight: 'bold',
                                color: '#7a5840',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '5px',
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                padding: 0,
                            }}
                            onMouseEnter={e => e.currentTarget.style.color = '#2a1808'}
                            onMouseLeave={e => e.currentTarget.style.color = '#7a5840'}
                        >
                            Update Log
                            <span style={{
                                width: '6px',
                                height: '6px',
                                borderRadius: '50%',
                                backgroundColor: 'var(--mood-glow)',
                                animation: 'pulse 2s infinite',
                                display: 'inline-block',
                            }} />
                        </button>
                        <span style={{
                            fontFamily: "'Courier New', Courier, monospace",
                            fontSize: '11px',
                            color: '#7a5840',
                            fontWeight: 'bold',
                        }}>
                            {latestVersion}
                        </span>
                    </div>
                    <CopyrightFooter theme="light" />
                </div>
            </div>
        </aside>
    );
};
