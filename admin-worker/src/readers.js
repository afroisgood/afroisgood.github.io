// 受邀讀者的帳號：由網站主人在後台建立並給初始密碼，讀者登入後可以改成自己的。
// 讀者的登入憑證只能拿來讀 GET /texts、GET /speech 和改自己的密碼；每次使用都會查一次帳號，停用後立刻失效。
import { withPrivateDb, badRequest } from './privateDb.js';
import { hashPassword, signToken, openToken, peekToken, bearerToken } from './auth.js';

const SESSION_MS = 90 * 24 * 60 * 60 * 1000;
const FRESH_LOGIN_MS = 5 * 60 * 1000;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;

// 全形、大小寫視為同一個帳號，手機鍵盤自動大寫也登得進去
const normalizeUsername = (input) => (typeof input === 'string' ? input : '').normalize('NFKC').trim().toLowerCase();

const checkPassword = (password) => {
    if (typeof password !== 'string' || password.length < MIN_PASSWORD) throw badRequest(`密碼至少要 ${MIN_PASSWORD} 個字元`);
    if (password.length > MAX_PASSWORD) throw badRequest(`密碼最多 ${MAX_PASSWORD} 個字元`);
};

export const findReader = (env, username) => withPrivateDb(env, (db) =>
    db.prepare('SELECT * FROM reader_accounts WHERE username = ?1').bind(normalizeUsername(username)).first());

const sessionSecret = (reader) => 'reader-session-v1:' + reader.password_hash;

export const createReaderSession = async (reader) => {
    const now = Date.now();
    return {
        role: 'reader',
        username: reader.username,
        initialPassword: Boolean(reader.initial_password),
        token: await signToken(sessionSecret(reader), { id: reader.id, iat: now, exp: now + SESSION_MS }),
        expiresAt: now + SESSION_MS,
    };
};

// 憑證有效就回傳 { reader, issuedAt }，否則 null
export const verifyReader = async (env, authHeader) => {
    const token = bearerToken(authHeader);
    const id = peekToken(token)?.id;
    if (typeof id !== 'string') return null;
    const reader = await withPrivateDb(env, (db) =>
        db.prepare('SELECT * FROM reader_accounts WHERE id = ?1 AND disabled = 0').bind(id).first());
    const payload = reader && await openToken(sessionSecret(reader), token);
    return payload ? { reader, issuedAt: payload.iat } : null;
};

// 讀者改自己的密碼。前端會先用目前的密碼重新登入一次，這裡只收剛登入的憑證，等於確認過目前的密碼；
// 分成兩次請求是因為一次算兩遍密碼雜湊，可能超過 Cloudflare 免費方案的運算時間上限
export const changeReaderPassword = async (env, { reader, issuedAt }, { password }) => {
    if (Date.now() - issuedAt > FRESH_LOGIN_MS) throw Object.assign(new Error('請重新輸入目前的密碼'), { status: 403 });
    checkPassword(password);
    const updated = { ...reader, password_hash: await hashPassword(password), initial_password: 0 };
    await withPrivateDb(env, (db) =>
        db.prepare('UPDATE reader_accounts SET password_hash = ?2, initial_password = 0 WHERE id = ?1').bind(reader.id, updated.password_hash).run());
    return createReaderSession(updated);
};

export const listReaders = (env) => withPrivateDb(env, async (db) => {
    const { results } = await db
        .prepare('SELECT id, username, initial_password, disabled, created_at FROM reader_accounts ORDER BY created_at').all();
    return {
        readers: results.map(r => ({
            id: r.id,
            username: r.username,
            initialPassword: Boolean(r.initial_password),
            disabled: Boolean(r.disabled),
            createdAt: r.created_at,
        })),
    };
});

// 後台的帳號異動，一律回傳最新名單
const ACTIONS = {
    create: async (env, { username, password }) => {
        const name = normalizeUsername(username);
        if (!/^\S{2,30}$/u.test(name)) throw badRequest('帳號要 2 到 30 個字，不能有空白');
        checkPassword(password);
        // 跟管理者同名的話，這個讀者永遠登不進去
        if (name === normalizeUsername(env.ADMIN_USERNAME) || await findReader(env, name)) {
            throw Object.assign(new Error('這個帳號已經有人用了，請換一個'), { status: 409 });
        }
        const params = [crypto.randomUUID(), name, await hashPassword(password), new Date().toISOString()];
        return (db) => db.prepare('INSERT INTO reader_accounts (id, username, password_hash, created_at) VALUES (?1, ?2, ?3, ?4)').bind(...params);
    },
    reset: async (env, { id, password }) => {
        checkPassword(password);
        const hash = await hashPassword(password);
        return (db) => db.prepare('UPDATE reader_accounts SET password_hash = ?2, initial_password = 1 WHERE id = ?1').bind(id, hash);
    },
    disable: (env, { id }) => (db) => db.prepare('UPDATE reader_accounts SET disabled = 1 WHERE id = ?1').bind(id),
    enable: (env, { id }) => (db) => db.prepare('UPDATE reader_accounts SET disabled = 0 WHERE id = ?1').bind(id),
    delete: (env, { id }) => (db) => db.prepare('DELETE FROM reader_accounts WHERE id = ?1').bind(id),
};

export const updateReaders = async (env, body) => {
    if (!Object.hasOwn(ACTIONS, body.action)) throw badRequest('不支援的動作');
    if (body.action !== 'create' && typeof body.id !== 'string') throw badRequest('缺少讀者編號');
    const statement = await ACTIONS[body.action](env, body);
    const { meta } = await withPrivateDb(env, (db) => statement(db).run());
    if (meta.changes === 0) throw Object.assign(new Error('找不到這位讀者，請重新整理'), { status: 404 });
    return listReaders(env);
};
