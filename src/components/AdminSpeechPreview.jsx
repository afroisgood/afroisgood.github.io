// src/components/AdminSpeechPreview.jsx
// 後台單字、文法每一列的試聽按鈕。items：{ 單字: { text, … }, 例句: { text } }，沒填的是 null
export const AdminSpeechPreview = ({ id, items, speech }) => (
    <>
        {Object.entries(items).map(([label, item]) => {
            const buttonId = `${id}-${label}`;
            const speaking = speech.speakingId === buttonId;
            return item && (
                <button
                    key={label}
                    type="button"
                    onClick={() => speech.toggle(buttonId, item)}
                    className={'text-[11px] transition-colors ' + (speaking ? 'text-amber-400' : 'text-zinc-400 hover:text-amber-400')}
                >
                    {speaking ? '■ 停止' : `▶ 試聽${label}`}
                </button>
            );
        })}
        {speech.failure?.id.startsWith(id + '-') && <span role="alert" className="text-red-400 text-[11px]">{speech.failure.reason}</span>}
    </>
);
