// 在日曆上往上推翻到後一天、往下拉翻回前一天（左右滑也可以）。
// 只有從日曆上開始、而且那個方向真的有紙可以翻時才接手，其他時候手指照常捲頁面。
import { useEffect, useRef } from 'react';

const DECIDE = 8;    // 移動幾點之後決定是不是在翻
const FULL = 240;    // 推多遠算掀到底
const COMMIT = 0.28; // 放開時超過這個比例就翻過去
const FLICK = 0.5;   // 或是甩得夠快（點／毫秒）

/**
 * on：{ over(x, y) 在不在日曆上, can(step) 能不能翻, begin(step), move(k), end(commit, step) }
 * step：1 後一天、-1 前一天；k：0～1
 */
export const useCalendarDrag = (ref, on) => {
    const latest = useRef(on);
    useEffect(() => { latest.current = on; });

    useEffect(() => {
        const box = ref.current;
        let drag = null;

        const start = (x, y) => {
            const r = box.getBoundingClientRect();
            drag = latest.current.over(x - r.left, y - r.top) ? { x, y, t: performance.now(), step: 0, k: 0, speed: 0 } : null;
        };
        // 回傳 true 表示這個手勢由日曆接手，頁面不要捲動
        const move = (x, y) => {
            if (!drag) return false;
            const dx = x - drag.x, dy = y - drag.y, now = performance.now();
            if (!drag.step) {
                if (!dx && !dy) return false;
                const across = Math.abs(dx) > Math.abs(dy), step = (across ? dx : dy) < 0 ? 1 : -1;
                if (!latest.current.can(step)) { drag = null; return false; }
                // 還沒動夠就先不掀紙，但從第一下就要擋住捲動：iPhone 一旦開始捲，後面就擋不下來了
                if (Math.max(Math.abs(dx), Math.abs(dy)) < DECIDE) return true;
                Object.assign(drag, { step, across, last: 0, at: now });
                latest.current.begin(step);
            }
            const far = Math.max(0, -(drag.across ? dx : dy) * drag.step);
            if (now > drag.at) { drag.speed = (far - drag.last) / (now - drag.at); drag.last = far; drag.at = now; }
            drag.k = Math.min(1, far / FULL);
            latest.current.move(drag.k);
            return true;
        };
        const end = (cancelled) => {
            if (drag?.step) latest.current.end(!cancelled && (drag.k > COMMIT || drag.speed > FLICK), drag.step);
            drag = null;
        };

        const onTouchStart = (e) => { if (e.touches.length === 1 && !e.target.closest('button, a')) start(e.touches[0].clientX, e.touches[0].clientY); else end(true); };
        const onTouchMove = (e) => { if (move(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault(); };
        const onTouchEnd = () => end(false);
        const onTouchCancel = () => end(true);
        const onPointerDown = (e) => {
            if (e.pointerType === 'touch' || e.button !== 0 || e.target.closest('button, a')) return;
            start(e.clientX, e.clientY);
            if (drag) { e.preventDefault(); box.setPointerCapture(e.pointerId); }
        };
        const onPointerMove = (e) => {
            if (e.pointerType === 'touch') return;
            if (drag) { move(e.clientX, e.clientY); return; }
            const r = box.getBoundingClientRect();
            box.style.cursor = latest.current.over(e.clientX - r.left, e.clientY - r.top) ? 'grab' : '';
        };
        const onPointerUp = (e) => { if (e.pointerType !== 'touch') end(false); };

        const events = [
            ['touchstart', onTouchStart, { passive: true }], ['touchmove', onTouchMove, { passive: false }], ['touchend', onTouchEnd], ['touchcancel', onTouchCancel],
            ['pointerdown', onPointerDown], ['pointermove', onPointerMove], ['pointerup', onPointerUp], ['pointercancel', onPointerUp],
        ];
        events.forEach(e => box.addEventListener(...e));
        return () => events.forEach(([type, fn]) => box.removeEventListener(type, fn));
    }, [ref]);
};
