// 唱片中間標籤用的像素封面：部署時 scripts/build-cover-pixels.mjs 把每天的封面縮成 60×60，
// 存在 /cover-px/<日期>.json（跟網站同網域，外站封面讀不到像素的限制就不存在）。
// 開發模式或某張封面抓不到時沒有這個檔，標籤就用預設的金色。
import { useEffect, useState } from 'react';

// 標籤用比場景細 3 倍的格子畫（一個場景格 = 3×3 個標籤格），封面才看得清楚
export const DETAIL = 3;
export const LABEL_R = 10; // 標籤半徑（場景格）
export const COVER_SIZE = LABEL_R * 2 * DETAIL; // 60：標籤直徑上的格數，一格對一個封面像素
// 畫進畫布時每格放大成幾個像素，放進 SVG 再縮放時邊緣才不會糊
export const CANVAS_CELL = 4;

const cache = new Map(); // date → 顏色陣列，或 null（沒有像素封面）

const parse = (json) => {
    if (json?.size !== COVER_SIZE || typeof json.px !== 'string' || json.px.length !== COVER_SIZE * COVER_SIZE * 6) return null;
    return Array.from({ length: COVER_SIZE * COVER_SIZE }, (_, i) => '#' + json.px.slice(i * 6, i * 6 + 6));
};

// 同一天只抓一次；抓過的結果留在 cache
const loading = new Map();
const fetchPixels = (date) => {
    if (!loading.has(date)) {
        loading.set(date, fetch(`/cover-px/${date}.json`)
            .then(res => (res.ok ? res.json() : null))
            .catch(() => null)
            .then(json => {
                const px = parse(json);
                cache.set(date, px);
                return px;
            }));
    }
    return loading.get(date);
};

/** 這張唱片的像素封面畫成一張畫布（3D 版當貼圖用），沒有就 null */
export const loadCoverCanvas = async (record) => {
    const px = cache.has(record.date) ? cache.get(record.date) : await fetchPixels(record.date);
    if (!px) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = COVER_SIZE;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(COVER_SIZE, COVER_SIZE);
    px.forEach((color, i) => {
        const n = parseInt(color.slice(1), 16);
        image.data.set([n >> 16, n >> 8 & 255, n & 255, 255], i * 4);
    });
    ctx.putImageData(image, 0, 0);
    return canvas;
};

// 年度縮圖：部署時把一整年的封面拼成一張（一格 THUMB×THUMB，依一年的第幾天排），整間店的封面一次載完
const THUMB = 32, COLUMNS = 20;
const sheets = new Map(); // 年 → 那張圖，沒有就 null
const loadSheet = (year) => {
    if (!sheets.has(year)) {
        sheets.set(year, fetch(`/cover-px/${year}.webp`)
            .then(res => (res.ok ? res.blob() : null))
            .then(blob => (blob ? createImageBitmap(blob) : null))
            .catch(() => null));
    }
    return sheets.get(year);
};

/** 這張唱片的小封面（3D 版店裡用）；年度縮圖裡沒有的（例如今天剛公開）再單獨抓 */
export const loadCoverThumb = async (record) => {
    const year = record.date.slice(0, 4), sheet = await loadSheet(year);
    if (sheet) {
        const day = Math.round((Date.parse(record.date) - Date.parse(`${year}-01-01`)) / 864e5);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = THUMB;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(sheet, -(day % COLUMNS) * THUMB, -Math.floor(day / COLUMNS) * THUMB);
        if (ctx.getImageData(THUMB / 2, THUMB / 2, 1, 1).data[3] > 0) return canvas;
    }
    return loadCoverCanvas(record);
};

/** 這一天封面的 COVER_SIZE×COVER_SIZE 顏色（由左上往右、往下），還沒載到或沒有時是 null */
export const useCoverPixels = (date) => {
    const [loaded, setLoaded] = useState(() => ({ date, px: cache.get(date) ?? null }));

    useEffect(() => {
        if (!date || cache.has(date)) return;
        let cancelled = false;
        fetchPixels(date).then(px => { if (!cancelled) setLoaded({ date, px }); });
        return () => { cancelled = true; };
    }, [date]);

    return loaded.date === date ? loaded.px : cache.get(date) ?? null;
};

/** 畫一張 w×h 格的圖（colorAt 回傳 null 就留透明），回傳可以放進 SVG <image> 的網址 */
export const paintCells = (w, h, colorAt) => {
    const canvas = document.createElement('canvas');
    canvas.width = w * CANVAS_CELL;
    canvas.height = h * CANVAS_CELL;
    const ctx = canvas.getContext('2d');
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const c = colorAt(x, y);
            if (!c) continue;
            ctx.fillStyle = c;
            ctx.fillRect(x * CANVAS_CELL, y * CANVAS_CELL, CANVAS_CELL, CANVAS_CELL);
        }
    }
    return canvas.toDataURL();
};

/** 俯視的圓形標籤：封面裁成圓形 */
export const labelImage = (px) => paintCells(COVER_SIZE, COVER_SIZE, (i, j) => {
    const r = COVER_SIZE / 2;
    const dx = i + 0.5 - r, dy = j + 0.5 - r;
    return dx * dx + dy * dy <= r * r ? px[j * COVER_SIZE + i] : null;
});
