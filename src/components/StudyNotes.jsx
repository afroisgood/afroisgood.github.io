// src/components/StudyNotes.jsx
// 日曆原文的單字與文法，接在原文與翻譯後面；沒填的部分不顯示
const LABEL_CLS = 'font-mono text-[11px] font-bold tracking-[0.25em] uppercase text-[#7a5840] mb-4';

const Section = ({ title, children }) => (
    <section aria-label={title} className="mt-8 pt-5 border-t border-stone-900/15 font-tc text-stone-800">
        <h4 className={LABEL_CLS}>{title}</h4>
        <dl className="space-y-4">{children}</dl>
    </section>
);

const Item = ({ term, reading, text, example }) => (
    <div className="lg:grid lg:grid-cols-[11rem_1fr] lg:gap-5">
        <dt lang="ja" className="text-[15px] lg:text-base font-bold leading-[1.7] break-words">
            {term}
            {reading && <span className="ml-2 lg:ml-0 lg:block text-[13px] font-normal text-stone-600">{reading}</span>}
        </dt>
        <dd className="text-[14px] lg:text-[15px] leading-[1.8] min-w-0 break-words">
            {text && <p className="whitespace-pre-line">{text}</p>}
            {example && <p lang="ja" className="whitespace-pre-line text-[13px] lg:text-sm text-stone-600">例：{example}</p>}
        </dd>
    </div>
);

export const StudyNotes = ({ vocab, grammar }) => (
    <>
        {vocab.length > 0 && (
            <Section title="單字">
                {vocab.map((v, i) => <Item key={i} term={v.word} reading={v.reading} text={v.meaning} example={v.example} />)}
            </Section>
        )}
        {grammar.length > 0 && (
            <Section title="文法">
                {grammar.map((g, i) => <Item key={i} term={g.pattern} text={g.explanation} example={g.example} />)}
            </Section>
        )}
    </>
);
