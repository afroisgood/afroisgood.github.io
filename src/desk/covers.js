// 貼在 3D 日曆上的封面。封面放在 Discogs 等外站，瀏覽器不讓網頁把外站的圖貼進 3D，
// 所以部署時先做好一份放在同網域（scripts/build-cover-pixels.mjs 的 cover-desk/）。
// 沒有的時候（開發模式、每天早上 7 點剛公開但還沒部署完的那幾分鐘）試著直接讀原圖，也不行就回 null。
const cache = new Map();

const load = (src, cors) => new Promise(resolve => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
});

/** record：{ date, imageUrl }；回傳畫得進畫布的圖，沒有就 null */
export const loadDeskCover = (record) => {
    if (!record) return Promise.resolve(null);
    const id = record.date + record.imageUrl;
    if (!cache.has(id)) {
        cache.set(id, load(`/cover-desk/${record.date}.webp`)
            .then(img => img ?? (record.imageUrl ? load(record.imageUrl, true) : null)));
    }
    return cache.get(id);
};
