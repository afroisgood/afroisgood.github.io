// src/components/AdminPanel.jsx
import { useState, useRef, useEffect } from 'react';
import { IconDisc } from './Icons';
import { AdminEntryCalendar } from './AdminEntryCalendar';
import { AdminRowsField } from './AdminRowsField';
import { AdminReaders } from './AdminReaders';
import { AdminSpeechPreview } from './AdminSpeechPreview';
import { AdminAccentHint } from './AdminAccentHint';
import { useSpeech } from '../hooks/useSpeech';
import { speechItems, wordSpeech, exampleSpeech } from '../utils/speechText';
import { MOOD_OPTIONS, DEFAULT_MOOD_COLOR } from '../utils/moodColors';
import { ADMIN_WORKER_URL, readStoredSession, clearSession, loginAdmin } from '../utils/adminSession';
import { inputCls } from '../utils/adminStyles';

// 後台服務網址（admin-worker）：登入、讀寫資料、流量、拍照辨識都經過它，
// GitHub 金鑰只存在 Worker 裡。部署後填進 .env.local 與 GitHub repo 變數 VITE_ADMIN_WORKER_URL
// 登入憑證與主頁共用（見 utils/adminSession.js）

// 資料每年一個檔案（public/data/2026.json…），更新日誌另存 changelog.json；GitHub API 傳的是 base64
const decodeFile = (content) => JSON.parse(decodeURIComponent(escape(atob(content.replace(/\n/g, '')))));
const encodeFile = (data) => btoa(unescape(encodeURIComponent(JSON.stringify(data, null, 2) + '\n')));
const byDateAsc  = (a, b) => a.date.localeCompare(b.date);
const byDateDesc = (a, b) => b.date.localeCompare(a.date);

const fileToBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
});

// Apple Music／專輯封面查詢：直接從瀏覽器呼叫 iTunes Search API（免金鑰、支援 CORS）。
// 特意不透過 admin-worker 代理 —— Cloudflare Worker 的對外 IP 是跟其他用戶共用的資料中心 IP，
// 常被 Apple 判定為異常流量而擋掉；瀏覽器端的一般使用者 IP 沒有這個問題。
const searchAppleMusic = async (artist, album) => {
    const query = [artist, album].filter(Boolean).join(' ').trim();
    if (!query) return { appleMusic: '', imageUrl: '' };

    const url = new URL('https://itunes.apple.com/search');
    url.searchParams.set('term', query);
    url.searchParams.set('entity', 'album');
    url.searchParams.set('limit', '1');

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Apple Music 搜尋失敗（${res.status}）`);
    const data = await res.json();
    const result = data.results?.[0];
    if (!result) return { appleMusic: '', imageUrl: '' };

    // artworkUrl100 是 100x100 縮圖，換成較大尺寸當作專輯封面
    const imageUrl = result.artworkUrl100 ? result.artworkUrl100.replace('100x100', '600x600') : '';
    return { appleMusic: result.collectionViewUrl || '', imageUrl };
};

const EMPTY_ENTRY = {
    date: '', artist: '', album: '', youtube: '',
    spotify: '', appleMusic: '', other: '', imageUrl: '',
    editorNote: '', albumNotes: '', mood: '',
};

// 不公開的欄位：存在 admin-worker 的 D1，不寫進 public/data（那裡的檔案任何人都抓得到）
const EMPTY_TEXT = { content: '', vocab: [], grammar: [] };
const EMPTY_FORM = { ...EMPTY_ENTRY, ...EMPTY_TEXT };
const splitForm = ({ content, vocab, grammar, ...entry }) => ({ entry, text: { content, vocab, grammar } });

// 舊資料的日曆原文還留在公開檔案裡，按「搬移」後就不會再有
const hasLegacyContent = (entry) => 'content' in entry;
const withoutContent = (entry) => { const copy = { ...entry }; delete copy.content; return copy; };

const VOCAB_COLUMNS = [
    // 重音是跟著單字和讀音查出來的，改了就重查
    { key: 'word', label: '單字', placeholder: '單字，例：舶来', clears: 'accent' },
    { key: 'reading', label: '讀音', placeholder: '讀音（假名），例：はくらい', clears: 'accent' },
    { key: 'meaning', label: '意思', placeholder: '意思' },
    { key: 'accent', label: '重音', placeholder: '重音（自動查字典）' },
    { key: 'example', label: '例句', placeholder: '例句（選填，翻譯請放括號裡，朗讀時會略過）', wide: true },
    { key: 'exampleReading', label: '例句假名', placeholder: '例句假名（選填，朗讀時照這行念；讀者看不到這行）', wide: true },
];
const GRAMMAR_COLUMNS = [
    { key: 'pattern', label: '句型', placeholder: '句型，例：〜でさえ', wide: true },
    { key: 'explanation', label: '說明', placeholder: '說明', wide: true, multiline: true },
    { key: 'example', label: '例句', placeholder: '例句（選填，翻譯請放括號裡，朗讀時會略過）', wide: true },
    { key: 'exampleReading', label: '例句假名', placeholder: '例句假名（選填，朗讀時照這行念；讀者看不到這行）', wide: true },
];

// 前端更新了但 Worker 還沒重新部署時，新的端點會回 Not found
const explainOldWorker = (err) => (err.message === 'Not found' ? new Error('後台服務還是舊版，請先在 admin-worker 資料夾執行 npm run deploy') : err);

const SAVED = '儲存成功！網站約 2 分鐘後自動更新。';

const EMPTY_CL = { version: '', date: '', content: '' };

const Field = ({ label, children, cls, flagged }) => (
    <div className={cls}>
        <label className="flex items-center gap-2 text-zinc-400 text-[10px] tracking-[0.2em] uppercase font-bold mb-2">
            {label}
            {flagged && (
                <span className="text-amber-500 normal-case tracking-normal font-bold">
                    ✦ AI 辨識，請確認
                </span>
            )}
        </label>
        {children}
    </div>
);

export const AdminPanel = () => {
    const [session, setSession]           = useState(() => readStoredSession()?.token || '');
    const [username, setUsername]         = useState('');
    const [password, setPassword]         = useState('');
    const [isLoggedIn, setIsLoggedIn]     = useState(false);
    const [entries, setEntries]           = useState([]);
    const [texts, setTexts]               = useState({}); // { '2026-12-23': { content, vocab, grammar } }
    const [changelog, setChangelog]       = useState([]);
    const [fileShas, setFileShas]         = useState({}); // { '2026': sha, changelog: sha }
    const [activeTab, setActiveTab]       = useState('entries');   // 'entries' | 'changelog' | 'traffic' | 'readers'

    // Traffic state
    const [traffic, setTraffic]           = useState(null);
    const [trafficLoading, setTrafficLoading] = useState(false);
    const [trafficError, setTrafficError] = useState('');

    // Jazz entry state
    const [selectedEntry, setSelectedEntry] = useState(null);
    const [form, setForm]                   = useState(EMPTY_FORM);
    const [calMonth, setCalMonth]           = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
    const [entrySearch, setEntrySearch]     = useState('');

    // 拍照辨識狀態
    const [recognizing, setRecognizing]         = useState(false);
    const [recognizeError, setRecognizeError]   = useState('');
    const [recognizedFields, setRecognizedFields] = useState([]);
    const photoInputRef = useRef(null);

    // Changelog state
    const [selectedCl, setSelectedCl] = useState(null);
    const [clForm, setClForm]         = useState(EMPTY_CL);

    const [isSaving, setIsSaving] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [message, setMessage]   = useState('');
    const [error, setError]       = useState('');

    const handleLogout = (reason = '') => {
        clearSession();
        setSession('');
        setIsLoggedIn(false);
        setPassword('');
        setEntries([]);
        setTexts({});
        setChangelog([]);
        setTraffic(null);
        setError(reason);
    };

    // 呼叫 admin-worker；登入憑證過期（401）就直接登出回登入畫面
    const workerFetch = async (path, { method = 'GET', body, token = session } = {}) => {
        if (!ADMIN_WORKER_URL) throw new Error('尚未設定後台服務網址（VITE_ADMIN_WORKER_URL）');
        const res = await fetch(ADMIN_WORKER_URL + path, {
            method,
            headers: {
                Authorization: 'Bearer ' + token,
                ...(body ? { 'Content-Type': 'application/json' } : {}),
            },
            body: body ? JSON.stringify(body) : undefined,
        });
        const result = await res.json().catch(() => ({}));
        if (res.status === 401) {
            handleLogout(result.error || '登入已逾時，請重新登入');
            throw new Error(result.error || '登入已逾時，請重新登入');
        }
        if (!res.ok) throw new Error(result.error || '連線失敗，請再試一次');
        return result;
    };

    // ── 登入 ─────────────────────────────────────────────
    const handleLogin = async (e) => {
        e.preventDefault();
        if (!ADMIN_WORKER_URL) { setError('尚未設定後台服務網址（VITE_ADMIN_WORKER_URL）'); return; }
        setIsLoading(true);
        setError('');
        try {
            const result = await loginAdmin(username, password);
            setSession(result.token);
            setPassword('');
            await loadData(result.token);
        } catch (err) {
            setError(err.message);
        }
        setIsLoading(false);
    };

    // ── 讀取資料 ──────────────────────────────────────────
    const loadData = async (token = session) => {
        setIsLoading(true);
        setError('');
        try {
            const [{ files }, { texts: storedTexts }] = await Promise.all([
                workerFetch('/data', { token }),
                workerFetch('/texts/all', { token }).catch(err => { throw explainOldWorker(err); }),
            ]);
            const { changelog: clFile, ...yearFiles } = files;
            setFileShas(Object.fromEntries(Object.entries(files).map(([name, f]) => [name, f.sha])));
            setEntries(Object.values(yearFiles).flatMap(f => decodeFile(f.content)).sort(byDateAsc));
            setTexts(storedTexts);
            setChangelog(clFile ? decodeFile(clFile.content).sort(byDateDesc) : []);
            setIsLoggedIn(true);
        } catch (e) {
            setError(e.message);
        }
        setIsLoading(false);
    };

    // ── 儲存：只寫有變動的那個檔案（某一年的推薦，或更新日誌） ────
    // 新的一年第一次存檔時還沒有檔案，sha 傳 null，Worker 會直接建立
    const saveFile = async (file, data) => {
        const json = await workerFetch('/data', {
            method: 'PUT',
            body: {
                file,
                message: 'Update jazz data: ' + new Date().toISOString().slice(0, 10),
                content: encodeFile(data),
                sha: fileShas[file] || null,
            },
        });
        setFileShas(prev => ({ ...prev, [file]: json.sha }));
    };

    // write 可以回傳自己的完成訊息
    const save = async (write) => {
        setIsSaving(true);
        setMessage('');
        setError('');
        try {
            setMessage((await write()) || SAVED);
            setSelectedEntry(null);
            setForm(EMPTY_FORM);
            setRecognizedFields([]);
            setSelectedCl(null);
            setClForm(EMPTY_CL);
        } catch (e) {
            setError(e.message);
        }
        setIsSaving(false);
    };

    // dates：這次動到的日期；改日期改到別年時，新舊兩年的檔案都要寫（先寫新的，萬一第二個失敗只會多一筆，不會少）
    const writeEntries = async (newEntries, ...dates) => {
        const sorted = [...newEntries].sort(byDateAsc);
        const years = [...new Set(dates.filter(Boolean).map(d => d.slice(0, 4)))];
        for (const year of years) {
            await saveFile(year, sorted.filter(e => e.date.startsWith(year + '-')));
        }
        setEntries(sorted);
    };

    // 日曆原文、單字、文法寫進 D1：{ upserts: [{ date, content, vocab, grammar }], deletes: [date] }
    const writeTexts = async (changes) => {
        const { texts: saved, deleted } = await workerFetch('/texts', { method: 'POST', body: changes });
        setTexts(prev => {
            const next = { ...prev };
            deleted.forEach(date => delete next[date]);
            return { ...next, ...saved };
        });
    };

    // 存檔後把這天缺的語音產生好；語音失敗不影響存檔，只在完成訊息後面說明
    const prepareSpeech = async (date, text) => {
        if (Object.keys(speechItems(text)).length === 0) return '';
        try {
            let result;
            do {
                result = await workerFetch('/speech/prepare', { method: 'POST', body: { date } });
            } while (result.remaining > 0);
            return result.invalid.length ? `但有語音沒有產生：${result.invalid.join('；')}` : '語音已準備好。';
        } catch (err) {
            return `但語音沒有產生：${explainOldWorker(err).message}`;
        }
    };

    // 試聽：直接用表單裡的內容，還沒存檔也能聽
    const speech = useSpeech(async (id, item) => {
        const { audio } = await workerFetch('/speech/preview', { method: 'POST', body: item }).catch(err => { throw explainOldWorker(err); });
        return audio;
    }, { browserFallback: false });

    const saveChangelog = (newChangelog) => save(async () => {
        const sorted = [...newChangelog].sort(byDateDesc);
        await saveFile('changelog', sorted);
        setChangelog(sorted);
    });

    // ── Jazz entry handlers ───────────────────────────────
    const handleSubmit = (e) => {
        e.preventDefault();
        if (!form.date || !form.artist) { setError('日期與藝人名稱為必填'); return; }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) { setError('日期格式需為 YYYY-MM-DD'); return; }
        // 編輯時把日期改掉：原本那天的資料要一起移走，不然會留下一份複本
        const oldDate = selectedEntry && selectedEntry.date !== form.date ? selectedEntry.date : null;
        const taken   = entries.find(entry => entry.date === form.date);
        if (taken && taken.date !== selectedEntry?.date && !window.confirm(form.date + ' 已經有資料（' + taken.artist + '），要用這筆覆蓋嗎？')) return;

        const { entry, text } = splitForm(form);
        const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        const textChanged  = !isSame(text, texts[form.date] ?? EMPTY_TEXT);
        const entryChanged = !selectedEntry || hasLegacyContent(selectedEntry) || !isSame(entry, { ...EMPTY_ENTRY, ...selectedEntry });
        // 先存 D1 再動公開檔案，最後才清掉舊日期的原文：中途失敗的話，原文至少還留著一份，再按一次儲存就會補完
        save(async () => {
            if (textChanged) await writeTexts({ upserts: [{ date: form.date, ...text }] });
            if (entryChanged) {
                await writeEntries([...entries.filter(e => e.date !== form.date && e.date !== oldDate), entry], form.date, oldDate);
            }
            if (oldDate && texts[oldDate]) await writeTexts({ deletes: [oldDate] });
            const saved = entryChanged ? SAVED : textChanged ? '儲存成功！日曆原文、單字和文法立刻生效。' : '內容沒有變動。';
            return saved + await prepareSpeech(form.date, text);
        });
    };

    const handleDelete = (date) => {
        if (!window.confirm('確定要刪除 ' + date + ' 的資料嗎？' + (texts[date] ? '日曆原文、單字和文法也會一起刪除。' : ''))) return;
        save(async () => {
            await writeEntries(entries.filter(e => e.date !== date), date);
            if (texts[date]) await writeTexts({ deletes: [date] });
        });
    };

    // 把還留在公開檔案裡的日曆原文搬進 D1：寫入 → 重新讀回來逐天比對 → 完全一致才從公開檔案移除
    const legacyEntries = entries.filter(hasLegacyContent);
    const handleMigrate = () => save(async () => {
        // D1 已經有的那幾天是搬移前改過的新版本，不要用舊的蓋掉
        const pending = legacyEntries.filter(e => e.content?.trim() && !texts[e.date]?.content);
        if (pending.length) {
            await writeTexts({ upserts: pending.map(e => ({ ...EMPTY_TEXT, ...texts[e.date], date: e.date, content: e.content })) });
        }
        const { texts: stored } = await workerFetch('/texts/all');
        const mismatched = pending.filter(e => stored[e.date]?.content !== e.content);
        if (mismatched.length) {
            throw new Error(`有 ${mismatched.length} 天的原文沒有完整寫進資料庫（${mismatched[0].date} 等），公開檔案沒有更動，請再試一次`);
        }
        await writeEntries(entries.map(withoutContent), ...legacyEntries.map(e => e.date));
        return `已搬移 ${pending.length} 天的日曆原文，並從公開檔案移除。網站約 2 分鐘後自動更新。`;
    });

    const handleEdit = (entry) => {
        const [y, m] = entry.date.split('-').map(Number);
        setCalMonth(new Date(y, m - 1, 1));
        setSelectedEntry(entry);
        setForm({ ...EMPTY_FORM, ...entry, ...texts[entry.date] });
        setRecognizedFields([]);
        setRecognizeError('');
        setError('');
        setMessage('');
    };

    const handleNew = (date = '') => {
        setSelectedEntry(null);
        setForm({ ...EMPTY_FORM, date });
        setRecognizedFields([]);
        setRecognizeError('');
        setError('');
        setMessage('');
    };

    // 查字典是非同步的，回來時那一列可能已經改掉或移除，所以對得上才寫；auto：已經有填重音就不要蓋掉
    const setAccent = (index, { word, reading }, accent, { auto }) => setForm(prev => ({
        ...prev,
        vocab: prev.vocab.map((row, i) => (
            i === index && row.word === word && row.reading === reading && !(auto && row.accent) ? { ...row, accent } : row
        )),
    }));

    const setField = (key) => (e) => setForm(prev => ({ ...prev, [key]: e.target.value }));

    // ── 拍照辨識 ───────────────────────────────────────────
    const handlePhotoSelected = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = ''; // 允許重複選同一張照片
        if (!file) return;

        setRecognizing(true);
        setRecognizeError('');
        try {
            const dataUrl = await fileToBase64(file);
            const result = await workerFetch('/recognize', {
                method: 'POST',
                body: { image: dataUrl, mimeType: file.type },
            });

            const { warnings = [], ...recognized } = result;

            // Apple Music／封面圖從瀏覽器端另外查，不透過 Worker（見上方 searchAppleMusic 註解）
            try {
                const appleResult = await searchAppleMusic(recognized.artist, recognized.album);
                Object.assign(recognized, appleResult);
            } catch (err) {
                warnings.push(err.message);
            }

            setForm(prev => ({ ...prev, ...recognized }));
            setRecognizedFields(Object.keys(recognized).filter(k => recognized[k]));
            if (warnings.length) setRecognizeError(warnings.join('；'));
        } catch (err) {
            setRecognizeError(err.message);
        }
        setRecognizing(false);
    };

    // ── Changelog handlers ────────────────────────────────
    const handleClSubmit = (e) => {
        e.preventDefault();
        if (!clForm.version || !clForm.date) { setError('版本號與日期為必填'); return; }
        const exists  = changelog.find(c => c.version === clForm.version);
        const newCl   = exists
            ? changelog.map(c => c.version === clForm.version ? clForm : c)
            : [...changelog, clForm];
        saveChangelog(newCl);
    };

    const handleClDelete = (version) => {
        if (!window.confirm('確定要刪除 ' + version + ' 嗎？')) return;
        saveChangelog(changelog.filter(c => c.version !== version));
    };

    const handleClEdit = (cl) => {
        setSelectedCl(cl);
        setClForm({ ...cl });
        setError('');
        setMessage('');
    };

    const handleClNew = () => {
        setSelectedCl(null);
        setClForm(EMPTY_CL);
        setError('');
        setMessage('');
    };

    // ── 讀取流量資料 ─────────────────────────────────────
    const loadTraffic = async () => {
        setTrafficLoading(true);
        setTrafficError('');
        try {
            setTraffic(await workerFetch('/traffic'));
        } catch (e) {
            setTrafficError(e.message);
        }
        setTrafficLoading(false);
    };

    const handleTabChange = (tab) => {
        setActiveTab(tab);
        setMessage('');
        setError('');
        if (tab === 'traffic' && !traffic && !trafficLoading) loadTraffic();
    };

    // 同一個分頁重新整理時，登入憑證還沒過期就直接載入，不用重登
    useEffect(() => {
        if (session) loadData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── 登入畫面 ──────────────────────────────────────────
    if (!isLoggedIn) {
        return (
            <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center p-6">
                <div className="w-full max-w-md">
                    <div className="flex items-center gap-3 mb-2 justify-center">
                        <IconDisc className="text-amber-500" size={24} />
                        <h1 className="text-white font-playfair font-bold text-xl tracking-widest">JAZZ 365</h1>
                    </div>
                    <p className="text-zinc-500 text-[10px] tracking-[0.3em] uppercase text-center mb-10">後台管理</p>

                    <div className="bg-zinc-900 border border-zinc-800 rounded-sm p-8">
                        <h2 className="text-white font-bold text-sm tracking-widest uppercase mb-1">登入後台</h2>
                        <p className="text-zinc-500 text-xs mb-6 leading-relaxed">請輸入後台帳號與密碼</p>
                        <form onSubmit={handleLogin}>
                            <label htmlFor="admin-username" className="block text-zinc-400 text-[10px] tracking-[0.2em] uppercase font-bold mb-2">帳號</label>
                            <input
                                id="admin-username"
                                type="text"
                                autoComplete="username"
                                autoCapitalize="none"
                                spellCheck={false}
                                value={username}
                                onChange={e => setUsername(e.target.value)}
                                className="w-full bg-zinc-800 border border-zinc-700 text-white text-sm px-4 py-3 rounded-sm mb-4 focus:outline-none focus:border-amber-500"
                            />
                            <label htmlFor="admin-password" className="block text-zinc-400 text-[10px] tracking-[0.2em] uppercase font-bold mb-2">密碼</label>
                            <input
                                id="admin-password"
                                type="password"
                                autoComplete="current-password"
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                className="w-full bg-zinc-800 border border-zinc-700 text-white text-sm px-4 py-3 rounded-sm mb-4 focus:outline-none focus:border-amber-500"
                            />
                            {error && <p role="alert" className="text-red-400 text-xs mb-4">{error}</p>}
                            <button
                                type="submit"
                                disabled={isLoading || !username || !password}
                                className="w-full bg-amber-500 text-zinc-950 font-black text-[11px] tracking-[0.2em] uppercase py-3 rounded-sm hover:bg-amber-400 transition-colors disabled:opacity-50"
                            >
                                {isLoading ? '驗證中...' : '進入後台'}
                            </button>
                        </form>
                    </div>
                </div>
            </div>
        );
    }

    // ── 主後台畫面 ────────────────────────────────────────
    return (
        <div className="min-h-screen bg-zinc-950 flex flex-col">

            {/* 頂部導覽列 */}
            <header className="bg-zinc-900 border-b border-zinc-800 px-6 py-4 flex items-center justify-between flex-shrink-0">
                <div className="flex items-center gap-3">
                    <IconDisc className="text-amber-500" size={20} />
                    <span className="text-white font-playfair font-bold tracking-widest text-sm">JAZZ 365 ADMIN</span>
                    <span className="text-zinc-600 text-[10px] font-mono ml-2">{entries.length} 筆推薦</span>
                </div>
                <div className="flex items-center gap-6">
                    <a href="/" className="text-zinc-400 hover:text-amber-400 text-[10px] tracking-widest uppercase transition-colors">回網站</a>
                    <button onClick={() => handleLogout()} className="text-zinc-500 hover:text-red-400 text-[10px] tracking-widest uppercase transition-colors">登出</button>
                </div>
            </header>

            <div className="flex flex-1 overflow-hidden" style={{ height: 'calc(100vh - 61px)' }}>

                {/* ── 左側：列表 ── */}
                <aside className="w-72 bg-zinc-900 border-r border-zinc-800 flex flex-col flex-shrink-0">

                    {/* Tab 切換 */}
                    <div className="flex border-b border-zinc-800 flex-shrink-0">
                        <button
                            onClick={() => handleTabChange('entries')}
                            className={'flex-1 py-3 text-[10px] font-bold tracking-widest uppercase transition-colors ' + (activeTab === 'entries' ? 'text-amber-500 border-b-2 border-amber-500 bg-zinc-800/50' : 'text-zinc-500 hover:text-zinc-300')}
                        >
                            日期推薦
                        </button>
                        <button
                            onClick={() => handleTabChange('changelog')}
                            className={'flex-1 py-3 text-[10px] font-bold tracking-widest uppercase transition-colors ' + (activeTab === 'changelog' ? 'text-amber-500 border-b-2 border-amber-500 bg-zinc-800/50' : 'text-zinc-500 hover:text-zinc-300')}
                        >
                            更新紀錄
                        </button>
                        <button
                            onClick={() => handleTabChange('traffic')}
                            className={'flex-1 py-3 text-[10px] font-bold tracking-widest uppercase transition-colors ' + (activeTab === 'traffic' ? 'text-amber-500 border-b-2 border-amber-500 bg-zinc-800/50' : 'text-zinc-500 hover:text-zinc-300')}
                        >
                            流量
                        </button>
                        <button
                            onClick={() => handleTabChange('readers')}
                            className={'flex-1 py-3 text-[10px] font-bold tracking-widest uppercase transition-colors ' + (activeTab === 'readers' ? 'text-amber-500 border-b-2 border-amber-500 bg-zinc-800/50' : 'text-zinc-500 hover:text-zinc-300')}
                        >
                            讀者
                        </button>
                    </div>

                    {/* 新增按鈕 */}
                    <div className={'p-4 border-b border-zinc-800 flex-shrink-0' + (activeTab === 'readers' ? ' hidden' : '')}>
                        {activeTab === 'entries' && (
                            <button onClick={() => handleNew()} className="w-full bg-amber-500 text-zinc-950 font-black text-[10px] tracking-[0.2em] uppercase py-2.5 rounded-sm hover:bg-amber-400 transition-colors">
                                + 新增推薦
                            </button>
                        )}
                        {activeTab === 'changelog' && (
                            <button onClick={handleClNew} className="w-full bg-amber-500 text-zinc-950 font-black text-[10px] tracking-[0.2em] uppercase py-2.5 rounded-sm hover:bg-amber-400 transition-colors">
                                + 新增版本紀錄
                            </button>
                        )}
                        {activeTab === 'traffic' && (
                            <button onClick={loadTraffic} disabled={trafficLoading} className="w-full bg-zinc-700 text-zinc-300 font-black text-[10px] tracking-[0.2em] uppercase py-2.5 rounded-sm hover:bg-zinc-600 transition-colors disabled:opacity-50">
                                {trafficLoading ? '讀取中...' : '↻ 重新整理'}
                            </button>
                        )}
                    </div>

                    {/* 列表 */}
                    <div className="flex-1 overflow-y-auto">
                        {activeTab === 'entries' ? (
                            <AdminEntryCalendar
                                entries={entries}
                                month={calMonth}
                                onMonthChange={setCalMonth}
                                search={entrySearch}
                                onSearchChange={setEntrySearch}
                                selectedDate={selectedEntry?.date ?? form.date}
                                onSelectEntry={handleEdit}
                                onNewForDate={handleNew}
                            />
                        ) : activeTab !== 'readers' && (
                            changelog.length === 0 ? (
                                <p className="text-zinc-600 text-xs text-center p-8 leading-relaxed">尚無更新紀錄<br />點擊上方按鈕新增</p>
                            ) : (
                                changelog.map(cl => (
                                    <button
                                        key={cl.version}
                                        onClick={() => handleClEdit(cl)}
                                        className={'w-full text-left px-4 py-3 border-b border-zinc-800/50 hover:bg-zinc-800 transition-colors ' + (selectedCl?.version === cl.version ? 'bg-zinc-800 border-l-2 border-l-amber-500' : '')}
                                    >
                                        <p className="text-amber-500 text-[10px] font-mono mb-0.5">{cl.version}</p>
                                        <p className="text-zinc-400 text-[10px]">{cl.date}</p>
                                        <p className="text-zinc-500 text-[10px] truncate mt-0.5">{cl.content?.split('\n')[0]}</p>
                                    </button>
                                ))
                            )
                        )}
                    </div>
                </aside>

                {/* ── 右側：表單 ── */}
                <main className="flex-1 overflow-y-auto p-8">
                    {message && (
                        <div className="mb-6 bg-green-900/30 border border-green-700/50 text-green-400 text-xs px-4 py-3 rounded-sm">{message}</div>
                    )}
                    {error && (
                        <div className="mb-6 bg-red-900/30 border border-red-700/50 text-red-400 text-xs px-4 py-3 rounded-sm">{error}</div>
                    )}

                    {legacyEntries.length > 0 && (
                        <div className="mb-8 max-w-2xl bg-amber-500/10 border border-amber-500/50 rounded-sm p-5">
                            <p className="text-amber-300 text-sm font-bold mb-2">有 {legacyEntries.length} 天的日曆原文還在公開檔案裡</p>
                            <p className="text-zinc-300 text-xs leading-relaxed mb-4">
                                任何人都抓得到這些檔案。按下面的按鈕會把原文搬進資料庫，逐天比對一致後才從公開檔案移除。
                            </p>
                            <button type="button" onClick={handleMigrate} disabled={isSaving} className="bg-amber-500 text-zinc-950 font-bold text-xs px-5 py-2.5 rounded-sm hover:bg-amber-400 transition-colors disabled:opacity-50">
                                {isSaving ? '處理中...' : '搬移日曆原文'}
                            </button>
                        </div>
                    )}

                    {/* ── Jazz 推薦表單 ── */}
                    {activeTab === 'entries' && (
                        <form onSubmit={handleSubmit} className="max-w-2xl">
                            <div className="flex items-center justify-between mb-8">
                                <h2 className="text-white font-playfair font-bold text-lg tracking-widest">
                                    {selectedEntry ? '編輯推薦' : '新增推薦'}
                                </h2>
                                {selectedEntry && (
                                    <button type="button" onClick={() => handleDelete(selectedEntry.date)} className="text-red-500 hover:text-red-400 text-[10px] tracking-widest uppercase transition-colors">
                                        刪除此筆
                                    </button>
                                )}
                            </div>

                            <div className="mb-6">
                                <input
                                    type="file"
                                    accept="image/*"
                                    capture="environment"
                                    ref={photoInputRef}
                                    onChange={handlePhotoSelected}
                                    className="hidden"
                                />
                                <button
                                    type="button"
                                    onClick={() => photoInputRef.current?.click()}
                                    disabled={recognizing}
                                    className="w-full bg-zinc-800 border border-dashed border-zinc-600 text-zinc-300 font-bold text-[11px] tracking-[0.2em] uppercase py-3 rounded-sm hover:border-amber-500 hover:text-amber-400 transition-colors disabled:opacity-50"
                                >
                                    {recognizing ? '辨識中...' : '📷 拍照辨識並自動填表'}
                                </button>
                                {recognizeError && (
                                    <p className="text-amber-500 text-[10px] mt-2 leading-relaxed">{recognizeError}</p>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-4 mb-5">
                                <Field label="日期 *" flagged={recognizedFields.includes('date')}>
                                    <input type="date" value={form.date} onChange={setField('date')} required className={inputCls} />
                                </Field>
                                <Field label="情境背景色 Mood">
                                    <div className="flex items-center gap-2">
                                        <div className="w-8 h-9 rounded-sm border border-zinc-600 flex-shrink-0" style={{ backgroundColor: MOOD_OPTIONS.find(o => o.value === form.mood)?.color || DEFAULT_MOOD_COLOR }} />
                                        <select value={form.mood} onChange={setField('mood')} className={inputCls}>
                                            {MOOD_OPTIONS.map(opt => (
                                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                                            ))}
                                        </select>
                                    </div>
                                </Field>
                            </div>

                            <div className="grid grid-cols-2 gap-4 mb-5">
                                <Field label="藝人名稱 *" flagged={recognizedFields.includes('artist')}>
                                    <input type="text" value={form.artist} onChange={setField('artist')} placeholder="Miles Davis" required className={inputCls} />
                                </Field>
                                <Field label="專輯名稱" flagged={recognizedFields.includes('album')}>
                                    <input type="text" value={form.album} onChange={setField('album')} placeholder="Kind of Blue" className={inputCls} />
                                </Field>
                            </div>

                            <Field label="編輯備注 Editor Note" cls="mb-5">
                                <input type="text" value={form.editorNote} onChange={setField('editorNote')} placeholder="選填：編輯補充說明" className={inputCls} />
                            </Field>
                            <Field label="專輯資訊補充（前台顯示）" cls="mb-5">
                                <textarea value={form.albumNotes} onChange={setField('albumNotes')} rows={4} placeholder="選填：發行年份、廠牌、樂手、錄音背景等自己查到的資訊" className={inputCls + ' resize-y'} />
                            </Field>
                            {/* 沒勾就不存這個欄位（undefined 不會寫進 JSON），資料檔才不會每筆都多一行 false */}
                            <label className="flex items-center gap-3 mb-5 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={Boolean(form.staffPick)}
                                    onChange={e => setForm(prev => ({ ...prev, staffPick: e.target.checked || undefined }))}
                                    className="w-4 h-4 accent-amber-500"
                                />
                                <span className="text-zinc-300 text-sm font-tc">★ 放進唱片行「店長精選」櫃</span>
                            </label>
                            <Field label="專輯封面圖片 URL" cls="mb-5" flagged={recognizedFields.includes('imageUrl')}>
                                <input type="url" value={form.imageUrl} onChange={setField('imageUrl')} placeholder="https://i.imgur.com/..." className={inputCls} />
                            </Field>

                            <div className="border-t border-zinc-800 pt-6 mb-6">
                                <p className="text-zinc-500 text-[10px] tracking-[0.3em] uppercase font-bold mb-4">串流連結</p>
                                <div className="grid grid-cols-2 gap-4">
                                    <Field label="YouTube" flagged={recognizedFields.includes('youtube')}>
                                        <input type="url" value={form.youtube} onChange={setField('youtube')} placeholder="https://youtube.com/watch?v=..." className={inputCls} />
                                    </Field>
                                    <Field label="Spotify" flagged={recognizedFields.includes('spotify')}>
                                        <input type="url" value={form.spotify} onChange={setField('spotify')} placeholder="https://open.spotify.com/..." className={inputCls} />
                                    </Field>
                                    <Field label="Apple Music" flagged={recognizedFields.includes('appleMusic')}>
                                        <input type="url" value={form.appleMusic} onChange={setField('appleMusic')} placeholder="https://music.apple.com/..." className={inputCls} />
                                    </Field>
                                    <Field label="其他連結">
                                        <input type="url" value={form.other} onChange={setField('other')} placeholder="https://..." className={inputCls} />
                                    </Field>
                                </div>
                            </div>

                            <div className="border-t border-zinc-800 pt-6 mb-6">
                                <p className="text-zinc-500 text-[10px] tracking-[0.3em] uppercase font-bold mb-1">日曆原文與學習筆記</p>
                                <p className="text-zinc-500 text-[11px] mb-4">不公開，只有你和受邀讀者看得到（名單在「讀者」分頁）</p>
                                <Field label="日曆原文與翻譯" cls="mb-5" flagged={recognizedFields.includes('content')}>
                                    <textarea value={form.content} onChange={setField('content')} rows={8} placeholder="日文原文，空一行後接中文翻譯" className={inputCls + ' resize-y'} />
                                </Field>
                                <AdminRowsField
                                    title="單字" columns={VOCAB_COLUMNS}
                                    rows={form.vocab} onChange={vocab => setForm(prev => ({ ...prev, vocab }))}
                                    renderActions={(row, i) => (
                                        <>
                                            <AdminAccentHint
                                                word={row.word} reading={row.reading} accent={row.accent}
                                                onFill={accent => setAccent(i, row, accent, { auto: true })}
                                                onPick={accent => setAccent(i, row, accent, { auto: false })}
                                            />
                                            <AdminSpeechPreview id={`vocab-${i}`} speech={speech} items={{ 單字: wordSpeech(row), 例句: exampleSpeech(row) }} />
                                        </>
                                    )}
                                />
                                <p className="-mt-3 mb-5 text-zinc-500 text-[11px] leading-relaxed">
                                    讀音填假名，重音會自動查字典帶入，並標在單字後面給讀者看。查不到或不對時可以自己填數字（0、1、2…）。
                                </p>
                                <AdminRowsField
                                    title="文法" columns={GRAMMAR_COLUMNS}
                                    rows={form.grammar} onChange={grammar => setForm(prev => ({ ...prev, grammar }))}
                                    renderActions={(row, i) => <AdminSpeechPreview id={`grammar-${i}`} speech={speech} items={{ 例句: exampleSpeech(row) }} />}
                                />
                            </div>

                            <button type="submit" disabled={isSaving} className="w-full bg-amber-500 text-zinc-950 font-black text-[11px] tracking-[0.2em] uppercase py-4 rounded-sm hover:bg-amber-400 transition-colors disabled:opacity-50">
                                {isSaving ? '儲存中...' : '儲存並發布'}
                            </button>
                            <p className="text-zinc-600 text-[10px] text-center mt-3">儲存後 GitHub 會自動重新部署，約 2 分鐘生效</p>
                        </form>
                    )}

                    {/* ── 更新紀錄表單 ── */}
                    {activeTab === 'changelog' && (
                        <form onSubmit={handleClSubmit} className="max-w-2xl">
                            <div className="flex items-center justify-between mb-8">
                                <h2 className="text-white font-playfair font-bold text-lg tracking-widest">
                                    {selectedCl ? '編輯版本紀錄' : '新增版本紀錄'}
                                </h2>
                                {selectedCl && (
                                    <button type="button" onClick={() => handleClDelete(selectedCl.version)} className="text-red-500 hover:text-red-400 text-[10px] tracking-widest uppercase transition-colors">
                                        刪除此版本
                                    </button>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-4 mb-5">
                                <Field label="版本號 *">
                                    <input
                                        type="text"
                                        value={clForm.version}
                                        onChange={e => setClForm(p => ({ ...p, version: e.target.value }))}
                                        placeholder="v1.4.0"
                                        required
                                        className={inputCls}
                                    />
                                </Field>
                                <Field label="發布日期 *">
                                    <input
                                        type="date"
                                        value={clForm.date}
                                        onChange={e => setClForm(p => ({ ...p, date: e.target.value }))}
                                        required
                                        className={inputCls}
                                    />
                                </Field>
                            </div>

                            <Field label="更新內容（每行一項）" cls="mb-6">
                                <textarea
                                    value={clForm.content}
                                    onChange={e => setClForm(p => ({ ...p, content: e.target.value }))}
                                    rows={5}
                                    placeholder={'新功能上線。\n修復某某問題。\n介面優化。'}
                                    className={inputCls + ' resize-none'}
                                />
                            </Field>

                            <button type="submit" disabled={isSaving} className="w-full bg-amber-500 text-zinc-950 font-black text-[11px] tracking-[0.2em] uppercase py-4 rounded-sm hover:bg-amber-400 transition-colors disabled:opacity-50">
                                {isSaving ? '儲存中...' : '儲存版本紀錄'}
                            </button>
                            <p className="text-zinc-600 text-[10px] text-center mt-3">儲存後約 2 分鐘自動更新至網站前台</p>
                        </form>
                    )}
                    {/* ── 受邀讀者 ── */}
                    {activeTab === 'readers' && <AdminReaders workerFetch={workerFetch} texts={texts} />}

                    {/* ── 流量統計 ── */}
                    {activeTab === 'traffic' && (
                        <div className="max-w-2xl">
                            <div className="flex items-center justify-between mb-8">
                                <h2 className="text-white font-playfair font-bold text-lg tracking-widest">每日瀏覽人次</h2>
                                <span className="text-zinc-600 text-[10px] font-mono">近 {traffic?.days ?? 30} 天・臺灣時間</span>
                            </div>

                            {trafficError && (
                                <div className="mb-6 bg-red-900/30 border border-red-700/50 text-red-400 text-xs px-4 py-3 rounded-sm">{trafficError}</div>
                            )}

                            {trafficLoading && (
                                <div className="text-zinc-500 text-sm text-center py-20">讀取中...</div>
                            )}

                            {traffic && !trafficLoading && (() => {
                                const views = [...(traffic.views || [])].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
                                const maxCount = Math.max(...views.map(v => v.count), 1);
                                const cards = [
                                    { label: '今天瀏覽', value: traffic.today?.count, unit: `次・${traffic.today?.uniques ?? 0} 人`, accent: true },
                                    { label: `${traffic.days ?? 30} 天總瀏覽`, value: traffic.count, unit: '次瀏覽', accent: true },
                                    { label: '不重複訪客', value: traffic.uniques, unit: `${traffic.days ?? 30} 天內` },
                                ];
                                return (
                                    <>
                                        {/* 總計卡片 */}
                                        <div className="grid grid-cols-3 gap-4 mb-4">
                                            {cards.map(card => (
                                                <div key={card.label} className="bg-zinc-900 border border-zinc-800 rounded-sm p-5">
                                                    <p className="text-zinc-500 text-[10px] tracking-[0.2em] uppercase font-bold mb-1">{card.label}</p>
                                                    <p className={(card.accent ? 'text-amber-400' : 'text-white') + ' font-playfair font-bold text-3xl'}>{card.value?.toLocaleString() ?? '—'}</p>
                                                    <p className="text-zinc-600 text-[10px] mt-1">{card.unit}</p>
                                                </div>
                                            ))}
                                        </div>
                                        <p className="text-zinc-600 text-[10px] mb-8">每次開啟網站算一次瀏覽；搜尋引擎等機器人、以及在這台裝置登入過後台的你自己都不算。</p>

                                        {/* 每日長條圖 */}
                                        {views.every(v => v.count === 0) ? (
                                            <p className="text-zinc-600 text-xs text-center py-10">近期尚無瀏覽紀錄</p>
                                        ) : (
                                            <div className="bg-zinc-900 border border-zinc-800 rounded-sm p-6">
                                                <p className="text-zinc-500 text-[10px] tracking-[0.2em] uppercase font-bold mb-5">每日明細</p>
                                                <div className="space-y-3">
                                                    {views.slice().reverse().map(v => {
                                                        const date = v.timestamp.slice(0, 10);
                                                        const barPct = Math.round((v.count / maxCount) * 100);
                                                        return (
                                                            <div key={date} className="flex items-center gap-3">
                                                                <span className="text-zinc-500 text-[10px] font-mono w-20 flex-shrink-0">{date}</span>
                                                                <div className="flex-1 h-5 bg-zinc-800 rounded-sm overflow-hidden">
                                                                    <div
                                                                        className="h-full bg-amber-500/70 rounded-sm transition-all"
                                                                        style={{ width: barPct + '%' }}
                                                                    />
                                                                </div>
                                                                <span className="text-amber-400 text-[10px] font-mono w-8 text-right flex-shrink-0">{v.count}</span>
                                                                <span className="text-zinc-600 text-[10px] font-mono w-16 flex-shrink-0">({v.uniques} 人)</span>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}
                                    </>
                                );
                            })()}
                        </div>
                    )}
                </main>
            </div>
        </div>
    );
};
