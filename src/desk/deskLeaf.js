// 一張會彎的日曆紙：上緣固定，從下緣往後翻。正反兩面共用同一組頂點。
import * as THREE from 'three';
import { PAGE, createPageCanvas, paintPage } from './calendarPage.js';

const N = 30; // 從上緣到下緣分幾段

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

export const createLeaf = (backMaterial) => {
    const spots = new Float32Array((N + 1) * 2 * 3), position = new THREE.BufferAttribute(spots, 3);
    const paper = createPageCanvas(), map = new THREE.CanvasTexture(paper[0]);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const front = new THREE.MeshStandardMaterial({ map, roughness: 0.86 });
    const shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    const group = new THREE.Group();
    const side = (uv, material) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', position);
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(INDEX);
        const mesh = new THREE.Mesh(geo, material);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false; // 頂點一直在動，不用算看不看得到
        mesh.customDepthMaterial = shadow;
        group.add(mesh);
        return mesh;
    };
    const a = side(uvOf(false), front), b = side(uvOf(true), backMaterial);
    let wanted = 0;
    return {
        group,
        /** 印上某一天。封面還沒載到先留空位，載到了再補印，印好呼叫 onInk */
        print(page, loadCover, onInk) {
            const mine = ++wanted;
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
            shadow.dispose();
        },
    };
};
