// 管理者登入憑證：後台（#admin）與主頁共用同一份，在任一邊登入，另一邊也算登入。
// 憑證由 admin-worker 發出，12 小時後失效；存在 sessionStorage，關掉分頁就登出。
import { SKIP_TRACKING_KEY } from './trackVisit';

export const ADMIN_WORKER_URL = import.meta.env.VITE_ADMIN_WORKER_URL || '';
const SESSION_KEY = 'admin_session';
const CHANGE_EVENT = 'jazz365-admin-session';

export const readStoredSession = () => {
    try {
        const stored = JSON.parse(sessionStorage.getItem(SESSION_KEY));
        return stored?.token && stored.expiresAt > Date.now() ? stored : null;
    } catch {
        return null;
    }
};

const notify = () => window.dispatchEvent(new Event(CHANGE_EVENT));

export const storeSession = (session) => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    // 網站主人自己逛網站不算進流量
    try { localStorage.setItem(SKIP_TRACKING_KEY, '1'); } catch { /* 讀寫不到就算了 */ }
    notify();
};

export const clearSession = () => {
    try { sessionStorage.removeItem(SESSION_KEY); } catch { /* 讀寫不到就算了 */ }
    notify();
};

// 呼叫 admin-worker；失敗時丟出可以直接顯示給使用者的錯誤訊息，並附上 status
export const postToWorker = async (path, body, token) => {
    if (!ADMIN_WORKER_URL) throw new Error('尚未設定後台服務網址（VITE_ADMIN_WORKER_URL）');
    const res = await fetch(ADMIN_WORKER_URL + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: JSON.stringify(body),
    }).catch(() => { throw new Error('連線失敗，請再試一次'); });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(result.error || '連線失敗，請再試一次'), { status: res.status });
    return result;
};

// 帳號密碼換登入憑證，管理者和受邀讀者共用；result.role 是 'admin' 或 'reader'
export const requestLogin = (username, password) => postToWorker('/login', { username, password });

// 後台專用：讀者帳號不能進後台
export const loginAdmin = async (username, password) => {
    const result = await requestLogin(username, password);
    if (result.role === 'reader') throw new Error('這是讀者帳號，沒有後台權限；請回網站登入');
    storeSession(result);
    return result;
};

export const onSessionChange = (callback) => {
    window.addEventListener(CHANGE_EVENT, callback);
    return () => window.removeEventListener(CHANGE_EVENT, callback);
};
