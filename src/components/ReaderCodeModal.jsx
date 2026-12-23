// src/components/ReaderCodeModal.jsx
// 受邀讀者輸入通行碼：通過後單日頁會多出日曆原文、翻譯、單字和文法。
import { useState, useEffect } from 'react';
import { RetroTitleBar } from './RetroTitleBar';
import { labelStyle, inputStyle } from '../utils/retroFormStyles';

export const ReaderCodeModal = ({ open, onClose, onSubmit }) => {
    const [code, setCode] = useState('');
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
            await onSubmit(code);
            setCode('');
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
                aria-label="讀者通行碼"
                className="retro-win"
                style={{ width: '300px', maxWidth: '100%', overflow: 'hidden' }}
                onClick={e => e.stopPropagation()}
            >
                <RetroTitleBar title="READER PASS" mini />
                <form className="retro-body" style={{ padding: '16px' }} onSubmit={handleSubmit}>
                    <p className="font-tc" style={{ fontSize: '12px', color: '#7a5840', lineHeight: 1.7, marginBottom: '12px' }}>
                        受邀讀者輸入通行碼後，單日頁會多出日曆原文、翻譯、單字和文法。這台裝置只需要輸入一次。
                    </p>
                    <label style={labelStyle} htmlFor="reader-code">通行碼</label>
                    <input
                        id="reader-code"
                        value={code}
                        onChange={e => setCode(e.target.value)}
                        placeholder="XXXX-XXXX-XXXX-XXXX"
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        autoFocus
                        required
                        style={{ ...inputStyle, fontFamily: "'Courier New', Courier, monospace" }}
                    />
                    {error && (
                        <p role="alert" className="font-tc" style={{ fontSize: '12px', color: '#b42318', marginBottom: '10px' }}>{error}</p>
                    )}
                    <div style={{ display: 'flex', gap: '8px' }}>
                        <button type="submit" className="retro-btn" disabled={loading}>
                            {loading ? '確認中…' : '確認'}
                        </button>
                        <button type="button" className="retro-btn" onClick={onClose}>取消</button>
                    </div>
                </form>
            </div>
        </div>
    );
};
