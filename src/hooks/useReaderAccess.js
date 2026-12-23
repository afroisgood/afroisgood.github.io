// 受邀讀者的登入狀態：憑證 90 天有效，存在 localStorage，同一台裝置不用每次登入。
// 帳號由後台「讀者」分頁建立；停用或改密碼後 admin-worker 會拒絕舊憑證，usePrivateTexts 收到就把這裡清掉。
import { useState, useCallback } from 'react';
import { requestLogin, postToWorker } from '../utils/adminSession';

const READER_KEY = 'jazz365_reader';

const readStored = () => {
    try {
        const stored = JSON.parse(localStorage.getItem(READER_KEY));
        return stored?.token && stored.expiresAt > Date.now() ? stored : null;
    } catch {
        return null;
    }
};

export const useReaderAccess = () => {
    const [reader, setReader] = useState(readStored); // { username, token, expiresAt } 或 null

    const store = useCallback(({ username, token, expiresAt }) => {
        const next = { username, token, expiresAt };
        try { localStorage.setItem(READER_KEY, JSON.stringify(next)); } catch { /* 記不住就這次有效 */ }
        setReader(next);
    }, []);

    const logout = useCallback(() => {
        try { localStorage.removeItem(READER_KEY); } catch { /* 讀寫不到就算了 */ }
        setReader(null);
    }, []);

    // 先用目前的密碼重新登入（確認是本人），再用剛拿到的憑證改密碼
    const username = reader?.username;
    const changePassword = useCallback(async (current, next) => {
        const session = await requestLogin(username, current).catch(err => {
            throw err.status === 401 ? new Error('目前的密碼不正確') : err;
        });
        store(await postToWorker('/reader/password', { password: next }, session.token));
    }, [username, store]);

    return { reader, storeReader: store, logoutReader: logout, changePassword };
};
