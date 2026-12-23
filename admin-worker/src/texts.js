// 日曆原文與翻譯（content）、單字（vocab）、文法（grammar）：後台讀寫，受邀讀者唯讀
import { withPrivateDb, badRequest } from './privateDb.js';
import { taiwanDay } from './traffic.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const VOCAB_FIELDS = ['word', 'reading', 'accent', 'meaning', 'example', 'exampleReading'];
const GRAMMAR_FIELDS = ['pattern', 'explanation', 'example', 'exampleReading'];

// 推薦在臺灣時間早上 7 點公開，往前推 7 小時的「臺灣今天」就是最新可以看的一天
const latestVisibleDay = () => taiwanDay(Date.now() - 7 * 60 * 60 * 1000);

// 只留認得的欄位，整列空白的丟掉
const cleanRows = (rows, fields) => (Array.isArray(rows) ? rows : [])
    .map(row => Object.fromEntries(fields.map(f => [f, typeof row?.[f] === 'string' ? row[f].trim() : ''])))
    .filter(row => Object.values(row).some(Boolean));

// 讀出來也過一次 cleanRows：後來才新增的欄位，舊資料會補成空字串
const toText = (row) => ({
    content: row.content,
    vocab: cleanRows(JSON.parse(row.vocab), VOCAB_FIELDS),
    grammar: cleanRows(JSON.parse(row.grammar), GRAMMAR_FIELDS),
});
const toTexts = (rows) => Object.fromEntries(rows.map(r => [r.date, toText(r)]));

// 某個月的內容：{ texts: { '2026-12-23': { content, vocab, grammar } } }
// 讀者看不到還沒公開的日子，在這裡就擋掉，不靠前端隱藏
export const readMonthTexts = (env, month, { isAdmin }) => {
    if (!MONTH.test(month || '')) throw badRequest('月份格式需為 YYYY-MM');
    return withPrivateDb(env, async (db) => {
        const { results } = await db
            .prepare('SELECT date, content, vocab, grammar FROM calendar_texts WHERE date BETWEEN ?1 AND ?2 AND date <= ?3')
            .bind(month + '-01', month + '-31', isAdmin ? '9999-12-31' : latestVisibleDay())
            .all();
        return { texts: toTexts(results) };
    });
};

// 某一天的內容；沒有資料，或讀者還不能看，都回傳 null
export const readDayText = (env, date, { isAdmin }) => {
    if (!DATE.test(date || '')) throw badRequest('日期格式需為 YYYY-MM-DD');
    if (!isAdmin && date > latestVisibleDay()) return null;
    return withPrivateDb(env, async (db) => {
        const row = await db.prepare('SELECT content, vocab, grammar FROM calendar_texts WHERE date = ?1').bind(date).first();
        return row && toText(row);
    });
};

export const readAllTexts = (env) => withPrivateDb(env, async (db) => {
    const { results } = await db.prepare('SELECT date, content, vocab, grammar FROM calendar_texts ORDER BY date').all();
    return { texts: toTexts(results) };
});

// upserts：[{ date, content, vocab, grammar }]，deletes：['2026-12-23']；三欄都空白的 upsert 等於刪除那天。
// 兩個動作包在同一個 batch（交易）裡，不會只做一半。回傳實際存進去的樣子。
export const saveTexts = async (env, { upserts = [], deletes = [] }) => {
    if (!Array.isArray(upserts) || !Array.isArray(deletes)) throw badRequest('缺少資料內容');
    const dates = [...upserts.map(t => t?.date), ...deletes];
    if (dates.length === 0 || !dates.every(d => typeof d === 'string' && DATE.test(d))) throw badRequest('日期格式需為 YYYY-MM-DD');

    const cleaned = upserts.map(t => ({
        date: t.date,
        content: typeof t.content === 'string' ? t.content : '',
        vocab: cleanRows(t.vocab, VOCAB_FIELDS),
        grammar: cleanRows(t.grammar, GRAMMAR_FIELDS),
    }));
    const isEmpty = (t) => !t.content.trim() && !t.vocab.length && !t.grammar.length;
    const saved = cleaned.filter(t => !isEmpty(t));
    const deleted = [...deletes, ...cleaned.filter(isEmpty).map(t => t.date)];

    // 整批當成一個 JSON 參數交給 json_each 展開：一次搬一整年也只是一道 SQL，不會碰到 D1 的參數數量上限
    await withPrivateDb(env, (db) => db.batch([
        db.prepare('DELETE FROM calendar_texts WHERE date IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(deleted)),
        db.prepare(
            `INSERT INTO calendar_texts (date, content, vocab, grammar, updated_at)
             SELECT json_extract(value, '$.date'), json_extract(value, '$.content'),
                    json_extract(value, '$.vocab'), json_extract(value, '$.grammar'), ?2
             FROM json_each(?1) WHERE true
             ON CONFLICT (date) DO UPDATE SET
                content = excluded.content, vocab = excluded.vocab,
                grammar = excluded.grammar, updated_at = excluded.updated_at`
        ).bind(JSON.stringify(saved), new Date().toISOString()),
    ]));

    return {
        texts: Object.fromEntries(saved.map(({ date, ...text }) => [date, text])),
        deleted,
    };
};
