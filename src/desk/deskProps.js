// 桌上的東西：木桌、日曆底座、睡著的貓、咖啡、鉛筆、黑膠。都是程式畫的，沒有用到圖檔。
import * as THREE from 'three';
import { between, canvas, coverCanvas, glow, plain, reseed, shade, surface, textCells, textWidth, texture, wood } from '../explore/shop3d/pixels.js';
import { PAGE } from './calendarPage.js';

/** 搭景用的小工具，東西都加在 root 底下 */
export const createKit = (root) => {
    const add = (geo, mat, x, y, z, { parent = root, cast = true, receive = true, rx = 0, ry = 0, rz = 0 } = {}) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, y, z);
        mesh.rotation.set(rx, ry, rz);
        mesh.castShadow = cast;
        mesh.receiveShadow = receive;
        parent.add(mesh);
        return mesh;
    };
    // 貼圖照實際大小鋪，不會因為方塊大小而拉長
    const box = (w, h, d, mat, x, y, z, opts) => {
        const geo = new THREE.BoxGeometry(w, h, d), size = mat.userData.size;
        if (size) {
            const uv = geo.attributes.uv, faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
            for (let i = 0; i < 24; i++) { const [a, b] = faces[i >> 2]; uv.setXY(i, uv.getX(i) * a / size[0], uv.getY(i) * b / size[1]); }
        }
        return add(geo, mat, x, y + h / 2, z, opts);
    };
    const cyl = (top, bottom, h, mat, x, y, z, { seg = 20, mid = false, ...opts } = {}) => add(new THREE.CylinderGeometry(top, bottom, h, seg), mat, x, y + (mid ? 0 : h / 2), z, opts);
    const floor = (w, d, mat) => {
        const geo = new THREE.PlaneGeometry(w, d), [a, b] = mat.userData.size;
        geo.attributes.uv.array.forEach((v, i, all) => { all[i] = v * (i % 2 ? d / b : w / a); });
        return add(geo, mat, 0, 0, 0, { rx: -Math.PI / 2, cast: false });
    };
    const group = (x, y, z, ry = 0, parent = root) => {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.rotation.y = ry;
        parent.add(g);
        return g;
    };
    return { root, add, box, cyl, floor, group };
};

export const deskWood = () => wood('#7d4522', { w: 256, h: 128, plank: 32, gap: 84, roughness: 0.5 });

const cloth = (color) => surface(64, 64, 1.6, rect => {
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) rect(x, y, 1, 1, shade(color, ((x + y) % 2 ? 0.9 : 1.06) * between(0.95, 1.05)), (x + y) % 2 ? 118 : 146);
}, { roughness: 0.95 });

const pageEdges = () => surface(32, 32, 1.4, rect => {
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x += 4) rect(x, y, 4, 1, shade('#eadbb9', (y % 2 ? 0.8 : 1) * between(0.94, 1.03)), y % 2 ? 110 : 150);
});

export const STACK = 0.56; // 還沒撕的那疊有多厚
export const YEAR_CELL = 0.034; // 上緣年份的像素字，一格多大

/** 日曆本體：墨綠布面的底板和上緣、一疊紙。上緣的年份由 setYear 換 */
export const calendarBlock = (kit, x, z, ry) => {
    const g = kit.group(x, 0, z, ry), { w, h } = PAGE, board = cloth('#1f4a3c'), parent = { parent: g };
    kit.box(w + 0.3, 0.1, h + 0.62, board, 0, 0, -0.16, parent);
    kit.box(w, STACK, h, pageEdges(), 0, 0.1, 0, parent);
    kit.box(w + 0.06, STACK + 0.07, 0.4, board, 0, 0.1, -h / 2 - 0.18, parent);
    const gold = glow('#e0b45a', 0.9), size = YEAR_CELL, dot = new THREE.BoxGeometry(size * 1.02, size * 1.02, 0.05);
    const sign = kit.group(0, 0.1 + STACK + 0.075, -h / 2 - 0.3, 0, g);
    sign.rotation.x = -Math.PI / 2;
    const setYear = (year) => {
        sign.clear();
        const text = String(year), width = textWidth(text) * size;
        for (const [a, b] of textCells(text)) kit.add(dot, gold, -width / 2 + (a + 0.5) * size, -b * size, 0, { parent: sign, cast: false });
    };
    return { group: g, sign, setYear };
};

// 蜷著睡的貓：一格一格堆出來。高度和顏色由俯視圖的每一格算
const FUR = { body: '#d07a2a', dark: '#9a4c18', light: '#e89a4a', white: '#f3dfbe', line: '#3a1a12', pink: '#e08a86' };
const catCells = () => {
    const cells = [];
    for (let j = -17; j < 19; j++) for (let i = -21; i < 22; i++) {
        let h = 0, color = null;
        const r = Math.hypot(i / 19, j / 15.5), a = Math.atan2(j / 15.5, i / 19);
        if (r < 1) { // 身體
            h = 3 + 6.5 * Math.sqrt(Math.max(0, 1 - r * r));
            const stripe = Math.sin(a * 7 + 1.2) > 0.62 && r > 0.42 && r < 0.96;
            color = stripe || r < 0.2 ? FUR.dark : FUR.body;
            if (j < -9 && !stripe) color = FUR.light;
        }
        if (a > 0.1 && a < 2.9 && r > 0.78 && r < 1.13) { // 尾巴繞到前面
            h = 4.6;
            color = Math.sin(a * 15) > 0.35 ? FUR.dark : FUR.light;
            if (a < 0.42) color = FUR.white;
        }
        const x = i + 8, y = j - 5, ax = Math.abs(x), q = Math.hypot(x / 8.6, y / 7);
        if (q < 1) { // 頭
            h = q > 0.86 ? 8 : 9 + 2.5 * Math.sqrt(1 - q * q);
            color = FUR.body;
            if (y > 1 && Math.hypot(x / 3.8, (y - 3.6) / 2.4) < 1) color = FUR.white;
            if (y < -2 && (x === 0 || ax === 3)) color = FUR.dark;
            if (q > 0.8 && ax > 5 && y > -1 && y % 2 === 0) color = FUR.dark;
            if ((y === 1 && (ax === 3 || ax === 6)) || (y === 2 && (ax === 4 || ax === 5))) color = FUR.line;
            if (y === 3 && ax < 2) color = FUR.pink;
            if ((y === 4 && x === 0) || (y === 5 && ax === 1)) color = FUR.line;
        }
        for (const ear of [-6, 6]) {
            const ex = Math.abs(x - ear), ey = y + 6;
            if (ey >= -3 && ey <= 1 && ex <= 1 + (ey + 3) * 0.6) { h = 11; color = ex < 1 && ey > -2 ? FUR.pink : FUR.dark; }
        }
        if (color) cells.push([i, j, h, color]);
    }
    return cells;
};
export const sleepingCat = (kit, x, z, size, ry) => {
    const cells = catCells(), at = new THREE.Object3D(), tint = new THREE.Color();
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.95 }), cells.length);
    cells.forEach(([i, j, h, color], n) => {
        const tall = h * size * 0.72;
        at.position.set(i * size, tall / 2, j * size);
        at.scale.set(size * 1.01, tall, size * 1.01);
        at.updateMatrix();
        mesh.setMatrixAt(n, at.matrix);
        mesh.setColorAt(n, tint.set(shade(color, between(0.95, 1.04))));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    kit.group(x, 0, z, ry).add(mesh);
};

export const coffee = (kit, x, z) => {
    const g = kit.group(x, 0, z, 0.5), opts = { parent: g, seg: 20 }, glaze = plain('#2f6a5a', 0.35), wall = glaze.clone();
    wall.side = THREE.DoubleSide;
    kit.cyl(0.62, 0.62, 0.06, plain(shade('#2f6a5a', 0.8), 0.4), 0, 0, 0, opts);
    kit.add(new THREE.CylinderGeometry(0.4, 0.34, 0.62, 20, 1, true), wall, 0, 0.37, 0, { parent: g });
    kit.cyl(0.345, 0.345, 0.02, plain('#2c1408', 0.15), 0, 0.56, 0, opts);
    kit.cyl(0.2, 0.2, 0.012, plain('#7a4520', 0.3), 0.06, 0.575, 0.04, { parent: g, seg: 8 });
    kit.add(new THREE.TorusGeometry(0.17, 0.05, 8, 14), glaze, 0.5, 0.36, 0, { parent: g });
};

export const pencil = (kit, x, z, ry) => {
    const g = kit.group(x, 0.07, z, ry), opts = { parent: g, rz: Math.PI / 2, seg: 6, mid: true }, tip = { ...opts, rz: -Math.PI / 2 };
    kit.cyl(0.065, 0.065, 2.1, plain('#d99a2b', 0.45), 0, 0, 0, opts);
    kit.cyl(0.068, 0.068, 0.16, plain('#b9bcc6', 0.3, 0.8), 1.12, 0, 0, opts);
    kit.cyl(0.065, 0.065, 0.16, plain('#c9576a', 0.8), 1.27, 0, 0, opts);
    kit.cyl(0.064, 0.012, 0.26, plain('#e6c394', 0.8), -1.18, 0, 0, tip);
    kit.cyl(0.02, 0.004, 0.07, plain('#1a1414', 0.6), -1.3, 0, 0, tip);
    for (const part of g.children) part.material.shadowSide = THREE.FrontSide; // 鉛筆太細又貼著桌面，照預設畫法影子只會剩一圈虛線
};

const grooves = (label) => {
    const [c, g] = canvas(128, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
        const r = Math.hypot(x - 63.5, y - 63.5), shine = 0.5 + 0.5 * Math.cos(Math.atan2(y - 63.5, x - 63.5) * 2 - 0.8);
        g.fillStyle = r < 2 ? '#0a0708' : r < 19 ? (r > 17.5 ? '#f0d9a6' : label) : shade(Math.floor(r) % 4 === 0 ? '#2c2428' : '#171216', 0.8 + shine * 1.1);
        g.fillRect(x, y, 1, 1);
    }
    return texture(c);
};
/** 封套和露出來的黑膠；封套是幾何圖樣，不是真的專輯 */
export const recordAndSleeve = (kit) => {
    const sleeve = kit.group(6, 0, 0.9, -0.22);
    kit.box(2.9, 0.05, 2.9, plain('#d8cbb0', 0.9), 0, 0, 0, { parent: sleeve });
    kit.add(new THREE.PlaneGeometry(2.9, 2.9), new THREE.MeshStandardMaterial({ map: texture(coverCanvas(1)), roughness: 0.7 }), 0, 0.055, 0, { parent: sleeve, rx: -Math.PI / 2, cast: false });
    const disc = kit.group(5, 0.07, 1.2, 0.4);
    kit.cyl(1.4, 1.4, 0.04, plain('#120d10', 0.3), 0, 0, 0, { parent: disc, seg: 48 });
    kit.add(new THREE.CircleGeometry(1.4, 48), new THREE.MeshStandardMaterial({ map: grooves('#b23a14'), roughness: 0.32 }), 0, 0.045, 0, { parent: disc, rx: -Math.PI / 2, cast: false });
};

/** 東西放在桌上、貼著桌面的那圈暗影 */
export const contactShadow = (kit, z, w, d) => {
    const [c, g] = canvas(64, 64), fade = g.createRadialGradient(32, 32, 3, 32, 32, 32);
    fade.addColorStop(0, 'rgba(0,0,0,.75)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 64, 64);
    const mat = new THREE.MeshBasicMaterial({ map: texture(c, { soft: true }), transparent: true, depthWrite: false });
    kit.add(new THREE.PlaneGeometry(w, d), mat, 0, 0.012, z, { rx: -Math.PI / 2, cast: false, receive: false });
};

/** 檯燈的光束和空氣裡的灰塵。邊緣平滑時 u.y 會算出一點點負數，要先擋掉：負數開次方有的顯示卡會變成一圈白線 */
export const lampAir = (kit, wide) => {
    const from = new THREE.Vector3(-5.2, 7.5, -3.4), to = new THREE.Vector3(-1, 0, 0);
    const beam = kit.add(new THREE.CylinderGeometry(0.2, 3.2, from.distanceTo(to), 48, 1, true), new THREE.ShaderMaterial({
        uniforms: { c: { value: new THREE.Color('#ffb060') } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 u;varying vec3 n,v;void main(){u=uv;n=normalize(normalMatrix*normal);vec4 p=modelViewMatrix*vec4(position,1.);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
        fragmentShader: 'varying vec2 u;varying vec3 n,v;uniform vec3 c;void main(){float e=pow(abs(dot(normalize(n),normalize(v))),1.6),f=pow(max(u.y,0.),1.4)*(1.-smoothstep(.97,1.,u.y));gl_FragColor=vec4(c*.035*e*f,1.);}',
    }), 0, 0, 0, { cast: false, receive: false });
    beam.position.copy(from).add(to).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), from.clone().sub(to).normalize());
    const n = wide ? 220 : 110, spots = new Float32Array(n * 3);
    reseed(3);
    for (let i = 0; i < n; i++) spots.set([between(-5, 5), between(0.6, 4.5), between(-3.5, 3)], i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(spots, 3));
    kit.root.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: new THREE.Color('#ffcf9a').multiplyScalar(1.6), size: 0.026, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })));
};
