// 不公開的資料放在 D1，不寫進 GitHub（repo 和網站上的檔案任何人都抓得到）：
//   calendar_texts：日曆原文與翻譯、單字、文法，一天一列
//   reader_accounts：受邀讀者的帳號，密碼只存雜湊值
//   speech_audio：單字和例句的日文語音（base64 的 MP3），可以重新產生，不用備份
// 跟流量共用同一個資料庫，所以綁定名稱是 TRAFFIC_DB

const TABLES = [
    `CREATE TABLE IF NOT EXISTS calendar_texts (
        date TEXT PRIMARY KEY,
        content TEXT NOT NULL,
        vocab TEXT NOT NULL,
        grammar TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS reader_accounts (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        initial_password INTEGER NOT NULL DEFAULT 1,
        disabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS speech_audio (
        key TEXT PRIMARY KEY,
        audio TEXT NOT NULL,
        created_at TEXT NOT NULL
    )`,
];

export const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

// 資料表在第一次用到時自動建立，部署時不用另外執行 SQL
export const withPrivateDb = async (env, run) => {
    const db = env.TRAFFIC_DB;
    if (!db) {
        throw Object.assign(new Error('尚未設定資料庫（TRAFFIC_DB），請在 admin-worker 資料夾執行 npm run deploy'), { status: 500 });
    }
    try {
        return await run(db);
    } catch (err) {
        if (!/no such table/i.test(err.message || '')) throw err;
        await db.batch(TABLES.map(sql => db.prepare(sql)));
        return run(db);
    }
};
