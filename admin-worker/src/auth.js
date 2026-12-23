// 帳號密碼登入的共用工具：密碼雜湊驗證 + 簽章登入憑證（管理者與受邀讀者都用）
// Worker 與 scripts/hash-password.mjs 共用，只用 Web Crypto（Workers 與 Node 都有）

const encoder = new TextEncoder();

// Cloudflare Workers 的 PBKDF2 上限是 100000 次
const PBKDF2_ITERATIONS = 100000;
const SESSION_TTL_SECONDS = 12 * 60 * 60;

const toBase64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromBase64 = (str) => Uint8Array.from(atob(str), c => c.charCodeAt(0));
const toBase64Url = (bytes) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (str) => fromBase64(str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - str.length % 4) % 4));

// 長度不同也逐位元比完，避免用回應時間猜出內容
const timingSafeEqual = (a, b) => {
    let diff = a.length ^ b.length;
    for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
    return diff === 0;
};

const pbkdf2 = async (password, salt, iterations) => {
    const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
};

// 產生存進 ADMIN_PASSWORD_HASH 的字串：pbkdf2-sha256:次數:salt:hash（不用 $，免得 .dev.vars 把它當變數展開）
export const hashPassword = async (password) => {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
    return ['pbkdf2-sha256', PBKDF2_ITERATIONS, toBase64(salt), toBase64(hash)].join(':');
};

export const verifyPassword = async (password, stored) => {
    const [scheme, iterations, salt, hash] = (stored || '').split(':');
    if (scheme !== 'pbkdf2-sha256' || !iterations || !salt || !hash) return false;
    const actual = await pbkdf2(password, fromBase64(salt), Number(iterations));
    return timingSafeEqual(actual, fromBase64(hash));
};

export const isAdminUsername = (env, username) =>
    Boolean(env.ADMIN_USERNAME) && timingSafeEqual(encoder.encode(username), encoder.encode(env.ADMIN_USERNAME));

// ── 登入憑證：內容.簽章 ─────────────────────────────────
// 簽章金鑰都用密碼雜湊組成（管理者和每位讀者各自不同）：換密碼後，用舊密碼登入的憑證全部自動失效
const signingKey = (secret) => crypto.subtle.importKey(
    'raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']
);

export const signToken = async (secret, payload) => {
    const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
    const signature = await crypto.subtle.sign('HMAC', await signingKey(secret), encoder.encode(body));
    return body + '.' + toBase64Url(signature);
};

export const bearerToken = (authHeader) => (authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : '');

// 只拆開內容、不驗簽章：用來得知要拿哪位讀者的金鑰來驗，不能單獨當作身分依據
export const peekToken = (token) => {
    try {
        return JSON.parse(new TextDecoder().decode(fromBase64Url(token.split('.')[0])));
    } catch {
        return null;
    }
};

// 簽章正確而且還沒過期才回傳內容，否則 null
export const openToken = async (secret, token) => {
    const [body, signature] = token.split('.');
    if (!body || !signature) return null;
    try {
        const valid = await crypto.subtle.verify('HMAC', await signingKey(secret), fromBase64Url(signature), encoder.encode(body));
        const payload = valid && peekToken(token);
        return typeof payload?.exp === 'number' && payload.exp > Date.now() ? payload : null;
    } catch {
        return null;
    }
};

const adminSecret = (env) => 'session-v1:' + env.ADMIN_PASSWORD_HASH;

export const createSession = async (env) => {
    const expiresAt = Date.now() + SESSION_TTL_SECONDS * 1000;
    return { role: 'admin', token: await signToken(adminSecret(env), { exp: expiresAt }), expiresAt };
};

export const verifySession = async (env, authHeader) =>
    Boolean(env.ADMIN_PASSWORD_HASH) && Boolean(await openToken(adminSecret(env), bearerToken(authHeader)));
