// src/components/AdminRowsField.jsx
// 後台的多列欄位（單字、文法）：一列一張卡片，可以逐列新增、移除；整列空白的存檔時會自動略過
import { inputCls } from '../utils/adminStyles';

// columns：[{ key, label, placeholder, wide, multiline, clears }]；clears：改這欄時要一起清空的欄位；renderActions(列, 第幾列)：放在「移除這列」旁邊的按鈕
export const AdminRowsField = ({ title, rows, columns, onChange, renderActions }) => {
    const emptyRow = Object.fromEntries(columns.map(c => [c.key, '']));
    const update = (index, { key, clears }, value) => onChange(rows.map((row, i) => (
        i === index ? { ...row, ...(clears ? { [clears]: '' } : {}), [key]: value } : row
    )));

    return (
        <fieldset className="mb-5">
            <legend className="text-zinc-400 text-[10px] tracking-[0.2em] uppercase font-bold mb-2">
                {title}{rows.length > 0 && <span className="ml-2 text-zinc-500 font-mono">{rows.length}</span>}
            </legend>
            {rows.map((row, i) => (
                <div key={i} className="mb-2 p-3 bg-zinc-950/50 border border-zinc-800 rounded-sm">
                    <div className="grid grid-cols-2 gap-2">
                        {columns.map((column) => {
                            const { key, label, placeholder, wide, multiline } = column;
                            const Input = multiline ? 'textarea' : 'input';
                            return (
                                <Input
                                    key={key}
                                    {...(multiline ? { rows: 2 } : { type: 'text' })}
                                    aria-label={`${title}第 ${i + 1} 列：${label}`}
                                    value={row[key] ?? ''}
                                    onChange={e => update(i, column, e.target.value)}
                                    placeholder={placeholder}
                                    className={inputCls + (wide ? ' col-span-2' : '') + (multiline ? ' resize-y' : '')}
                                />
                            );
                        })}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                        {renderActions?.(row, i)}
                        <button
                            type="button"
                            onClick={() => onChange(rows.filter((_, j) => j !== i))}
                            className="ml-auto text-zinc-500 hover:text-red-400 text-[11px] transition-colors"
                        >
                            移除這列
                        </button>
                    </div>
                </div>
            ))}
            <button
                type="button"
                onClick={() => onChange([...rows, emptyRow])}
                className="w-full border border-dashed border-zinc-700 text-zinc-400 text-xs py-2 rounded-sm hover:border-amber-500 hover:text-amber-400 transition-colors"
            >
                + 新增{title}
            </button>
        </fieldset>
    );
};
