// 受邀讀者：每人一組通行碼，後台可以個別停用。
// 通行碼跟後台的登入憑證是兩套東西（Authorization 開頭是 Reader 而不是 Bearer），只能拿來讀 GET /texts。
// 每次讀取都查一次名單，停用後立刻失效。
import { withPrivateDb, badRequest } from './privateDb.js';

// 去掉容易看錯的 0、1、I、O，剛好 32 個字，取亂數的低 5 位元不會有偏差
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

const createCode = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => ALPHABET[b & 31]).join('');

// 給人看的寫法：XXXX-XXXX-XXXX-XXXX
const formatCode = (code) => code.match(/.{4}/g).join('-');

// 全形字、小寫、連字號或空白都接受
const normalizeCode = (input) => (typeof input === 'string' ? input : '').normalize('NFKC').toUpperCase().replace(/[^0-9A-Z]/g, '');

// 通行碼是 80 位元的亂數，猜不到也查不了表，用 SHA-256 就夠，不需要像密碼那樣刻意算慢
const hashCode = async (code) => {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('reader-v1:' + code)));
    return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
};

const findByCode = async (env, input) => {
    const code = normalizeCode(input);
    if (code.length !== 16) return null;
    const hash = await hashCode(code);
    const reader = await withPrivateDb(env, (db) =>
        db.prepare('SELECT name FROM readers WHERE code_hash = ?1 AND disabled = 0').bind(hash).first());
    return reader && { name: reader.name, code };
};

// 回傳 { name, code }，code 是整理過的寫法，前端之後就用它當憑證
export const loginReader = (env, code) => findByCode(env, code);

export const verifyReader = async (env, authHeader) =>
    Boolean(authHeader?.startsWith('Reader ') && await findByCode(env, authHeader.slice(7)));

export const listReaders = (env) => withPrivateDb(env, async (db) => {
    const { results } = await db.prepare('SELECT id, name, disabled, created_at FROM readers ORDER BY created_at').all();
    return { readers: results.map(r => ({ id: r.id, name: r.name, disabled: Boolean(r.disabled), createdAt: r.created_at })) };
});

// 名單的異動；新增和換碼會回傳通行碼明碼，只有這一次看得到
export const updateReaders = async (env, { action, id, name }) => {
    const code = createCode();
    const statements = {
        create: (db) => db.prepare('INSERT INTO readers (id, name, code_hash, created_at) VALUES (?1, ?2, ?3, ?4)'),
        reset: (db) => db.prepare('UPDATE readers SET code_hash = ?2 WHERE id = ?1'),
        disable: (db) => db.prepare('UPDATE readers SET disabled = 1 WHERE id = ?1'),
        enable: (db) => db.prepare('UPDATE readers SET disabled = 0 WHERE id = ?1'),
        delete: (db) => db.prepare('DELETE FROM readers WHERE id = ?1'),
    };
    if (!Object.hasOwn(statements, action)) throw badRequest('不支援的動作');

    const readerName = typeof name === 'string' ? name.trim().slice(0, 50) : '';
    if (action === 'create' && !readerName) throw badRequest('請填寫讀者名稱');
    if (action !== 'create' && typeof id !== 'string') throw badRequest('缺少讀者編號');

    const params = action === 'create' ? [crypto.randomUUID(), readerName, await hashCode(code), new Date().toISOString()]
        : action === 'reset' ? [id, await hashCode(code)]
        : [id];
    const { meta } = await withPrivateDb(env, (db) => statements[action](db).bind(...params).run());
    if (meta.changes === 0) throw Object.assign(new Error('找不到這位讀者，請重新整理'), { status: 404 });

    return {
        ...(await listReaders(env)),
        ...(action === 'create' || action === 'reset' ? { code: formatCode(code) } : {}),
    };
};
