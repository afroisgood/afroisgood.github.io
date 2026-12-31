// 每間房的配色：店面一套，往年的房間照年份輪流用後面幾套（同一年永遠是同一套）。
// paper 是壁紙圖樣、brick 是兩側磚牆、floor 是地板、neon 是招牌的兩種光。
const RUG = ['#4a1519', '#c79a55', '#7d2226', '#1f4a4c', '#8e2a2b', '#e2c07c'];

const SHOP = {
  paper: ['fan', '#235350', '#3f7a72', '#8f7f4e'], brick: ['#3b2a2a', '#8a4636', '#7b3d31', '#96523c', '#6f3830', '#a05a40'],
  floor: ['tile', '#8c5e3f', '#e0cda6'], neon: ['#ff5a3c', '#4fd8cc'], cushion: ['#8e2f2c', '#7a2624'], shade: '#1d5a50', rug: RUG,
};
const YEARS = [
  { // 午夜藍：深藍菱格、木地板
    paper: ['star', '#24346b', '#34498c', '#c2a05c'], brick: ['#1f2434', '#4c5a80', '#435075', '#58688f', '#3b4768', '#64749a'],
    floor: ['plank', '#9a6238'], neon: ['#5aa8ff', '#ffc46a'], cushion: ['#c98a2e', '#ad7424'], shade: '#24408c', rug: ['#141d3d', '#c2a05c', '#24346b', '#8a5a2a', '#1d2a57', '#e8cf94'],
  },
  { // 酒紅：直條壁紙、米色磚
    paper: ['stripe', '#6a2437', '#8a3a4c', '#c79a55'], brick: ['#6b584a', '#b3967a', '#a4876c', '#c0a488', '#97795f', '#cbb298'],
    floor: ['tile', '#4a2b33', '#dcc7a4'], neon: ['#ff6fae', '#ffd27a'], cushion: ['#2f6b5e', '#265a4f'], shade: '#7d2338', rug: ['#12332d', '#d3ad66', '#2a5f53', '#6a2437', '#1f4a41', '#ecd59c'],
  },
  { // 琥珀：唱片圖樣、深咖啡地磚
    paper: ['disc', '#a9662c', '#c98339', '#f0d190'], brick: ['#241811', '#6a4129', '#5d3823', '#784c31', '#51301e', '#84563a'],
    floor: ['tile', '#5a3823', '#c9965a'], neon: ['#ffa52e', '#ff5a3c'], cushion: ['#34597a', '#2b4c69'], shade: '#9c5a1c', rug: ['#3a2212', '#eec27a', '#a9662c', '#22425c', '#7d451a', '#f6e0ac'],
  },
  { // 紫：扇形壁紙、青綠沙發
    paper: ['fan', '#412c66', '#66498f', '#c78fb4'], brick: ['#241c2e', '#6b4f73', '#5f4566', '#7a5c82', '#533b5a', '#866a8d'],
    floor: ['tile', '#4b3a5e', '#d6c5cf'], neon: ['#c58cff', '#4fd8cc'], cushion: ['#2b7a78', '#226462'], shade: '#523289', rug: ['#1f1435', '#c78fb4', '#412c66', '#1f5a5a', '#2f2050', '#ecc4dc'],
  },
];

/** 店面給 'shop'，其他給年份 */
export const themeOf = (id) => id === 'shop' ? SHOP : YEARS[((Number(id) - 2026) % YEARS.length + YEARS.length) % YEARS.length];
