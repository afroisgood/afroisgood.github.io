// 產生試作頁：node prototypes/shop-3d/build.mjs → prototypes/shop-3d/dist/（index.html、shop.js）
// 封面用網站部署時產生的像素封面（/cover-px/<日期>.json），下載過的會留在 .cache/。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import sharp from 'sharp';
import { buildCrates } from '../../src/explore/crates.js';

const here = path.dirname(fileURLToPath(import.meta.url)), dist = path.join(here, 'dist'), cache = path.join(here, '.cache'), SITE = 'https://jazzcalender365.com/cover-px/';
fs.mkdirSync(dist, { recursive: true }); fs.mkdirSync(cache, { recursive: true });
const list = JSON.parse(fs.readFileSync(path.join(here, '../../public/data/2026.json'), 'utf8')), today = Object.fromEntries(list.map(r => [r.date, r]));
// 「一月」：今年收成一櫃、新的一年只有五天，看店裡箱子很少時的樣子（唱片借今年的）
const january = { ...today }; [40, 95, 160, 230, 300].forEach((n, i) => { january[`2027-01-0${i + 1}`] = { ...list[n], date: `2027-01-0${i + 1}`, cover: list[n].date }; });
const cells = {}, want = [], use = r => { const src = r.cover ?? r.date; if (!want.includes(src)) want.push(src); cells[r.date] = want.indexOf(src); return { date: r.date }; };
const pack = data => ({ crates: buildCrates(data).map(({ id, section, label, sub, title, shuffle, records }) => ({ id, section, label, sub, title, shuffle, count: records.length, records: records.slice(0, 4).map(use) })) });
const now = pack(today), jan = pack(january), posters = list.filter((r, i) => i % 7 === 3).slice(0, 48).map(use);
const tiles = await Promise.all(want.map(async (date, i) => {
    const file = path.join(cache, date + '.json');
    if (!fs.existsSync(file)) { const res = await fetch(SITE + date + '.json'); if (!res.ok) return null; fs.writeFileSync(file, await res.text()); }
    const { size, px } = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { input: await sharp(Buffer.from(px, 'hex'), { raw: { width: size, height: size, channels: 3 } }).resize(32, 32).png().toBuffer(), left: i % 16 * 32, top: Math.floor(i / 16) * 32 };
}));
tiles.forEach((t, i) => { if (!t) for (const d in cells) if (cells[d] === i) delete cells[d]; });
await sharp({ create: { width: 512, height: Math.ceil(want.length / 16) * 32, channels: 3, background: '#000' } }).composite(tiles.filter(Boolean)).png({ palette: true }).toFile(path.join(here, 'trial-covers.png'));
fs.writeFileSync(path.join(here, 'trial-data.json'), JSON.stringify({ now, jan, posters, cells }));
await build({ entryPoints: [path.join(here, 'trial.js')], bundle: true, format: 'esm', minify: true, charset: 'utf8', legalComments: 'eof', loader: { '.png': 'dataurl' }, outfile: path.join(dist, 'shop.js'), logLevel: 'error' });
fs.copyFileSync(path.join(here, 'index.html'), path.join(dist, 'index.html'));
console.log(want.length, '張封面，抓不到', tiles.filter(t => !t).length, '張；', fs.readdirSync(dist).map(f => f + ' ' + Math.round(fs.statSync(path.join(dist, f)).size / 1024) + 'KB').join('、'));
