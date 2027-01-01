// 把專輯補充拆成一段一段：大多是「註1：標題」換行接內文，但也有沒編號、沒標題、整篇只有一段的。
const HEAD = /^註\s*(\d*)\s*[：:]\s*(.*)$/;
const HEADING_MAX = 70; // 「註：」後面接這麼長的就是內文，不是標題

/** → [{ heading, paragraphs }]，沒有標題的 heading 是空字串 */
export const parseAlbumNotes = (text) => {
    const sections = [];
    for (const line of (text ?? '').split('\n').map(l => l.trim()).filter(Boolean)) {
        const head = line.match(HEAD);
        if (head) {
            const rest = head[2].trim(), isHeading = rest.length <= HEADING_MAX;
            sections.push({ heading: isHeading ? rest : '', paragraphs: isHeading ? [] : [rest] });
        } else {
            if (!sections.length) sections.push({ heading: '', paragraphs: [] });
            sections.at(-1).paragraphs.push(line);
        }
    }
    // 只有標題、沒有內文的「註：……」其實是一句話的補充
    return sections
        .map(s => (s.paragraphs.length || !s.heading ? s : { heading: '', paragraphs: [s.heading] }))
        .filter(s => s.paragraphs.length);
};
