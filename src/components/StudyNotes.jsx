// src/components/StudyNotes.jsx
// 日曆原文的單字與文法，接在原文與翻譯後面；沒填的部分不顯示。單字和例句可以按喇叭聽日文發音
import { IconVolume } from './Icons';
import { useJapaneseSpeech } from '../hooks/useJapaneseSpeech';
import { wordSpeech, exampleSpeech } from '../utils/speechText';

const LABEL_CLS = 'font-mono text-[11px] font-bold tracking-[0.25em] uppercase text-[#7a5840] mb-4';

const Section = ({ title, children }) => (
    <section aria-label={title} className="mt-8 pt-5 border-t border-stone-900/15 font-tc text-stone-800">
        <h4 className={LABEL_CLS}>{title}</h4>
        <dl className="space-y-4">{children}</dl>
    </section>
);

const SpeakButton = ({ id, text, label, speech, className = '' }) => {
    const speaking = speech.speakingId === id;
    return (
        <button
            type="button"
            onClick={() => speech.toggle(id, text)}
            aria-label={speaking ? '停止朗讀' : `朗讀${label}`}
            title={speaking ? '停止朗讀' : `朗讀${label}`}
            // 負邊界：按得到的範圍有 36px，但不把行高撐開
            className={`inline-flex items-center justify-center w-9 h-9 -my-2 align-middle rounded-full transition-colors ${className} ${speaking ? 'text-[#b45309] bg-amber-200/60' : 'text-[#7a5840] hover:text-stone-900 hover:bg-stone-900/5'}`}
        >
            <IconVolume size={16} className={speaking ? 'animate-pulse' : ''} />
        </button>
    );
};

const Item = ({ id, term, termSpeech, reading, text, example, speech }) => (
    <div className="lg:grid lg:grid-cols-[11rem_1fr] lg:gap-5">
        <dt lang="ja" className="text-[15px] lg:text-base font-bold leading-[1.7] break-words">
            {term}
            {termSpeech && <SpeakButton id={`${id}-term`} text={termSpeech} label="單字" speech={speech} />}
            {reading && <span className="ml-2 lg:ml-0 lg:block text-[13px] font-normal text-stone-600">{reading}</span>}
        </dt>
        <dd className="text-[14px] lg:text-[15px] leading-[1.8] min-w-0 break-words">
            {text && <p className="whitespace-pre-line">{text}</p>}
            {example && (
                <p lang="ja" className="whitespace-pre-line text-[13px] lg:text-sm text-stone-600">
                    <SpeakButton id={`${id}-example`} text={exampleSpeech(example)} label="例句" speech={speech} className="-ml-2.5" />
                    例：{example}
                </p>
            )}
            {speech.failure?.id.startsWith(`${id}-`) && (
                <p role="alert" className="text-[13px] text-[#9a4a10]">{speech.failure.reason}</p>
            )}
        </dd>
    </div>
);

export const StudyNotes = ({ vocab, grammar }) => {
    const speech = useJapaneseSpeech();

    return (
        <>
            {vocab.length > 0 && (
                <Section title="單字">
                    {vocab.map((v, i) => (
                        <Item
                            key={i} id={`vocab-${i}`} speech={speech}
                            term={v.word} termSpeech={wordSpeech(v.word, v.reading)}
                            reading={v.reading} text={v.meaning} example={v.example}
                        />
                    ))}
                </Section>
            )}
            {grammar.length > 0 && (
                <Section title="文法">
                    {grammar.map((g, i) => (
                        <Item key={i} id={`grammar-${i}`} speech={speech} term={g.pattern} text={g.explanation} example={g.example} />
                    ))}
                </Section>
            )}
        </>
    );
};
