// 決定日文朗讀要念什麼

const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const KANA_ONLY = /^[\p{Script=Hiragana}\p{Script=Katakana}ー・\s]+$/u;

// 括號裡通常是翻譯或標音，不念
const withoutNotes = (text) => text.replace(/[（(][^（()）]*[)）]/g, '').trim();

// 單字：有填假名讀音就念讀音，漢字才不會念錯；讀音欄寫的是羅馬拼音或帶了其他符號時改念單字本身
export const wordSpeech = (word, reading) => (KANA_ONLY.test(reading) ? reading.trim() : withoutNotes(word) || word);

// 例句：只念有假名的那幾行，另起一行的中文翻譯就會略過
export const exampleSpeech = (example) => {
    const lines = withoutNotes(example).split('\n').filter(line => KANA.test(line));
    return lines.join('\n') || example;
};
