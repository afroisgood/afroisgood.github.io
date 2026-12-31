// 唱片行的唱片櫃：從已公開的每日推薦排出來。
// 由門口往裡走（櫃台在門口）：新進唱片 → 店長精選 → 盲抽箱 → 今年各月份（越往裡越早）→ 往年（一年一櫃，越往裡越早）。
// 每個櫃子帶 section：'front' 是門口那三櫃，其餘是年份；店裡依 section 分區、掛年份招牌。
// 往年收成一櫃，走道才不會一年比一年長；翻的時候可以按月份跳（months）。

const MONTH_LABELS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

/** "2026-10-29" → "2026.10.29 THU" */
export const formatRecordDate = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return `${y}.${String(m).padStart(2, '0')}.${String(d).padStart(2, '0')} ${WEEKDAYS[new Date(y, m - 1, d).getDay()]}`;
};

export const getYouTubeId = (url) => {
    const match = url?.match(/^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/);
    return match && match[2].length === 11 ? match[2] : null;
};

export const coverSrc = (record) => {
    if (record.imageUrl) return record.imageUrl;
    const yt = getYouTubeId(record.youtube);
    return yt ? `https://img.youtube.com/vi/${yt}/hqdefault.jpg` : null;
};

/** 所有唱片，由新到舊 */
export const sortNewestFirst = (data) => Object.keys(data).sort().reverse().map(date => ({ ...data[date], date }));

const monthCrate = (ym, records) => {
    const [year, month] = ym.split('-').map(Number);
    return {
        id: 'm-' + ym,
        section: String(year),
        label: MONTH_LABELS[month - 1],
        sub: String(year),
        title: `${year} 年 ${month} 月`,
        desc: '照日期排，從 1 號開始翻',
        records,
    };
};

export const buildCrates = (data) => {
    const newestFirst = sortNewestFirst(data);
    if (newestFirst.length === 0) return [];

    const crates = [
        { id: 'new', section: 'front', label: 'NEW', sub: 'IN', title: '新進唱片', desc: '最近七天的推薦', records: newestFirst.slice(0, 7) },
    ];

    // 店長精選由網站主人在後台逐張勾選（staffPick）
    const picks = newestFirst.filter(r => r.staffPick);
    if (picks.length) {
        crates.push({ id: 'picks', section: 'front', label: 'PICK', sub: 'STAFF', title: '店長精選', desc: '店長親手挑的唱片', records: picks });
    }

    // 盲抽箱排第三個（沒有店長精選時就是第二個），一進門就找得到
    crates.push({ id: 'random', section: 'front', label: '???', sub: 'LUCKY', title: '盲抽箱', desc: '每次打開都重新洗牌', records: newestFirst, shuffle: true });

    const byMonth = new Map();
    newestFirst.forEach(r => {
        const ym = r.date.slice(0, 7);
        if (!byMonth.has(ym)) byMonth.set(ym, []);
        byMonth.get(ym).push(r);
    });
    const thisYear = newestFirst[0].date.slice(0, 4);
    const pastYears = new Map(); // year → 由舊到新
    byMonth.forEach((records, ym) => {
        const year = Number(ym.slice(0, 4));
        const oldestFirst = records.slice().reverse();
        if (String(year) !== thisYear) {
            if (!pastYears.has(year)) pastYears.set(year, []);
            pastYears.get(year).unshift(...oldestFirst); // byMonth 由新到舊，往前插才會由舊到新
            return;
        }
        crates.push(monthCrate(ym, oldestFirst));
    });
    pastYears.forEach((records, year) => {
        const months = [];
        records.forEach((r, i) => {
            const m = Number(r.date.slice(5, 7));
            if (months.at(-1)?.month !== m) months.push({ month: m, label: MONTH_LABELS[m - 1], start: i });
        });
        crates.push({
            id: 'y-' + year,
            section: String(year),
            label: String(year),
            sub: 'ARCHIVE',
            title: `${year} 年`,
            desc: '這一年的唱片都在這櫃，可以按月份跳著翻',
            records,
            months,
        });
    });

    return crates;
};

/** 櫃子分成幾區（門口三櫃、各年份），店內導覽和年份招牌用：[{ id, label, title, first, last }]，first／last 是櫃子索引 */
export const crateSections = (crates) => {
    const sections = [];
    crates.forEach((crate, i) => {
        const last = sections.at(-1);
        if (last?.id === crate.section) { last.last = i; return; }
        const isFront = crate.section === 'front';
        sections.push({
            id: crate.section,
            label: isFront ? 'FRONT' : crate.section,
            title: isFront ? '門口精選' : `${crate.section} 年`,
            first: i,
            last: i,
        });
    });
    return sections;
};

/**
 * 3D 版用：分成幾間房。店面是門口精選和今年各月份；往年一年一間，照樣一個月一箱。
 * 由新到舊：[{ id, title, label, count, crates, sections, newer, older }]，newer／older 是隔壁房間的 id，沒有就是 null。
 */
export const buildRooms = (data) => {
    const crates = buildCrates(data);
    if (crates.length === 0) return [];
    const isPast = (crate) => crate.id.startsWith('y-');
    const rooms = [
        { id: 'shop', title: '店面', label: 'SHOP', crates: crates.filter(c => !isPast(c)) },
        ...crates.filter(isPast).map(past => ({
            id: past.section,
            title: past.title,
            label: past.section,
            // 跟店面一樣，越裡面越早：十二月在前、一月在後
            crates: past.months.map((m, i) => monthCrate(
                `${past.section}-${String(m.month).padStart(2, '0')}`,
                past.records.slice(m.start, past.months[i + 1]?.start),
            )).reverse(),
        })),
    ];
    return rooms.map((room, i) => ({
        ...room,
        count: room.crates.reduce((n, c) => n + (c.section === 'front' ? 0 : c.records.length), 0),
        sections: crateSections(room.crates),
        newer: rooms[i - 1]?.id ?? null,
        older: rooms[i + 1]?.id ?? null,
    }));
};

export const shuffled = (list) => {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
};
