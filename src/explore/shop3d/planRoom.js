// 每間房的格局：店面用 roomLayout.js 排（門口精選、櫃台、今年各月份）；往年一年一間，
// 後半年的木箱靠後牆一排、前半年在前面一排，中間是可以坐下來的休息區。
// 房間之間用左右牆上的門相連：左邊的門往更早的年份，右邊的門往回走。
import { CRATE, layoutRoom, withSolids } from '../roomLayout.js';
import { furnish } from './furnish.js';

const STEP = CRATE.w + 18, PER_ROW = 6;
const AISLES = { side: 150, entry: 270 }; // 靠牆的走道、門口都留寬一點，用鍵盤走才不會卡
const YEAR = { w: 1050, back: 48, door: 176, lounge: 300, front: 490, d: 790 }; // 各排中心離後牆多遠

const layoutYear = (crates) => {
  const { w, d } = YEAR, oz = -d / 2, rows = [], spots = [];
  [YEAR.back, YEAR.front].forEach((at, r) => {
    const n = Math.min(PER_ROW, Math.max(0, crates.length - r * PER_ROW)), len = Math.max(0, n * STEP - 18), z = oz + at;
    for (let j = 0; j < n; j++) { const x = -len / 2 + j * STEP + CRATE.w / 2; spots.push({ x, z, stand: { x, z: z + CRATE.d / 2 + 40 } }); }
    rows.push({ x: 0, z: z - CRATE.d / 2, len });
  });
  const lamps = [[-.46, YEAR.door + 10], [.46, YEAR.door + 10], [0, YEAR.lounge + 60], [-.46, YEAR.front + 100], [.46, YEAR.front + 100]].map(([k, z]) => ({ x: k * w / 2, z: oz + z }));
  return { w, d, crates: spots, rows, lamps, doorZ: oz + YEAR.door, lounge: { x: 0, z: oz + YEAR.lounge }, start: { x: w / 2 - 110, z: oz + YEAR.door }, solids: [] };
};

/** spec 是 crates.js 的 buildRooms 排好的一間房；回傳 { room, pieces }，room.doors 是 [{ side, z, to }]，side -1 是左牆、1 是右牆 */
export const planRoom = (spec) => {
  const shop = spec.id === 'shop', plan = shop ? layoutRoom(spec.crates, spec.sections, { minRows: 2, ...AISLES }) : layoutYear(spec.crates);
  if (shop) plan.doorZ = (plan.rows[0].z + plan.rows[1].z + CRATE.d) / 2; // 兩排木箱中間的走道
  const { pieces, solids } = furnish(plan, Number(spec.id) || 0);
  const doors = [[-1, spec.older], [1, spec.newer]].filter(([, to]) => to).map(([side, to]) => ({ side, z: plan.doorZ, to }));
  return { room: withSolids(plan, solids, doors), pieces };
};
