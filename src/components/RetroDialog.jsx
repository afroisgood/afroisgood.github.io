// src/components/RetroDialog.jsx
// 復古視窗外觀的表單對話框：點視窗外面或按 Esc 關閉
import { useEffect } from 'react';
import { RetroTitleBar } from './RetroTitleBar';

export const RetroDialog = ({ title, label, onClose, onSubmit, children }) => {
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/40 px-4" onClick={onClose}>
            <div
                role="dialog"
                aria-modal="true"
                aria-label={label}
                className="retro-win"
                style={{ width: '300px', maxWidth: '100%', overflow: 'hidden' }}
                onClick={e => e.stopPropagation()}
            >
                <RetroTitleBar title={title} mini />
                <form className="retro-body" style={{ padding: '16px' }} onSubmit={onSubmit}>{children}</form>
            </div>
        </div>
    );
};
