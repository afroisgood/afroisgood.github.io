// 決定日文朗讀要念什麼。網站和 admin-worker（產生雲端語音）共用，兩邊才會對得起來

const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;

// 括號裡通常是翻譯或標音，不念
const withoutNotes = (text) => text.replace(/[（(][^（()）]*[)）]/g, '').trim();

// 單字念寫法本身（漢字），讀音另外附上：只看假名分不出「橋」和「箸」，語調會不對
const wordText = (word) => withoutNotes(word) || word;

// 例句：只念有假名的那幾行，另起一行的中文翻譯就會略過
const exampleText = (example) => {
    const lines = withoutNotes(example).split('\n').filter(line => KANA.test(line));
    return lines.join('\n') || example;
};

export const wordSpeech = ({ word, reading = '', accent = '' }) => (word ? { text: wordText(word), reading, accent } : null);
// kana：有填例句假名就照假名念
export const exampleSpeech = ({ example, exampleReading = '' }) => {
    if (!example) return null;
    const kana = withoutNotes(exampleReading);
    return { text: exampleText(example), ...(kana ? { kana } : {}) };
};

// 某一天能念的所有項目：{ 'vocab-0-word': { text, reading, accent }, 'vocab-0-example': { text, kana }, … }
export const speechItems = ({ vocab, grammar }) => Object.fromEntries([
    ...vocab.flatMap((row, i) => [[`vocab-${i}-word`, wordSpeech(row)], [`vocab-${i}-example`, exampleSpeech(row)]]),
    ...grammar.map((row, i) => [`grammar-${i}-example`, exampleSpeech(row)]),
].filter(([, item]) => item));
