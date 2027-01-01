// 離開唱盤畫面後，貼在底部的播放列
import { IconPause, IconPlay, IconTurntable, IconX } from './Icons';
import { Cover } from './Cover';

export const MiniPlayer = ({ record, playing, onToggle, onOpen, onClose }) => (
    <div className="mini-player" role="region" aria-label="正在播放">
        <button type="button" className="mini-player__record" aria-label={`回到唱盤：${record.artist}《${record.album}》`} onClick={onOpen}>
            <span className={`mini-player__disc ${playing ? 'animate-spin-vinyl' : ''}`}><Cover record={record} lazy={false} /></span>
            <span className="mini-player__text">
                <strong>{record.album}</strong>
                <span>{record.artist}</span>
            </span>
        </button>
        <button type="button" aria-label={playing ? '暫停' : '播放'} title={playing ? '暫停' : '播放'} onClick={onToggle}>{playing ? <IconPause size={16} /> : <IconPlay size={16} />}</button>
        <button type="button" aria-label="回到唱盤" title="回到唱盤" onClick={onOpen}><IconTurntable size={18} /></button>
        <button type="button" aria-label="關閉播放器" title="關閉播放器" onClick={onClose}><IconX size={18} /></button>
    </div>
);
