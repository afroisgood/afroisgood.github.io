// 日文單字的重音：0 是平板，n 是第 n 拍之後下降（日文字典的標法）

// 填 3、３、③、[3] 都可以；不是數字就回傳空字串
const accentNumber = (accent = '') => {
    const number = accent.normalize('NFKC').replace(/[[\]\s]/g, '');
    return /^\d{1,2}$/.test(number) ? String(Number(number)) : '';
};

// 顯示用的圈圈數字：3 → ③
export const accentMark = (accent) => {
    const number = accentNumber(accent);
    if (number === '' || number > 20) return '';
    return number === '0' ? '⓪' : String.fromCharCode(0x2460 + Number(number) - 1);
};

const toHiragana = (text) => text.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));

// 字典在 public/accents/，依讀音的第一個假名分檔，格式見 scripts/build-accents.py
const files = {};
const loadFile = (kana) => {
    const name = kana.codePointAt(0).toString(16);
    files[name] ??= fetch(`${import.meta.env.BASE_URL}accents/${name}.txt`).then(res => {
        if (res.status === 404) return ''; // 沒有這個假名開頭的詞
        if (!res.ok) throw new Error(`讀取失敗（${res.status}）`);
        return res.text();
    }).catch(err => { delete files[name]; throw err; }); // 下次再試
    return files[name];
};

const lookUp = async (word, reading) => {
    const text = '\n' + await loadFile(reading[0]);
    const start = text.indexOf(`\n${reading}\t`);
    if (start === -1) return null;
    const cells = text.slice(start + 1, text.indexOf('\n', start + 1)).split('\t');
    const index = cells.findIndex((cell, i) => i % 2 === 1 && cell === word);
    if (index === -1) return null;
    const value = cells[index + 1]; // '3'、'0,2'，或 '?2'（補充字典，準確度較低）
    return { accents: value.replace('?', '').split(','), reliable: !value.startsWith('?') };
};

// 查單字的重音：{ accents: ['0', '2'], reliable }，查不到時 accents 是空的
export const findAccents = async (word, reading) => {
    const kana = toHiragana(reading.replace(/[\s・]/g, ''));
    if (!word || !/^[ぁ-ゖー]+$/.test(kana)) return { accents: [], reliable: true };
    const found = await lookUp(word, kana);
    if (found) return found;
    // 字典只收原形：演奏する、静かな 用前面的詞去查，重音不變
    for (const ending of ['する', 'な']) {
        if (word.endsWith(ending) && kana.endsWith(ending) && kana !== ending) return findAccents(word.slice(0, -ending.length), kana.slice(0, -ending.length));
    }
    // 「〜的」一律是平板
    if (word.endsWith('的') && kana.endsWith('てき')) return { accents: ['0'], reliable: true };
    return { accents: [], reliable: true };
};
