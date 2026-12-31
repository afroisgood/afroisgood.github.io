/* global boot */
// 唱片行 3D 版的試作頁：場景用網站正式的模組（src/explore/shop3d），這裡只有試作用的按鈕。
import { createShop3D } from '../../src/explore/shop3d/createShop3D.js';
import { CHARACTERS } from '../../src/explore/sprites.js';
import data from './trial-data.json';
import coversUrl from './trial-covers.png'; // 直接包進程式：試作頁的框架會擋掉另外載入的圖

const DAYS = ['now', 'jan', 'later'], $ = id => document.getElementById(id), touch = matchMedia('(hover: none)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const saved = window.claude?.hot?.data ?? {}, who = { i: saved.who ?? 0 };
const look = { month: saved.month ?? 'jan', dusk: saved.dusk ?? false };
let shop = null, now = null, rooms = [], sheet = null, timer = 0, cardTimer = 0;
const here = () => rooms.find(r => r.id === (now?.room ?? 'shop')) ?? rooms[0];

const loadCover = async record => { const n = data.cells[record.date]; if (n === undefined) return null; const c = document.createElement('canvas'); c.width = c.height = 32; c.getContext('2d').drawImage(sheet, n % 16 * 32, Math.floor(n / 16) * 32, 32, 32, 0, 0, 32, 32); return c; };
const note = (text, ms = 2600) => { $('note').textContent = text; $('note').hidden = false; clearTimeout(timer); timer = setTimeout(() => { $('note').hidden = true; }, ms); };
const act = () => { if (now?.crate >= 0) note(`「${here().crates[now.crate].title}」翻唱片的畫面，下一步接上`); else if (now?.counter) note('跟店長聊天、放唱片，下一步接上'); };

// 走進一間房：畫面上方出現房間名字
const card = id => { const r = rooms.find(x => x.id === id); $('card').replaceChildren(Object.assign(document.createElement('b'), { textContent: r.title }), id === 'shop' ? '今年的唱片和櫃台' : `${r.count} 張唱片`); $('card').classList.add('on'); clearTimeout(cardTimer); cardTimer = setTimeout(() => $('card').classList.remove('on'), 1900); };

const open = start => {
  const began = performance.now();
  shop?.dispose(); $('load').classList.remove('off');
  rooms = data[look.month]; now = null;
  shop = createShop3D({ mount: $('shop'), rooms: rooms.map(r => ({ ...r, featured: r.crates[0].records[0] })), character: CHARACTERS[who.i].id, loadCover, calm, touch, start, on: {
    ready: () => { boot.done = true; $('load').classList.add('off'); if (rooms.length > 1 && !start) note(`左邊牆上有門，通往 ${rooms[1].title}的房間`, 6000); }, room: card, crate: act, keeper: act,
    pace: p => { $('fps').textContent = `每秒 ${p.fps} 格・畫質 ${p.level}/4・${p.w}×${p.h}・${p.calls} 次・${p.geometries} 件・${p.textures} 圖`; },
    frame: f => { now = f; const r = here(), spot = f.crate >= 0 ? r.crates[f.crate] : null, text = spot ? `${spot.title}・${spot.count} 張` : f.counter ? '櫃台' : f.atDoor ? '門口' : r.id === 'shop' ? '走道' : `${r.title}的房間`; if ($('where').textContent !== text) $('where').textContent = text;
      const show = !f.walking && (spot || f.counter) && $('guide').hidden, b = $('bubble'); b.hidden = !show; if (show) { const label = spot ? `翻「${spot.title}」` : '跟店長聊聊'; if (b.dataset.t !== label) { b.dataset.t = label; b.innerHTML = ''; b.append(label, Object.assign(document.createElement('kbd'), { textContent: 'Enter' })); } b.style.transform = `translate(-50%,-100%) translate(${Math.min(innerWidth - 100, Math.max(100, f.x))}px,${Math.max(110, f.y)}px)`; } },
  } });
  window.__build = Math.round(performance.now() - began); shop.setDusk(look.dusk); $('mood').textContent = look.dusk ? '換成雨夜' : '換成黃昏'; for (const m of DAYS) $(m).setAttribute('aria-pressed', look.month === m); $('whole').setAttribute('aria-pressed', false);
  const item = (title, sub, room, what) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.append(title, Object.assign(document.createElement('small'), { textContent: sub })); b.onclick = () => { menu(false); shop.visit(room, what); }; return b; };
  const [main, ...past] = rooms, thisYear = main.sections.find(s => s.id !== 'front');
  $('guide').replaceChildren(item('櫃台', '店長、唱盤', 'shop', 'counter'), ...main.crates.flatMap((c, i) => c.section === 'front' ? [item(c.title, `${c.count} 張`, 'shop', i)] : []), item(thisYear.title, `店面・${thisYear.last - thisYear.first + 1} 箱`, 'shop', thisYear.first), ...past.map(r => item(r.title, `另一間・${r.count} 張`, r.id, null)));
};
const menu = on => { $('guide').hidden = !on; $('places').setAttribute('aria-expanded', on); };

const KEY = { ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right' }; let tabbed = false;
const keyOf = e => KEY[e.key] ?? KEY[e.key.toLowerCase()];
addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (e.key === 'Tab') tabbed = true; const k = keyOf(e), c = e.key.toLowerCase();
  if (k) { e.preventDefault(); tabbed = false; shop?.hold(k, true); } else if (e.key === 'Enter') { if (!e.repeat && !(tabbed && e.target.closest?.('button'))) { e.preventDefault(); act(); } } else if (e.key === 'Escape') menu(false); else if (!e.repeat && c === 'q') shop?.turn(-1); else if (!e.repeat && c === 'e') shop?.turn(1); else if (!e.repeat && c === 'f') $('fps').hidden = !$('fps').hidden; });
addEventListener('keyup', e => { const k = keyOf(e); if (k) shop?.hold(k, false); }); addEventListener('blur', () => shop?.releaseAll());
addEventListener('pointerdown', e => { tabbed = false; if (!e.target.closest?.('#guide,#places')) menu(false); });
$('bubble').onclick = act; $('turnL').onclick = () => shop.turn(-1); $('turnR').onclick = () => shop.turn(1); $('places').onclick = () => menu($('guide').hidden);
$('whole').onclick = () => { const on = shop.zoomed < .5; shop.zoom(on ? 1 : 0); $('whole').setAttribute('aria-pressed', on); };
$('who').onclick = () => { who.i = (who.i + 1) % CHARACTERS.length; shop.setCharacter(CHARACTERS[who.i].id); note(CHARACTERS[who.i].name); };
$('mood').onclick = () => { look.dusk = !look.dusk; shop.setDusk(look.dusk); $('mood').textContent = look.dusk ? '換成雨夜' : '換成黃昏'; };
for (const m of DAYS) $(m).onclick = () => { if (look.month === m) return; look.month = m; open(null); };
window.claude?.hot?.snapshot?.(() => ({ who: who.i, ...look, at: shop?.at }));

sheet = new Image(); sheet.onload = () => open(saved.at ?? null); sheet.onerror = () => boot.fail('封面圖沒有載入成功，請重新整理一次。'); sheet.src = coversUrl;
window.__shop = () => shop;
