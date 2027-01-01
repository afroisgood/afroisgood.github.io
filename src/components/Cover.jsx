// 專輯封面：先用部署時做好的同網域小圖，沒有就用原圖、YouTube 縮圖，都不行就顯示圖樣
import { useMemo, useState } from 'react';
import { getYouTubeId } from '../utils/youtube';
import { coverCanvas, patternOf } from '../explore/shop3d/draw';

const patterns = new Map();
const patternImage = (record) => {
    const n = patternOf(record);
    if (!patterns.has(n)) patterns.set(n, coverCanvas(n).toDataURL());
    return patterns.get(n);
};

/** record：{ date, imageUrl, youtube } */
export const Cover = ({ record, alt = '', className = '', lazy = true }) => {
    const sources = useMemo(() => {
        const youtubeId = getYouTubeId(record.youtube);
        return [
            `/cover-desk/${record.date}.webp`,
            record.imageUrl,
            youtubeId && `https://img.youtube.com/vi/${youtubeId}/hqdefault.jpg`,
        ].filter(Boolean);
    }, [record.date, record.imageUrl, record.youtube]);
    const [failed, setFailed] = useState({ of: sources, n: 0 });
    const n = failed.of === sources ? failed.n : 0;
    return (
        <img
            src={sources[n] ?? patternImage(record)}
            alt={alt}
            loading={lazy ? 'lazy' : undefined}
            className={className}
            onError={() => setFailed({ of: sources, n: n + 1 })}
        />
    );
};
