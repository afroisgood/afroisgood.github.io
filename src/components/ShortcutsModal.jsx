// 鍵盤快捷鍵說明，從頁尾打開
import { PaperDialog } from './PaperDialog';

const SHORTCUTS = [
    ['←', '翻回前一天'],
    ['→', '翻到後一天'],
    ['Space', '播放／暫停（唱片在唱盤上時）'],
    ['Esc', '關閉視窗、關掉播放器'],
];

export const ShortcutsModal = ({ onClose }) => (
    <PaperDialog title="鍵盤快捷鍵" onClose={onClose}>
        <dl className="shortcuts">
            {SHORTCUTS.map(([key, label]) => <div key={key}><dt><kbd>{key}</kbd></dt><dd>{label}</dd></div>)}
        </dl>
    </PaperDialog>
);
