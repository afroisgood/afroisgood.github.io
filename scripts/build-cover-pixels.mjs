// scripts/build-cover-pixels.mjs
// vite build 之後執行：把每一天的封面縮成 60×60 的像素顏色，寫到 dist/cover-px/2026-10-23.json。
// 唱片行唱盤中間的標籤用它畫成像素風封面。封面放在 Discogs、Apple 等外站，瀏覽器不讓網頁讀外站圖片的像素，
// 所以在部署時先算好、跟網站放在同一個網域。
// 另外每年拼一張小縮圖 dist/cover-px/2026.webp（一格 32×32，依一年的第幾天排），3D 唱片行整間店的封面一次載完。
// 單日頁桌上的 3D 日曆要把封面印在紙上，每一天再存一張 480×480 的 dist/cover-desk/2026-10-23.webp。
// 只處理已經公開的日期；抓過的封面存在 .cache/cover-px（GitHub Actions 會快取這個資料夾），之後只抓新的。
// 任何一張抓不到或解不開都直接略過（標籤改用預設的金色），不會讓部署失敗；失敗原因依網站彙整印在部署紀錄裡。

import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

const DIST = 'dist';
const DATA_DIR = join(DIST, 'data');
const OUT_DIR = join(DIST, 'cover-px');
const DESK_DIR = join(DIST, 'cover-desk');
const CACHE_DIR = join('.cache', 'cover-px');
const SIZE = 60; // 與 src/explore/coverPixels.js 的 COVER_SIZE 一致
const DESK_SIZE = 480; // 桌上日曆用的封面（src/desk/covers.js 讀）
const THUMB = 32, COLUMNS = 20, ROWS = 19; // 年度縮圖，與 src/explore/coverPixels.js 一致
const CONCURRENCY = 4;
const TIMEOUT_MS = 15000;
// Wikimedia 等網站要求請求帶上可辨識的身分與聯絡方式，否則會拒絕
const USER_AGENT = 'JAZZ365-build/1.0 (https://jazzcalender365.com)';

// 與 build-share-pages.mjs 同一套「已公開」規則（臺灣時間當天上午 7 點後）
const taipeiNow = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false,
}).formatToParts(new Date()).reduce((acc, p) => ({ ...acc, [p.type]: p.value }), {});
const todayStr = `${taipeiNow.year}-${taipeiNow.month}-${taipeiNow.day}`;
const isVisible = (date) => date < todayStr || (date === todayStr && Number(taipeiNow.hour) >= 7);

const coverUrl = (entry) => {
    if (entry.imageUrl) return entry.imageUrl;
    const match = entry.youtube?.match(/^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/);
    return match && match[2].length === 11 ? `https://img.youtube.com/vi/${match[2]}/hqdefault.jpg` : null;
};

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// 下載封面（被限速或伺服器出錯時等一下再試一次）。
// 只要 JPEG，但有些網站（例如 Apple）仍可能回 WebP／AVIF，sharp 都解得開。
const fetchCover = async (url) => {
    let res;
    for (let attempt = 0; attempt < 2; attempt++) {
        res = await fetch(url, {
            headers: { Accept: 'image/jpeg', 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (res.status !== 429 && res.status < 500) break;
        await sleep(2000);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
};

// 取中間的正方形縮成 size×size
const square = (image, size) => sharp(image).flatten({ background: '#000000' }).resize(size, size, { fit: 'cover' });

// 像素封面：rrggbb 連在一起的字串
const toPixels = async (image) => {
    const { data, info } = await square(image, SIZE).raw().toBuffer({ resolveWithObject: true });
    if (info.width !== SIZE || info.height !== SIZE || info.channels !== 3) throw new Error(`尺寸 ${info.width}×${info.height}×${info.channels}`);
    return data.toString('hex');
};

const entries = readdirSync(DATA_DIR)
    .filter(name => /^\d{4}\.json$/.test(name))
    .flatMap(name => JSON.parse(readFileSync(join(DATA_DIR, name), 'utf8')))
    .filter(entry => /^\d{4}-\d{2}-\d{2}$/.test(entry.date ?? '') && isVisible(entry.date) && coverUrl(entry));

mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(DESK_DIR, { recursive: true });
mkdirSync(CACHE_DIR, { recursive: true });

let made = 0, fetched = 0;
const years = new Map(); // 年 → 這一年的縮圖（RGBA，沒有封面的格子是透明的）
const failures = new Map(); // 「網站：原因」→ 張數
const addThumb = async (date, px) => {
    const year = date.slice(0, 4), day = (Date.parse(date) - Date.parse(`${year}-01-01`)) / 864e5;
    const small = await sharp(Buffer.from(px, 'hex'), { raw: { width: SIZE, height: SIZE, channels: 3 } }).resize(THUMB, THUMB).ensureAlpha().raw().toBuffer();
    if (!years.has(year)) years.set(year, Buffer.alloc(THUMB * COLUMNS * THUMB * ROWS * 4));
    const left = day % COLUMNS * THUMB, top = Math.floor(day / COLUMNS) * THUMB, line = THUMB * 4;
    for (let y = 0; y < THUMB; y++) small.copy(years.get(year), ((top + y) * THUMB * COLUMNS + left) * 4, y * line, (y + 1) * line);
};
const queue = [...entries];
const worker = async () => {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
        const url = coverUrl(entry);
        const cached = (size, type) => join(CACHE_DIR, createHash('sha1').update(size + ' ' + url).digest('hex') + type);
        const pxFile = cached(SIZE, '.txt'), deskFile = cached(DESK_SIZE, '.webp');
        let px = existsSync(pxFile) ? readFileSync(pxFile, 'utf8') : null;
        if (!px || !existsSync(deskFile)) {
            try {
                const image = await fetchCover(url);
                px = await toPixels(image);
                writeFileSync(pxFile, px);
                writeFileSync(deskFile, await square(image, DESK_SIZE).webp({ quality: 80 }).toBuffer());
                fetched++;
            } catch (err) {
                const reason = `${new URL(url).host}：${err.name === 'TimeoutError' ? '逾時' : err.message}`;
                failures.set(reason, (failures.get(reason) ?? 0) + 1);
                if (!px) continue; // 像素封面之前抓過的話照樣用，大張的下次部署再補
            }
        }
        if (existsSync(deskFile)) copyFileSync(deskFile, join(DESK_DIR, `${entry.date}.webp`));
        writeFileSync(join(OUT_DIR, `${entry.date}.json`), JSON.stringify({ size: SIZE, px }));
        await addThumb(entry.date, px);
        made++;
    }
};
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

for (const [year, data] of years) {
    await sharp(data, { raw: { width: THUMB * COLUMNS, height: THUMB * ROWS, channels: 4 } }).webp({ quality: 88 }).toFile(join(OUT_DIR, `${year}.webp`));
}

const failed = [...failures.values()].reduce((a, b) => a + b, 0);
console.log(`像素封面：${made} 張（新抓 ${fetched} 張，抓不到 ${failed} 張）`);
for (const [reason, count] of failures) console.log(`  抓不到 ${count} 張｜${reason}`);
