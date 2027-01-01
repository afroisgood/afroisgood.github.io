// 一張會彎的日曆紙：上緣固定，從下緣往後翻。正反兩面共用同一組頂點。
import * as THREE from 'three';
import { PAGE, createPageCanvas, paintPage } from './calendarPage.js';
import { TEARS, pageTear } from './tornEdge.js';

const N = 30; // 從上緣到下緣分幾段

/* ── 撕口：撕下來之後上緣才會破，還在日曆上的紙是完整的 ── */
const TEAR_H = 0.3;       // 撕口的圖蓋住紙的上緣多高（場景單位）
const WHOLE = 0.05, TORN = 0.5;    // alphaTest：比這個值小的地方不畫

// 綠色是「離斷口多遠」（0.5 剛好在斷口上，最小 0.1），紅色是紙纖維
const tearImage = (serial) => {
    const w = 1024, h = 96, c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d'), image = g.createImageData(w, h), unit = TEAR_H / h;
    for (let x = 0; x < w; x++) {
        const { edge, inner } = pageTear(x / w, serial);
        for (let y = 0; y < h; y++) {
            const at = (y + 0.5) * unit, i = (y * w + x) * 4;
            image.data[i] = 255 * Math.min(1, Math.max(0, (inner - at) / unit / 3 + 0.5));
            image.data[i + 1] = 255 * Math.min(1, Math.max(0.1, 0.5 + (at - edge) / unit / 8));
            image.data[i + 3] = 255;
        }
    }
    g.putImageData(image, 0, 0);
    return c;
};
const mask = (image, flip) => {
    const map = new THREE.CanvasTexture(image), k = PAGE.h / TEAR_H;
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    // 圖只蓋上緣那一條，再往下都是圖的最後一排（完整的紙）。背面的貼圖上下相反
    map.repeat.y = flip ? -k : k;
    map.offset.y = flip ? 1 : 1 - k;
    return map;
};
/** 每一種撕口的正面和背面 */
export const createTears = () => {
    const tears = Array.from({ length: TEARS }, (_, i) => { const image = tearImage(i); return [mask(image, false), mask(image, true)]; });
    return { of: (serial) => tears[serial % TEARS], dispose: () => tears.flat().forEach(t => t.dispose()) };
};
const tearable = (material) => {
    material.alphaTest = WHOLE;
    material.alphaToCoverage = true; // 斷口的邊緣才不會鋸齒
    material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `
            vec2 rip = texture2D(alphaMap, vAlphaMapUv).rg;
            if (alphaTest > .3) {
                diffuseColor.a = rip.g;
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .96, .87), rip.r * .9) * (1. - rip.r * (1. - rip.r) * 1.1); // 印刷那層斷掉的地方有一道細影
            }`);
    };
    return material;
};

const uvOf = (back) => Array.from({ length: N + 1 }, (_, i) => { const s = i / N, v = back ? s : 1 - s; return [0, v, 1, v]; }).flat();
const INDEX = Array.from({ length: N }, (_, i) => { const a = i * 2; return [a, a + 2, a + 1, a + 1, a + 2, a + 3]; }).flat();

/** 紙的背面大家都一樣，只做一份 */
export const createBackMaterial = () => {
    const paper = createPageCanvas();
    paintPage(paper, null);
    const map = new THREE.CanvasTexture(paper[0]);
    map.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map, roughness: 0.86, emissive: '#c9a878', emissiveIntensity: 0.12, side: THREE.BackSide });
};

export const createLeaf = (backMaterial, tears) => {
    const spots = new Float32Array((N + 1) * 2 * 3), position = new THREE.BufferAttribute(spots, 3);
    const paper = createPageCanvas(), map = new THREE.CanvasTexture(paper[0]);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const [frontTear, backTear] = tears.of(0);
    const front = tearable(new THREE.MeshStandardMaterial({ map, roughness: 0.86, alphaMap: frontTear }));
    const behind = tearable(backMaterial.clone());
    behind.alphaMap = backTear;
    const shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, alphaMap: frontTear, alphaTest: WHOLE });
    const group = new THREE.Group();
    const side = (uv, material) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', position);
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(INDEX);
        const mesh = new THREE.Mesh(geo, material);
        mesh.receiveShadow = true;
        mesh.frustumCulled = false; // 頂點一直在動，不用算看不看得到
        group.add(mesh);
        return mesh;
    };
    const a = side(uvOf(false), front), b = side(uvOf(true), behind);
    a.castShadow = true; // 兩面是同一張紙，影子畫一次就好
    a.customDepthMaterial = shadow;
    let wanted = 0;
    return {
        group,
        /** 印上某一天。封面還沒載到先留空位，載到了再補印，印好呼叫 onInk */
        print(page, loadCover, onInk) {
            const mine = ++wanted;
            [front.alphaMap, behind.alphaMap] = tears.of(page.serial);
            shadow.alphaMap = front.alphaMap;
            let waiting = Boolean(page.record);
            const ink = (cover) => { paintPage(paper, page, cover); map.needsUpdate = true; };
            const cover = Promise.resolve(loadCover(page.record)).then(img => {
                waiting = false;
                if (mine !== wanted) return;
                ink(img);
                onInk();
            });
            // 已經載過的封面會馬上回來，就不先畫空位，避免閃一下
            Promise.resolve().then(() => Promise.resolve()).then(() => { if (waiting && mine === wanted) { ink(null); onInk(); } });
            return cover;
        },
        /** 撕下來了沒：撕下來的上緣是破的 */
        tear(torn) { front.alphaTest = behind.alphaTest = shadow.alphaTest = torn ? TORN : WHOLE; },
        /** bend(s)：離上緣 s（0～1）的地方翹起幾度 */
        shape(bend) {
            const step = PAGE.h / N, half = PAGE.w / 2;
            let z = 0, y = 0;
            for (let i = 0; i <= N; i++) {
                spots.set([-half, y, z, half, y, z], i * 6);
                const angle = bend((i + 0.5) / N);
                z += Math.cos(angle) * step;
                y += Math.sin(angle) * step;
            }
            position.needsUpdate = true;
            a.geometry.computeVertexNormals();
            b.geometry.setAttribute('normal', a.geometry.attributes.normal);
        },
        dispose() {
            a.geometry.dispose();
            b.geometry.dispose();
            map.dispose();
            front.dispose();
            behind.dispose();
            shadow.dispose();
        },
    };
};
