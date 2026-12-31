// 唱片行 3D 版要多擺哪些家具：木箱沒排滿的那幾排（例如一月，今年只有一箱），兩側用展示桌、沙發、試聽台補滿，
// 店裡才不會空蕩蕩；門口左邊固定有一個沙發角落。往年的房間中間多一排休息區，右後方有一台點唱機。單位和座標跟 roomLayout.js 一樣（房間中心為原點）。
import { CRATE } from '../roomLayout.js';

const GAP = 22;
const FULL_ROW = 6 * (CRATE.w + 18) - 18; // 一排滿六箱的寬度
const LANE = 145; // 家具離左右牆至少多遠：兩側都要走得過去，門口前面也不能擋
const SIZE = { table: [150, 74], sofa: [150, 74], listen: [104, 64], plant: [44, 44] };
// 每一排左、右兩側依序想擺什麼，放不下的跳過；隔排換一種排法
const WISH = [[['table', 'listen', 'plant'], ['sofa', 'plant', 'listen']], [['sofa', 'plant', 'listen'], ['table', 'listen', 'plant']]];

// 往年房間的休息區，由左到右；照年份輪流
const LOUNGE = [['plant', 'sofa', 'table', 'sofa', 'plant'], ['listen', 'sofa', 'plant', 'table', 'listen'], ['table', 'plant', 'sofa', 'listen', 'plant']];

/** 回傳 { pieces: [{ kind, x, z, w, d }], solids }，solids 給 withSolids 用 */
export const furnish = (room, year = 0) => {
    const pieces = [], hw = room.w / 2, hd = room.d / 2, reach = Math.min(FULL_ROW / 2 + 2, hw - LANE);
    const put = (kind, x, z, [w, d] = SIZE[kind]) => pieces.push({ kind, x, z, w, d });
    room.rows.forEach((row, r) => {
        const z = row.z + CRATE.d / 2;
        [-1, 1].forEach((side, k) => {
            let edge = row.len / 2;
            for (const kind of WISH[r % 2][k]) {
                const w = SIZE[kind][0];
                if (edge + GAP + w > reach) continue;
                put(kind, side * (edge + GAP + w / 2), z);
                edge += GAP + w;
            }
        });
    });
    put('corner', -hw + 46, hd - 95, [72, 150]);  // 門口左邊的沙發
    put('pot', -hw + 30, -hd + 30, [44, 44]);      // 後牆左角的大盆栽
    if (room.lounge) {
      const kinds = LOUNGE[year % LOUNGE.length]; let x = room.lounge.x - kinds.reduce((n, k) => n + SIZE[k][0] + GAP, -GAP) / 2;
      for (const kind of kinds) { put(kind, x + SIZE[kind][0] / 2, room.lounge.z); x += SIZE[kind][0] + GAP; }
      put('jukebox', hw - 56, -hd + 34, [70, 52]);
    }
    if (room.counter) {
      const front = room.crates.filter(s => s.z < -hd + 120), lastX = Math.max(...front.map(s => s.x)) + CRATE.w / 2, counterL = room.counter.x - 120;
      put('speaker', (lastX + counterL) / 2, -hd + 26, [42, 40]); // 門口精選和櫃台中間
    }
    return { pieces, solids: pieces.map(p => ({ x: p.x, z: p.z, hw: p.w / 2, hd: p.d / 2 })) };
};
