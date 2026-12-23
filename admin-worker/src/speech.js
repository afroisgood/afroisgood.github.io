// 單字和例句的日文語音：由 Google Cloud Text-to-Speech 產生，存在 D1 的 speech_audio。
// 只有後台會產生（存檔、試聽），讀者按喇叭只是拿存好的音檔，所以聽幾次都不會增加費用。
import { withPrivateDb, badRequest } from './privateDb.js';
import { readDayText } from './texts.js';
import { speechItems } from '../../src/utils/speechText.js';

const ENDPOINT = 'https://texttospeech.googleapis.com/v1/text:synthesize';
const MAX_TEXT = 300;
const BATCH = 10; // 一次請求最多產生幾段，避免超過 Cloudflare 免費方案的運算時間上限

const KANA_ONLY = /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u;
const MORA = /.[ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ]?/gu;

// 單字的念法（Google 的 yomigana 標記），沒有可用的讀音就回傳空字串。
// 只填讀音：Google 會看漢字判斷語調，大多是對的；再填重音就完全照指定的念。
// 重音用日文字典的數字標法：0 是平板，n 是第 n 拍之後下降，寫成 ^ 開頭、! 標下降的位置，
// 例如 箸[1] → ^は!し、橋[2] → ^はし!、端[0] → ^はし
export const yomiganaOf = (reading, accent) => {
    const kana = reading.replace(/[\s・]/g, '');
    const number = accent.normalize('NFKC').replace(/[[\]\s]/g, ''); // ③、３、[3] 都可以
    if (!KANA_ONLY.test(kana)) {
        if (!number) return '';
        throw badRequest('有填重音的話，讀音請只填假名');
    }
    if (!number) return kana;
    const morae = kana.match(MORA);
    if (!/^\d{1,2}$/.test(number) || Number(number) > morae.length) {
        throw badRequest(`重音請填 0 到 ${morae.length} 的數字（這個讀音有 ${morae.length} 拍）`);
    }
    const drop = Number(number);
    return drop === 0 ? '^' + kana : '^' + morae.slice(0, drop).join('') + '!' + morae.slice(drop).join('');
};

const escapeXml = (text) => text.replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`);

const buildRequest = (env, { text, reading = '', accent = '' }) => {
    if (typeof text !== 'string' || !text.trim() || typeof reading !== 'string' || typeof accent !== 'string') throw badRequest('沒有可以朗讀的文字');
    if (text.length > MAX_TEXT) throw badRequest(`朗讀的文字最多 ${MAX_TEXT} 字`);
    const yomigana = yomiganaOf(reading, accent);
    // 念法一定要用 SSML 的 phoneme 指定：API 另外有 customPronunciations 欄位，但 Neural2 會直接忽略，也不報錯
    const input = yomigana
        ? { ssml: `<speak><phoneme alphabet="yomigana" ph="${yomigana}">${escapeXml(text)}</phoneme></speak>` }
        : { text };
    return {
        input,
        voice: { languageCode: 'ja-JP', name: env.TTS_VOICE },
        audioConfig: { audioEncoding: 'MP3', speakingRate: Number(env.TTS_RATE) || 1 },
    };
};

// 音檔用「送給 Google 的內容」當編號：文字、重音、聲音沒變就不會重做，改了就自動變成另一段
const keyOf = async (request) => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(request)));
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
};

const synthesize = async (env, request) => {
    if (!env.GOOGLE_TTS_KEY) throw Object.assign(new Error('尚未設定語音金鑰（GOOGLE_TTS_KEY）'), { status: 500 });
    const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env.GOOGLE_TTS_KEY },
        body: JSON.stringify(request),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok || !result.audioContent) {
        throw Object.assign(new Error(`Google 語音產生失敗（${res.status}）：${result.error?.message || '沒有回傳聲音'}`), { status: 502 });
    }
    return result.audioContent; // base64 的 MP3，原樣存、原樣給前端播放
};

const findAudio = (env, key) => withPrivateDb(env, (db) =>
    db.prepare('SELECT audio FROM speech_audio WHERE key = ?1').bind(key).first('audio'));

const storeAudio = (env, clips) => withPrivateDb(env, (db) => {
    const insert = db.prepare('INSERT OR IGNORE INTO speech_audio (key, audio, created_at) VALUES (?1, ?2, ?3)');
    return db.batch(clips.map(({ key, audio }) => insert.bind(key, audio, new Date().toISOString())));
});

// 後台試聽：還沒存檔的內容也能聽，聽過的那段存檔時直接沿用
export const previewSpeech = async (env, item) => {
    const request = buildRequest(env, item ?? {});
    const key = await keyOf(request);
    const stored = await findAudio(env, key);
    if (stored) return { audio: stored };
    const audio = await synthesize(env, request);
    await storeAudio(env, [{ key, audio }]);
    return { audio };
};

// 後台存檔後把那天缺的語音補齊。一次最多做 BATCH 段，remaining 大於 0 就再呼叫一次；
// invalid 是重音填錯而做不出來的項目，其他的照樣會做
export const prepareSpeech = async (env, { date }) => {
    const text = await readDayText(env, date, { isAdmin: true });
    const requests = new Map();
    const invalid = [];
    for (const item of Object.values(text ? speechItems(text) : {})) {
        try {
            const request = buildRequest(env, item);
            requests.set(await keyOf(request), request);
        } catch (err) {
            invalid.push(`「${item.text.slice(0, 12)}」${err.message}`);
        }
    }

    const { results } = await withPrivateDb(env, (db) =>
        db.prepare('SELECT key FROM speech_audio WHERE key IN (SELECT value FROM json_each(?1))').bind(JSON.stringify([...requests.keys()])).all());
    results.forEach(({ key }) => requests.delete(key));

    const batch = [...requests].slice(0, BATCH);
    const made = await Promise.allSettled(batch.map(async ([key, request]) => ({ key, audio: await synthesize(env, request) })));
    const clips = made.filter(r => r.status === 'fulfilled').map(r => r.value);
    if (clips.length) await storeAudio(env, clips); // 有一段失敗時，做好的還是先存起來
    const failure = made.find(r => r.status === 'rejected');
    if (failure) throw failure.reason;
    return { remaining: requests.size - batch.length, invalid };
};

// 讀者或管理者按喇叭：用日期和項目編號查，只拿得到自己看得到的那天。還沒產生就回 null，前端改用裝置內建的語音
export const readSpeech = async (env, { date, id }, access) => {
    const text = await readDayText(env, date, access);
    const items = text ? speechItems(text) : {};
    if (!Object.hasOwn(items, id)) return { audio: null };
    try {
        return { audio: await findAudio(env, await keyOf(buildRequest(env, items[id]))) };
    } catch (err) {
        if (err.status === 400) return { audio: null }; // 重音填錯，沒有音檔
        throw err;
    }
};
