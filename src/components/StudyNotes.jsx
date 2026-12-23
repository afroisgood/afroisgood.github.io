// src/components/StudyNotes.jsx
// 日曆原文的單字與文法，接在原文與翻譯後面；沒填的部分不顯示。單字和例句可以按喇叭聽日文發音
import { useRef } from 'react';
import { IconVolume } from './Icons';
import { useSpeech } from '../hooks/useSpeech';
import { speechItems } from '../utils/speechText';
import { ADMIN_WORKER_URL } from '../utils/adminSession';
import { accentMark } from '../utils/accent';

const LABEL_CLS = 'font-mono text-[11px] font-bold tracking-[0.25em] uppercase text-[#7a5840] mb-4';

const fetchSpeech = async (token, date, id) => {
    const res = await fetch(`${ADMIN_WORKER_URL}/speech?date=${date}&id=${id}`, { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) throw new Error(`讀取失敗（${res.status}）`);
    return (await res.json()).audio;
};

const Section = ({ title, children }) => (
    <section aria-label={title} className="mt-8 pt-5 border-t border-stone-900/15 font-tc text-stone-800">
        <h4 className={LABEL_CLS}>{title}</h4>
        <dl className="space-y-4">{children}</dl>
    </section>
);

const SpeakButton = ({ id, item, label, speech, className = '' }) => {
    const speaking = speech.speakingId === id;
    return (
        <button
            type="button"
            onClick={() => speech.toggle(id, item)}
            aria-label={speaking ? '停止朗讀' : `朗讀${label}`}
            title={speaking ? '停止朗讀' : `朗讀${label}`}
            // 負邊界：按得到的範圍有 36px，但不把行高撐開
            className={`inline-flex items-center justify-center w-9 h-9 -my-2 align-middle rounded-full transition-colors ${className} ${speaking ? 'text-[#b45309] bg-amber-200/60' : 'text-[#7a5840] hover:text-stone-900 hover:bg-stone-900/5'}`}
        >
            <IconVolume size={16} className={speaking ? 'animate-pulse' : ''} />
        </button>
    );
};

const Item = ({ id, term, accent, reading, text, example, items, speech }) => (
    <div className="lg:grid lg:grid-cols-[11rem_1fr] lg:gap-5">
        <dt lang="ja" className="text-[15px] lg:text-base font-bold leading-[1.7] break-words">
            {term}
            {term && accentMark(accent) && <span role="img" aria-label={`重音 ${accent}`} title={`重音 ${accent}`} className="ml-1 font-normal text-[#7a5840]">{accentMark(accent)}</span>}
            {items[`${id}-word`] && <SpeakButton id={`${id}-word`} item={items[`${id}-word`]} label="單字" speech={speech} />}
            {reading && <span className="ml-2 lg:ml-0 lg:block text-[13px] font-normal text-stone-600">{reading}</span>}
        </dt>
        <dd className="text-[14px] lg:text-[15px] leading-[1.8] min-w-0 break-words">
            {text && <p className="whitespace-pre-line">{text}</p>}
            {example && (
                <p lang="ja" className="whitespace-pre-line text-[13px] lg:text-sm text-stone-600">
                    <SpeakButton id={`${id}-example`} item={items[`${id}-example`]} label="例句" speech={speech} className="-ml-2.5" />
                    例：{example}
                </p>
            )}
            {speech.failure?.id.startsWith(`${id}-`) && (
                <p role="alert" className="text-[13px] text-[#9a4a10]">{speech.failure.reason}</p>
            )}
        </dd>
    </div>
);

// token：讀取語音用的登入憑證；date：'2026-12-23'
export const StudyNotes = ({ vocab, grammar, date, token }) => {
    const loadedRef = useRef({}); // 聽過的先記著，再按一次不用重新下載
    const speech = useSpeech(async (id) => {
        const loaded = loadedRef.current;
        if (!Object.hasOwn(loaded, id)) loaded[id] = await fetchSpeech(token, date, id);
        return loaded[id];
    }, { browserFallback: true });
    const items = speechItems({ vocab, grammar });

    return (
        <>
            {vocab.length > 0 && (
                <Section title="單字">
                    {vocab.map((v, i) => (
                        <Item
                            key={i} id={`vocab-${i}`} items={items} speech={speech}
                            term={v.word} accent={v.accent} reading={v.reading} text={v.meaning} example={v.example}
                        />
                    ))}
                </Section>
            )}
            {grammar.length > 0 && (
                <Section title="文法">
                    {grammar.map((g, i) => (
                        <Item
                            key={i} id={`grammar-${i}`} items={items} speech={speech}
                            term={g.pattern} text={g.explanation} example={g.example}
                        />
                    ))}
                </Section>
            )}
        </>
    );
};
