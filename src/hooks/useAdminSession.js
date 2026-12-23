// 主頁用：管理者的登入憑證，沒登入是空字串；憑證到期時自動變回一般讀者
import { useState, useEffect } from 'react';
import { readStoredSession, onSessionChange } from '../utils/adminSession';

export const useAdminSession = () => {
    const [session, setSession] = useState(readStoredSession);

    useEffect(() => onSessionChange(() => setSession(readStoredSession())), []);

    useEffect(() => {
        if (!session) return;
        // setTimeout 上限約 24.8 天，憑證只有 12 小時，不會超過
        const id = setTimeout(() => setSession(readStoredSession()), Math.max(0, session.expiresAt - Date.now()) + 1000);
        return () => clearTimeout(id);
    }, [session]);

    return session?.token || '';
};
