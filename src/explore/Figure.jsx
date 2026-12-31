// 3D 版的人物用在一般畫面上（選角色、店長的對話框）：跟店裡走動的是同一張圖
import { guest, keeperFrames } from './shop3d/figures';

const cache = new Map();

// who 是角色 id 或 'keeper'；frame 是走路的 0～3 格
const figureSrc = (who, frame) => {
    const key = who + frame;
    if (!cache.has(key)) cache.set(key, (who === 'keeper' ? keeperFrames().a : guest(who, 'front', frame)).toDataURL());
    return cache.get(key);
};

export const Figure = ({ who, frame = 0, scale = 3, style }) => (
    <img
        src={figureSrc(who, frame)}
        alt=""
        draggable={false}
        // 尺寸寫在 style 裡：只寫 width／height 屬性會被全站的 img { height: auto } 蓋掉，放進有固定高度的框就被壓扁
        style={{ width: 32 * scale, height: 48 * scale, display: 'block', flex: 'none', maxWidth: 'none', imageRendering: 'pixelated', ...style }}
    />
);
