// 日曆原文、單字、文法：不在公開的資料檔裡，管理者或受邀讀者登入後才向 admin-worker 要，一次拿一個月。
import { useState, useEffect, useRef } from 'react';
import { ADMIN_WORKER_URL } from '../utils/adminSession';

const EMPTY = { texts: {}, failed: false };

// auth：Authorization 標頭的內容，空字串代表沒登入；month：'2026-12'；onRejected：憑證失效時呼叫
export const usePrivateTexts = (auth, month, onRejected) => {
    // 記著這份內容是用哪個憑證拿的：登出或換人的當下就對不起來，舊內容立刻不顯示
    const [state, setState] = useState({ auth: '', ...EMPTY });
    const requestedRef = useRef({ auth: '', months: new Set() });
    const onRejectedRef = useRef(onRejected);
    useEffect(() => { onRejectedRef.current = onRejected; });

    useEffect(() => {
        if (!auth || !ADMIN_WORKER_URL) return;
        if (requestedRef.current.auth !== auth) requestedRef.current = { auth, months: new Set() };
        const requested = requestedRef.current;
        if (requested.months.has(month)) return;
        requested.months.add(month);

        const isCurrent = () => requestedRef.current === requested;
        const update = (texts, failed) => setState(prev => ({
            auth,
            texts: { ...(prev.auth === auth ? prev.texts : {}), ...texts },
            failed,
        }));

        fetch(`${ADMIN_WORKER_URL}/texts?month=${month}`, { headers: { Authorization: auth } })
            .then(async (res) => {
                if (!isCurrent()) return;
                if (res.status === 401) { onRejectedRef.current(); return; }
                if (!res.ok) throw new Error(`讀取失敗（${res.status}）`);
                update((await res.json()).texts, false);
            })
            .catch(() => {
                if (!isCurrent()) return;
                requested.months.delete(month); // 下次翻回這個月再試
                update({}, true);
            });
    }, [auth, month]);

    return auth && state.auth === auth ? state : EMPTY;
};
