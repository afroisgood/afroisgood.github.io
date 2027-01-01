// 更新日誌，從頁尾打開
import { PaperDialog } from './PaperDialog';

export const ChangelogModal = ({ onClose, entries }) => (
    <PaperDialog title="更新日誌" onClose={onClose}>
        {entries.map(log => (
            <article key={log.version} className="changelog">
                <h3><b>{log.version}</b><span>{log.date.replaceAll('-', '.')}</span></h3>
                <p>{log.content}</p>
            </article>
        ))}
    </PaperDialog>
);
