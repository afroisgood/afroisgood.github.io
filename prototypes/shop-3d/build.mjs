// 產生試作頁：node prototypes/shop-3d/build.mjs → prototypes/shop-3d/dist/（index.html、shop.js、shop.css）
// 封面用網站部署時產生的像素封面（/cover-px/<日期>.json），下載過的會留在 .cache/。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import autoprefixer from 'autoprefixer';
import { build } from 'esbuild';
import postcss from 'postcss';
import sharp from 'sharp';
import tailwind from 'tailwindcss';

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.join(here, '../..'), dist = path.join(here, 'dist'), cache = path.join(here, '.cache'), SITE = 'https://jazzcalender365.com/cover-px/';
fs.rmSync(dist, { recursive: true, force: true }); fs.mkdirSync(dist, { recursive: true }); fs.mkdirSync(cache, { recursive: true });
const CELL = 60, COLS = 20; // 和 trial.jsx 一致
const list = JSON.parse(fs.readFileSync(path.join(repo, 'public/data/2026.json'), 'utf8')).sort((a, b) => a.date.localeCompare(b.date));
const pixels = async (date) => {
    const file = path.join(cache, date + '.json');
    if (!fs.existsSync(file)) {
        const res = await fetch(SITE + date + '.json').catch(() => null);
        if (!res?.ok) return null;
        fs.writeFileSync(file, await res.text());
    }
    return Buffer.from(JSON.parse(fs.readFileSync(file, 'utf8')).px, 'hex');
};
const covers = []; // 一次抓 12 張，不要一口氣送出三百多個請求
for (let i = 0; i < list.length; i += 12) covers.push(...await Promise.all(list.slice(i, i + 12).map(r => pixels(r.date))));
await sharp({ create: { width: COLS * CELL, height: Math.ceil(list.length / COLS) * CELL, channels: 3, background: '#000' } })
    .composite(covers.flatMap((px, i) => px ? [{ input: px, raw: { width: CELL, height: CELL, channels: 3 }, left: i % COLS * CELL, top: Math.floor(i / COLS) * CELL }] : []))
    .webp({ quality: 84, effort: 6 }).toFile(path.join(here, 'trial-covers.webp'));
fs.writeFileSync(path.join(here, 'trial-data.json'), JSON.stringify(list.map(({ date, artist, album, youtube, editorNote, albumNotes, staffPick }, i) => ({ date, artist, album, youtube, editorNote, albumNotes, staffPick, cover: !!covers[i] }))));

await Promise.all([
    build({ entryPoints: [path.join(here, 'trial.jsx')], bundle: true, format: 'esm', minify: true, charset: 'utf8', legalComments: 'eof', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.webp': 'dataurl' }, outfile: path.join(dist, 'shop.js'), logLevel: 'error' }),
    postcss([tailwind({ content: [path.join(repo, 'src/explore/**/*.jsx'), path.join(here, 'trial.jsx')], theme: { extend: { fontFamily: { tc: ['"Noto Serif TC"', 'serif'], playfair: ['"Playfair Display"', 'serif'] } } } }), autoprefixer])
        .process(['src/index.css', 'prototypes/shop-3d/trial.css'].map(f => fs.readFileSync(path.join(repo, f), 'utf8')).join('\n'), { from: undefined })
        .then(({ css }) => fs.writeFileSync(path.join(dist, 'shop.css'), css)),
]);
fs.copyFileSync(path.join(here, 'index.html'), path.join(dist, 'index.html'));
console.log(list.length, '張唱片，抓不到封面', covers.filter(c => !c).length, '張；', fs.readdirSync(dist).map(f => f + ' ' + Math.round(fs.statSync(path.join(dist, f)).size / 1024) + 'KB').join('、'));
