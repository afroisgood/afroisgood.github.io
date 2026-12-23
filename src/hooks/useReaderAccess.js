// 受邀讀者：輸入一次通行碼，之後這台裝置就記住（存在 localStorage）。
// 通行碼由後台「讀者」分頁產生；停用後 admin-worker 會拒絕，usePrivateTexts 收到就把這裡清掉。
import { useState, useCallback } from 'react';
import { ADMIN_WORKER_URL } from '../utils/adminSession';

const READER_KEY = 'jazz365_reader';

const readStored = () => {
    try {
        const stored = JSON.parse(localStorage.getItem(READER_KEY));
        return stored?.code ? stored : null;
    } catch {
        return null;
    }
};

export const useReaderAccess = () => {
    const [reader, setReader] = useState(readStored); // { name, code } 或 null

    // 失敗時丟出可以直接顯示給讀者的錯誤訊息
    const login = useCallback(async (code) => {
        if (!ADMIN_WORKER_URL) throw new Error('尚未設定後台服務網址（VITE_ADMIN_WORKER_URL）');
        const res = await fetch(ADMIN_WORKER_URL + '/reader/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code }),
        }).catch(() => { throw new Error('連線失敗，請再試一次'); });
        const result = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(result.error || '連線失敗，請再試一次');
        try { localStorage.setItem(READER_KEY, JSON.stringify(result)); } catch { /* 記不住就這次有效 */ }
        setReader(result);
    }, []);

    const logout = useCallback(() => {
        try { localStorage.removeItem(READER_KEY); } catch { /* 讀寫不到就算了 */ }
        setReader(null);
    }, []);

    return { reader, login, logout };
};
