// 例句的假名讀音 → Google 的念法標記。照假名念，漢字只用來讓 Google 判斷語調；只給假名的話語調會跑掉。
// 依標點分段標記，語調才會自然（整句標成一段會變得很平）。
// 標記裡的「は」「へ」會照字面念成 ha、he，所以助詞要先換成わ、え：
// 用原文斷詞找出助詞，再把原文和假名對齊，知道是假名裡的哪一個字。

const PUNCTUATION = /([、。，．！？!?…‥「」『』（）()“”"\n]+)/;
const KANA_ONLY = /^[ぁ-ゖァ-ヺー]+$/;
const RUNS = /[ぁ-ゖー]+|[^ぁ-ゖー]+/g; // 假名和其他字（漢字、數字、英文）交錯的段落
const segmenter = new Intl.Segmenter('ja', { granularity: 'word' });

const toHiragana = (text) => text.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const withoutSpaces = (text) => text.replace(/[^\S\n]|・/g, '');

// 原文裡哪幾個位置的は、へ是助詞：Map { 位置 → 'わ' 或 'え' }
const findParticles = (text) => {
    const particles = new Map();
    for (const { segment, index } of segmenter.segment(text)) {
        if (/^へ[はともの]?$/.test(segment)) particles.set(index, 'え');
        // は、では、こんにちは…；「はは」是母親
        if (/^[ぁ-ゖ]*は$/.test(segment) && !/^は{2,}$/.test(segment)) particles.set(index + segment.length - 1, 'わ');
        // ではない、とはいえ…
        else if (/^[でにと]は/.test(segment)) particles.set(index + 1, 'わ');
    }
    return particles;
};

// 原文每個假名字對應到讀音的第幾個字；對不起來回傳 null。
// 有好幾種對法時（母は花 / はははは な），選漢字分到的假名數最接近一字兩個的
const align = (text, kana) => {
    const runs = toHiragana(text).match(RUNS);
    const memo = new Map();
    const solve = (r, pos) => {
        if (r === runs.length) return pos === kana.length ? { cost: 0, starts: [] } : null;
        const key = r + ':' + pos;
        if (memo.has(key)) return memo.get(key);
        const run = runs[r];
        const isKana = /^[ぁ-ゖー]/.test(run);
        let best = null;
        const lengths = isKana ? (kana.startsWith(run, pos) ? [run.length] : []) : Array.from({ length: kana.length - pos }, (_, i) => i + 1);
        for (const length of lengths) {
            const rest = solve(r + 1, pos + length);
            const cost = rest && rest.cost + (isKana ? 0 : (length - 2 * run.length) ** 2 / run.length);
            if (rest && (!best || cost < best.cost)) best = { cost, starts: [pos, ...rest.starts] };
        }
        memo.set(key, best);
        return best;
    };
    const solved = solve(0, 0);
    if (!solved) return null;
    const positions = new Map();
    let index = 0;
    runs.forEach((run, r) => {
        for (let i = 0; i < run.length; i++) positions.set(index++, solved.starts[r] + i);
    });
    return positions;
};

// 回傳 [{ text, reading }]，reading 是空字串的是標點；原文和假名對不起來時回傳 null，由呼叫的人改用純假名
export const sentenceReading = (text, kana) => {
    const split = (s) => withoutSpaces(s).split(PUNCTUATION);
    const texts = split(text);
    const readings = split(kana).filter((s, i) => i % 2 === 0 && s);
    if (texts.filter((s, i) => i % 2 === 0 && s).length !== readings.length) return null;

    const parts = [];
    for (const [i, part] of texts.entries()) {
        if (!part) continue;
        if (i % 2 === 1) { parts.push({ text: part, reading: '' }); continue; }
        const reading = [...readings.shift()];
        const positions = KANA_ONLY.test(reading.join('')) ? align(part, toHiragana(reading.join(''))) : null;
        if (!positions) return null;
        findParticles(part).forEach((sound, index) => { reading[positions.get(index)] = sound; });
        parts.push({ text: part, reading: reading.join('') });
    }
    return parts;
};
