// 紙張外觀的對話框：點外面或按 Esc 關閉。有 onSubmit 的是表單
import { useEffect } from 'react';
import { IconX } from './Icons';

export const PaperDialog = ({ title, onClose, onSubmit, children }) => {
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const Body = onSubmit ? 'form' : 'div';
    return (
        <div className="dialog" onClick={onClose}>
            <div role="dialog" aria-modal="true" aria-label={title} className="dialog__sheet paper" onClick={e => e.stopPropagation()}>
                <div className="dialog__head">
                    <h2>{title}</h2>
                    <button type="button" aria-label="關閉" onClick={onClose}><IconX size={20} /></button>
                </div>
                <Body className="dialog__body" onSubmit={onSubmit}>{children}</Body>
            </div>
        </div>
    );
};
