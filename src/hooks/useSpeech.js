// 日文朗讀：先播 admin-worker 存好的雲端語音；拿不到時可以改用瀏覽器內建的語音（Web Speech API）。
import { useState, useEffect, useRef, useCallback } from 'react';

const synth = window.speechSynthesis;

const UNSUPPORTED = '這個瀏覽器不支援朗讀，請改用 Safari 或 Chrome 打開。';
const NO_VOICE = '這台裝置沒有日文語音，請先在系統設定裡加入日文語音。';
const FAILED = '朗讀失敗，請再按一次。';

// 0.05 秒的無聲音檔。iPhone 只准在按下的當下開始播放，等音檔下載完就太晚了；
// 所以按下時先播無聲的，之後同一個播放器就可以換成真正的聲音
const SILENCE = 'data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACA' + 'gICA'.repeat(133);

// 蘋果裝置的日文語音依字母排序，前面幾個是卡通聲線，所以指定發音自然的優先
const PREFERRED = ['Nanami', 'Kyoko', 'O-ren', 'Hattori', 'Google', 'Haruka', 'Ayumi'];
const pickVoice = (voices) => {
    const japanese = voices.filter(v => /^ja([-_]|$)/i.test(v.lang));
    const preferred = PREFERRED.map(name => japanese.find(v => (v.name + v.voiceURI).includes(name))).find(Boolean);
    return preferred || japanese.find(v => v.default) || japanese[0];
};

// 用瀏覽器內建語音念；回傳停止的函式，念不出來時丟出可以直接顯示的訊息
const speakWithBrowser = (text, onEnd) => {
    if (!synth) throw new Error(UNSUPPORTED);
    // 清單有東西卻沒有日文時不要硬念，漢字會被念成中文；清單是空的（還沒載入）就交給瀏覽器依 lang 挑
    const voices = synth.getVoices();
    const voice = pickVoice(voices);
    if (voices.length && !voice) throw new Error(NO_VOICE);

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ja-JP';
    utterance.rate = 0.9;
    if (voice) utterance.voice = voice;
    utterance.onend = () => onEnd();
    utterance.onerror = () => onEnd(FAILED);
    synth.speak(utterance);
    // 停止函式留著 utterance：Chrome 會把沒人引用的回收掉，結束事件就不會來
    return () => { utterance.onend = utterance.onerror = null; synth.cancel(); };
};

// load(id, item)：回傳 base64 的 MP3，沒有音檔回傳 null，失敗就丟錯誤。
// browserFallback：拿不到音檔時改用瀏覽器語音；關掉的話直接顯示錯誤（後台試聽要知道哪裡出錯）
// 回傳 speakingId：正在念的那一個按鈕；toggle(id, item)：開始念，再按一次同一個就停；failure：{ id, reason }
export const useSpeech = (load, { browserFallback }) => {
    const [speakingId, setSpeakingId] = useState(null);
    const [failure, setFailure] = useState(null);
    const currentRef = useRef(null); // { id, stop }
    const audioRef = useRef(null);
    const loadRef = useRef(load);
    useEffect(() => { loadRef.current = load; });

    useEffect(() => {
        synth?.getVoices(); // 有些瀏覽器第一次呼叫才開始載入語音清單
        return () => {
            currentRef.current?.stop();
            currentRef.current = null;
        };
    }, []);

    const toggle = useCallback(async (id, item) => {
        const previous = currentRef.current;
        currentRef.current = null;
        previous?.stop();
        setFailure(null);
        setSpeakingId(null);
        if (previous?.id === id) return;

        const audio = audioRef.current ??= new Audio();
        const current = { id, stop: () => audio.pause() };
        const isCurrent = () => currentRef.current === current; // 不是的話，已經換念別的，或被停掉了
        const finish = (reason) => {
            if (!isCurrent()) return;
            currentRef.current = null;
            setSpeakingId(null);
            if (reason) setFailure({ id, reason });
        };
        currentRef.current = current;
        setSpeakingId(id);

        audio.onended = audio.onerror = null;
        audio.src = SILENCE;
        audio.play().catch(() => { /* 換成真正的聲音時會中斷，不用處理 */ });

        try {
            const base64 = await loadRef.current(id, item).catch(err => { if (!browserFallback) throw err; return null; });
            if (!isCurrent()) return;
            if (base64) {
                audio.src = 'data:audio/mpeg;base64,' + base64;
                audio.onended = () => { if (audio.ended) finish(); };
                audio.onerror = () => finish(FAILED);
                await audio.play().catch(() => finish(FAILED));
            } else if (browserFallback) {
                audio.pause();
                current.stop = speakWithBrowser(item.kana || item.text, finish);
            } else {
                finish(FAILED);
            }
        } catch (err) {
            finish(err.message);
        }
    }, [browserFallback]);

    return { speakingId, toggle, failure };
};
