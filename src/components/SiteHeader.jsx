// 頁首：JAZZ 365、登入、單日／唱片牆／唱片行、搜尋、隨機一聽。手機的三個分頁在底部（SiteNav）
import { useEffect, useRef, useState } from 'react';
import { SearchBox } from './SearchBox';
import { IconShuffle } from './Icons';

const VIEWS = [['day', '單日'], ['wall', '唱片牆'], ['shop', '唱片行']];

// 沒登入是「登入」按鈕；登入後換成名字，按下去有修改密碼和登出
const Account = ({ account }) => {
    const [open, setOpen] = useState(false);
    const boxRef = useRef(null);

    useEffect(() => {
        if (!open) return;
        const onDown = (e) => { if (!boxRef.current?.contains(e.target)) setOpen(false); };
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('pointerdown', onDown);
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onDown);
            window.removeEventListener('keydown', onKey);
        };
    }, [open]);

    if (!account.name) return <button type="button" className="account__button" onClick={account.onLogin}>登入</button>;

    const choose = (action) => () => { setOpen(false); action(); };
    return (
        <div ref={boxRef} className="account">
            <button type="button" className="account__button" aria-haspopup="menu" aria-expanded={open} aria-label={`已登入：${account.name}`} onClick={() => setOpen(v => !v)}>
                <span className="account__name">{account.name}</span>
                <span aria-hidden="true">▾</span>
            </button>
            {open && (
                <div role="menu" aria-label="帳號" className="account__menu paper">
                    {account.onChangePassword && <button type="button" role="menuitem" onClick={choose(account.onChangePassword)}>修改密碼</button>}
                    <button type="button" role="menuitem" onClick={choose(account.onLogout)}>登出</button>
                </div>
            )}
        </div>
    );
};

const Tabs = ({ view, onView, className }) => (
    <nav aria-label="檢視方式" className={className}>
        {VIEWS.map(([id, label]) => (
            <button key={id} type="button" aria-current={view === id ? 'page' : undefined} onClick={() => onView(id)}>{label}</button>
        ))}
    </nav>
);

export const SiteHeader = ({ view, onView, onHome, account, data, onSearchOpen, onPick, onRandom }) => (
    <header className={`site-header ${view === 'day' ? 'site-header--over' : ''}`}>
        <div className="site-header__left">
            <button type="button" className="site-header__brand" aria-label="JAZZ 365，回到今天" onClick={onHome}>JAZZ 365</button>
            <Account account={account} />
        </div>
        <Tabs view={view} onView={onView} className="site-tabs" />
        <div className="site-header__right">
            <button type="button" className="site-header__random" aria-label="隨機一聽" onClick={onRandom}>
                <IconShuffle size={18} /><span>隨機一聽</span>
            </button>
            <SearchBox data={data} onOpen={onSearchOpen} onPick={onPick} />
        </div>
    </header>
);

/** 手機底部的三個分頁 */
export const SiteNav = ({ view, onView }) => <Tabs view={view} onView={onView} className="site-nav" />;
