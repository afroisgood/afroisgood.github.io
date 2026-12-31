// 把 figures.js 畫好的人物像紙片一樣立在店裡，一直面向鏡頭。
import * as THREE from 'three';
import { texture } from './pixels.js';

const LEAN = -.14; // 往後仰一點，從上面看才不會太扁

/** 立在場景裡的紙片人。show(格名) 換動作、setFrames 換角色；seeThrough 是被擋住也看得到身影 */
export const createActor = (scene, frames, w, h, seeThrough = false) => {
  let maps = {}, now = null;
  const mat = new THREE.MeshStandardMaterial({ emissive: '#ffffff', emissiveIntensity: .22, alphaTest: .5, roughness: 1, side: THREE.DoubleSide });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: .5 });
  const geo = new THREE.PlaneGeometry(w, h); geo.translate(0, h / 2, 0); for (let i = 0; i < 4; i++) geo.attributes.normal.setXYZ(i, 0, .55, .835);
  const mesh = new THREE.Mesh(geo, mat); mesh.rotation.order = 'YXZ'; mesh.rotation.x = LEAN; mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = depth; mesh.userData.live = true; scene.add(mesh);
  // 被木箱擋住的部分畫成淡淡的身影，才不會找不到自己
  const ghost = seeThrough ? new THREE.MeshBasicMaterial({ color: '#c9a27a', transparent: true, opacity: .5, alphaTest: .2, depthFunc: THREE.GreaterDepth, depthWrite: false, side: THREE.DoubleSide }) : null;
  if (ghost) { const g = new THREE.Mesh(geo, ghost); g.renderOrder = 9; mesh.add(g); }
  const show = k => { if (now === k) return; now = k; mat.map = mat.emissiveMap = depth.map = maps[k]; if (ghost) ghost.map = maps[k]; };
  const drop = () => Object.values(maps).forEach(t => t.dispose());
  const setFrames = next => { drop(); maps = Object.fromEntries(Object.entries(next).map(([k, c]) => [k, texture(c)])); const k = now && maps[now] ? now : Object.keys(maps)[0]; now = null; show(k); };
  setFrames(frames);
  // 先把每個動作的圖交給顯示卡，第一次轉身才不會頓
  return { mesh, show, setFrames, warm: r => Object.values(maps).forEach(t => r.initTexture(t)), dispose: () => { drop(); geo.dispose(); mat.dispose(); depth.dispose(); ghost?.dispose(); } };
};
