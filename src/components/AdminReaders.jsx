// src/components/AdminReaders.jsx
// 後台「讀者」分頁：管理誰看得到日曆原文、單字和文法；以及把這些不公開的內容匯出成備份檔
import { useState, useEffect, useRef } from 'react';
import { inputCls } from '../utils/adminStyles';

const smallBtn = 'text-[11px] text-zinc-400 hover:text-amber-400 transition-colors disabled:opacity-50';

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
    const [name, setName] = useState('');
    const [issued, setIssued] = useState(null); // 剛產生的通行碼 { name, code }，離開分頁就看不到了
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

    const send = async (body, readerName) => {
        setBusy(true);
        setError('');
        setIssued(null);
        setCopied(false);
        try {
            const result = await workerFetch('/readers', { method: 'POST', body });
            setReaders(result.readers);
            if (result.code) setIssued({ name: readerName, code: result.code });
            if (body.action === 'create') setName('');
        } catch (err) {
            setError(err.message);
        }
        setBusy(false);
    };

    const handleCreate = (e) => {
        e.preventDefault();
        send({ action: 'create', name }, name.trim());
    };

    const handleReset = (reader) => {
        if (!window.confirm(`要幫「${reader.name}」換一組新的通行碼嗎？舊的會立刻失效。`)) return;
        send({ action: 'reset', id: reader.id }, reader.name);
    };

    const handleDelete = (reader) => {
        if (!window.confirm(`確定要刪除讀者「${reader.name}」嗎？通行碼會立刻失效。`)) return;
        send({ action: 'delete', id: reader.id });
    };

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(issued.code);
            setCopied(true);
        } catch {
            setError('複製失敗，請手動選取通行碼');
        }
    };

    return (
        <div className="max-w-2xl">
            <h2 className="text-white font-playfair font-bold text-lg tracking-widest mb-3">受邀讀者</h2>
            <p className="text-zinc-400 text-xs leading-relaxed mb-8">
                每位讀者一組通行碼。對方在網站的 Help 選單（手機在日曆抽屜最下面）點「讀者通行碼」輸入一次，就能看到日曆原文、翻譯、單字和文法。
            </p>

            {error && <div role="alert" className="mb-6 bg-red-900/30 border border-red-700/50 text-red-400 text-xs px-4 py-3 rounded-sm">{error}</div>}

            <form onSubmit={handleCreate} className="flex gap-2 mb-6">
                <input
                    type="text"
                    aria-label="讀者名稱"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="讀者名稱（對方登入後看得到）"
                    maxLength={50}
                    required
                    className={inputCls}
                />
                <button type="submit" disabled={busy || !name.trim()} className="flex-shrink-0 bg-amber-500 text-zinc-950 font-black text-[11px] tracking-[0.1em] px-5 rounded-sm hover:bg-amber-400 transition-colors disabled:opacity-50">
                    產生通行碼
                </button>
            </form>

            {issued && (
                <div role="status" className="mb-6 bg-amber-500/10 border border-amber-500/50 rounded-sm p-5">
                    <p className="text-amber-300 text-xs mb-3">「{issued.name}」的通行碼，只會顯示這一次，請現在複製給對方：</p>
                    <div className="flex flex-wrap items-center gap-4">
                        <code className="text-white font-mono text-lg tracking-wider select-all">{issued.code}</code>
                        <button type="button" onClick={handleCopy} className="text-xs text-amber-400 border border-amber-500/50 px-3 py-1.5 rounded-sm hover:bg-amber-500/20 transition-colors">
                            {copied ? '已複製' : '複製'}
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
                                        <p className={'text-sm font-tc ' + (reader.disabled ? 'text-zinc-500 line-through' : 'text-white')}>{reader.name}</p>
                                        <p className="text-zinc-500 text-[10px] font-mono">
                                            {new Date(reader.createdAt).toLocaleDateString('sv-SE')} 加入{reader.disabled && '・已停用'}
                                        </p>
                                    </div>
                                    <button type="button" disabled={busy} className={smallBtn} onClick={() => send({ action: reader.disabled ? 'enable' : 'disable', id: reader.id })}>
                                        {reader.disabled ? '重新啟用' : '停用'}
                                    </button>
                                    <button type="button" disabled={busy} className={smallBtn} onClick={() => handleReset(reader)}>換通行碼</button>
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
