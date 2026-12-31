// 店面畫好之後的最後一步：光暈、上下失焦、暗角、調色，全部在一次全畫面的計算裡完成。
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const flat = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
// 有些顯示卡會在個別像素算出 NaN 或無限大，光暈會把它暈成一整片黑：遇到就丟掉
const good = 'bool bad(float v){return (floatBitsToUint(v)&0x7f800000u)==0x7f800000u||abs(v)>1000.;}bool bad(vec3 c){return bad(c.r)||bad(c.g)||bad(c.b);}vec4 get(sampler2D t,ivec2 p){vec3 c=texelFetch(t,clamp(p,ivec2(0),textureSize(t,0)-1),0).rgb;return bad(c)?vec4(0.):vec4(clamp(c,0.,48.),1.);}';

export const createScreen = (renderer, samples) => {
  const half = { type: THREE.HalfFloatType }, shop = new THREE.WebGLRenderTarget(4, 4, { ...half, samples }), small = new THREE.WebGLRenderTarget(2, 2, { ...half, depthBuffer: false });
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .4, .4, .95), halo = bloom.renderTargetsHorizontal[0].texture;
  const mat = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader: flat, fragmentShader: good + fragmentShader, depthTest: false, depthWrite: false });
  // 光暈本來就是糊的，用縮小一半的圖來算就好
  const shrink = new FullScreenQuad(mat({ shop: { value: shop.texture } }, 'uniform sampler2D shop;void main(){ivec2 p=ivec2(gl_FragCoord.xy)*2;vec4 c=get(shop,p)+get(shop,p+ivec2(1,0))+get(shop,p+ivec2(0,1))+get(shop,p+ivec2(1,1));gl_FragColor=vec4(c.rgb/max(c.a,1.),1.);}'));
  const U = { shop: { value: shop.texture }, halo: { value: halo }, res: { value: new THREE.Vector2(4, 4) }, fancy: { value: 1 } };
  // 移軸模糊：上下兩端失焦，看起來像小模型
  const last = new FullScreenQuad(mat(U, `varying vec2 u;uniform sampler2D shop,halo;uniform vec2 res;uniform float fancy;
    void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 g=get(shop,p);for(int r=1;r<=4&&g.a<.5;r++)g=get(shop,p+ivec2(r,0))+get(shop,p-ivec2(r,0))+get(shop,p+ivec2(0,r))+get(shop,p-ivec2(0,r));vec3 c=g.a>0.?g.rgb/g.a:vec3(0.);
    float r=smoothstep(.24,.66,abs(u.y-.5))*res.y*.010*fancy;
    if(r>.4){vec3 s=c;float n=1.;for(int i=1;i<16;i++){float a=float(i)*2.39996,q=sqrt(float(i)/16.)*r;vec3 t=texture2D(shop,u+vec2(cos(a),sin(a))*q/res).rgb;if(!bad(t)){s+=clamp(t,0.,6.);n+=1.;}}c=s/n;}
    c+=texture2D(halo,u).rgb*fancy;vec2 v=(u-.5)*vec2(1.05,1.);c*=1.-smoothstep(.36,.9,length(v))*.7;gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`));
  return {
    shop,
    get plain() { return !U.fancy.value; }, set plain(v) { U.fancy.value = v ? 0 : 1; },
    resize: (w, h, n) => { if (shop.samples !== n) { shop.samples = n; shop.dispose(); } shop.setSize(w, h); const a = Math.ceil(w / 2), b = Math.ceil(h / 2); small.setSize(a, b); bloom.setSize(a, b); U.res.value.set(w, h); },
    draw: (scene, camera) => {
      renderer.setRenderTarget(shop); renderer.clear(); renderer.render(scene, camera);
      if (U.fancy.value) { renderer.setRenderTarget(small); shrink.render(renderer); bloom.render(renderer, null, small, 0, false); }
      renderer.setRenderTarget(null); last.render(renderer);
    },
    dispose: () => { [shop, small, bloom, shrink.material, shrink, last.material, last].forEach(x => x.dispose()); },
  };
};
