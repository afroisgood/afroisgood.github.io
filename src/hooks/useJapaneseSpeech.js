// 日文朗讀：用瀏覽器內建的語音（Web Speech API），不用連線到後台，也沒有費用。
// 聲音來自讀者的裝置，所以每台聽起來會不太一樣。
import { useState, useEffect, useRef, useCallback } from 'react';

const synth = window.speechSynthesis;

const UNSUPPORTED = '這個瀏覽器不支援朗讀，請改用 Safari 或 Chrome 打開。';
const NO_VOICE = '這台裝置沒有日文語音，請先在系統設定裡加入日文語音。';
const FAILED = '朗讀失敗，請再按一次。';

// 蘋果裝置的日文語音依字母排序，前面幾個是卡通聲線，所以指定發音自然的優先
const PREFERRED = ['Nanami', 'Kyoko', 'O-ren', 'Hattori', 'Google', 'Haruka', 'Ayumi'];
const pickVoice = (voices) => {
    const japanese = voices.filter(v => /^ja([-_]|$)/i.test(v.lang));
    const preferred = PREFERRED.map(name => japanese.find(v => (v.name + v.voiceURI).includes(name))).find(Boolean);
    return preferred || japanese.find(v => v.default) || japanese[0];
};

// speakingId：正在念的那一個按鈕；toggle(id, text)：開始念，再按一次同一個就停；failure：念不出來時的 { id, reason }
export const useJapaneseSpeech = () => {
    const [speakingId, setSpeakingId] = useState(null);
    const [failure, setFailure] = useState(null);
    // 記著 utterance：Chrome 會把沒人引用的回收掉，結束事件就不會來
    const currentRef = useRef(null);

    useEffect(() => {
        if (!synth) return;
        synth.getVoices(); // 有些瀏覽器第一次呼叫才開始載入語音清單
        return () => {
            if (!currentRef.current) return;
            currentRef.current = null;
            synth.cancel();
        };
    }, []);

    const toggle = useCallback((id, text) => {
        setFailure(null);
        if (!synth) { setFailure({ id, reason: UNSUPPORTED }); return; }

        const wasSpeaking = currentRef.current?.id === id;
        if (currentRef.current) {
            currentRef.current = null;
            synth.cancel();
        }
        setSpeakingId(null);
        if (wasSpeaking) return;

        // 清單有東西卻沒有日文時不要硬念，漢字會被念成中文；清單是空的（還沒載入）就交給瀏覽器依 lang 挑
        const voices = synth.getVoices();
        const voice = pickVoice(voices);
        if (voices.length && !voice) { setFailure({ id, reason: NO_VOICE }); return; }

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'ja-JP';
        utterance.rate = 0.9;
        if (voice) utterance.voice = voice;

        const current = { id, utterance };
        const finish = (reason = '') => {
            if (currentRef.current !== current) return; // 已經換念別的，或被停掉了
            currentRef.current = null;
            setSpeakingId(null);
            if (reason) setFailure({ id, reason });
        };
        utterance.onend = () => finish();
        utterance.onerror = () => finish(FAILED);
        currentRef.current = current;
        setSpeakingId(id);
        synth.speak(utterance);
    }, []);

    return { speakingId, toggle, failure };
};
