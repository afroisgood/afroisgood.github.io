# afroisgood 後台服務

AdminPanel（`#admin`）背後的 Cloudflare Worker，負責：

- **帳號密碼登入**：驗證成功後發一張 12 小時有效的登入憑證。
- **代為讀寫 `public/data/` 裡的資料（每年一個檔案）**：GitHub 金鑰只存在 Worker 裡，前端拿不到。
- **網站流量**：前台每次開啟網站會打一次 `POST /hit`，記進 Cloudflare D1 資料庫 `jazz365-traffic`（綁定名稱 `TRAFFIC_DB`），後台「流量」分頁顯示近 30 天的瀏覽次數與不重複訪客。只存 IP + 瀏覽器資訊的雜湊值，不存原始 IP；機器人、本機測試、在該裝置登入過後台的網站主人都不算。
- **日曆原文、單字、文法**：不公開，存在同一個 D1 資料庫的 `calendar_texts` 資料表，一天一列。後台可以讀寫；受邀讀者登入後唯讀，而且只拿得到已公開的日子（臺灣時間早上 7 點起算當天）。
- **單字和例句的日文語音**：存檔時用 Google Cloud Text-to-Speech 產生，存在 `speech_audio` 資料表。只有後台的存檔和試聽會呼叫 Google；讀者按喇叭只拿存好的音檔，不會增加費用。
- **受邀讀者**：帳號存在 `reader_accounts` 資料表。後台「讀者」分頁可以建立帳號（自己訂初始密碼）、重設密碼、停用、刪除；讀者登入後可以換成自己的密碼。讀者跟管理者用同一個 `POST /login`，登入一次 90 天有效。
- **拍照辨識**：呼叫 Claude Vision 辨識日曆照片，再去 YouTube / Spotify 搜尋串流連結。

所有金鑰都放在這裡，前端完全看不到。

## 部署步驟

1. 安裝依賴並登入 Cloudflare：

   ```bash
   cd admin-worker
   npm install
   npx wrangler login
   ```

2. 設定後台登入用的金鑰（都是互動輸入，不會留在指令紀錄裡）：

   ```bash
   # GitHub 金鑰：建議用 Fine-grained token，只授權 afroisgood.github.io 這個 repo，
   # 權限勾 Contents: Read and write 就夠了
   npx wrangler secret put GITHUB_TOKEN

   # 後台帳號
   npx wrangler secret put ADMIN_USERNAME

   # 後台密碼：先產生雜湊值（輸入時畫面不顯示），再把印出來的那一行貼進去
   npm run hash-password
   npx wrangler secret put ADMIN_PASSWORD_HASH
   ```

   拍照辨識用的金鑰：

   ```bash
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler secret put YOUTUBE_API_KEY
   npx wrangler secret put SPOTIFY_CLIENT_ID
   npx wrangler secret put SPOTIFY_CLIENT_SECRET
   ```

   日文語音用的金鑰（Google Cloud 專案要先啟用 Cloud Text-to-Speech API；
   金鑰的「API 限制」只勾這一個 API）：

   ```bash
   npx wrangler secret put GOOGLE_TTS_KEY
   ```

3. 部署：

   ```bash
   npm run deploy
   ```

   流量用的 D1 資料庫不用自己建：第一次部署時 wrangler 會自動建立 `jazz365-traffic`，
   之後的部署會沿用同一個；資料表也會在第一次用到時自動建立。

   部署完成後 wrangler 會印出這支 Worker 的網址，例如：
   `https://afroisgood-admin-worker.<你的子網域>.workers.dev`

4. 回到專案根目錄的 `.env.local`，把這個網址填進去：

   ```
   VITE_ADMIN_WORKER_URL=https://afroisgood-admin-worker.xxx.workers.dev
   ```

   然後重新啟動 `npm run dev`。正式站則是在 GitHub repo 的
   Settings → Secrets and variables → Actions → Variables 設定 `VITE_ADMIN_WORKER_URL`，
   部署流程會自動帶進去。

## 更換密碼或金鑰

- **換密碼**：`npm run hash-password` → `npx wrangler secret put ADMIN_PASSWORD_HASH`。
  登入憑證是用密碼雜湊簽的，換完之後所有裝置的舊登入會自動失效。
- **換 GitHub 金鑰**：`npx wrangler secret put GITHUB_TOKEN` 即可，前台不用重新部署。

## 日文語音

- 聲音和速度是 `wrangler.toml` 的 `TTS_VOICE`、`TTS_RATE`。改了之後，已經有語音的日子要在後台重新存檔一次，
  才會用新的聲音產生；還沒重存的日子，讀者會先聽到裝置內建的語音。
- 單字有填假名讀音時，漢字和讀音會一起交給 Google，念法和語調大多是對的；沒填讀音就只照漢字念，
  單獨一個字很容易念錯（例如「海」）。語調還是不對時再填重音數字，數字是日文字典的標法：
  0 是平板，1 是第一拍之後下降，以此類推。
- 例句可以另外填「例句假名」，有填就照假名念，漢字只用來判斷語調。助詞は、へ照平常寫就好，程式會自動念成 wa、e。
  假名和例句的標點或文字對不起來時，只用假名念，語調會差一點。
- 沒有音檔時（還沒產生、Google 出錯），讀者的喇叭會改用裝置內建的日文語音。

## 不公開內容的備份

`calendar_texts` 不在 git 裡，沒有修改紀錄。後台「讀者」分頁可以下載整份 JSON 備份。
語音不在備份裡，重新存檔就會再產生。

## 本機測試

```bash
npm run dev
```

`wrangler dev` 會啟動本機測試伺服器；本機測試時一樣需要先用 `wrangler secret put`
設定過金鑰（或用 `.dev.vars` 檔案，wrangler 支援 dotenv 格式，但**不要把這個檔案
加入 git**）。

## 安全性

- `wrangler.toml` 只放「非機密」設定（允許的前端網域、repo 名稱、模型名稱），
  真正的金鑰一律用 `wrangler secret put` 寫入 Cloudflare，不會出現在任何原始碼或
  git 紀錄裡。
- 密碼只存 PBKDF2-SHA256 雜湊（10 萬次），Worker 本身也不知道原始密碼。
- 同一個 IP 每分鐘最多嘗試登入 5 次（`wrangler.toml` 的 `LOGIN_LIMITER`）。
- `/data`、`/traffic`、`/recognize`、`/texts/all`、`POST /texts`、`/speech/preview`、`/speech/prepare`、`/readers` 都要帶有效的登入憑證才會放行；
  Worker 只開放這幾個固定動作，不能拿來對 GitHub 做其他事。
- 讀者的密碼同樣只存雜湊值，換成自己的密碼之後連網站主人也看不到。讀者的憑證只能用在
  `GET /texts`、`GET /speech` 和改自己的密碼（`/reader/password`），打不開任何後台端點。
- 每次讀取都會查一次讀者帳號，停用後立刻失效；憑證用密碼雜湊簽章，改密碼或重設後，舊的登入全部失效。
- 唯一完全不用身分的是 `/hit`（記一次瀏覽）：只接受 `ALLOWED_ORIGINS` 裡的正式網域，
  同一個 IP 每分鐘最多算 30 次（`wrangler.toml` 的 `HIT_LIMITER`）。
