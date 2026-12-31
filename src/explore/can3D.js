// 這台裝置能不能用 3D 版的唱片行：要有 WebGL2，而且是真的顯示卡在畫。
// 沒有顯示卡、用處理器硬算的（SwiftShader、llvmpipe、Windows 的 Basic Render）會很卡，直接用平面版
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

let answer = null;

export const can3D = () => {
    if (answer !== null) return answer;
    try {
        const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
        const info = gl?.getExtension('WEBGL_debug_renderer_info');
        const name = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
        answer = Boolean(gl) && !SOFTWARE.test(name);
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
        answer = false;
    }
    return answer;
};
