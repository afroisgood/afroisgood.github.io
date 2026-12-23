// src/components/AdminReaders.jsx
// 後台「讀者」分頁：管理誰看得到日曆原文、單字和文法；以及把這些不公開的內容匯出成備份檔
import { useState, useEffect, useRef } from 'react';
import { inputCls } from '../utils/adminStyles';

const smallBtn = 'text-[11px] text-zinc-400 hover:text-amber-400 transition-colors disabled:opacity-50';

// 隨機的初始密碼，去掉容易看錯的字（0 o 1 l i）
const PASSWORD_CHARS = '23456789abcdefghjkmnpqrstuvwxyz';
const randomPassword = () => Array.from(crypto.getRandomValues(new Uint32Array(10)), n => PASSWORD_CHARS[n % PASSWORD_CHARS.length]).join('');

const downloadBackup = (texts) => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(texts, null, 2) + '\n'], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `jazz365-texts-${new Date().toLocaleDateString('sv-SE')}.json`;
    link.click();
    URL.revokeObjectURL(url);
};

export const AdminReaders = ({ workerFetch, texts }) => {
    const [readers, setReaders] = useState(null);
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState(randomPassword);
    const [issued, setIssued] = useState(null); // 剛設定好的帳號密碼 { username, password }，離開分頁就看不到了
    const [copied, setCopied] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const workerFetchRef = useRef(workerFetch);
    useEffect(() => { workerFetchRef.current = workerFetch; });

    useEffect(() => {
        let active = true;
        workerFetchRef.current('/readers')
            .then(result => { if (active) setReaders(result.readers); })
            .catch(err => { if (active) setError(err.message); });
        return () => { active = false; };
    }, []);

    // 成功回傳 true
    const send = async (body) => {
        setBusy(true);
        setError('');
        setIssued(null);
        setCopied(false);
        let ok = false;
        try {
            setReaders((await workerFetch('/readers', { method: 'POST', body })).readers);
            ok = true;
        } catch (err) {
            setError(err.message);
        }
        setBusy(false);
        return ok;
    };

    const handleCreate = async (e) => {
        e.preventDefault();
        if (!await send({ action: 'create', username, password })) return;
        setIssued({ username: username.trim(), password });
        setUsername('');
        setPassword(randomPassword());
    };

    const handleReset = async (reader) => {
        const next = window.prompt(`幫「${reader.username}」設定新的初始密碼（至少 8 個字元）。舊密碼會立刻失效，對方的裝置都會登出。`, randomPassword());
        if (next === null) return;
        if (await send({ action: 'reset', id: reader.id, password: next })) setIssued({ username: reader.username, password: next });
    };

    const handleDelete = (reader) => {
        if (!window.confirm(`確定要刪除讀者「${reader.username}」嗎？對方會立刻看不到日曆原文、單字和文法。`)) return;
        send({ action: 'delete', id: reader.id });
    };

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(`JAZZ 365：https://jazzcalender365.com\n帳號：${issued.username}\n密碼：${issued.password}`);
            setCopied(true);
        } catch {
            setError('複製失敗，請手動選取帳號和密碼');
        }
    };

    return (
        <div className="max-w-2xl">
            <h2 className="text-white font-playfair font-bold text-lg tracking-widest mb-3">受邀讀者</h2>
            <p className="text-zinc-400 text-xs leading-relaxed mb-8">
                在這裡設定帳號和初始密碼交給對方。對方在網站的 Help 選單（手機在日曆抽屜最下面）點「登入」，就能看到日曆原文、翻譯、單字和文法；第一次登入時會請他換成自己的密碼。
            </p>

            {error && <div role="alert" className="mb-6 bg-red-900/30 border border-red-700/50 text-red-400 text-xs px-4 py-3 rounded-sm">{error}</div>}

            <form onSubmit={handleCreate} className="mb-6 p-5 bg-zinc-900 border border-zinc-800 rounded-sm">
                <div className="grid grid-cols-2 gap-4 mb-4">
                    <div>
                        <label htmlFor="reader-username" className="block text-zinc-400 text-xs mb-2">帳號（2 到 30 個字，中英文都可以）</label>
                        <input
                            id="reader-username"
                            type="text"
                            value={username}
                            onChange={e => setUsername(e.target.value)}
                            autoComplete="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            maxLength={30}
                            required
                            className={inputCls}
                        />
                    </div>
                    <div>
                        <label htmlFor="reader-password" className="block text-zinc-400 text-xs mb-2">初始密碼（至少 8 個字元）</label>
                        <input
                            id="reader-password"
                            type="text"
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            autoComplete="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            minLength={8}
                            required
                            className={inputCls + ' font-mono'}
                        />
                    </div>
                </div>
                <div className="flex items-center gap-5">
                    <button type="submit" disabled={busy || !username.trim() || !password} className="bg-amber-500 text-zinc-950 font-bold text-xs px-5 py-2.5 rounded-sm hover:bg-amber-400 transition-colors disabled:opacity-50">
                        建立帳號
                    </button>
                    <button type="button" onClick={() => setPassword(randomPassword())} className={smallBtn}>換一組隨機密碼</button>
                </div>
            </form>

            {issued && (
                <div role="status" className="mb-6 bg-amber-500/10 border border-amber-500/50 rounded-sm p-5">
                    <p className="text-amber-300 text-xs mb-3">設定好了。密碼只會顯示這一次，請現在複製給對方：</p>
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                        <p className="text-white text-sm">帳號 <code className="ml-1 font-mono text-base select-all">{issued.username}</code></p>
                        <p className="text-white text-sm">密碼 <code className="ml-1 font-mono text-base select-all">{issued.password}</code></p>
                        <button type="button" onClick={handleCopy} className="text-xs text-amber-400 border border-amber-500/50 px-3 py-1.5 rounded-sm hover:bg-amber-500/20 transition-colors">
                            {copied ? '已複製' : '複製網址、帳號和密碼'}
                        </button>
                    </div>
                </div>
            )}

            {readers === null
                ? !error && <p className="text-zinc-500 text-sm text-center py-10">讀取中...</p>
                : readers.length === 0
                    ? <p className="text-zinc-500 text-xs text-center py-10">還沒有受邀讀者</p>
                    : (
                        <ul className="border border-zinc-800 rounded-sm divide-y divide-zinc-800 mb-12">
                            {readers.map(reader => (
                                <li key={reader.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 bg-zinc-900">
                                    <div className="flex-1 min-w-[10rem]">
                                        <p className={'text-sm font-tc ' + (reader.disabled ? 'text-zinc-500 line-through' : 'text-white')}>{reader.username}</p>
                                        <p className="text-zinc-500 text-[10px] font-mono">
                                            {new Date(reader.createdAt).toLocaleDateString('sv-SE')} 建立・{reader.initialPassword ? '還在用初始密碼' : '已換成自己的密碼'}{reader.disabled && '・已停用'}
                                        </p>
                                    </div>
                                    <button type="button" disabled={busy} className={smallBtn} onClick={() => send({ action: reader.disabled ? 'enable' : 'disable', id: reader.id })}>
                                        {reader.disabled ? '重新啟用' : '停用'}
                                    </button>
                                    <button type="button" disabled={busy} className={smallBtn} onClick={() => handleReset(reader)}>重設密碼</button>
                                    <button type="button" disabled={busy} className={smallBtn + ' hover:!text-red-400'} onClick={() => handleDelete(reader)}>刪除</button>
                                </li>
                            ))}
                        </ul>
                    )}

            <h2 className="text-white font-playfair font-bold text-lg tracking-widest mb-3 mt-12">備份</h2>
            <p className="text-zinc-400 text-xs leading-relaxed mb-4">
                日曆原文、單字和文法存在 Cloudflare D1，不會進 GitHub，所以沒有修改紀錄。建議偶爾下載一份留著。
            </p>
            <button
                type="button"
                onClick={() => downloadBackup(texts)}
                disabled={Object.keys(texts).length === 0}
                className="bg-zinc-700 text-zinc-200 text-xs px-5 py-2.5 rounded-sm hover:bg-zinc-600 transition-colors disabled:opacity-50"
            >
                下載備份（{Object.keys(texts).length} 天）
            </button>
        </div>
    );
};
