// 店裡所有唱片封面放在同一張大圖上（一格 32×32），整間店的唱片就能一次畫完。
// 先畫上幾何圖樣，真的封面載到了再換上去；loadCover 由外面給，回傳畫得進畫布的圖，沒有就 null。
import * as THREE from 'three';
import { INKS, canvas, coverCanvas, drawText, plain, texture } from './pixels.js';

const CELL = 32, GRID = 16; // 512×512，最多 256 張

export const createCovers = (loadCover) => {
  const [sheet, g] = canvas(CELL * GRID, CELL * GRID), slots = new Map(), map = texture(sheet), sides = INKS.map(k => plain(k[0], .7)), paper = plain('#e9dcc0', .8);
  const mat = new THREE.MeshStandardMaterial({ map, roughness: .5 });
  let dirty = false, dead = false, waiting = 0;
  const at = i => [i % GRID * CELL, Math.floor(i / GRID) * CELL];
  const art = Array.from({ length: 8 }, (_, i) => coverCanvas(i));
  art.forEach((c, i) => g.drawImage(c, ...at(i)));
  { const [x, y] = at(8); g.fillStyle = '#4b2f63'; g.fillRect(x, y, CELL, CELL); g.fillStyle = '#e8b04a'; g.fillRect(x + 2, y + 2, 28, 28); g.fillStyle = '#4b2f63'; g.fillRect(x + 3, y + 3, 26, 26); drawText(g, '?', x + 9, y + 6, '#f3d27a', 3); }
  let used = 9;
  /** 這張唱片的封面在大圖的第幾格；沒有 record 就給第 i 種圖樣 */
  const slot = (record, i = 0) => {
    if (!record || used >= GRID * GRID) return i % 8;
    if (slots.has(record.date)) return slots.get(record.date);
    const n = used++; slots.set(record.date, n); g.drawImage(art[i % 8], ...at(n)); waiting++;
    Promise.resolve(loadCover?.(record)).catch(() => null).then(img => { waiting--; if (img && !dead) { g.imageSmoothingEnabled = true; g.drawImage(img, ...at(n), CELL, CELL); dirty = true; } });
    return n;
  };
  const toCell = (uv, from, to, n) => { const [x, y] = at(n), s = CELL * GRID, e = .5; for (let i = from; i < to; i++) uv.setXY(i, (x + e + uv.getX(i) * (CELL - 2 * e)) / s, 1 - (y + e + (1 - uv.getY(i)) * (CELL - 2 * e)) / s); };
  return {
    mat, MYSTERY: 8, slot,
    /** 一張唱片：薄薄的方塊，正面 +z 是封面 */
    sleeve: (n, size) => { const geo = new THREE.BoxGeometry(size, size, .02); toCell(geo.attributes.uv, 16, 20, n); const side = sides[n % 8]; return new THREE.Mesh(geo, [side, side, paper, side, mat, side]); },
    /** 會動的唱片：六面都用大圖的同一格（側面取角落的顏色），一次就畫完 */
    single: (n, size) => { const geo = new THREE.BoxGeometry(size, size, .02), uv = geo.attributes.uv; for (let i = 0; i < 24; i++) if (i < 16 || i > 19) uv.setXY(i, .02, .98); toCell(uv, 0, 24, n); geo.clearGroups(); return new THREE.Mesh(geo, mat); },
    /** 只有正面的封面（海報） */
    face: (n, size) => { const geo = new THREE.PlaneGeometry(size, size); toCell(geo.attributes.uv, 0, 4, n); return new THREE.Mesh(geo, mat); },
    // 封面一張張載到，集中起來再更新，免得一直重傳整張大圖
    refresh: tick => { if (dirty && (tick % 20 === 0 || !waiting)) { dirty = false; map.needsUpdate = true; } },
    dispose: () => { dead = true; map.dispose(); mat.dispose(); },
  };
};
