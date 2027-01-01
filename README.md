# JAZZ 365 | Daily Jazz Almanac

每天一張爵士唱片推薦，365 天不間斷。
Daily Jazz Almanac — a retro-flavored web almanac for jazz lovers.

🔗 **[jazzcalender365.com](https://jazzcalender365.com)**

---

## 功能特色

- **桌上的小日曆** — 單日頁是木桌上的一本日曆（three.js），進站時從六天前翻到今天；可以用手推著紙翻頁，跑不動 3D 的裝置自動換成平面版
- **去年的今天** — 每一天都連到前一年同一天的推薦
- **唱片牆** — 一個月的封面排成一面牆
- **唱片行** — 走進店裡翻唱片；單日頁按「放上唱盤」也是到這裡播放（YouTube 播放器）
- **鍵盤快捷鍵** — `← →` 切換日期、`Space` 播放暫停、`Esc` 關閉
- **搜尋** — 依樂手、專輯或日期搜尋所有年份的推薦
- **隨機一聽** — 隨機跳到任一有推薦的日子
- **每日分享頁** — 分享連結 `/2026/10/23/` 帶有當天封面的 LINE／Facebook 預覽，點開後回到主站那一天
- **行動版最佳化** — 底部導覽列、迷你播放器
- **後台管理介面** — 內建 Admin Panel 管理音樂資料（`#admin`）
- **受邀讀者** — 登入後，單日頁多出日曆原文、翻譯、單字（含日文重音）和文法，可以聽發音

---

## 技術架構

| 項目 | 版本 |
|------|------|
| React | 19 |
| Vite | 7 |
| Tailwind CSS | 3 |
| 部署 | GitHub Pages + GitHub Actions |
| 後台服務 | Cloudflare Worker（`admin-worker/`） |

資料來源：`public/data/`，每年一個檔案（`2026.json`、`2027.json`…），更新日誌另存 `changelog.json`。前台看到哪一年才載入哪一年。
`public/accents/` 是後台查單字重音用的字典，由 `scripts/build-accents.py` 產生，資料來源與授權見裡面的 `LICENSE.txt`。
不公開的內容（日曆原文、單字、文法、讀者帳號）存在 Cloudflare D1，由後台服務驗證身分後才回傳。

---

## 本地開發

```bash
npm install
npm run dev
```

## 部署

```bash
npm run build
git add .
git commit -m "你的更新說明"
bash deploy.sh
```

> `deploy.sh` 會先拉取 GitHub 上的最新版本（包含後台存的資料、在 GitHub 上合併的 PR）再推送，
> 不會強制覆蓋遠端；若本地與遠端有衝突，腳本會停下來，請手動解決後再執行一次。

---

## 專案結構

```
src/
├── App.jsx                 # 主程式、狀態管理、鍵盤快捷鍵
├── components/
│   ├── DayPage.jsx         # 單日頁
│   ├── MonthWall.jsx       # 唱片牆
│   ├── SiteHeader.jsx      # 頁首、分頁、登入按鈕；手機的底部導覽列
│   ├── MiniPlayer.jsx      # 底部的迷你播放器
│   ├── AdminPanel.jsx      # 後台資料管理
│   └── ...
├── desk/                   # 單日頁上方的小日曆
│   ├── DeskHero.jsx        # 進站動畫、換日期、用手翻頁
│   ├── deskScene.js        # 3D 版
│   └── DeskFlat.jsx        # 平面版，底圖由 scripts/bake-desk.mjs 產生
├── explore/                # 唱片行
├── hooks/
│   └── useYouTubePlayer.js # YouTube IFrame API 封裝
├── site.css                # 網站外觀
└── index.css               # 唱片行的樣式、共用動畫
public/
└── data/
    ├── 2026.json           # 每年一個檔案，一筆一天
    └── changelog.json      # 更新日誌
```

---

*JAZZ，是一種帶著焦臭味撲面而來的文字。— 平岡正明*
