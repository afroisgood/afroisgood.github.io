// 紙上緣撕過的斷口：後面一層是露出來的白色紙纖維，前面一層是紙。放在紙的正上方，寬度跟著紙
import { useMemo } from 'react';
import { fibreWidth, tearDepth } from '../desk/tornEdge';

const H = 100; // 圖的高度，CSS 再壓成實際高度

/** span：這張紙有幾張日曆紙那麼寬，紙越寬斷口越長，鋸齒才不會被拉長 */
export const TornEdge = ({ seed, span = 1, className = '' }) => {
    const [fibre, paper] = useMemo(() => {
        const n = Math.round(160 * span), xs = Array.from({ length: n + 1 }, (_, i) => i / n);
        const line = (depth) => `M0 ${H}L${xs.map(x => `${(x * 1000).toFixed(1)} ${depth(x * span).toFixed(1)}`).join('L')}L1000 ${H}Z`;
        const edge = (x) => tearDepth(x, seed) * H * 0.72;
        return [line(edge), line(x => edge(x) + fibreWidth(x, seed) * H * 0.26)];
    }, [seed, span]);
    return (
        <svg className={`torn-edge ${className}`} viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <path d={fibre} className="torn-edge__fibre" />
            <path d={paper} fill="currentColor" />
        </svg>
    );
};

/** 大張的紙：後面還疊著一張，兩張的斷口不一樣 */
export const SheetEdge = () => (
    <>
        <TornEdge seed={45} span={3} className="torn-edge--under" />
        <TornEdge seed={16} span={3} />
    </>
);
