// 桌上日曆的一張紙：日期資料怎麼整理、怎麼畫到畫布上（3D 版貼在紙上用）。
// 封面滿版在上，日期在下；油墨是一格一格的像素，封面是原圖。
import { between, canvas, pick, reseed, rnd, shade } from '../explore/shop3d/draw.js';
import { pageTear } from './tornEdge.js';

/** 紙的大小（3D 場景的單位） */
export const PAGE = { w: 2.7, h: 3.42 };

export const COLORS = { paper: '#f1e3c4', ink: '#26130b', number: '#a8370f' };

const WEEKDAYS = '日一二三四五六';
const CELLS = 32; // 一個單位長 32 格
const S = 6;      // 一格畫成 6 點

const toDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };

/** 某一天的紙上要印什麼。key：'2027-01-01'；blank：沒有推薦時印在封面位置的字 */
export const pageOf = (key, record, blank = '') => {
    const date = toDate(key);
    return {
        key,
        serial: Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5), // 第幾天：決定撕下來時歪多少，同一張每次都一樣
        year: date.getFullYear(),
        day: String(date.getDate()).padStart(2, '0'),
        month: `${date.getMonth() + 1} 月`,
        weekday: `星期${WEEKDAYS[date.getDay()]}`,
        record: record ?? null,
        blank,
    };
};

/** 畫之前要先備好的字型；載不到就用系統字，不擋畫面 */
export const loadPageFonts = () => Promise.all([
    document.fonts.load('400 80px "Alfa Slab One"', '0123456789'),
    document.fonts.load('900 40px "Noto Serif TC"', `${WEEKDAYS}月星期早上點翻開這天沒有推薦還到`),
]).catch(() => {});

// 把粗襯線數字變成一格一格的點
const digitCache = new Map();
const digits = (text, rows) => {
    const id = text + rows;
    if (digitCache.has(id)) return digitCache.get(id);
    const [c, g] = canvas(rows * 4, rows * 2);
    g.font = `400 ${rows * 1.36}px "Alfa Slab One", serif`;
    g.fillText(text, rows * 0.2, rows * 1.5);
    const { data } = g.getImageData(0, 0, c.width, c.height);
    const dots = [];
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (data[(y * c.width + x) * 4 + 3] > 120) dots.push([x, y]);
    const left = Math.min(...dots.map(d => d[0])), top = Math.min(...dots.map(d => d[1]));
    const out = dots.map(([x, y]) => [x - left, y - top]);
    digitCache.set(id, out);
    return out;
};

const paperGrain = (px, w, h, color) => {
    px(0, 0, w, h, color);
    for (let i = 0; i < w * h * 0.1; i++) px(Math.floor(rnd() * w), Math.floor(rnd() * h), pick([1, 1, 2, 3]), 1, shade(color, between(0.94, 1.03)));
};

export const createPageCanvas = () => canvas(Math.round(PAGE.w * CELLS) * S, Math.round(PAGE.h * CELLS) * S);

/** 平面版旁邊那疊：底圖的紙上緣已經撕破了，印的東西只到斷口為止。serial：底圖那張用的是哪一種破法 */
export const tearPage = ([c, g], serial) => {
    const scale = c.width / PAGE.w;
    for (let x = 0; x < c.width; x++) g.clearRect(x, 0, 1, pageTear(x / c.width, serial).inner * scale);
};

/**
 * 畫一張。page 給 null 是紙的背面；cover：封面圖，還沒載到給 null，先留一塊淡色。
 * overlay：平面版用，紙是白的、要用相乘疊在底圖那張空白紙上；先把油墨提亮，疊上去才會跟 3D 版打了燈的顏色接近
 */
export const paintPage = ([c, g], page, cover, overlay = false) => {
    const paper = overlay ? '#ffffff' : COLORS.paper;
    const w = c.width / S, h = c.height / S;
    const px = (x, y, a, b, color) => { g.fillStyle = color; g.fillRect(x * S, y * S, a * S, b * S); };
    reseed(page?.serial ?? 5);
    paperGrain(px, w, h, page ? paper : '#f6ead0');
    if (!page || page.bare) return;
    const text = (s, x, y, size, color, align = 'left') => {
        g.fillStyle = color;
        g.font = `900 ${size * S}px "Noto Serif TC", serif`;
        g.textAlign = align;
        g.fillText(s, x * S, y * S);
    };
    const side = w - 8;
    if (cover) {
        g.imageSmoothingQuality = 'high';
        g.drawImage(cover, 4 * S, 4 * S, side * S, side * S);
    } else {
        px(4, 4, side, side, shade(paper, 0.9));
        if (page.blank) text(page.blank, w / 2, 4 + side / 2 + 3, 7, shade(COLORS.paper, 0.45), 'center');
    }
    for (const [x, y] of digits(page.day, 19)) px(4 + x, w - 1 + y, 1, 1, rnd() < 0.05 ? shade(COLORS.number, 1.12) : COLORS.number);
    text(page.month, w - 4, w + 7, 8.2, COLORS.ink, 'right');
    text(page.weekday, w - 4, w + 17.4, 8.2, COLORS.ink, 'right');
    if (overlay) {
        g.globalCompositeOperation = 'soft-light';
        g.fillStyle = 'rgba(255, 240, 220, 0.75)';
        g.fillRect(0, 0, c.width, c.height);
        g.globalCompositeOperation = 'source-over';
    }
};
