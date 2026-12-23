// src/components/AdminAccentHint.jsx
// 後台單字列的重音提示：填好單字和假名讀音就查字典。只有一種重音時自動帶入，好幾種就列出來讓人選
import { useState, useEffect, useRef } from 'react';
import { findAccents, accentMark } from '../utils/accent';
import { wordSpeech } from '../utils/speechText';

// word、reading 要傳欄位原本的內容：欄位一改重音就會清空，這裡要跟著重查。
// onFill(重音)：自動帶入，已經有填就不要蓋掉；onPick(重音)：使用者自己點選
export const AdminAccentHint = ({ word, reading, accent, onFill, onPick }) => {
    const [result, setResult] = useState(null); // { word, reading, accents, reliable } 或 { word, reading, failed }
    const onFillRef = useRef(onFill);
    useEffect(() => { onFillRef.current = onFill; });

    useEffect(() => {
        if (!word || !reading) return;
        let active = true;
        findAccents(wordSpeech({ word }).text, reading).then(found => {
            if (!active) return;
            setResult({ word, reading, ...found });
            if (found.accents.length === 1) onFillRef.current(found.accents[0]);
        }).catch(() => { if (active) setResult({ word, reading, failed: true }); });
        return () => { active = false; };
    }, [word, reading]);

    if (!word || !reading || result?.word !== word || result.reading !== reading) return null;

    const { accents, reliable, failed } = result;
    const current = accentMark(accent);
    if (failed) return <p className="basis-full text-zinc-500 text-[11px]">重音字典讀取失敗，請自己填或重新整理再試。</p>;
    if (accents.length === 0) return current ? null : <p className="basis-full text-zinc-500 text-[11px]">字典查不到這個詞的重音，請自己填。</p>;
    if (accents.length === 1) {
        return !reliable && current === accentMark(accents[0])
            ? <p className="basis-full text-amber-500 text-[11px]">重音 {current} 來自補充字典，可能不準，請試聽確認。</p>
            : null;
    }
    return (
        <div className="basis-full flex flex-wrap items-center gap-2 text-zinc-400 text-[11px]">
            字典有 {accents.length} 種重音，請選：
            {accents.map(a => (
                <button
                    key={a}
                    type="button"
                    onClick={() => onPick(a)}
                    aria-label={`重音 ${a}`}
                    aria-pressed={current === accentMark(a)}
                    className={'w-8 h-8 border rounded-sm text-sm transition-colors ' + (current === accentMark(a) ? 'border-amber-500 text-amber-400' : 'border-zinc-700 text-zinc-300 hover:border-amber-500')}
                >
                    {accentMark(a)}
                </button>
            ))}
        </div>
    );
};
