// 把不會動、材質一樣的零件併成一塊，顯示卡一次畫完：店裡有上千個小零件，不合併會卡。
// 標了 userData.live 的（人物、唱盤、會升降的唱片…）和它底下的東西保持獨立。
import * as THREE from 'three';

const plainKey = m => m.isMeshStandardMaterial && !m.map && !m.normalMap && !m.transparent && !m.emissive.getHex() && `素${m.roughness}/${m.metalness}/${m.side}`;

/** 合併 root 底下的零件；shared 是整間店共用的素色材質表 */
export const bake = (root, shared) => {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert(), matrix = new THREE.Matrix4(), bins = new Map(), gone = [];
  const visit = o => {
    if (o !== root && o.userData.live) return;
    if (o.isMesh) take(o);
    o.children.forEach(visit);
  };
  const take = o => {
    const mats = [].concat(o.material), geo = o.geometry.clone().applyMatrix4(matrix.multiplyMatrices(inverse, o.matrixWorld)), index = geo.index.array;
    for (const part of Array.isArray(o.material) ? geo.groups : [{ start: 0, count: index.length, materialIndex: 0 }]) {
      const m = mats[part.materialIndex], bare = plainKey(m), key = [bare || m.uuid, o.castShadow, o.receiveShadow, o.renderOrder].join('|');
      let bin = bins.get(key);
      if (!bin) {
        let mat = m;
        if (bare) { mat = shared.get(bare); if (!mat) { mat = m.clone(); mat.color.set('#ffffff'); mat.vertexColors = true; shared.set(bare, mat); } } // 素色的：顏色寫進頂點，不同顏色也能併在一起
        bins.set(key, bin = { mat, bare, order: o.renderOrder, cast: o.castShadow, receive: o.receiveShadow, position: [], normal: [], uv: [], color: [], index: [] });
      }
      const seen = new Map(), { position: P, normal: N, uv: U } = geo.attributes;
      for (let i = part.start; i < part.start + part.count; i++) {
        const v = index[i]; let k = seen.get(v);
        if (k === undefined) { k = bin.position.length / 3; seen.set(v, k); bin.position.push(P.getX(v), P.getY(v), P.getZ(v)); bin.normal.push(N.getX(v), N.getY(v), N.getZ(v)); bin.uv.push(U.getX(v), U.getY(v)); if (bare) bin.color.push(m.color.r, m.color.g, m.color.b); }
        bin.index.push(k);
      }
    }
    geo.dispose(); gone.push(o);
  };
  visit(root);
  gone.forEach(o => { o.removeFromParent(); o.geometry.dispose(); });
  for (const b of bins.values()) {
    const g = new THREE.BufferGeometry();
    for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ...(b.bare ? [['color', 3]] : [])]) g.setAttribute(k, new THREE.Float32BufferAttribute(b[k], n));
    g.setIndex(b.index);
    const m = new THREE.Mesh(g, b.mat); m.castShadow = b.cast; m.receiveShadow = b.receive; m.renderOrder = b.order; root.add(m);
  }
};
