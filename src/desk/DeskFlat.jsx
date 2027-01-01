// 平面版的書桌：底圖是事先畫好的空白日曆（public/desk，由 scripts/bake-desk.mjs 產生），
// 當天的紙用 CSS 變形貼上去，位置跟 3D 版一樣。跑不動 3D 的裝置用這個，3D 載入前也先看到它。
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { canvas, drawText, textWidth } from '../explore/shop3d/draw';
import { createPageCanvas, loadPageFonts, paintPage, tearPage } from './calendarPage';
import { loadDeskCover } from './covers';
import { isTall } from './deskView';
import FLAT from './deskFlat.json';

// 一張紙。lit：貼在底圖上，用底圖那張空白紙的光影（紙是白的，用相乘疊上去）；沒有 lit 的是翻到一半的紙。tear：這張上緣撕破了
const Sheet = ({ page, matrix, lit = false, tear = null, className = '', onDone }) => {
    const boxRef = useRef(null);
    useEffect(() => {
        let live = true;
        const paper = createPageCanvas();
        Promise.all([loadDeskCover(page.record), loadPageFonts()]).then(([cover]) => {
            if (!live) return;
            paintPage(paper, page, cover, lit);
            if (tear !== null) tearPage(paper, tear);
            boxRef.current?.replaceChildren(paper[0]);
        });
        return () => { live = false; };
    }, [page.key, page.record, page.blank, lit, tear]); // eslint-disable-line react-hooks/exhaustive-deps -- page 每次都是新的物件，內容沒變就不用重畫
    return <div ref={boxRef} className={`desk-flat__sheet ${className}`} style={{ '--place': `matrix3d(${matrix})` }} onAnimationEnd={onDone} />;
};

// 日曆上緣燙金的年份
const yearImages = new Map();
const yearImage = (year) => {
    if (!yearImages.has(year)) {
        const [c, g] = canvas(textWidth('0000') * 10, 70);
        drawText(g, String(year), 0, 0, '#dcc071', 10);
        yearImages.set(year, c.toDataURL());
    }
    return yearImages.get(year);
};

/** page：現在這張；before：旁邊那疊最上面的一張（沒有就 null） */
export const DeskFlat = ({ page, before }) => {
    const boxRef = useRef(null);
    const [size, setSize] = useState(null);
    useLayoutEffect(() => {
        const box = boxRef.current;
        const measure = () => setSize({ w: box.clientWidth, h: box.clientHeight });
        measure();
        const watch = new ResizeObserver(measure);
        watch.observe(box);
        return () => watch.disconnect();
    }, []);

    // 換日期：往後翻時舊的那張掀走；往前翻時前一天從後面翻回來，蓋好之後才換掉底下的
    const [desk, setDesk] = useState({ base: page, now: page, turning: [], n: 0 });
    if (desk.now.key !== page.key) {
        const forward = page.serial > desk.now.serial, n = desk.n + 1;
        setDesk({
            now: page,
            base: forward ? page : desk.base,
            turning: [...desk.turning.filter(t => t.forward === forward).slice(-2), { id: n, forward, page: forward ? desk.now : page }],
            n,
        });
    } else if (desk.now.record !== page.record || desk.now.blank !== page.blank) {
        setDesk({ ...desk, now: page, base: desk.base.key === page.key ? page : desk.base });
    }
    const land = (id) => () => setDesk(d => {
        const turning = d.turning.filter(t => t.id !== id);
        return { ...d, turning, base: turning.length ? d.base : d.now };
    });

    const name = size && (isTall(size.w, size.h) ? 'tall' : 'wide'), shot = name && FLAT[name];
    return (
        <div ref={boxRef} className="desk-flat" aria-hidden="true">
            {shot && (
                <div
                    className="desk-flat__stage"
                    style={{
                        width: shot.w, height: shot.h, marginLeft: -shot.w / 2, marginTop: -shot.h / 2,
                        backgroundImage: `url(/desk/${name}.webp)`,
                        transform: `scale(${Math.max(size.h / shot.h, size.w / shot.w)})`,
                    }}
                >
                    {/* 旁邊那疊有一角壓在日曆底板下面，把底板的範圍挖掉 */}
                    {before && (
                        <div className="desk-flat__pile" style={{ clipPath: `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${[...shot.block, shot.block[0]].map(([x, y]) => `${x}px ${y}px`).join(', ')}, 0 0)` }}>
                            <Sheet page={before} matrix={shot.pile} lit tear={shot.tear} />
                        </div>
                    )}
                    <img className="desk-flat__sheet" src={yearImage(desk.now.year)} alt="" style={{ '--place': `matrix3d(${shot.year})`, width: 230, height: 70, mixBlendMode: 'normal' }} />
                    <Sheet page={desk.base} matrix={shot.page} lit />
                    {desk.turning.map(({ id, forward, page: p }) => (
                        <Sheet key={id} page={p} matrix={shot.page} className={forward ? 'desk-flat__sheet--away' : 'desk-flat__sheet--back'} onDone={land(id)} />
                    ))}
                </div>
            )}
        </div>
    );
};
