// 撕過的紙邊：沿著上緣，斷口有的地方深、有的地方淺，邊上露出一點比較白的紙纖維。
// 3D 日曆的紙（deskLeaf.js）、平面版（DeskFlat.jsx）和網頁上的紙（components/TornEdge.jsx）用同一套算法，同一個 seed 每次都長一樣。

const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const wave = (x, seed) => { // 平滑的亂數，0～1
    const i = Math.floor(x), k = x - i, s = k * k * (3 - 2 * k);
    return hash(i + seed * 57) * (1 - s) + hash(i + 1 + seed * 57) * s;
};

/** 斷口在 x（離左邊多遠，單位是「一張日曆紙的寬」）的地方有多深，0～1 */
export const tearDepth = (x, seed) => {
    const slow = wave(x * 2.3, seed), mid = wave(x * 8, seed + 1), fast = wave(x * 31, seed + 2), hair = wave(x * 140, seed + 3);
    // 撕的時候是一段平的、突然扯深一段，不要像波浪那樣均勻；某一角會多帶走一塊
    const pull = Math.max(0, slow - 0.42) ** 1.3 * 1.9, corner = Math.max(0, 1 - (hash(seed) < 0.5 ? x : 1 - x) / 0.16) ** 1.4 * 0.75;
    const deep = 0.08 + pull + corner + mid * 0.26 + fast * 0.16 + hair * 0.06;
    return deep < 0.6 ? deep : 0.6 + 0.4 * (1 - Math.exp((0.6 - deep) / 0.4)); // 越深越難再扯下去，但不會變成一條直線
};

/** 露出來的紙纖維有多寬，0～1 */
export const fibreWidth = (x, seed) => 0.25 + 0.75 * wave(x * 17, seed + 5) * (0.55 + 0.45 * wave(x * 90, seed + 6));

export const TEARS = 4; // 日曆紙有幾種破法，照日期輪流
const DEEP = 0.22;      // 最深撕進去多少（場景單位）；封面從 0.125 開始，扯得最深的地方會帶到一點
const FIBRE = 0.07;     // 紙纖維最寬多少

/** 日曆紙在 x（0～1）的地方：edge 紙從哪裡開始、inner 印刷的那層從哪裡開始（離上緣多遠） */
export const pageTear = (x, serial) => {
    const seed = (serial % TEARS) * 7 + 3, edge = DEEP * tearDepth(x, seed);
    return { edge, inner: edge + FIBRE * fibreWidth(x, seed) };
};
