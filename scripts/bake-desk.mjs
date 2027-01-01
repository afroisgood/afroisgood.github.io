// 產生平面版書桌的底圖和紙張位置：public/desk/tall.webp、wide.webp，以及 src/desk/deskFlat.json。
// 平面版給跑不動 3D 的裝置用，也是 3D 載入前先看到的畫面。
// 不在 npm run build 裡；改過 src/desk 的場景（鏡頭、燈光、桌上的東西）才要重跑一次：
//   npx -y -p playwright@latest node scripts/bake-desk.mjs
// 需要 Playwright 和它的 Chromium，這個專案平常用不到，所以沒有列在 package.json。
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import sharp from 'sharp';

const { chromium } = createRequire(import.meta.url)('playwright');

// 畫多大：tall 的高度對應手機的 hero 高度；寬的那邊留多一點，畫面比例不同時左右才有得裁
const SHOTS = { tall: { w: 626, h: 600, scale: 2, quality: 78 }, wide: { w: 1968, h: 820, scale: 1, quality: 80 } };
const SHEET = { w: 516, h: 654 }; // 一張紙的畫布大小，與 src/desk/calendarPage.js 的 createPageCanvas 一致

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });

const bake = async ([name, shot]) => {
    const page = await browser.newPage({ viewport: { width: shot.w, height: shot.h }, deviceScaleFactor: shot.scale });
    await page.route('**/bake', route => route.fulfill({ contentType: 'text/html', body: '<style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><div id="mount"></div>' }));
    await page.goto(origin + '/bake');
    const places = await page.evaluate(async ({ w, h, tall, sheet }) => {
        const { createDesk } = await import('/src/desk/deskScene.js');
        const { isTall } = await import('/src/desk/deskView.js');
        if (isTall(w, h) !== tall) throw new Error('畫面比例跟想要的版面不一樣');
        const bare = (serial) => ({ key: String(serial), serial, year: '', bare: true, record: null });
        await new Promise((ready, failed) => {
            const desk = createDesk({ mount: document.getElementById('mount'), loadCover: async () => null, on: { ready, fail: failed } });
            window.desk = desk;
            desk.resize(w, h, h);
            desk.open(bare(20), [bare(17), bare(18), bare(19)]); // 最上面是 19：撕口的樣子也要記下來（回傳的 tear）
        });
        await new Promise(ok => setTimeout(ok, 4000)); // 等停下來那張細的畫完
        const { PAGE } = await import('/src/desk/calendarPage.js');
        const { YEAR_CELL } = await import('/src/desk/deskProps.js');
        const { camera, sheets: groups, sign, block } = window.desk.snapshot(), M = camera.matrixWorld.constructor;
        // 場景裡的一個平面要怎麼變形才會剛好蓋在畫面上同一個位置：CSS matrix3d 的 16 個數字。
        // local 把元素的 x、y（點）換成那個平面自己的座標
        const screen = new M().set(w / 2, 0, 0, w / 2, 0, -h / 2, 0, h / 2, 0, 0, -1, 0, 0, 0, 0, 1);
        const project = screen.clone().multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
        const place = (object, local) => {
            const m = project.clone().multiply(object.matrixWorld).multiply(local);
            return m.elements.map(v => Number((v / m.elements[15]).toPrecision(7)));
        };
        // 一張紙：sheet.w×sheet.h 的元素，左上角是紙的左上角，z 是離開桌面的方向
        const onSheet = new M().set(PAGE.w / sheet.w, 0, 0, -PAGE.w / 2, 0, 0, PAGE.w / sheet.w, 0, 0, PAGE.h / sheet.h, 0, 0, 0, 0, 0, 1);
        // 上緣的年份：一格 10 點的像素字，四位數共 23×7 格
        const cell = YEAR_CELL / 10, onSign = new M().set(cell, 0, 0, -11.5 * YEAR_CELL, 0, -cell, 0, YEAR_CELL / 2, 0, 0, cell, 0.03, 0, 0, 0, 1);
        // 日曆底板擋住旁邊那疊紙的範圍：把底板的角都投到畫面上，取最外圈
        const corners = [];
        for (const mesh of block.children.filter(o => o.isMesh && o.geometry.type === 'BoxGeometry')) {
            const spots = mesh.geometry.attributes.position, v = camera.position.clone();
            for (let i = 0; i < spots.count; i++) { v.fromBufferAttribute(spots, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(project); corners.push([v.x, v.y]); }
        }
        corners.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const half = (list) => list.reduce((out, p) => {
            while (out.length > 1) {
                const [a, b] = out.slice(-2);
                if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
                out.pop();
            }
            return [...out, p];
        }, []).slice(0, -1);
        const block2D = [...half(corners), ...half([...corners].reverse())].map(p => p.map(Math.round));
        const [pile, page] = groups.slice(-2);
        return { tear: 19, block: block2D, year: place(sign, onSign), pile: place(pile, onSheet), page: place(page, onSheet) };
    }, { ...shot, tall: name === 'tall', sheet: SHEET });
    const png = await page.screenshot({ type: 'png' });
    mkdirSync('public/desk', { recursive: true });
    await sharp(png).webp({ quality: shot.quality }).toFile(`public/desk/${name}.webp`);
    return [name, { w: shot.w, h: shot.h, ...places }];
};

try {
    const baked = await Promise.all(Object.entries(SHOTS).map(bake));
    const line = ([name, shot]) => `  "${name}": {\n${Object.entries(shot).map(([k, v]) => `    "${k}": ${JSON.stringify(v)}`).join(',\n')}\n  }`;
    writeFileSync('src/desk/deskFlat.json', `{\n${baked.map(line).join(',\n')}\n}\n`);
    console.log('好了：public/desk/tall.webp、public/desk/wide.webp、src/desk/deskFlat.json');
} finally {
    await browser.close();
    await server.close();
}
