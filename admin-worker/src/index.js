import { recognizeCalendarPhoto } from './claudeVision.js';
import { searchYouTube, searchSpotify } from './streamingSearch.js';
import { isAdminUsername, verifyPassword, createSession, verifySession } from './auth.js';
import { readData, writeData } from './github.js';
import { recordHit, readTraffic } from './traffic.js';
import { readMonthTexts, readAllTexts, saveTexts } from './texts.js';
import { previewSpeech, prepareSpeech, readSpeech } from './speech.js';
import { findReader, createReaderSession, verifyReader, changeReaderPassword, listReaders, updateReaders } from './readers.js';

const corsHeaders = (env, origin) => {
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim());
    const allowOrigin = allowed.includes(origin) ? origin : allowed[0] || '';
    return {
        'Access-Control-Allow-Origin': allowOrigin,
        'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        Vary: 'Origin',
    };
};

const json = (body, status, headers) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

// 帳號密碼登入，管理者和受邀讀者共用：同一個 IP 每分鐘最多試 5 次（wrangler.toml 的 LOGIN_LIMITER）。
// 管理者的憑證 12 小時有效，可以用所有後台端點；讀者的 90 天有效，只能讀日曆原文、聽語音和改自己的密碼
const handleLogin = async (request, env, headers) => {
    if (env.LOGIN_LIMITER) {
        const { success } = await env.LOGIN_LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
        if (!success) return json({ error: '嘗試次數太多，請一分鐘後再試' }, 429, headers);
    }
    const { username, password } = await request.json().catch(() => ({}));
    const wrong = () => json({ error: '帳號或密碼錯誤' }, 401, headers);
    if (typeof username !== 'string' || typeof password !== 'string') return wrong();

    const isAdmin = isAdminUsername(env, username);
    // 不管是誰都查一次名單、算一次密碼，回應時間才不會透露帳號存不存在；資料庫故障時管理者還是要能登入
    const reader = await findReader(env, username).catch(err => { if (!isAdmin) throw err; return null; });
    const passOk = await verifyPassword(password, isAdmin || !reader ? env.ADMIN_PASSWORD_HASH : reader.password_hash);
    if (!passOk || (!isAdmin && !reader)) return wrong();

    if (isAdmin) return json(await createSession(env), 200, headers);
    if (reader.disabled) return json({ error: '這個帳號已經停用' }, 403, headers);
    return json(await createReaderSession(reader), 200, headers);
};

const readerExpired = (headers) => json({ error: '登入已失效，請重新登入' }, 401, headers);

const handleChangePassword = async (request, env, headers) => {
    const session = await verifyReader(env, request.headers.get('Authorization'));
    if (!session) return readerExpired(headers);
    return json(await changeReaderPassword(env, session, await request.json().catch(() => ({}))), 200, headers);
};

// 管理者和受邀讀者都能讀，讀者只看得到已公開的日子
const memberRoutes = {
    // 日曆原文、單字、文法
    'GET /texts': (env, query, access) => readMonthTexts(env, query.month, access),
    // 單字和例句的語音
    'GET /speech': (env, query, access) => readSpeech(env, query, access),
};

const handleMember = async (route, request, env, headers) => {
    const auth = request.headers.get('Authorization');
    const isAdmin = await verifySession(env, auth);
    if (!isAdmin && !(await verifyReader(env, auth))) return readerExpired(headers);
    const query = Object.fromEntries(new URL(request.url).searchParams);
    return json(await memberRoutes[route](env, query, { isAdmin }), 200, headers);
};

const recognize = async (request, env) => {
    const { image, mimeType } = await request.json();
    if (!image || !mimeType) throw Object.assign(new Error('缺少圖片資料'), { status: 400 });

    // data URL 的話（"data:image/jpeg;base64,xxxx"）只取 base64 本體
    const base64 = image.includes(',') ? image.split(',')[1] : image;

    const recognized = await recognizeCalendarPhoto(env, { base64, mimeType });

    // Apple Music／iTunes 搜尋改由前端瀏覽器直接呼叫（見 AdminPanel.jsx）—
    // Cloudflare Worker 的對外 IP 是跟其他用戶共用的資料中心 IP，常被 Apple 判定為異常流量擋掉，
    // 瀏覽器端的一般使用者 IP 反而不會有這個問題，而且 iTunes Search API 本身就不需要金鑰、也支援 CORS。
    const [youtube, spotify] = await Promise.allSettled([
        searchYouTube(env, recognized),
        searchSpotify(env, recognized),
    ]);

    const warnings = [];
    const pick = (result, label) => {
        if (result.status === 'fulfilled') return result.value;
        warnings.push(`${label}：${result.reason?.message || '搜尋失敗'}`);
        return null;
    };

    return {
        ...recognized,
        youtube: pick(youtube, 'YouTube') || '',
        spotify: pick(spotify, 'Spotify') || '',
        warnings,
    };
};

// 以下端點都要先登入後台
const routes = {
    'POST /recognize': recognize,
    'GET /data': (request, env) => readData(env),
    'PUT /data': async (request, env) => writeData(env, await request.json()),
    'GET /traffic': (request, env) => readTraffic(env),
    'GET /texts/all': (request, env) => readAllTexts(env),
    'POST /texts': async (request, env) => saveTexts(env, await request.json()),
    'POST /speech/preview': async (request, env) => previewSpeech(env, await request.json()),
    'POST /speech/prepare': async (request, env) => prepareSpeech(env, await request.json()),
    'GET /readers': (request, env) => listReaders(env),
    'POST /readers': async (request, env) => updateReaders(env, await request.json()),
};

export default {
    async fetch(request, env, ctx) {
        const origin = request.headers.get('Origin') || '';
        const headers = corsHeaders(env, origin);

        if (request.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers });
        }

        const route = request.method + ' ' + new URL(request.url).pathname;

        try {
            if (route === 'POST /login') return await handleLogin(request, env, headers);
            if (route === 'POST /reader/password') return await handleChangePassword(request, env, headers);
            if (memberRoutes[route]) return await handleMember(route, request, env, headers);
            // 前台開啟網站時回報一次瀏覽，不用登入；記錄失敗也不影響前台
            if (route === 'POST /hit') {
                await recordHit(request, env, ctx).catch(err => console.error('記錄瀏覽失敗', err));
                return new Response(null, { status: 204, headers });
            }
            if (!routes[route]) return json({ error: 'Not found' }, 404, headers);

            if (!(await verifySession(env, request.headers.get('Authorization')))) {
                return json({ error: '登入已逾時，請重新登入' }, 401, headers);
            }
            return json(await routes[route](request, env), 200, headers);
        } catch (err) {
            return json({ error: err.message || '發生錯誤' }, err.status || 500, headers);
        }
    },
};
