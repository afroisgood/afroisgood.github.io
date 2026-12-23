// src/components/LoginModal.jsx
// 主頁的登入視窗：網站主人和受邀讀者共用，登入後單日頁會多出日曆原文、翻譯、單字和文法。
// 網站主人用的帳號密碼跟後台（#admin）同一組，憑證也共用。
import { useState } from 'react';
import { RetroDialog } from './RetroDialog';
import { labelStyle, inputStyle, hintStyle, errorStyle } from '../utils/retroFormStyles';

// onLogin(username, password)：失敗時丟出可以直接顯示的錯誤訊息
export const LoginModal = ({ onClose, onLogin }) => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError('');
        try {
            await onLogin(username, password); // 成功後這個視窗會被關掉
        } catch (err) {
            setError(err.message);
            setLoading(false);
        }
    };

    return (
        <RetroDialog title="LOGIN" label="登入" onClose={onClose} onSubmit={handleSubmit}>
            <p className="font-tc" style={hintStyle}>
                受邀讀者登入後，單日頁會多出日曆原文、翻譯、單字和文法。帳號由網站主人提供，目前沒有開放註冊。
            </p>
            <label style={labelStyle} htmlFor="login-username">帳號</label>
            <input
                id="login-username"
                value={username}
                onChange={e => setUsername(e.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                required
                style={inputStyle}
            />
            <label style={labelStyle} htmlFor="login-password">密碼</label>
            <input
                id="login-password"
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="current-password"
                required
                style={inputStyle}
            />
            {error && <p role="alert" className="font-tc" style={errorStyle}>{error}</p>}
            <div style={{ display: 'flex', gap: '8px' }}>
                <button type="submit" className="retro-btn" disabled={loading}>{loading ? '登入中…' : '登入'}</button>
                <button type="button" className="retro-btn" onClick={onClose}>取消</button>
            </div>
        </RetroDialog>
    );
};
