// 頁尾：更新日誌、鍵盤快捷鍵、版權、聯絡方式
import { FIRST_YEAR } from '../utils/dateUtils';

const CONTACT_EMAIL = 'monkeyboy2766@gmail.com';
const thisYear = new Date().getFullYear();
const years = thisYear > FIRST_YEAR ? `${FIRST_YEAR}–${thisYear}` : `${FIRST_YEAR}`;

export const SiteFooter = ({ version, onShowChangelog, onShowShortcuts }) => (
    <footer className="site-footer">
        <div className="site-footer__links">
            <button type="button" onClick={onShowChangelog}>更新日誌 {version}</button>
            <button type="button" className="site-footer__keys" onClick={onShowShortcuts}>鍵盤快捷鍵</button>
            <a href={`mailto:${CONTACT_EMAIL}`}>指正與回饋</a>
        </div>
        <p>© {years} JAZZ 365．音樂與錄音版權屬於各權利人<br />如有任何指正或回饋，歡迎來信和煦人：{CONTACT_EMAIL}</p>
    </footer>
);
