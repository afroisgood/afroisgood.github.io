// src/components/ChangePasswordModal.jsx
// 受邀讀者改自己的密碼。用初始密碼登入時會自動跳出來（initialPassword 是剛才輸入的密碼，不用再打一次，也可以先略過）；
// 之後從選單的「修改密碼」打開，要先輸入目前的密碼。
import { useState } from 'react';
import { RetroDialog } from './RetroDialog';
import { labelStyle, inputStyle, hintStyle, errorStyle } from '../utils/retroFormStyles';

const MIN_PASSWORD = 8; // 跟 admin-worker/src/readers.js 一致

export const ChangePasswordModal = ({ username, initialPassword = '', onClose, onChangePassword }) => {
    const [current, setCurrent] = useState(initialPassword);
    const [next, setNext] = useState('');
    const [repeat, setRepeat] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [done, setDone] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (done) { onClose(); return; }
        if (next.length < MIN_PASSWORD) { setError(`新密碼至少要 ${MIN_PASSWORD} 個字元`); return; }
        if (next !== repeat) { setError('兩次輸入的新密碼不一樣'); return; }
        if (next === current) { setError('新密碼不能跟目前的密碼一樣'); return; }
        setLoading(true);
        setError('');
        try {
            await onChangePassword(current, next);
            setDone(true);
        } catch (err) {
            setError(err.message);
        }
        setLoading(false);
    };

    const passwordInput = (id, label, value, setValue, autoComplete, autoFocus = false) => (
        <>
            <label style={labelStyle} htmlFor={id}>{label}</label>
            <input
                id={id}
                type="password"
                value={value}
                onChange={e => setValue(e.target.value)}
                autoComplete={autoComplete}
                autoFocus={autoFocus}
                required
                style={inputStyle}
            />
        </>
    );

    return (
        <RetroDialog title="PASSWORD" label="修改密碼" onClose={onClose} onSubmit={handleSubmit}>
            {done ? (
                <>
                    <p role="status" className="font-tc" style={hintStyle}>密碼改好了，下次請用新密碼登入。其他裝置上的登入已經自動登出。</p>
                    <button type="submit" className="retro-btn" autoFocus>完成</button>
                </>
            ) : (
                <>
                    <p className="font-tc" style={hintStyle}>
                        {initialPassword
                            ? `歡迎，${username}！你現在用的是網站主人給的初始密碼，建議換成自己的密碼。`
                            : '輸入目前的密碼，再設定新的密碼。忘記密碼的話，請網站主人幫你重設。'}
                    </p>
                    {/* 讓瀏覽器的密碼管理工具知道新密碼屬於哪個帳號 */}
                    <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
                    {!initialPassword && passwordInput('password-current', '目前的密碼', current, setCurrent, 'current-password', true)}
                    {passwordInput('password-new', `新密碼（至少 ${MIN_PASSWORD} 個字元）`, next, setNext, 'new-password', Boolean(initialPassword))}
                    {passwordInput('password-repeat', '再輸入一次新密碼', repeat, setRepeat, 'new-password')}
                    {error && <p role="alert" className="font-tc" style={errorStyle}>{error}</p>}
                    <div style={{ display: 'flex', gap: '8px' }}>
                        <button type="submit" className="retro-btn" disabled={loading}>{loading ? '儲存中…' : '更改密碼'}</button>
                        <button type="button" className="retro-btn" onClick={onClose}>{initialPassword ? '之後再說' : '取消'}</button>
                    </div>
                </>
            )}
        </RetroDialog>
    );
};
