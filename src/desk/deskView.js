// 書桌的鏡頭和東西擺在哪裡。3D 版和平面版（public/desk 的底圖）共用同一組數字，換的時候才對得起來。
export const DESK_VIEWS = {
    tall: {
        calendar: { z: 0.1, ry: -0.045 },
        pile: { x: -2.1, z: -3.35 }, // 撕下來的那疊，紙的中心
        camera: { at: [0, 13.2, 8.4], to: [0, 0.1, -0.38], fov: 22.5, fit: 0.65 },
    },
    wide: {
        calendar: { z: 0.25, ry: -0.07 },
        pile: { x: -3.55, z: -0.55 },
        camera: { at: [0, 11.3, 7.9], to: [0.1, 0.1, 0.12], fov: 24, fit: 0 },
    },
};

/** 畫面是直的（手機）還是橫的 */
export const isTall = (w, h) => w / h < 1.05;
