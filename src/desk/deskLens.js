// 鏡頭效果：遠近模糊（像小模型的照片）、檯燈的光暈、四角壓暗。
// 翻頁時少取樣、畫小一點，停下來再補一張細的。
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const pass = (uniforms, fragmentShader) => new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms, fragmentShader, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
}));

export const createLens = (renderer) => {
    const sharp = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    const half = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
    const bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.35, 0.6, 1);
    const shrink = pass({ t: { value: sharp.texture } }, 'varying vec2 u;uniform sampler2D t;void main(){gl_FragColor=vec4(clamp(texture2D(t,u).rgb,0.,20.),1.);}');
    const u = {
        t: { value: sharp.texture }, d: { value: sharp.depthTexture }, h: { value: bloom.renderTargetsHorizontal[0].texture },
        res: { value: new THREE.Vector2(4, 4) }, clip: { value: new THREE.Vector2(1, 90) },
        focus: { value: 15 }, maxR: { value: 4 }, taps: { value: 32 },
    };
    // 對焦距離前後 2 個單位內是清楚的，再遠（或再近）就慢慢糊掉
    const develop = pass(u, `varying vec2 u;uniform sampler2D t,d,h;uniform vec2 res,clip;uniform float focus,maxR;uniform int taps;
        float far(vec2 p){float z=texture2D(d,p).x*2.-1.;return 2.*clip.x*clip.y/(clip.y+clip.x-z*(clip.y-clip.x));}
        float blur(float z){float e=z-focus;return clamp((abs(e)-2.)/(e<0.?5.:6.),0.,1.)*maxR;}
        void main(){
            float z=far(u),own=blur(z),n=1.;vec3 c=min(texture2D(t,u).rgb,8.);
            for(int i=1;i<64;i++){
                if(i>=taps)break;
                float a=float(i)*2.39996,q=sqrt(float(i)/float(taps))*maxR;
                vec2 p=u+vec2(cos(a),sin(a))*q/res;
                float there=far(p),s=blur(there);
                if(there>z)s=min(s,own*2.);
                c+=mix(c/n,min(texture2D(t,p).rgb,8.),smoothstep(q-1.2,q+1.2,s));n+=1.;
            }
            c/=n;c+=texture2D(h,u).rgb;
            c*=1.-smoothstep(.34,.95,length((u-.5)*vec2(1.05,1.)))*.9;
            gl_FragColor=vec4(c,1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }`);

    return {
        /** taps：模糊取樣幾次；samples：邊緣平滑 */
        resize(w, h, { taps, samples }) {
            if (sharp.samples !== samples) { sharp.samples = samples; sharp.dispose(); }
            sharp.setSize(w, h);
            half.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
            bloom.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
            u.res.value.set(w, h);
            u.maxR.value = 0.009 * Math.max(h, w * 0.6);
            u.taps.value = taps;
        },
        draw(scene, camera, focus) {
            u.clip.value.set(camera.near, camera.far);
            u.focus.value = focus;
            renderer.setRenderTarget(sharp);
            renderer.clear();
            renderer.render(scene, camera);
            renderer.setRenderTarget(half);
            shrink.render(renderer);
            bloom.render(renderer, null, half, 0, false);
            renderer.setRenderTarget(null);
            develop.render(renderer);
        },
        dispose() {
            for (const it of [sharp, half, bloom]) it.dispose();
            sharp.depthTexture.dispose();
            for (const quad of [shrink, develop]) { quad.material.dispose(); quad.dispose(); }
        },
    };
};
