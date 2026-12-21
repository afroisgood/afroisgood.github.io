// src/components/AdminLoginModal.jsx
// 主頁的管理者登入：登入後單日頁會多出日曆原文與翻譯（只有管理者看得到）。
// 帳號密碼跟後台（#admin）同一組，憑證也共用。
import { useState, useEffect } from 'react';
import { RetroTitleBar } from './RetroTitleBar';
import { loginAdmin } from '../utils/adminSession';

const labelStyle = {
    display: 'block',
    fontFamily: "'Courier New', Courier, monospace",
    fontSize: '11px',
    fontWeight: 'bold',
    letterSpacing: '0.15em',
    color: '#7a5840',
    marginBottom: '4px',
};

const inputStyle = {
    width: '100%',
    fontSize: '14px',
    padding: '6px 8px',
    marginBottom: '12px',
    background: '#fffaf2',
    color: '#2a1a08',
    border: '2px solid',
    borderColor: '#3a2808 #c8a048 #c8a048 #3a2808',
    borderRadius: 0,
};

export const AdminLoginModal = ({ open, onClose }) => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!open) return;
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    if (!open) return null;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError('');
        try {
            await loginAdmin(username, password);
            setPassword('');
            onClose();
        } catch (err) {
            setError(err.message);
        }
        setLoading(false);
    };

    return (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/40 px-4" onClick={onClose}>
            <div
                role="dialog"
                aria-modal="true"
                aria-label="管理者登入"
                className="retro-win"
                style={{ width: '300px', maxWidth: '100%', overflow: 'hidden' }}
                onClick={e => e.stopPropagation()}
            >
                <RetroTitleBar title="ADMIN LOGIN" mini />
                <form className="retro-body" style={{ padding: '16px' }} onSubmit={handleSubmit}>
                    <p className="font-tc" style={{ fontSize: '12px', color: '#7a5840', lineHeight: 1.7, marginBottom: '12px' }}>
                        登入後可以在單日頁看到日曆原文與翻譯。
                    </p>
                    <label style={labelStyle} htmlFor="admin-login-username">帳號</label>
                    <input
                        id="admin-login-username"
                        value={username}
                        onChange={e => setUsername(e.target.value)}
                        autoComplete="username"
                        autoFocus
                        required
                        style={inputStyle}
                    />
                    <label style={labelStyle} htmlFor="admin-login-password">密碼</label>
                    <input
                        id="admin-login-password"
                        type="password"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        autoComplete="current-password"
                        required
                        style={inputStyle}
                    />
                    {error && (
                        <p role="alert" className="font-tc" style={{ fontSize: '12px', color: '#b42318', marginBottom: '10px' }}>{error}</p>
                    )}
                    <div style={{ display: 'flex', gap: '8px' }}>
                        <button type="submit" className="retro-btn" disabled={loading}>
                            {loading ? '登入中…' : '登入'}
                        </button>
                        <button type="button" className="retro-btn" onClick={onClose}>取消</button>
                    </div>
                </form>
            </div>
        </div>
    );
};
