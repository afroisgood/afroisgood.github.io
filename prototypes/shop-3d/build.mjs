// 產生試作頁：node prototypes/shop-3d/build.mjs → prototypes/shop-3d/dist/（index.html、shop.js）
// 封面用網站部署時產生的像素封面（/cover-px/<日期>.json），下載過的會留在 .cache/。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import sharp from 'sharp';
import { buildRooms } from '../../src/explore/crates.js';

const here = path.dirname(fileURLToPath(import.meta.url)), dist = path.join(here, 'dist'), cache = path.join(here, '.cache'), SITE = 'https://jazzcalender365.com/cover-px/';
fs.mkdirSync(dist, { recursive: true }); fs.mkdirSync(cache, { recursive: true });
const list = JSON.parse(fs.readFileSync(path.join(here, '../../public/data/2026.json'), 'utf8')), today = Object.fromEntries(list.map(r => [r.date, r]));
// 之後的日子還沒有唱片，先借今年的來示範：一天一張，月份錯開，才不會每間房的封面都一樣
const until = (year, month, day) => { const data = { ...today }; for (let t = new Date(Date.UTC(2027, 0, 1)); t <= new Date(Date.UTC(year, month - 1, day)); t.setUTCDate(t.getUTCDate() + 1)) { const date = t.toISOString().slice(0, 10), m = (t.getUTCMonth() + (t.getUTCFullYear() - 2026) * 5) % 12 + 1; data[date] = { date, cover: `2026-${String(m).padStart(2, '0')}-${date.slice(8)}` }; } return data; };
const cells = {}, want = [], use = r => { const src = r.cover ?? r.date; if (!want.includes(src)) want.push(src); cells[r.date] = want.indexOf(src); return { date: r.date }; };
const walls = list.filter((r, i) => i % 7 === 3).slice(0, 48);
const pack = data => buildRooms(data).map((room, i) => ({ ...room, crates: room.crates.map(({ id, section, label, sub, title, shuffle, records }) => ({ id, section, label, sub, title, shuffle, count: records.length, records: records.slice(0, 4).map(use) })), posters: walls.map((_, n) => use(walls[(n + i * 17) % walls.length])) }));
const now = pack(today), jan = pack(until(2027, 1, 5)), later = pack(until(2029, 5, 20));
const tiles = await Promise.all(want.map(async (date, i) => {
    const file = path.join(cache, date + '.json');
    if (!fs.existsSync(file)) { const res = await fetch(SITE + date + '.json'); if (!res.ok) return null; fs.writeFileSync(file, await res.text()); }
    const { size, px } = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { input: await sharp(Buffer.from(px, 'hex'), { raw: { width: size, height: size, channels: 3 } }).resize(32, 32).png().toBuffer(), left: i % 16 * 32, top: Math.floor(i / 16) * 32 };
}));
tiles.forEach((t, i) => { if (!t) for (const d in cells) if (cells[d] === i) delete cells[d]; });
await sharp({ create: { width: 512, height: Math.ceil(want.length / 16) * 32, channels: 3, background: '#000' } }).composite(tiles.filter(Boolean)).png({ palette: true }).toFile(path.join(here, 'trial-covers.png'));
fs.writeFileSync(path.join(here, 'trial-data.json'), JSON.stringify({ now, jan, later, cells }));
await build({ entryPoints: [path.join(here, 'trial.js')], bundle: true, format: 'esm', minify: true, charset: 'utf8', legalComments: 'eof', loader: { '.png': 'dataurl' }, outfile: path.join(dist, 'shop.js'), logLevel: 'error' });
fs.copyFileSync(path.join(here, 'index.html'), path.join(dist, 'index.html'));
console.log(want.length, '張封面，抓不到', tiles.filter(t => !t).length, '張；', fs.readdirSync(dist).map(f => f + ' ' + Math.round(fs.statSync(path.join(dist, f)).size / 1024) + 'KB').join('、'));
